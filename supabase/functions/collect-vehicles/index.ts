import GTFS from "npm:gtfs-realtime-bindings@1.0.0";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const META_URL = `${SUPABASE_URL}/storage/v1/object/public/riobus-assets/gtfs-metadata.json`;
const FEEDS = {
  SPPO: "https://dados.mobilidade.rio/gtfs/realtime/onibus/vehicle-positions",
  BRT: "https://dados.mobilidade.rio/gtfs/realtime/brt/vehicle-positions",
};
let metadata: any = null;

const headers = { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" };
async function getMetadata() {
  if (metadata) return metadata;
  const r = await fetch(META_URL);
  if (!r.ok) throw new Error(`Não foi possível carregar GTFS metadata: HTTP ${r.status}`);
  metadata = await r.json();
  return metadata;
}
const n = (v: any) => v == null ? null : typeof v.toNumber === "function" ? v.toNumber() : Number(v);
function bearing(a: any, b: any) {
  const rad = Math.PI / 180, y = Math.sin((b.longitude-a.longitude)*rad)*Math.cos(b.latitude*rad);
  const x = Math.cos(a.latitude*rad)*Math.sin(b.latitude*rad)-Math.sin(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.cos((b.longitude-a.longitude)*rad);
  return (Math.atan2(y,x)*180/Math.PI+360)%360;
}
function distance(a: any,b: any) {
  const r=6371000, rad=Math.PI/180, d1=(b.latitude-a.latitude)*rad, d2=(b.longitude-a.longitude)*rad;
  const x=Math.sin(d1/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin(d2/2)**2;
  return 2*r*Math.asin(Math.sqrt(x));
}
async function readPrevious() {
  const r=await fetch(`${SUPABASE_URL}/rest/v1/vehicle_snapshot?id=eq.1&select=payload`,{headers});
  if(!r.ok) return null;
  const rows=await r.json(); return rows[0]?.payload ?? null;
}
async function fetchSource(name: string, url: string, meta: any, previous: any) {
  const response=await fetch(url,{signal:AbortSignal.timeout(12000),headers:{"User-Agent":"RioBus/1.0"}});
  if(!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes=new Uint8Array(await response.arrayBuffer());
  const feed=GTFS.transit_realtime.FeedMessage.decode(bytes);
  const byId=new Map<string,any>();
  for(const entity of feed.entity ?? []) {
    const v=entity.vehicle;
    if(!v?.position) continue;
    const latitude=n(v.position.latitude), longitude=n(v.position.longitude);
    if(!(latitude>=-23.5&&latitude<=-22.5&&longitude>=-44.5&&longitude<=-42.5)) continue;
    const id=v.vehicle?.id||entity.id;
    if(!id) continue;
    const trip=v.trip?.tripId||null;
    let routeId=v.trip?.routeId||null;
    let route=meta.routes[routeId];
    if(!route&&trip&&meta.trips[trip]) { routeId=meta.trips[trip]; route=meta.routes[routeId]; }
    const last=n(v.timestamp)||null;
    const old=byId.get(id);
    if(old&&(old.last_update||0)>=(last||0)) continue;
    const key=`${name}:${id}`;
    const oldVehicle=(previous?.vehicles||[]).find((x:any)=>x.key===key);
    let heading=n(v.position.bearing);
    if(!(heading>0&&heading<=360)) heading=null;
    if(oldVehicle&&last&&oldVehicle.last_update&&last>oldVehicle.last_update) {
      const dt=last-oldVehicle.last_update, d=distance(oldVehicle,{latitude,longitude});
      if(dt>0&&dt<=300&&d>=20&&d/dt<=36) heading=bearing(oldVehicle,{latitude,longitude});
    }
    byId.set(id,{
      heading:heading==null?null:Math.round(heading)%360,
      heading_source:heading==null?null:"feed-or-movement",
      moving:null, speed_kmh:n(v.position.speed)==null?null:Math.round(n(v.position.speed)*3.6),
      destino:meta.destinations[trip]||null,key,vehicle_id:id,source:name,trip_id:trip,
      route_id:route?.route_id||routeId,route_number:route?.route_short_name||null,
      route_name:route?.route_long_name||null,matched_route:Boolean(route),
      latitude,longitude,last_update:last,
    });
  }
  return {vehicles:[...byId.values()],feedTime:n(feed.header?.timestamp)||null,lastSuccess:Date.now(),ok:true,error:null};
}
Deno.serve(async (req) => {
  if(req.method!=="POST") return new Response("Method not allowed",{status:405});
  const secret=req.headers.get("x-cron-secret")||"";
  const check=await fetch(`${SUPABASE_URL}/rest/v1/rpc/validate_riobus_cron_secret`,{
    method:"POST",headers,body:JSON.stringify({p_secret:secret})
  });
  if(!check.ok || await check.json()!==true) return new Response("Unauthorized",{status:401});
  try {
    const meta=await getMetadata();
    const previous=await readPrevious();
    const oldSources=previous?.sources||{};
    const sources:any={};
    const all:any[]=[];
    await Promise.all(Object.entries(FEEDS).map(async ([name,url])=>{
      try {
        const data=await fetchSource(name,url,meta,previous);
        sources[name]={ok:true,lastSuccess:data.lastSuccess,feedTime:data.feedTime,error:null,count:data.vehicles.length};
        all.push(...data.vehicles);
      } catch(e) {
        const old=oldSources[name]||{};
        const retained=(previous?.vehicles||[]).filter((v:any)=>v.source===name);
        all.push(...retained);
        sources[name]={...old,ok:false,error:String(e),count:retained.length};
      }
    }));
    const snapshot={serverTime:Date.now(),versao:Date.now(),sources,
      vehicles:all.length?all:(previous?.vehicles||[])};
    const save=await fetch(`${SUPABASE_URL}/rest/v1/vehicle_snapshot?on_conflict=id`,{
      method:"POST",headers:{...headers,Prefer:"resolution=merge-duplicates,return=minimal"},
      body:JSON.stringify({id:1,payload:snapshot,updated_at:new Date().toISOString()})
    });
    if(!save.ok) throw new Error(`Falha ao salvar snapshot: ${save.status} ${await save.text()}`);
    return Response.json({ok:true,vehicles:snapshot.vehicles.length,updated_at:new Date().toISOString()});
  } catch(e) {
    return Response.json({ok:false,error:String(e)},{status:500});
  }
});
