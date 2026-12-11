# NovaDesk: Schema ของตาราง tickets, engineers, sites และ contracts

สำรวจจากฐานข้อมูล SQLite ผ่าน dbhub (อ่านอย่างเดียว) เมื่อ 11 ธ.ค. 2569
ความหมายของคอลัมน์อ้างอิงจากคอมเมนต์ใน `apps/api/src/db/schema.ts` คอลัมน์ที่ไม่มีคอมเมนต์เป็นการตีความจากชื่อ

## tickets

| คอลัมน์ | ชนิด | ความหมาย |
| --- | --- | --- |
| `id` | integer, PK, auto | รหัสภายใน |
| `code` | text, unique | เลข Ticket |
| `customer_id` | text, FK → customers | ลูกค้าที่แจ้ง |
| `contract_id` | text, FK → contracts | สัญญา MA ที่ใช้คิด SLA |
| `site_id` | text, FK → sites, ว่างได้ | หน้างาน |
| `title` | text | หัวเรื่อง |
| `description` | text, ค่าเริ่มต้น `''` | รายละเอียด |
| `priority` | integer | ความสำคัญ P1–P4 |
| `status` | text, ค่าเริ่มต้น `new` | `new`, `acknowledged`, `in_progress`, `en_route`, `waiting_customer`, `resolved` |
| `requires_onsite` | integer (boolean), ค่าเริ่มต้น false | ต้องไปหน้างานหรือไม่ |
| `engineer_id` | text, FK → engineers, ว่างได้ | ช่างที่รับงาน |
| `paused_reason` | text, ว่างได้ | เหตุผลที่หยุดนับ SLA |
| `reported_at` | text (ISO 8601 UTC) | เวลารับแจ้ง เป็นจุดเริ่มนับ SLA |
| `acknowledged_at` | text, ว่างได้ | เวลาตอบรับ |
| `onsite_at` | text, ว่างได้ | เวลาถึงหน้างาน |
| `resolved_at` | text, ว่างได้ | เวลาแก้ไขเสร็จ |
| `created_at` | text, ค่าเริ่มต้นเป็นเวลาปัจจุบัน | เวลาสร้างรายการ |
| `channel` | text, ว่างได้ | ช่องทางแจ้ง: `phone`, `email`, `line`, `portal` (ว่างได้สำหรับ Ticket เก่า) |

Index: `tickets_code_unique` (code), `tickets_customer_idx` (customer_id), `tickets_status_idx` (status)

## engineers

| คอลัมน์ | ชนิด | ความหมาย |
| --- | --- | --- |
| `id` | text, PK | รหัสช่าง |
| `name` | text | ชื่อ |
| `initials` | text | อักษรย่อสำหรับ Avatar |
| `team` | text | `network`, `server`, `onsite` |
| `status` | text | `available` ว่าง, `busy` ทำงานอื่น, `en_route` กำลังเดินทาง, `onsite` อยู่หน้างาน, `off` ไม่ได้เข้างาน |
| `lat` | real | ละติจูดล่าสุดของช่าง |
| `lng` | real | ลองจิจูดล่าสุดของช่าง |
| `current_site_id` | text, FK → sites, ว่างได้ | หน้างานที่กำลังไปหรืออยู่ |

## sites

| คอลัมน์ | ชนิด | ความหมาย |
| --- | --- | --- |
| `id` | text, PK | รหัสหน้างาน |
| `customer_id` | text, FK → customers | ลูกค้าเจ้าของหน้างาน |
| `name` | text | ชื่อหน้างาน |
| `address` | text | ที่อยู่ |
| `lat` | real | ละติจูด |
| `lng` | real | ลองจิจูด |

## contracts

| คอลัมน์ | ชนิด | ความหมาย |
| --- | --- | --- |
| `id` | text, PK | รหัสสัญญา |
| `number` | text, unique | เลขที่สัญญา MA |
| `customer_id` | text, FK → customers | ลูกค้าคู่สัญญา |
| `tier` | text | `premium`, `standard`, `basic` |
| `start_date` | text (YYYY-MM-DD) | วันเริ่มสัญญา |
| `end_date` | text (YYYY-MM-DD) | วันสิ้นสุดสัญญา |

Index: `contracts_number_unique` (number), `contracts_customer_idx` (customer_id)

## จำนวนช่างแยกตามทีมและสถานะ

ข้อมูล ณ วันที่สำรวจ (ข้อมูลสมมติ)

| ทีม | available | busy | en_route | onsite | off | รวม |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| network | 2 | 0 | 1 | 1 | 0 | **4** |
| server | 0 | 2 | 0 | 0 | 1 | **3** |
| onsite | 1 | 0 | 1 | 0 | 1 | **3** |
| **รวม** | **3** | **2** | **2** | **1** | **2** | **10** |

ทีม server ไม่มีช่างที่สถานะ `available`

```sql
SELECT team, status, COUNT(*) AS n
FROM engineers
GROUP BY team, status
ORDER BY team, status;
```

## ข้อสังเกตจาก Schema

- `status`, `team`, `tier` และ `priority` ไม่มี `CHECK` constraint ในฐานข้อมูล จึงต้องพึ่งการตรวจในแอป (TypeScript และ Zod)
- `tickets` เก็บทั้ง `customer_id` และ `contract_id` แต่ฐานข้อมูลไม่ได้บังคับว่าสัญญาต้องเป็นของลูกค้ารายเดียวกัน กรณีของ `site_id` ก็เช่นกัน
