import { describe, expect, it } from 'vitest'
import { ticketEvents, tickets } from '../../db/schema'
import { createTestDb, seedBasic } from '../../db/test-utils'
import { nextTicketCode } from './ticket-code'

describe('nextTicketCode เมื่อเลขเกิน 3 หลัก', () => {
  it('มี ND-1 ถึง ND-1000 แล้วเลขถัดไปคือ ND-1001', async () => {
    const db = createTestDb()
    await seedBasic(db)
    const [sample] = await db.select().from(tickets).limit(1)
    if (!sample) throw new Error('ไม่มี Ticket ตัวอย่าง')

    // แทนที่ Ticket ตัวอย่างด้วย ND-1 ถึง ND-1000
    await db.delete(ticketEvents)
    await db.delete(tickets)
    for (let n = 1; n <= 1000; n++) {
      await db.insert(tickets).values({ ...sample, id: n, code: `ND-${n}` })
    }

    expect(await nextTicketCode(db)).toBe('ND-1001')
  })
})
