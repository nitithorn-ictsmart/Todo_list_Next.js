# CLAUDE.md — To Do List Project CRUD (Next.js)

คู่มือให้ Claude (VS Code) อ่านก่อนทำงานในโปรเจคนี้ ภาพ flow ต้นฉบับ: `Todo_List.jpg`

## 1. ภาพรวม

โปรเจค Todo List (CRUD) เขียนด้วย **Next.js 15 (App Router) + TypeScript + Tailwind CSS v4** ใช้แอปเดียวที่มีทั้งหน้าเว็บและ API (Route Handlers) เก็บข้อมูลใน **PostgreSQL**

> ภาพ flow วาด Frontend กับ API แยกกล่อง แต่ในโค้ดเป็น Next.js แอปเดียว (build เดียว deploy เดียว) ส่วน "Frontend บน Windows" คือรัน Next.js ตัวเดียวกันบน Windows แล้วชี้ API ไป Ubuntu ผ่าน `NEXT_PUBLIC_API_BASE_URL`
> ภาพ `Todo_List.jpg` ยังเขียนว่า Apache — ของจริงใช้ nginx (ควรแก้ภาพให้ตรง)

## 2. สถาปัตยกรรม / Flow (ตามภาพ)

```
Claude in VS Code
      │
      ▼
Windows 192.168.100.98 (เครื่อง dev)
  ├─ IIS (reverse proxy) → Frontend (Next.js :3000)
  ├─ ── API calls ─────────────────────────┐
  └─ git push → GitHub ──(git pull)──┐     │
                                     ▼     ▼
                        Ubuntu 192.168.100.88
                          ├─ nginx (:80) → Next.js (:3000, pm2)
                          │     ├─ Frontend
                          │     └─ API (/api/*)
                          └─ PostgreSQL (localhost:5432)
```

- **Windows (dev):** เขียนโค้ด, รัน Frontend ผ่าน IIS แล้วเรียก API บน Ubuntu ข้ามเครื่อง (ต้องมี CORS)
- **GitHub:** ทางเดียวที่โค้ดไปถึง Ubuntu (Windows push → Ubuntu pull) ห้ามแก้โค้ดบน Ubuntu ตรง ๆ
- **Ubuntu (server):** nginx เป็น reverse proxy หน้า Next.js, Next.js ให้บริการทั้ง Frontend และ API, ต่อ PostgreSQL ในเครื่อง
- **ไม่ใช้ Apache** — เปลี่ยนเป็น **nginx** แล้ว
- PostgreSQL ฟังเฉพาะ localhost ห้ามเปิดพอร์ต 5432 ออกเครือข่าย

## 3. โครงสร้างไฟล์

```
To_do_list/
├─ CLAUDE.md
├─ package.json / tsconfig.json / next.config.mjs   (output: "standalone")
├─ postcss.config.mjs            Tailwind v4 (@tailwindcss/postcss); globals.css มีแค่ @import "tailwindcss"
├─ public/
├─ .env.example  .gitignore  ecosystem.config.cjs   (pm2)
├─ db/schema.sql                 ตาราง todos
├─ scripts/migrate.mjs           รัน schema.sql
├─ scripts/e2e.mjs               ชุดทดสอบ E2E ยิงระบบจริง (npm run test:e2e)
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx, page.tsx, globals.css, icon.svg   (ไอคอนเว็บ — Next ใส่ <link rel=icon> ให้เอง)
│  │  └─ api/
│  │     ├─ todos/route.ts       GET (list), POST (create)
│  │     ├─ todos/[id]/route.ts  GET, PATCH, DELETE
│  │     └─ health/route.ts      ตรวจ API + DB
│  ├─ components/TodoApp.tsx     UI (client component)
│  ├─ lib/
│  │  ├─ db.ts                   pg Pool (ตัวเดียวต่อ process)
│  │  ├─ todo-repo.ts            SQL ทั้งหมดอยู่ที่นี่
│  │  ├─ validation.ts           ตรวจ input
│  │  └─ api-client.ts           fetch ฝั่ง Frontend (ใช้ NEXT_PUBLIC_API_BASE_URL)
│  ├─ middleware.ts              CORS สำหรับ /api/*
│  └─ types/todo.ts
└─ deploy/
   ├─ nginx-todo.conf            Ubuntu
   ├─ iis-web.config             Windows (URL Rewrite + ARR)
   ├─ setup-iis.ps1              Windows (admin): ARR + IIS site พอร์ต 8080 + task รัน Next.js
   ├─ setup-ubuntu.sh            Ubuntu: ติดตั้งครั้งแรก (แพ็กเกจ, DB, nginx, ufw, pm2)
   └─ deploy.sh                  Ubuntu: pull → ci → migrate → build → pm2 reload
```

## 4. API

| Method | Path | หน้าที่ | Status |
|---|---|---|---|
| GET | `/api/todos` | รายการทั้งหมด | 200 |
| POST | `/api/todos` | สร้าง `{title, description?}` | 201 / 400 |
| GET | `/api/todos/:id` | ดูรายการเดียว | 200 / 404 |
| PATCH | `/api/todos/:id` | แก้ `{title?, description?, completed?}` | 200 / 400 / 404 |
| DELETE | `/api/todos/:id` | ลบ | 204 / 404 |
| GET | `/api/health` | ตรวจสถานะ | 200 / 503 |

ตาราง `todos`: `id`, `title` (≤200), `description`, `completed`, `created_at`, `updated_at`

## 5. Environment variables

| ตัวแปร | ใช้ที่ | ความหมาย |
|---|---|---|
| `DATABASE_URL` | Ubuntu | connection string PostgreSQL |
| `CORS_ALLOWED_ORIGINS` | Ubuntu | origin ที่เรียก API ได้ เช่น `http://192.168.100.98,http://192.168.100.98:8080,http://192.168.100.88` |
| `NEXT_PUBLIC_API_BASE_URL` | Frontend | ว่าง = same-origin (Ubuntu); Windows dev = `http://192.168.100.88` |

- ใช้ `.env.local` (Windows) / `.env.production` (Ubuntu) — **ห้าม commit** ไฟล์ `.env*` ยกเว้น `.env.example`
- `NEXT_PUBLIC_*` ถูกฝังตอน build ถ้าเปลี่ยนต้อง build ใหม่

## 6. คำสั่งที่ใช้บ่อย

```bash
npm install            # ติดตั้ง
npm run dev            # dev server (0.0.0.0:3000)
npm run typecheck      # ตรวจ TypeScript
npm run build          # build production
npm start              # รัน production
npm run db:migrate     # สร้าง/อัปเดตตาราง (ต้องมี DATABASE_URL)
npm run test:e2e       # ทดสอบระบบจริงครบ (API, validation, CORS, frontend, security) ~68 ข้อ
```

`test:e2e` ยิง Ubuntu (`E2E_API_URL`, ค่าเริ่มต้น `http://192.168.100.88`) และ IIS บน Windows (`E2E_WIN_HOST`) เขียน/ลบข้อมูลจริงแล้วล้างเอง; ถ้า Windows ปิดอยู่ใช้ `E2E_SKIP_WIN=1` ควรรันหลังทุกครั้งที่ deploy


## 7. Deploy (Windows → GitHub → Ubuntu)

Repo: `https://github.com/nitithorn-ictsmart/Todo_list_Next.js` (branch `main`)

### 7.1 ตั้งค่า Ubuntu ครั้งแรก (192.168.100.88)

```bash
# ใช้ user ปกติที่มี sudo (ไม่ใช่ root)
git clone https://github.com/nitithorn-ictsmart/Todo_list_Next.js.git ~/todo-list
cd ~/todo-list
bash deploy/setup-ubuntu.sh
```

`deploy/setup-ubuntu.sh` (รันซ้ำได้) ทำตามลำดับ: ติดตั้ง nginx / PostgreSQL / Node 22 / pm2 / ufw → สร้าง DB `todo_db` + user `todo_user` พร้อมสุ่มรหัสผ่านแล้วเขียน `.env.production` (สิทธิ์ 600) → ติดตั้ง nginx site → เปิด ufw เฉพาะ SSH + HTTP → `deploy.sh` → `pm2 startup` + `pm2 save`
- ถ้า IP ต่างจากค่าเริ่มต้น: `SERVER_IP=... WINDOWS_IP=... bash deploy/setup-ubuntu.sh`
- ถ้า repo เป็น private ต้องตั้ง credential / deploy key บน Ubuntu ก่อน clone
- ไม่เปิดพอร์ต 5432 และ 3000 (Next.js ฟัง 127.0.0.1 เท่านั้น)

### 7.2 Deploy รอบถัดไป

1. Windows: `git push origin main`
2. Ubuntu: `cd ~/todo-list && bash deploy/deploy.sh` (git pull → npm ci → migrate → build → copy `public/` + `.next/static` เข้า standalone → pm2 reload)

### 7.2.1 ถ้า npm บน Ubuntu ช้า / ETIMEDOUT

**สาเหตุที่เคยเจอ (แก้แล้ว 2026-12-18):** VM ใช้ Bridged Adapter (การ์ดจำลอง e1000) บน Realtek ของ Windows host ที่เปิด **RSC (Receive Segment Coalescing)** — host รวมแพ็กเก็ตเป็นเฟรมใหญ่เกิน MTU, VM ทิ้ง (`rx_long_length_errors`) ทำให้ดาวน์โหลดเหลือ ~9 KB/s (หลังแก้ ~11 MB/s)
- ตรวจบน VM: `ethtool -S enp0s3 | grep rx_long_length_errors` (ต้องไม่เพิ่มตอนดาวน์โหลด)
- แก้บน Windows (PowerShell แบบ Administrator): `Disable-NetAdapterRsc -Name "Ethernet"` (ตรวจ: `Get-NetAdapterRsc -Name "Ethernet"` → `IPv4Enabled False`)
- ถ้า Windows อัปเดต/เปลี่ยนไดรเวอร์แล้วอาการกลับมา ให้ตรวจค่านี้ก่อน; ทางเลือกอื่น: เปลี่ยน Adapter Type ของ VM เป็น virtio-net

ถ้าเครือข่ายยังช้าด้วยสาเหตุอื่น ใช้ mirror ชั่วคราวโดยไม่เปลี่ยนค่าถาวร:

```bash
cd ~/todo-list
NODE_OPTIONS="--dns-result-order=ipv4first" \
npm_config_registry=https://registry.npmmirror.com \
npm_config_fetch_retries=5 npm_config_fetch_timeout=120000 \
bash deploy/deploy.sh
```

`package-lock.json` มี hash ของทุกแพ็กเกจ npm จึงตรวจความถูกต้องแม้ดึงจาก mirror

### 7.2.2 pm2 เริ่มเองตอนบูต (ต้องใช้ sudo ทำครั้งเดียว)

```bash
sudo env PATH="$PATH:/usr/bin" pm2 startup systemd -u admin --hp /home/admin
pm2 save
```

### 7.3 ตรวจสอบ

```bash
curl http://192.168.100.88/api/health      # {"status":"ok","api":"up","db":"up"}
pm2 status && pm2 logs todo-list --lines 50
sudo nginx -t && sudo systemctl status nginx
sudo ss -tlnp | grep -E '5432|3000'         # ต้องเป็น 127.0.0.1 เท่านั้น
```

### 7.4 Windows dev (IIS)

**ห้ามวาง rule proxy แบบ catch-all ใน Default Web Site (`C:\inetpub\wwwroot`)** — พอร์ต 80 ของเครื่อง Windows มีเว็บอื่นอยู่ (lcms, visitor_monitor, web_socket, …) จะพังหมด จึงใช้ **IIS site แยก "TodoList" พอร์ต 8080** โฟลเดอร์ `C:\inetpub\todo-list`

- สถานะเครื่อง Windows นี้: IIS รันอยู่, URL Rewrite และ ARR 3.0 ติดตั้งแล้ว (ARR อยู่ที่ `C:\Program Files\IIS\Application Request Routing\` ไม่ใช่ System32)
- ตั้งค่าทั้งหมดในครั้งเดียว: เปิด PowerShell **แบบ Administrator** แล้วรัน
  ```powershell
  cd D:\Project\Next.js\To_do_list
  powershell -ExecutionPolicy Bypass -File deploy\setup-iis.ps1 -ArrMsi <path ของ requestRouter_amd64.msi>
  ```
  (ถ้ายังไม่มีไฟล์ ARR ให้โหลด ARR 3.0 จาก Microsoft: `https://download.microsoft.com/download/E/9/8/E9849D6A-020E-47E4-9FD0-A023E99B54EB/requestRouter_amd64.msi` — สคริปต์ตรวจลายเซ็น Microsoft ให้)
- สคริปต์ทำ: ติดตั้ง ARR → Enable proxy → สร้าง site + app pool พอร์ต 8080 → วาง `web.config` (proxy ไป `127.0.0.1:3000`) → เปิด firewall 8080 → สร้าง Scheduled Task `TodoList-Next` รัน `next start` ตอนเปิดเครื่อง
- ก่อนรัน: `npm run build` บน Windows โดยมี `.env.local` (`NEXT_PUBLIC_API_BASE_URL=http://192.168.100.88`)
- เปิดใช้ที่ `http://192.168.100.98:8080` (origin นี้ต้องอยู่ใน `CORS_ALLOWED_ORIGINS` บน Ubuntu — ใส่แล้ว)
- เปิดผ่าน `http://localhost:3000` จะโดน CORS ปฏิเสธ ถ้าต้องใช้ให้เพิ่ม origin นั้นบน Ubuntu

> **เปลี่ยน `.env.production` บน Ubuntu:** รัน `bash deploy/deploy.sh` (ลบ + สตาร์ต pm2 ใหม่เพื่อรับ env ใหม่) — `pm2 reload --update-env` ไม่ทับ env เดิม ห้ามพึ่ง

### 7.5 ทดสอบด้วยมือ (manual)

ทางลัด: `npm run test:e2e` (อัตโนมัติ 68 ข้อ) — ส่วนนี้คือรายการให้คนเช็กเอง

**1) หน้าเว็บ** เปิด `http://192.168.100.88` (Ubuntu/nginx) และ `http://192.168.100.98:8080` (Windows/IIS) ทำเหมือนกันทั้งสองที่:

| ทำ | ควรเห็น |
|---|---|
| ยังไม่พิมพ์อะไร | ปุ่ม "เพิ่มรายการ" กดไม่ได้ |
| พิมพ์ชื่อ + รายละเอียด (ลองภาษาไทย) → เพิ่ม | รายการขึ้นบนสุด ฟอร์มถูกล้าง |
| ติ๊ก checkbox | ชื่อถูกขีดฆ่า ตัวนับ "เสร็จแล้ว x / y" เปลี่ยน |
| แก้ไข → แก้ชื่อ → ยกเลิก | ชื่อเดิมกลับมา |
| แก้ไข → ลบชื่อให้ว่าง | ปุ่ม "บันทึก" กดไม่ได้ |
| แก้ไข → แก้ชื่อ → บันทึก | ชื่อใหม่แสดง |
| F5 | ข้อมูลยังอยู่ |
| ลบ | มี confirm ถามก่อน แล้วรายการหาย |

- สร้างรายการที่หน้า `:8080` แล้วเปิดหน้า `192.168.100.88` ต้องเห็นรายการเดียวกัน (ใช้ DB เดียวกัน = Windows เรียก Ubuntu ข้ามเครื่องได้จริง)
- อัปเดตอัตโนมัติ: เปิด 2 เบราว์เซอร์ เพิ่ม/ติ๊ก/ลบในอันหนึ่ง อีกอันต้องเปลี่ยนเองภายใน ~5 วินาที (polling ทุก 5 วิ เฉพาะแท็บที่มองเห็น + ดึงทันทีเมื่อกลับมาที่แท็บ) โดยไม่ต้องกด F5

**2) API** (PowerShell บน Windows; ภาษาไทยผ่านคอนโซลอาจเพี้ยน ให้ทดสอบภาษาไทยที่หน้าเว็บ)

```powershell
$B = "http://192.168.100.88"
Invoke-RestMethod "$B/api/health"                          # status ok, db up
$t = Invoke-RestMethod "$B/api/todos" -Method Post -ContentType "application/json" -Body '{"title":"test manual"}'
Invoke-RestMethod "$B/api/todos/$($t.id)" -Method Patch -ContentType "application/json" -Body '{"completed":true}'
Invoke-RestMethod "$B/api/todos/$($t.id)" -Method Delete   # ไม่มีผลลัพธ์ = 204
Invoke-RestMethod "$B/api/todos" -Method Post -ContentType "application/json" -Body '{"title":""}'   # ต้อง error 400
```

**3) CORS** เปิด `:8080` กด F12 → Network ต้องเห็นคำขอ `todos` ไป `192.168.100.88` สถานะ 200 และ Console ไม่มี error สีแดงเรื่อง CORS (ไม่ควรมี favicon 404 แล้ว)

**4) หลังรีบูต**
- Ubuntu (`sudo reboot`): รอ 1-2 นาที `http://192.168.100.88` ต้องขึ้นเอง
- Windows: `:8080` ขึ้นเองใน ~1-2 นาที แต่ **VM ต้องเปิดเอง** (ยังไม่ได้ตั้ง autostart)

**5) บน Ubuntu (SSH)**

```bash
pm2 status                                   # todo-list = online
sudo systemctl status nginx                  # active (running)
sudo ss -tlnp | grep -E ':80|:3000|:5432'    # 3000 และ 5432 ต้องเป็น 127.0.0.1
sudo -u postgres psql todo_db -c "SELECT id,title,completed FROM todos;"
```

- ทดสอบ DB ล่ม: `sudo systemctl stop postgresql` → `/api/health` ต้องได้ 503 แล้ว `sudo systemctl start postgresql`

## 8. Convention สำหรับ Claude

- ใช้ TypeScript strict, alias `@/*` → `src/*`
- SQL อยู่ใน `src/lib/todo-repo.ts` เท่านั้น และใช้ parameterized query (`$1, $2`) ห้ามต่อสตริง
- Route Handler ตรวจ input ผ่าน `validation.ts` ก่อนเรียก repo; ส่ง `{ error: string }` พร้อม status ที่ถูกต้อง
- เพิ่ม/แก้ field ของ todo ต้องแก้ครบ: `db/schema.sql`, `types/todo.ts`, `todo-repo.ts`, `validation.ts`, UI
- แก้ schema ให้เขียนแบบ idempotent (`IF NOT EXISTS`) หรือเพิ่มไฟล์ migration ใหม่ ห้ามลบข้อมูลโดยไม่ถามผู้ใช้
- ห้าม hardcode รหัสผ่าน/ connection string ในโค้ด
- อัปเดตไฟล์นี้ทุกครั้งที่เปลี่ยนโครงสร้างหรือ flow
- UI ใช้ Tailwind utility class (ไม่เขียน CSS แยก)
- CORS: middleware ต้องตอบ preflight `OPTIONS` ด้วย (ทำแล้ว)
- ตอบผู้ใช้เป็นภาษาไทย

## 9. สถานะ

- [x] วางแผนสถาปัตยกรรมและโครงสร้างไฟล์
- [x] สร้างโค้ดโปรเจคทั้งหมด (typecheck + build ผ่านบน Windows)
- [x] ทดสอบกับ PostgreSQL บน Ubuntu (2026-12-18: deploy สำเร็จ, health ok, CRUD + ภาษาไทยผ่าน, CORS ผ่าน)
- [x] เขียนสคริปต์ตั้งค่า Ubuntu (`deploy/setup-ubuntu.sh`)
- [x] รัน setup-ubuntu.sh บน Ubuntu, nginx + pm2 ทำงาน
- [x] pm2 startup ตอนบูต (ข้อ 7.2.2) — ทดสอบรีบูตแล้ว แอปขึ้นเอง (2026-12-18)
- [x] เครือข่าย VM: แก้แล้วโดยปิด RSC บน Windows host (ข้อ 7.2.1) — ดาวน์โหลด ~9 KB/s → ~11 MB/s
- [x] ทดสอบ UI ในเบราว์เซอร์ (http://192.168.100.88 เปิดได้)
- [x] IIS บน Windows: site `TodoList` พอร์ต 8080 ใช้งานได้ (`http://192.168.100.98:8080`) + task `TodoList-Next` รัน Next.js ตอนเปิดเครื่อง (2026-12-18)
- [x] ทดสอบครบ (2026-12-18): `npm run test:e2e` 68/68, UI คลิกจริงด้วย Edge (เพิ่ม/ติ๊ก/แก้/ยกเลิก/ลบ/รีเฟรช) ผ่านทั้ง `:8080` และ Ubuntu, DB ล่ม → health 503 / API 500 ข้อความทั่วไป
- [x] ไอคอนเว็บ `src/app/icon.svg` (แก้ `/favicon.ico` 404 ใน console) — ต้อง deploy ทั้ง Ubuntu และ build ใหม่บน Windows
- [x] อัปเดตรายการอัตโนมัติระหว่างหลายเบราว์เซอร์ (polling 5 วิ + focus) ใน `TodoApp.tsx` — ต้อง deploy ทั้ง Ubuntu และ build ใหม่บน Windows
- [ ] VM Ubuntu ไม่เริ่มเองเมื่อ Windows รีบูต (ต้องเปิดเอง หรือทำ Scheduled Task `VBoxManage startvm ... --type headless`)
- [ ] API ไม่มีระบบล็อกอิน (ใครในเครือข่ายก็ CRUD ได้) — พอสำหรับ lab ภายใน
- [ ] แก้ภาพ `Todo_List.jpg` จาก Apache เป็น nginx
