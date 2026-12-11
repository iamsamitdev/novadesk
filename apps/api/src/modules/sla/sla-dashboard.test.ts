import { beforeEach, describe, expect, it } from 'vitest'
import { createApp, type App } from '../../app'
import type { Db } from '../../db/client'
import { slaPauses, tickets } from '../../db/schema'
import { createTestDb, seedBasic, TEST_NOW } from '../../db/test-utils'
import { eq } from 'drizzle-orm'

type Dashboard = {
  compliance: { percent: number | null; met: number; total: number; targetPercent: number }
  breached: { count: number; longest: string | null }
  dueSoon: { count: number; unassigned: number }
  paused: { count: number; longest: string | null }
  urgent: { code: string; sla: { state: string } }[]
  targets: { tier: string; ack: string; onsite: string; resolve: string }[]
}

let db: Db
let app: App

beforeEach(async () => {
  db = createTestDb()
  await seedBasic(db)
  app = createApp({ db, now: () => TEST_NOW })
})

const dashboard = async () => {
  const res = await app.request('/api/sla/dashboard')
  expect(res.status).toBe(200)
  return (await res.json()) as Dashboard
}

describe('GET /api/sla/dashboard', () => {
  it('แสดง Ticket ที่เกินและใกล้เกิน เรียงตามเวลาที่เหลือ', async () => {
    const body = await dashboard()

    expect(body.urgent.map((t) => [t.code, t.sla.state])).toEqual([
      ['ND-2038', 'breach'],
      ['ND-2040', 'risk'],
      ['ND-2042', 'risk']
    ])
    expect(body.breached).toEqual({ count: 1, longest: '10 นาที' })
  })

  it('นับ Ticket ที่จะเกินภายใน 1 ชม. และที่ยังไม่มีช่าง', async () => {
    expect((await dashboard()).dueSoon).toEqual({ count: 2, unassigned: 2 })
  })

  it('นับ Ticket ที่หยุดนับและบอกว่านานที่สุดเท่าไร', async () => {
    const [waiting] = await db.select().from(tickets).where(eq(tickets.code, 'ND-2027'))
    await db.insert(slaPauses).values({
      ticketId: waiting!.id,
      startedAt: new Date(TEST_NOW.getTime() - 180 * 60_000).toISOString(),
      reason: 'รออนุมัติ Downtime'
    })

    expect((await dashboard()).paused).toEqual({ count: 1, longest: '3 ชม.' })
  })

  it('อัตราทำได้ตาม SLA นับจาก Ticket ที่ปิดใน 30 วัน', async () => {
    expect((await dashboard()).compliance).toEqual({
      percent: 100,
      met: 1,
      total: 1,
      targetPercent: 95
    })
  })

  it('ไม่มี Ticket ที่ปิดใน 30 วันได้ percent เป็น null', async () => {
    app = createApp({ db, now: () => new Date('2027-03-01T03:00:00.000Z') })

    expect((await dashboard()).compliance).toMatchObject({ percent: null, total: 0 })
  })

  it('ส่งตาราง SLA ตามระดับสัญญา', async () => {
    expect((await dashboard()).targets[1]).toEqual({
      tier: 'standard',
      ack: '30 นาที',
      onsite: '4 ชม. ทำการ',
      resolve: '1 วันทำการ'
    })
  })

  it('ตอบ 400 VALIDATION_ERROR เมื่อส่งพารามิเตอร์ที่ไม่รองรับ', async () => {
    const res = await app.request('/api/sla/dashboard?tier=premium')

    expect(res.status).toBe(400)
    expect(await res.json()).toMatchObject({ error: { code: 'VALIDATION_ERROR' } })
  })
})
