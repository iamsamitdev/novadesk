import { z } from 'zod'

// หน้า SLA วันนี้ยังไม่รับตัวกรอง ส่งพารามิเตอร์อื่นมาจะได้ 400
export const dashboardQuery = z.strictObject(
  {},
  { error: 'หน้า SLA วันนี้ยังไม่รองรับตัวกรอง ลบพารามิเตอร์ใน URL แล้วลองอีกครั้ง' }
)
