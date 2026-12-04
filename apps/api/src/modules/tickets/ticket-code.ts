import { desc, sql } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { tickets } from '../../db/schema'

const PREFIX = 'ND-'

/** หาเลข Ticket ถัดไปจากเลขล่าสุดในระบบ เช่น ND-2044 → ND-2045 */
export const nextTicketCode = async (db: Db) => {
  // เรียงเป็นตัวเลข เพราะเรียงเป็นข้อความจะได้ ND-999 มาก่อน ND-1000
  const [last] = await db
    .select()
    .from(tickets)
    .orderBy(desc(sql`cast(substr(${tickets.code}, ${PREFIX.length + 1}) as integer)`))
    .limit(1)
  if (!last) return `${PREFIX}1`
  const lastNumber = Number(last.code.slice(PREFIX.length))
  return `${PREFIX}${lastNumber + 1}`
}
