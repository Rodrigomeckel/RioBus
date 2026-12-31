const test = require("node:test");
const assert = require("node:assert");
let orientar, bearing;
test.before(async () => ({ orientar, bearing } = await import("../supabase/functions/onibus/nucleo.mjs")));

const base = { latitude: -22.9, longitude: -43.3 };
const M = 1 / 111320; // ~1 m em graus de latitude
const v = (t, norte = 0, leste = 0, extra = {}) => ({
  key: "SPPO:1", last_update: t,
  latitude: base.latitude + norte * M, longitude: base.longitude + leste * M / Math.cos(base.latitude * Math.PI / 180),
  ...extra,
});
const perto = (a, b) => assert.ok(Math.abs(((a - b + 540) % 360) - 180) <= 2, `${a} != ${b}`);

test("bearing nos quatro pontos cardeais", () => {
  perto(bearing(v(0), v(0, 100, 0)), 0);
  perto(bearing(v(0), v(0, 0, 100)), 90);
  perto(bearing(v(0), v(0, -100, 0)), 180);
  perto(bearing(v(0), v(0, 0, -100)), 270);
});

test("primeira leitura: sem rumo, ou o da API", () => {
  const [a] = orientar(new Map(), [v(1000)]);
  assert.equal(a.heading, null);
  assert.equal(a.moving, null);
  const [b] = orientar(new Map(), [v(1000, 0, 0, { api_bearing: 135 })]);
  assert.equal(b.heading, 135);
  assert.equal(b.heading_source, "api");
});

test("movimento, curva, ruído, parada, atraso e salto", () => {
  const mem = new Map();
  const ler = (...a) => orientar(mem, [v(...a)])[0];
  ler(1000);
  let r = ler(1015, 100, 0);
  perto(r.heading, 0); assert.equal(r.moving, true); assert.equal(r.speed_kmh, 24);
  r = ler(1030, 100, 100); perto(r.heading, 90);            // curva
  r = ler(1045, 106, 104); perto(r.heading, 90);            // ruído de 7 m: não gira
  r = ler(1020, -500, 0); perto(r.heading, 90);             // leitura atrasada: ignorada
  r = ler(1100, 104, 101); perto(r.heading, 90);            // parado
  assert.equal(r.moving, false); assert.equal(r.speed_kmh, 0);
  r = ler(1105, 5000, 100); perto(r.heading, 90);           // salto de GPS: não gira
  assert.equal(r.moving, null);
});

test("movimento lento acumula até passar do ruído", () => {
  const mem = new Map();
  let r;
  for (let i = 0; i <= 3; i++) r = orientar(mem, [v(1000 + i * 10, -i * 9, 0)])[0];
  perto(r.heading, 180);
});

test("rumo suaviza pela menor volta (350° -> 10°)", () => {
  const mem = new Map();
  const p = (g, d) => [Math.cos(g * Math.PI / 180) * d, Math.sin(g * Math.PI / 180) * d];
  const [a, b] = p(350, 100), [c, d] = p(10, 100);
  orientar(mem, [v(1000)]);
  orientar(mem, [v(1015, a, b)]);
  const [r] = orientar(mem, [v(1030, a + c, b + d)]);
  perto(r.heading, 4);
});
