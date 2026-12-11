# HANDOFF: 11 ธ.ค. 2569 (branch `feature/sla-alerts`, commit แล้ว, รอเปิด PR ปิด Issue #7)

## เสร็จวันนี้ (ฟีเจอร์ SLA พร้อมเปิด PR)

- SLA Engine ใหม่: เวลาทำการ, วันหยุด, หยุดนับ แทน `legacy/sla.ts` ในคิวงาน รายละเอียด และการส่งช่าง
- Migration `0004` (`sla_pauses`), `GET /api/sla/dashboard`, หน้า `/sla`
- รีวิว: `/code-review high`, security review (ไม่พบช่องโหว่), code-reviewer (แก้ข้อ "ต้องแก้" คือลำดับคิวแล้ว)
- ผลตรวจ: `npm test` 279/279 และ typecheck ผ่าน, lint ล้ม 1 จุดใน `.claude/hooks/session-context.mjs` (มีบน `main` อยู่แล้ว)

## ไฟล์สำคัญ

- `apps/api/src/modules/sla/`, `modules/tickets/ticket-row.ts`, `ticket-sort.ts`
- `apps/web/src/pages/SlaDashboardPage.tsx`, ภาพ `docs/screenshots/day3-sla-dashboard.png`
- ฐานทดลอง `apps/api/data/sla-demo.db` และไฟล์สำรองใน `C:\dev\novadesk-backup\` อยู่แค่เครื่องนี้

## ยังค้าง

- [ ] เปิด PR, ดู CI, ตรวจ Files changed แล้ว Merge เอง
- [ ] ยังไม่มีโค้ดบันทึก `sla_pauses` ตอนเปลี่ยนสถานะ และ Migration ไม่เติมข้อมูลเดิม
- [ ] ช่วงหยุดนับที่ไม่ปิดจะเลื่อนเวลาครบกำหนดไปเรื่อย ๆ แม้ Ticket ไม่รอลูกค้าแล้ว
- [ ] ตัดสินใจ: งานที่แก้จากระยะไกลทันเวลาแต่ระบุ "ต้องไปหน้างาน" ตอนนี้นับว่าไม่ทัน SLA
- [ ] ตัดสินใจ: งานที่เกินแล้วค่อยเปลี่ยนเป็นรอลูกค้า จะหายจากยอดเกิน SLA
- [ ] ข้อความเล็ก: "เกิน 0 นาที" ตอนนอกเวลาทำการ, การ์ดหยุดนับเมื่อเป็น 0, เวลาทำการต่ำกว่า 1 ชม. ไม่มีคำว่า "ทำการ"
- [ ] `ticket-row.ts` ยังใช้ป้ายข้อความจาก `legacy/` และ `ticket-sla-due.ts` ใช้แค่ในเทสต์ (ลบต้องขออนุญาต)
- [ ] ยังไม่ทำจาก Mockup: กราฟตามลูกค้า, กฎแจ้งเตือน, ออกรายงาน, ตัวกรองสัญญา, ตัวเลขบนเมนู
- [ ] ตั้ง secret `ANTHROPIC_API_KEY` ให้ Claude Review ทำงาน
- [ ] จากรอบก่อน: ปุ่ม `/` บนแป้นไทย และขออนุญาตลบ `.screenshots/C`

## ข้อควรระวังพรุ่งนี้

- ฐานเดิมต้องมี Migration `0004` ไม่งั้นคิวงานได้ 500 และ API ไม่รัน Migration เอง (`db:reset` ลบข้อมูล ต้องสำรองก่อน)
- ลองกับฐานทดลองได้ด้วย `DB_FILE_NAME=data/sla-demo.db` ก่อน `npm run dev`
- ก่อนแก้ `modules/sla/` ใช้ Plan Mode, ห้ามเพิ่มโค้ดใน `legacy/`, ห้ามแก้ Migration เดิม
- `npm run shot -- /sla` ให้รันใน PowerShell
