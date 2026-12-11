# สเปก: ส่งช่างไปหน้างาน (Dispatch)

ขอบเขต: API 3 เส้นสำหรับแนะนำช่าง ส่งช่าง และติดตามสถานะ ส่วนหน้าจอ (`docs/design/mockups/png/02-ticket-detail.png`) แยกเป็นอีกงาน

## 1. Acceptance Criteria

| ข้อ | รายละเอียด |
| --- | --- |
| AC-1 | `GET /api/tickets/:code/engineer-suggestions` คืนรายชื่อช่างที่สถานะไม่ใช่ `off` เรียงตามเวลาเดินทางถึงหน้างานโดยประมาณ (ETA) น้อยไปมาก |
| AC-2 | ETA (นาที) = ปัดขึ้นของ (ระยะทางเป็นกิโลเมตร ÷ 30 × 60) + เวลาเตรียมตัว 10 นาทีถ้าช่างว่าง หรือ 40 นาทีถ้าช่างกำลังทำงานอื่น ระยะทางคำนวณแบบ Haversine จากตำแหน่งล่าสุดของช่างถึงหน้างาน |
| AC-3 | ช่างที่กำลังเดินทางหรืออยู่ที่หน้างานของลูกค้ารายเดียวกัน ใช้ตำแหน่งหน้างานนั้นเป็นจุดเริ่ม ติดป้าย `sameCustomer: true` และถูกเรียงขึ้นก่อนถ้าไปถึงทัน SLA |
| AC-4 | แต่ละรายการบอก `fitsSla: true` หรือ `lateByMinutes` เทียบกับเวลาที่เหลือของขั้น "ถึงหน้างาน" (ใช้ Logic SLA เดิมไปก่อน) |
| AC-5 | `POST /api/tickets/:code/dispatches` ส่งช่างได้เฉพาะ Ticket ที่ "ต้องไปหน้างาน" (ไม่ใช่ตอบ 422 `ONSITE_NOT_REQUIRED`) และมีการส่งช่างที่ยังไม่จบได้ครั้งละ 1 รายการ (ไม่ใช่ตอบ 409 `DISPATCH_ALREADY_ACTIVE`) |
| AC-6 | `PATCH /api/dispatches/:id` เปลี่ยนสถานะตามลำดับ `assigned` → `en_route` → `onsite` → `done` เท่านั้น (ข้ามขั้นตอบ 409 `INVALID_TRANSITION`) เมื่อเป็น `onsite` บันทึก `onsiteAt` ของ Ticket และทุกการเปลี่ยนสถานะสร้างเหตุการณ์ใน `ticket_events` |
| AC-7 | หน้า `/tickets/:code` ตาม Mockup 02 (รายละเอียดข้อ 9) |

## 2. ข้อมูล

### ที่มีอยู่แล้ว

| ตาราง | ฟิลด์ที่ใช้ |
| --- | --- |
| `engineers` | `lat`, `lng` (ตำแหน่งล่าสุด ห้ามว่าง), `status`, `current_site_id` (หน้างานที่กำลังไปหรืออยู่ ว่างได้) |
| `sites` | `customer_id`, `lat`, `lng` |
| `tickets` | `site_id` (ว่างได้ ไม่มีพิกัดของตัวเอง), `customer_id`, `requires_onsite`, `engineer_id`, `status`, `onsite_at` |
| `ticket_events` | `ticket_id`, `kind`, `author`, `body`, `created_at` |

สถานะช่าง: `available` (ว่าง), `busy` (ทำงานอื่น), `en_route` (กำลังเดินทาง), `onsite` (อยู่ที่หน้างาน), `off` (ไม่ได้เข้างาน)

### ตารางใหม่ `dispatches`

| คอลัมน์ | ชนิด | หมายเหตุ |
| --- | --- | --- |
| `id` | integer PK autoincrement | |
| `ticket_id` | integer NOT NULL | FK `tickets.id` |
| `engineer_id` | text NOT NULL | FK `engineers.id` |
| `status` | text NOT NULL, default `assigned` | `assigned`, `en_route`, `onsite`, `done` |
| `assigned_at` | text NOT NULL | ISO 8601 UTC |
| `en_route_at` | text | |
| `onsite_at` | text | |
| `done_at` | text | |

- Index: `ticket_id`, `engineer_id`
- Partial unique index บน `ticket_id` เมื่อ `status <> 'done'` กันคำขอที่เข้ามาพร้อมกัน เมื่อชน Index ให้ตอบ 409 `DISPATCH_ALREADY_ACTIVE`
- เพิ่มใน `apps/api/src/db/schema.ts` แล้วรัน `npm run db:generate` (ห้ามแก้ Migration เดิม)
- Seed ต้องมี dispatch ของ ND-2038 และ ND-2034 (`en_route`) กับ ND-2019 (`onsite`) ให้ตรงกับสถานะช่าง ไม่เช่นนั้น Ticket เหล่านี้จะส่งช่างซ้ำได้

## 3. กติกาการแนะนำช่าง

### จุดเริ่มและเวลาเตรียมตัว

| เงื่อนไขของช่าง | จุดเริ่ม | เตรียมตัว | `sameCustomer` |
| --- | --- | --- | --- |
| `en_route` หรือ `onsite` และ `current_site_id` เป็นของลูกค้าเดียวกับ Ticket | พิกัดของหน้างานนั้น | 10 นาที | `true` |
| `available` | `engineers.lat/lng` | 10 นาที | `false` |
| `busy`, `en_route`, `onsite` (กรณีอื่น) | `engineers.lat/lng` | 40 นาที | `false` |
| `off` | ไม่อยู่ในรายการ | | |

> **ข้อยกเว้นของ AC-2:** ช่างที่เป็น `sameCustomer` ใช้เวลาเตรียมตัว 10 นาที แม้กำลังทำงานอื่น เพราะอยู่ในงานของลูกค้ารายเดียวกันแล้ว และตรงกับ Mockup 02

### สูตร

```
a   = sin²(Δlat/2) + cos(lat1) × cos(lat2) × sin²(Δlng/2)
km  = 2 × 6371 × asin(√a)
eta = ceil(km / 30 × 60) + เวลาเตรียมตัว
```

คำนวณ ETA จากระยะทางที่ยังไม่ปัด ส่วน `distanceKm` ใน Response ปัดเป็นทศนิยม 1 ตำแหน่ง

### เวลาที่เหลือของขั้น "ถึงหน้างาน"

- ใช้ `calcSla` ใน `apps/api/src/legacy/sla.ts` โดยไม่แก้ไฟล์ใน `legacy/`
- `calcSla` คืนเฉพาะขั้นถัดไป ถ้า Ticket ยังไม่ตอบรับ ให้ส่งสำเนา Ticket ที่เติม `acknowledgedAt` (ใช้ค่า `reportedAt`) เพื่อให้ได้ขั้นถึงหน้างาน
- `fitsSla` = `etaMinutes <= remainingMinutes`
- ถ้าไม่ทัน: `fitsSla: false` และ `lateByMinutes = etaMinutes - remainingMinutes`
- Ticket P4 หรือมี `onsiteAt` แล้ว ไม่มีขั้นถึงหน้างานให้เทียบ: `remainingMinutes: null` และทุกคน `fitsSla: true` *(เสนอเพิ่ม)*
- ข้อจำกัดที่ยอมรับ: Logic เดิมนับเวลาของ Standard และ Basic แบบนาฬิกาธรรมดา และคำนวณเวลาที่เหลือแม้สถานะเป็น `waiting_customer`

### การเรียง

1. กลุ่ม `sameCustomer && fitsSla`
2. ที่เหลือ
3. ในแต่ละกลุ่มเรียง `etaMinutes` น้อยไปมาก ถ้าเท่ากันเรียงตาม `engineerId`

## 4. API

Error ทุกกรณีใช้รูปแบบ `{ "error": { "code", "message" } }` พารามิเตอร์ `code` ใช้ `ticketCodeParam` เดิม (`ND-1234`)

### 4.1 `GET /api/tickets/:code/engineer-suggestions`

Request: ไม่มี Query และ Body

Response `200` (ตัดมา 2 รายการ):

```json
{
  "ticketCode": "ND-2042",
  "remainingMinutes": 25,
  "items": [
    {
      "engineerId": "eng-wichai",
      "name": "วิชัย สายทอง",
      "initials": "วส",
      "team": "network",
      "status": "en_route",
      "distanceKm": 0,
      "etaMinutes": 10,
      "sameCustomer": true,
      "fitsSla": true
    },
    {
      "engineerId": "eng-thanakorn",
      "name": "ธนกร รุ่งเรือง",
      "initials": "ธร",
      "team": "network",
      "status": "onsite",
      "distanceKm": 29.9,
      "etaMinutes": 100,
      "sameCustomer": false,
      "fitsSla": false,
      "lateByMinutes": 75
    }
  ]
}
```

`lateByMinutes` มีเฉพาะเมื่อ `fitsSla: false`

### 4.2 `POST /api/tickets/:code/dispatches`

Request:

```json
{ "engineerId": "eng-wichai" }
```

Response `201`:

```json
{
  "id": 4,
  "ticketCode": "ND-2042",
  "engineerId": "eng-wichai",
  "status": "assigned",
  "assignedAt": "2026-12-03T06:52:00.000Z",
  "enRouteAt": null,
  "onsiteAt": null,
  "doneAt": null
}
```

ลำดับการตรวจ: รูปแบบข้อมูล → พบ Ticket → ต้องไปหน้างาน → ยังไม่ปิด → มีหน้างาน → พบช่าง → ช่างไม่ `off` → ไม่มี dispatch ที่ยังไม่จบของ Ticket นี้

ข้อจำกัด 1 รายการนับต่อ Ticket ช่างคนเดียวรับ dispatch ของหลาย Ticket ได้

### 4.3 `PATCH /api/dispatches/:id`

Request (`id` เป็นจำนวนเต็มบวก):

```json
{ "status": "en_route" }
```

`status` รับ `assigned`, `en_route`, `onsite`, `done` ค่าอื่นตอบ 400

Response `200`: รูปแบบเดียวกับ 4.2

```json
{
  "id": 4,
  "ticketCode": "ND-2042",
  "engineerId": "eng-wichai",
  "status": "en_route",
  "assignedAt": "2026-12-03T06:52:00.000Z",
  "enRouteAt": "2026-12-03T06:55:00.000Z",
  "onsiteAt": null,
  "doneAt": null
}
```

เปลี่ยนได้เฉพาะขั้นถัดไปหนึ่งขั้น การข้ามขั้น ย้อนขั้น หรือส่งสถานะเดิมซ้ำ ตอบ 409 `INVALID_TRANSITION`

### 4.4 Error code

| HTTP | code | Endpoint | ตัวอย่างข้อความ |
| --- | --- | --- | --- |
| 400 | `VALIDATION_ERROR` | ทุกเส้น | ข้อมูลไม่ถูกต้อง engineerId: ต้องเลือกช่าง |
| 400 | `INVALID_JSON` | POST, PATCH | อ่านข้อมูลไม่ได้ ตรวจว่าส่ง JSON ที่ถูกต้อง |
| 404 | `NOT_FOUND` | ทุกเส้น | ไม่พบ Ticket ND-9999 ตรวจเลข Ticket อีกครั้ง |
| 422 | `ONSITE_NOT_REQUIRED` | POST | ส่งช่างไม่ได้ Ticket ND-2039 ไม่ได้ระบุว่าต้องไปหน้างาน ตรวจจากระยะไกลต่อ |
| 409 | `DISPATCH_ALREADY_ACTIVE` | POST | ส่งช่างไม่ได้ Ticket ND-2038 มีช่างที่ยังทำงานไม่เสร็จ ปิดการส่งช่างเดิมก่อน |
| 409 | `INVALID_TRANSITION` | PATCH | เปลี่ยนสถานะจาก assigned เป็น onsite ไม่ได้ เปลี่ยนเป็น en_route ก่อน |
| 422 | `SITE_REQUIRED` *(เสนอเพิ่ม)* | GET, POST | Ticket ND-2045 ยังไม่ระบุหน้างาน จึงคำนวณเวลาเดินทางไม่ได้ ระบุหน้างานก่อน |
| 422 | `TICKET_RESOLVED` *(เสนอเพิ่ม)* | GET, POST | Ticket ND-1990 ปิดแล้ว ไม่ต้องส่งช่าง |
| 422 | `ENGINEER_NOT_FOUND` *(เสนอเพิ่ม)* | POST | ไม่พบช่างที่เลือก เลือกช่างจากรายการ |
| 422 | `ENGINEER_OFF` *(เสนอเพิ่ม)* | POST | ช่างที่เลือกไม่ได้เข้างาน เลือกช่างคนอื่น |

## 5. ผลข้างเคียงของแต่ละสถานะ

| dispatch | Ticket | ช่าง | ข้อความใน `ticket_events` |
| --- | --- | --- | --- |
| `assigned` (POST) | `engineerId` = ช่างที่เลือก | `available` เป็น `busy` สถานะอื่นคงเดิม | ส่ง{ชื่อ}ไปหน้างานแล้ว |
| `en_route` | `status` = `en_route` | `status` = `en_route`, `current_site_id` = หน้างาน | {ชื่อ}กำลังเดินทางไปหน้างาน |
| `onsite` | `onsiteAt` (ถ้ายังว่าง), `status` = `in_progress` | `status` = `onsite`, `current_site_id` และ `lat/lng` = หน้างาน | {ชื่อ}ถึงหน้างานแล้ว |
| `done` | ไม่ปิด Ticket | คำนวณใหม่ (ดูด้านล่าง) | {ชื่อ}ทำงานที่หน้างานเสร็จแล้ว |

- Ticket ที่เป็น `waiting_customer` หรือ `resolved` ไม่เปลี่ยน `status` (ยังบันทึก `onsiteAt`)
- เมื่อ `done` ให้ดู dispatch อื่นของช่างที่ยังไม่จบ ตามลำดับ `onsite` → `en_route` → `assigned` (เป็น `busy`) ถ้าไม่มีเลยเป็น `available` และ `current_site_id` = ว่าง
- เหตุการณ์ใช้ `kind` = `system`, `author` = `ระบบ` และเวลาเดียวกับการเปลี่ยนสถานะ

## 6. ตัวอย่างการคำนวณ ETA

Ticket ND-2042 หน้างานอาคารผู้ป่วยนอก รพ.เวชธารา (13.7645, 100.5312) สัญญา Premium รับแจ้งมาแล้ว 95 นาที (หลัง `npm run db:reset`) ขั้นถึงหน้างาน 120 นาที จึงเหลือ **25 นาที**

### ตัวอย่างที่ 1: สุกัญญา กล้าหาญ (`available`)

| ขั้น | ค่า |
| --- | --- |
| จุดเริ่ม | 13.7210, 100.5290 |
| ระยะทาง Haversine | 4.843 กม. |
| เวลาเดินทาง | ceil(4.843 ÷ 30 × 60) = ceil(9.69) = 10 นาที |
| เตรียมตัว | 10 นาที |
| ETA | **20 นาที** |
| ผล | 20 ≤ 25 → `fitsSla: true` |

### ตัวอย่างที่ 2: ธนกร รุ่งเรือง (`onsite` ที่ลูกค้ารายอื่น)

| ขั้น | ค่า |
| --- | --- |
| จุดเริ่ม | 14.0208, 100.6150 (คลังสินค้ารังสิต ของนภาลัยโลจิสติกส์) |
| ระยะทาง Haversine | 29.900 กม. |
| เวลาเดินทาง | ceil(29.900 ÷ 30 × 60) = ceil(59.80) = 60 นาที |
| เตรียมตัว | 40 นาที |
| ETA | **100 นาที** |
| ผล | 100 > 25 → `fitsSla: false`, `lateByMinutes: 75` |

### ลำดับผลลัพธ์ครบทุกคน

| ลำดับ | ช่าง | สถานะ | กม. | ETA | ผล |
| --- | --- | --- | --- | --- | --- |
| 1 | วิชัย (`sameCustomer`) | `en_route` | 0.0 | 10 | ทัน |
| 2 | พิมพ์ชนก | `available` | 2.2 | 15 | ทัน |
| 3 | สมชาย | `available` | 2.2 | 15 | ทัน |
| 4 | สุกัญญา | `available` | 4.8 | 20 | ทัน |
| 5 | อนันต์ | `busy` | 2.2 | 45 | ช้า 20 |
| 6 | ปิยะนุช | `busy` | 2.2 | 45 | ช้า 20 |
| 7 | มาลี | `en_route` | 18.3 | 77 | ช้า 52 |
| 8 | ธนกร | `onsite` | 29.9 | 100 | ช้า 75 |

กิตติพงษ์และณรงค์เป็น `off` จึงไม่อยู่ในรายการ

## 7. หมายเหตุการพัฒนา

- ตัวเลขใน Mockup 02 (สุกัญญา 35 นาที, ธนกร 50 นาที) เป็นตัวอย่างภาพ ไม่ตรงกับสูตร ให้ยึด AC
- ใน Seed วิชัยมี `current_site_id` เป็นอาคารผู้ป่วยนอก แต่ ND-2038 อยู่อาคารอำนวยการ ควรตัดสินใจว่าจะแก้ Seed หรือไม่
- โมดูลใหม่ `apps/api/src/modules/dispatches/` ตามรูปแบบ `customers/` ใช้ `parseOrThrow`, `AppError`, `notFound`, `unprocessable` และใช้ Skill `new-endpoint`
- Route ของ Hono: อ่านพารามิเตอร์ด้วย `c.req.param()` แล้วตรวจด้วย Zod, ใช้ `.patch('/:id', ...)` และ Mount ด้วย `app.route('/api/dispatches', ...)` ตามรูปแบบใน `app.ts`
- โปรเจกต์ใช้ `hono ^4.13.23` ส่วน context7 ไม่มีเอกสารเฉพาะรุ่นนี้ จึงตรวจกับเอกสารปัจจุบัน
- `PATCH` ควร Update แบบมีเงื่อนไขสถานะเดิม เพื่อไม่ให้คำขอซ้อนกันสร้างเหตุการณ์ซ้ำ
- การเขียนหลายตารางในคำขอเดียว (dispatch, ticket, ช่าง, เหตุการณ์) ต้องตัดสินใจเรื่อง Transaction ตอนพัฒนา เพราะ `db/client.ts` ใช้ `sqlite-proxy` กับ Connection เดียว

## 8. เทสต์ที่ต้องมี

ใช้ `app.request()` กับ SQLite in-memory และกำหนด `now` คงที่

| AC | กรณีทดสอบ |
| --- | --- |
| AC-1 | ไม่มีช่าง `off`, เรียง ETA น้อยไปมาก, ค่าเท่ากันเรียงตาม `engineerId` |
| AC-2 | ETA ตรงตามตัวอย่างข้อ 6, เตรียมตัว 10 และ 40 นาที |
| AC-3 | `sameCustomer` ใช้พิกัดหน้างาน, ขึ้นก่อนเมื่อทัน และไม่ขึ้นก่อนเมื่อไม่ทัน |
| AC-4 | ETA เท่ากับเวลาที่เหลือถือว่าทัน, `lateByMinutes`, Ticket ที่ยังไม่ตอบรับ, P4, ครบ 3 ระดับสัญญา |
| AC-5 | 201, `ONSITE_NOT_REQUIRED`, `DISPATCH_ALREADY_ACTIVE`, ส่งใหม่ได้หลัง `done`, Error ที่เสนอเพิ่ม |
| AC-6 | ครบลำดับ, ข้ามและย้อนขั้น, `onsiteAt`, เหตุการณ์ทุกขั้น, ผลข้างเคียงตามข้อ 5 |

## 9. AC-7: หน้ารายละเอียด Ticket และการส่งช่าง

เปิดได้จากลิงก์ในคิวงาน หรือ URL `/tickets/:code` อ้างอิง Mockup 02 และ `docs/design/design.md` หัวข้อ 6 และ 8

| ส่วน | กติกา |
| --- | --- |
| หัวหน้าจอ | Breadcrumb "คิวงาน / ND-xxxx", เรื่อง, ลูกค้า, ระดับสัญญา, Priority พร้อมคำ, ช่องทางแจ้ง (ถ้ามี) และเวลาแจ้ง |
| ขั้น SLA | `<ol>` 4 ขั้น (3 ขั้นถ้าไม่ต้องไปหน้างานหรือเป็น P4) ขั้นที่ผ่านแล้วแสดงเวลาจริง ขั้นอื่นแสดงเวลาครบกำหนด ขั้นปัจจุบันมี `aria-current="step"` |
| ประวัติ | เรียงตามเวลา บันทึกภายในใช้พื้นสีครีม เหตุการณ์ของระบบเป็นบรรทัดเล็ก |
| แผง SLA ขั้นถัดไป | ชื่อขั้น เวลาที่เหลือ แถบ Fuse เวลารับแจ้งและครบกำหนด |
| แผงส่งช่าง | แสดงเมื่อต้องไปหน้างานและยังไม่ปิด ตัวเลือกเป็น `role="listbox"` เรียงตาม API (AC-1, AC-3) แต่ละรายการบอกงานที่ทำอยู่, ETA และ "ทัน SLA" หรือ "ไม่ทัน X นาที" |
| คีย์บอร์ด | ลูกศรขึ้นลง, Home, End, Enter เลือก, Esc ปิด |
| ปุ่มส่ง | ยังไม่เลือกช่าง: "ส่งช่างไปหน้างาน" (กดไม่ได้) เลือกแล้ว: "ส่ง{ชื่อต้น}ไปหน้างาน" สำเร็จแสดง Toast "ส่ง{ชื่อต้น}ไปหน้างานแล้ว" ไม่สำเร็จแสดงข้อความจาก API |
| แผงลูกค้าและสัญญา | ลูกค้า, เลขสัญญาและระดับ, เวลาให้บริการ, หน้างาน, วันสิ้นสุดสัญญา |

`GET /api/tickets/:code` เพิ่มฟิลด์ `slaDueAt: { ack, onsite, resolve }` (เวลาครบกำหนดตาม Logic SLA เดิม, `onsite` เป็น `null` เมื่อไม่มีขั้นถึงหน้างาน)

ยังไม่อยู่ในขอบเขต: ตอบลูกค้า บันทึกภายใน แนบไฟล์ ปิด Ticket รวม Ticket และปุ่มเปลี่ยนสถานะการส่งช่าง
