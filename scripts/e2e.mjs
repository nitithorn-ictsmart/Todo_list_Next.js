// ชุดทดสอบ E2E ยิงระบบจริง (อ่าน/เขียนข้อมูลจริงแล้วลบทิ้งหมดตอนจบ) ไม่ต้องติดตั้ง dependency เพิ่ม
//   npm run test:e2e
// ปรับเป้าหมายด้วย env:
//   E2E_API_URL   เซิร์ฟเวอร์ที่ทดสอบ (ค่าเริ่มต้น http://192.168.100.88 = Ubuntu ผ่าน nginx)
//   E2E_WIN_HOST  origin ของ Windows (ค่าเริ่มต้น http://192.168.100.98) — ใช้ทดสอบ CORS (:80, :8080)
//   E2E_SKIP_WIN=1 ข้ามการทดสอบ IIS บน Windows (ถ้า Windows ปิดอยู่)
// ต้องมี Node 18+ (ใช้ fetch ในตัว)
const U = (process.env.E2E_API_URL ?? "http://192.168.100.88").replace(/\/$/, "");
const WIN80 = (process.env.E2E_WIN_HOST ?? "http://192.168.100.98").replace(/\/$/, "");
const WIN = `${WIN80}:8080`;
const SKIP_WIN = process.env.E2E_SKIP_WIN === "1";
const results = [];
const created = [];
const J = { "Content-Type": "application/json" };

function check(group, name, ok, detail = "") {
  results.push({ group, name, ok: !!ok, detail });
}
async function call(method, path, body, headers = {}, raw = false) {
  const res = await fetch(U + path, {
    method,
    headers: { ...(raw ? {} : J), ...headers },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}
async function create(body) {
  const r = await call("POST", "/api/todos", body);
  if (r.status === 201) created.push(r.data.id);
  return r;
}

const before = (await call("GET", "/api/todos")).data.length;

// ---------- A. Health ----------
{
  const r = await call("GET", "/api/health");
  check("A health", "GET /api/health = 200 {api:up, db:up}", r.status === 200 && r.data.api === "up" && r.data.db === "up");
}

// ---------- B. Create ----------
const tag = "E2E-" + Date.now();
let t1;
{
  const r = await create({ title: `  ${tag} งานที่ 1  `, description: "  รายละเอียดภาษาไทย  " });
  t1 = r.data;
  check("B create", "POST ถูกต้อง = 201", r.status === 201);
  check("B create", "title ถูก trim และเก็บภาษาไทยครบ", t1?.title === `${tag} งานที่ 1`, t1?.title);
  check("B create", "description ถูก trim", t1?.description === "รายละเอียดภาษาไทย");
  check("B create", "completed เริ่มต้น false", t1?.completed === false);
  check("B create", "มี id, created_at, updated_at", t1?.id && t1?.created_at && t1?.updated_at);
}
{
  const r = await create({ title: `${tag} ไม่มี description` });
  check("B create", "ไม่ส่ง description = 201 และเป็นสตริงว่าง", r.status === 201 && r.data.description === "");
}
{
  const r = await create({ title: "x".repeat(200) });
  check("B create", "title ยาว 200 ตัวพอดี = 201", r.status === 201);
}
{
  const evil = `${tag}'); DROP TABLE todos;--`;
  const r = await create({ title: evil });
  check("B create", "SQL injection ถูกเก็บเป็นข้อความธรรมดา", r.status === 201 && r.data.title === evil);
  const list = await call("GET", "/api/todos");
  check("B create", "ตาราง todos ยังอยู่หลังลอง injection", list.status === 200 && Array.isArray(list.data));
}

// ---------- C. Validation 400 ----------
const bad = [
  ["title ว่าง", { title: "" }],
  ["title เป็นช่องว่างล้วน", { title: "   " }],
  ["title ยาว 201 ตัว", { title: "x".repeat(201) }],
  ["title ไม่ใช่สตริง (number)", { title: 123 }],
  ["ไม่มี title", { description: "a" }],
  ["description ไม่ใช่สตริง", { title: "a", description: 5 }],
  ["body เป็น array", [1, 2]],
  ["body เป็น null", null],
];
for (const [name, body] of bad) {
  const r = await call("POST", "/api/todos", body);
  check("C validation", `POST ${name} = 400 + {error}`, r.status === 400 && typeof r.data?.error === "string", `status=${r.status}`);
}
{
  const r = await call("POST", "/api/todos", "{not json", {}, true);
  check("C validation", "POST JSON เสีย = 400", r.status === 400 && typeof r.data?.error === "string", `status=${r.status}`);
  const r2 = await call("POST", "/api/todos", "", { "Content-Type": "application/json" }, true);
  check("C validation", "POST body ว่าง = 400", r2.status === 400, `status=${r2.status}`);
}

// ---------- D. Read ----------
{
  const r = await call("GET", `/api/todos/${t1.id}`);
  check("D read", "GET /:id ที่มีอยู่ = 200 และข้อมูลตรง", r.status === 200 && r.data.id === t1.id && r.data.title === t1.title);
  for (const id of ["999999", "abc", "0", "-1", "1.5", "99999999999999999999"]) {
    const x = await call("GET", `/api/todos/${id}`);
    check("D read", `GET /${id} = 404 + {error}`, x.status === 404 && typeof x.data?.error === "string", `status=${x.status}`);
  }
  const list = await call("GET", "/api/todos");
  const ids = list.data.map((t) => t.id);
  check("D read", "GET list มีรายการที่สร้าง", ids.includes(t1.id));
  const sorted = [...list.data].sort((a, b) => new Date(b.created_at) - new Date(a.created_at) || b.id - a.id).map((t) => t.id);
  check("D read", "list เรียงใหม่ → เก่า", JSON.stringify(ids) === JSON.stringify(sorted));
}

// ---------- E. Update ----------
{
  await new Promise((r) => setTimeout(r, 1100));
  const r = await call("PATCH", `/api/todos/${t1.id}`, { completed: true });
  check("E update", "PATCH completed:true = 200", r.status === 200 && r.data.completed === true);
  check("E update", "PATCH ไม่แตะ title/description", r.data.title === t1.title && r.data.description === t1.description);
  check("E update", "updated_at เปลี่ยน, created_at คงเดิม", r.data.updated_at !== t1.updated_at && r.data.created_at === t1.created_at);

  const r2 = await call("PATCH", `/api/todos/${t1.id}`, { title: `${tag} แก้ชื่อ`, description: "" });
  check("E update", "PATCH title + ล้าง description = 200", r2.status === 200 && r2.data.title === `${tag} แก้ชื่อ` && r2.data.description === "");
  check("E update", "completed ยังเป็น true (ไม่ถูกรีเซ็ต)", r2.data.completed === true);

  const r3 = await call("PATCH", `/api/todos/${t1.id}`, { completed: false });
  check("E update", "PATCH completed:false = 200", r3.status === 200 && r3.data.completed === false);

  for (const [name, body] of [
    ["body ว่าง {}", {}],
    ["completed ไม่ใช่ boolean", { completed: "yes" }],
    ["title ว่าง", { title: "" }],
    ["title ยาว 201", { title: "x".repeat(201) }],
    ["description ไม่ใช่สตริง", { description: 1 }],
    ["field ที่ไม่รู้จักอย่างเดียว", { foo: 1 }],
  ]) {
    const x = await call("PATCH", `/api/todos/${t1.id}`, body);
    check("E update", `PATCH ${name} = 400`, x.status === 400 && typeof x.data?.error === "string", `status=${x.status}`);
  }
  const bad2 = await call("PATCH", `/api/todos/${t1.id}`, "{oops", {}, true);
  check("E update", "PATCH JSON เสีย = 400", bad2.status === 400, `status=${bad2.status}`);
  const nf = await call("PATCH", "/api/todos/999999", { completed: true });
  check("E update", "PATCH id ไม่มี = 404", nf.status === 404);
  const nf2 = await call("PATCH", "/api/todos/abc", { completed: true });
  check("E update", "PATCH id=abc = 404", nf2.status === 404);
  const after = await call("GET", `/api/todos/${t1.id}`);
  check("E update", "ข้อมูลไม่ถูกทำลายจากคำขอที่ผิด", after.data.title === `${tag} แก้ชื่อ`);
}

// ---------- F. Delete ----------
{
  const tmp = await create({ title: `${tag} ลบ` });
  const d = await call("DELETE", `/api/todos/${tmp.data.id}`);
  check("F delete", "DELETE ที่มีอยู่ = 204 (ไม่มี body)", d.status === 204 && (d.data === null || d.data === ""));
  const g = await call("GET", `/api/todos/${tmp.data.id}`);
  check("F delete", "GET หลังลบ = 404", g.status === 404);
  const d2 = await call("DELETE", `/api/todos/${tmp.data.id}`);
  check("F delete", "DELETE ซ้ำ = 404", d2.status === 404);
  const d3 = await call("DELETE", "/api/todos/abc");
  check("F delete", "DELETE id=abc = 404", d3.status === 404);
  created.splice(created.indexOf(tmp.data.id), 1);
}

// ---------- G. CORS ----------
async function preflight(origin) {
  const res = await fetch(U + "/api/todos", {
    method: "OPTIONS",
    headers: { Origin: origin, "Access-Control-Request-Method": "PATCH", "Access-Control-Request-Headers": "content-type" },
  });
  return res;
}
for (const o of [...(SKIP_WIN ? [] : [WIN80, WIN]), U]) {
  const r = await preflight(o);
  const m = r.headers.get("access-control-allow-methods") ?? "";
  check("G cors", `preflight จาก ${o} = 204 + header ถูกต้อง`,
    r.status === 204 && r.headers.get("access-control-allow-origin") === o && ["GET", "POST", "PATCH", "DELETE"].every((x) => m.includes(x)), `status=${r.status}`);
}
for (const o of ["http://evil.example", "http://192.168.100.98:9999", "null", "http://192.168.100.98.evil.com"]) {
  const r = await preflight(o);
  check("G cors", `preflight จาก ${o} ถูกปฏิเสธ (403, ไม่มี allow-origin)`, r.status === 403 && !r.headers.get("access-control-allow-origin"), `status=${r.status}`);
}
{
  const r = await fetch(`${U}/api/todos`, { headers: { Origin: WIN } });
  check("G cors", "GET จาก origin ที่อนุญาต มี allow-origin + Vary", r.status === 200 && r.headers.get("access-control-allow-origin") === WIN && (r.headers.get("vary") ?? "").includes("Origin"));
  const r2 = await fetch(`${U}/api/todos`, { headers: { Origin: "http://evil.example" } });
  check("G cors", "GET จาก origin แปลกปลอม ไม่มี allow-origin", !r2.headers.get("access-control-allow-origin"));
}

// ---------- H. Frontend ----------
{
  const u = await fetch(U + "/");
  const uh = await u.text();
  check("H frontend", "Ubuntu หน้า / = 200 และมี \"To Do List\"", u.status === 200 && uh.includes("To Do List"));
  const assets = [...new Set([...uh.matchAll(/\/_next\/static\/[^"']+\.(?:js|css)/g)].map((m) => m[0]))];
  let okAssets = 0;
  for (const a of assets) if ((await fetch(U + a)).status === 200) okAssets++;
  check("H frontend", `static asset (_next/static) ผ่าน nginx ได้ 200 ทุกไฟล์ (${okAssets}/${assets.length})`, assets.length > 0 && okAssets === assets.length);
  const sameOriginLeak = (await Promise.all(assets.filter((a) => a.endsWith(".js")).map(async (a) => (await (await fetch(U + a)).text()).includes("192.168.100.88")))).some(Boolean);
  check("H frontend", "Frontend บน Ubuntu ใช้ same-origin (ไม่ฝัง IP ของ API)", !sameOriginLeak);
  if (!SKIP_WIN) {
    const w = await fetch(WIN + "/");
    const wh = await w.text();
    check("H frontend", "IIS :8080 หน้า / = 200 และมี \"To Do List\"", w.status === 200 && wh.includes("To Do List"));
    const chunks = [...new Set([...wh.matchAll(/\/_next\/static\/[^"']+\.js/g)].map((m) => m[0]))];
    let found = false;
    for (const c of chunks) { if ((await (await fetch(WIN + c)).text()).includes(new URL(U).host)) { found = true; break; } }
    check("H frontend", `Frontend บน Windows ฝัง API base = ${U}`, found);
    const st = await fetch(WIN + chunks[0]);
    check("H frontend", "static asset ผ่าน IIS proxy ได้ 200", st.status === 200);
  }
  check("H frontend", "HTML มี <link rel=\"icon\"> (ไม่เกิด favicon 404 ในเบราว์เซอร์)", /<link[^>]+rel="icon"/.test(uh));
  const ic = await fetch(U + "/icon.svg");
  check("H frontend", "/icon.svg = 200 (image/svg+xml)", ic.status === 200 && (ic.headers.get("content-type") ?? "").includes("svg"), `status=${ic.status}`);
  const nf = await fetch(U + "/no-such-page");
  check("H frontend", "หน้าที่ไม่มี = 404", nf.status === 404);
}

// ---------- I. Security ----------
{
  const h = (await fetch(U + "/")).headers;
  check("I security", "ไม่เปิดเผย X-Powered-By ของ Next.js", !h.get("x-powered-by"), `x-powered-by=${h.get("x-powered-by")}`);
  const big = await fetch(U + "/api/todos", { method: "POST", headers: J, body: JSON.stringify({ title: "a", description: "z".repeat(2_000_000) }) });
  check("I security", "body เกิน 1 MB ถูก nginx ปฏิเสธ (413)", big.status === 413, `status=${big.status}`);
}

// ---------- cleanup ----------
let cleaned = 0;
for (const id of created) { const r = await call("DELETE", `/api/todos/${id}`); if (r.status === 204) cleaned++; }
const after = (await call("GET", "/api/todos")).data.length;
check("Z cleanup", `ลบข้อมูลทดสอบหมด (${cleaned}/${created.length}) และจำนวนรายการกลับเท่าเดิม`, cleaned === created.length && after === before, `before=${before} after=${after}`);

// ---------- report ----------
let group = "";
let pass = 0;
for (const r of results) {
  if (r.group !== group) { group = r.group; console.log(`\n## ${group}`); }
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.ok ? "" : "   <-- " + r.detail}`);
  if (r.ok) pass++;
}
console.log(`\nรวม: ${pass}/${results.length} ผ่าน`);
process.exitCode = pass === results.length ? 0 : 1;
