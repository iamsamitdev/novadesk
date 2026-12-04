# HANDOFF: 4 ธ.ค. 2569 (branch `feature/ticket-intake`, ยังไม่ commit)

## เสร็จวันนี้ (AC-1 ถึง AC-6 ตาม `docs/plans/day1-ticket-intake.md`)

- API: `POST /api/tickets` (400/422 ภาษาไทย), ค้นหาและกรอง `q`, `status`, `tier`, `customerId`, เรียงตาม SLA
- แก้เลข Ticket ซ้ำ (`docs/issues/001`) และเพิ่มคอลัมน์ `channel` ฐานพัฒนารัน Migration `0002` แล้ว
- UI คิวงาน: แถบ SLA, ค้นหา (ปุ่ม `/`), ตัวกรอง, Dialog รับแจ้งเหตุ
- ผลตรวจ: `npm test` 100/100, typecheck และ lint ผ่าน, ตรวจ UI ด้วยสคริปต์ Playwright ชั่วคราว (Chromium 1440px)

## ไฟล์สำคัญ

- `apps/api/src/modules/tickets/`: `ticket-service.ts`, `ticket-schema.ts`, `ticket-code.ts`, `ticket-sort.ts`
- เทสต์ใหม่ (โฟลเดอร์เดียวกัน): `ticket-intake.test.ts`, `ticket-search.test.ts` และ Migration `apps/api/drizzle/0002_tough_overlord.sql`
- `apps/web/src/pages/TicketListPage.tsx`, `components/NewTicketDialog.tsx`, `components/TicketTable.tsx`
- ภาพหน้าจอ `.screenshots/`, ไฟล์สำรอง `C:\dev\novadesk-backup\` (ทั้งคู่อยู่แค่เครื่องนี้)

## ยังค้าง

- [ ] ลองใช้หน้าจอเอง, ให้ทีมรีวิว, แล้ว commit และเปิด PR พร้อมภาพหน้าจอ
- [ ] รอตัดสินใจ: ให้ปุ่ม `/` ทำงานตอนแป้นพิมพ์เป็นภาษาไทยด้วยไหม (ตอนนี้ได้ "ฝ" และไม่ทำงาน) และอนุญาตให้ลบไฟล์ขยะ `.screenshots/C` ไหม
- [ ] นอกขอบเขตรอบนี้: แท็บ, ตัวกรองทีม/ช่าง, แบ่งหน้า, ส่งช่าง, หน้ารายละเอียด, SLA Engine, สิทธิ์ผู้ใช้

## ข้อควรระวังพรุ่งนี้

- พอร์ต 3000: `whatsapp-bridge` ใช้ `127.0.0.1:3000` อยู่ด้วย ให้เรียก NovaDesk ผ่าน `localhost` และสงสัยเรื่องนี้ถ้าผลแปลก
- เครื่องหรือฐานอื่นต้องรัน Migration `0002` ก่อน ไม่งั้นได้ 500 `no such column: tickets.channel`
- SLA ยังมาจาก `legacy/` ซึ่งนับตามนาฬิกาปกติ ตัวเลข Standard/Basic จึงไม่ตรงสัญญาจริง
- ข้อมูลตั้งต้นเก่าจึงขึ้น "เกิน" เกือบหมด `npm run db:reset` ช่วยได้ แต่ลบข้อมูลเดิม ต้องขออนุญาตและสำรองก่อน
- ก่อนแก้ `apps/api/src/modules/sla/` ต้องใช้ Plan Mode, ห้ามเพิ่มโค้ดใน `legacy/` และห้ามแก้ Migration เดิม
- `npm run shot -- /tickets` ให้รันใน PowerShell (Git Bash แปลง path เพี้ยน) และ `npm run format:check` ยังเตือน `AGENTS.md`, `CLAUDE.md` และไฟล์แผน
