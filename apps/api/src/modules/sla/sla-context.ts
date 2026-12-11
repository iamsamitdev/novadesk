import { inArray } from 'drizzle-orm'
import type { Db, Tx } from '../../db/client'
import { holidays, slaPauses } from '../../db/schema'
import type { SlaContext } from './sla-engine'

/** โหลดวันหยุดและช่วงหยุดนับของ Ticket ที่ต้องการ แล้วคืนฟังก์ชันหา Context ราย Ticket */
export const loadSlaContext = async (db: Db | Tx, ticketIds: number[]) => {
  const holidayRows = await db.select().from(holidays)
  const pauseRows = ticketIds.length
    ? await db.select().from(slaPauses).where(inArray(slaPauses.ticketId, ticketIds))
    : []
  const dates = new Set(holidayRows.map((row) => row.date))

  return (ticketId: number): SlaContext => ({
    holidays: dates,
    pauses: pauseRows.filter((row) => row.ticketId === ticketId)
  })
}
