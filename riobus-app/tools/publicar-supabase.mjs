import fs from "node:fs/promises";
import path from "node:path";

const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
if (!url || !key) throw new Error("Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente. Não coloque a service key no frontend.");
const mime = (file) => ({
  ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".svg":"image/svg+xml",
  ".png":"image/png", ".webp":"image/webp", ".woff2":"font/woff2", ".json":"application/json",
})[path.extname(file).toLowerCase()] || "application/octet-stream";

async function upload(bucket, local, remote) {
  const body = await fs.readFile(local);
  const r = await fetch(`${url}/storage/v1/object/${bucket}/${remote.split(path.sep).join("/")}`, {
    method: "POST",
    headers: { apikey:key, Authorization:`Bearer ${key}`, "Content-Type":mime(local), "x-upsert":"true" },
    body,
  });
  if (!r.ok) throw new Error(`Upload falhou (${bucket}/${remote}): ${r.status} ${await r.text()}`);
  console.log(`Enviado: ${bucket}/${remote}`);
}
async function walk(dir) {
  const out=[];
  for (const e of await fs.readdir(dir,{withFileTypes:true})) {
    const p=path.join(dir,e.name);
    if(e.isDirectory()) out.push(...await walk(p)); else out.push(p);
  }
  return out;
}
const dist=path.resolve("dist");
for(const file of await walk(dist)) await upload("riobus-site",file,path.relative(dist,file));
await upload("riobus-assets",path.resolve("../supabase/assets/gtfs-metadata.json"),"gtfs-metadata.json");
console.log(`Publicação enviada. Abra: ${url}/storage/v1/object/public/riobus-site/index.html`);
