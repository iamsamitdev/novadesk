import { asc, eq, sql } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '../../app'
import type { Db } from '../../db/client'
import { engineers, ticketEvents, tickets, type EngineerStatus } from '../../db/schema'
import { seedDev, seedTickets } from '../../db/seed'
import { createTestDb, seedBasic, TEST_NOW } from '../../db/test-utils'
import type { ErrorBody } from '../../lib/errors'

// เทสต์ API ส่งช่างไปหน้างาน ตามสเปก docs/specs/dispatch.md

type DispatchStatus = 'assigned' | 'en_route' | 'onsite' | 'done'

type Suggestion = {
  engineerId: string
  name: string
  initials: string
  team: string
  status: EngineerStatus
  distanceKm: number
  etaMinutes: number
  sameCustomer: boolean
  fitsSla: boolean
  lateByMinutes?: number
}

type Suggestions = { ticketCode: string; remainingMinutes: number | null; items: Suggestion[] }

type Dispatch = {
  id: number
  ticketCode: string
  engineerId: string
  status: DispatchStatus
  assignedAt: string
  enRouteAt: string | null
  onsiteAt: string | null
  doneAt: string | null
}

type TicketFixture = Parameters<typeof seedTickets>[1][number]

let db: Db
let app: ReturnType<typeof createApp>
/** เวลาที่ API มองเห็นผ่าน now() เลื่อนได้ด้วย at() */
let clock: Date

beforeEach(async () => {
  // ตั้งเวลาเครื่องให้ต่างจาก now() ที่ส่งเข้า App เพื่อจับโค้ดที่เรียกเวลาปัจจุบันเอง
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2031-01-01T00:00:00.000Z'))
  clock = TEST_NOW
  db = createTestDb()
  await seedBasic(db)
  app = createApp({ db, now: () => clock })
})

afterEach(() => {
  vi.useRealTimers()
})

const minutesFromNow = (minutes: number) => new Date(TEST_NOW.getTime() + minutes * 60_000)

/** เลื่อนเวลาของ API ไปจาก TEST_NOW ตามจำนวนนาที แล้วคืนค่าเป็น ISO */
const at = (minutes: number) => {
  clock = minutesFromNow(minutes)
  return clock.toISOString()
}

/** เพิ่ม Ticket สำหรับกรณีทดสอบ (ค่าเริ่มต้น: รพ.เวชธารา Premium อาคารผู้ป่วยนอก ต้องไปหน้างาน) */
const addTicket = async (code: string, overrides: Partial<TicketFixture> = {}) => {
  await seedTickets(
    db,
    [
      {
        code,
        customerId: 'cus-vejthara',
        contractId: 'ma-2569-014',
        siteId: 'site-vejthara-opd',
        title: `Ticket ทดสอบ ${code}`,
        priority: 2,
        status: 'acknowledged',
        requiresOnsite: true,
        reportedAgo: 30,
        ackAfter: 5,
        ...overrides
      }
    ],
    TEST_NOW
  )
}

const NAPALAI = {
  customerId: 'cus-napalai-logis',
  contractId: 'ma-2569-003',
  siteId: 'site-napalai-bangna'
}

const getSuggestions = (code: string) => app.request(`/api/tickets/${code}/engineer-suggestions`)

const suggestions = async (code: string) => {
  const res = await getSuggestions(code)
  expect(res.status).toBe(200)
  return (await res.json()) as Suggestions
}

const send = (method: 'POST' | 'PATCH', path: string, body: string) =>
  app.request(path, { method, headers: { 'content-type': 'application/json' }, body })

const postDispatch = (code: string, body: unknown) =>
  send('POST', `/api/tickets/${code}/dispatches`, JSON.stringify(body))

const patchDispatch = (id: number | string, body: unknown) =>
  send('PATCH', `/api/dispatches/${id}`, JSON.stringify(body))

const dispatchEngineer = async (code: string, engineerId: string) => {
  const res = await postDispatch(code, { engineerId })
  expect(res.status).toBe(201)
  return (await res.json()) as Dispatch
}

const moveTo = async (id: number, ...statuses: DispatchStatus[]) => {
  let latest: Dispatch | undefined
  for (const status of statuses) {
    const res = await patchDispatch(id, { status })
    expect(res.status).toBe(200)
    latest = (await res.json()) as Dispatch
  }
  return latest!
}

const expectError = async (res: Response, status: number, code: string) => {
  expect(res.status).toBe(status)
  const body = (await res.json()) as ErrorBody
  expect(body).toEqual({ error: { code, message: expect.stringMatching(/[ก-๙]/) } })
  // ต้องเป็นข้อความของ Endpoint เอง ไม่ใช่ 404 ของ App ที่แปลว่ายังไม่มี Route
  expect(body.error.message).not.toContain('/api/')
  return body.error.message
}

const findTicket = async (code: string) => {
  const [row] = await db.select().from(tickets).where(eq(tickets.code, code))
  return row!
}

const findEngineer = async (id: string) => {
  const [row] = await db.select().from(engineers).where(eq(engineers.id, id))
  return row!
}

const eventsOf = async (code: string) => {
  const ticket = await findTicket(code)
  return db
    .select()
    .from(ticketEvents)
    .where(eq(ticketEvents.ticketId, ticket.id))
    .orderBy(asc(ticketEvents.id))
}

describe('GET /api/tickets/:code/engineer-suggestions', () => {
  describe('AC-1: รายชื่อช่างและการเรียง', () => {
    it('คืนช่างครบทุกคนตามลำดับและตัวเลขในตัวอย่างข้อ 6 (AC-1 ถึง AC-4)', async () => {
      const body = await suggestions('ND-2042')

      expect(body.ticketCode).toBe('ND-2042')
      expect(body.remainingMinutes).toBe(25)
      expect(
        body.items.map((i) => [
          i.engineerId,
          i.status,
          i.distanceKm,
          i.etaMinutes,
          i.sameCustomer,
          i.fitsSla,
          i.lateByMinutes ?? null
        ])
      ).toEqual([
        ['eng-wichai', 'en_route', 0, 10, true, true, null],
        ['eng-pimchanok', 'available', 2.2, 15, false, true, null],
        ['eng-somchai', 'available', 2.2, 15, false, true, null],
        ['eng-sukanya', 'available', 4.8, 20, false, true, null],
        ['eng-anan', 'busy', 2.2, 45, false, false, 20],
        ['eng-piyanuch', 'busy', 2.2, 45, false, false, 20],
        ['eng-malee', 'en_route', 18.3, 77, false, false, 52],
        ['eng-thanakorn', 'onsite', 29.9, 100, false, false, 75]
      ])
    })

    it('แต่ละรายการมีฟิลด์ตามรูปแบบ Response และมี lateByMinutes เฉพาะคนที่ไปไม่ทัน', async () => {
      const { items } = await suggestions('ND-2042')

      expect(items.find((i) => i.engineerId === 'eng-wichai')).toStrictEqual({
        engineerId: 'eng-wichai',
        name: 'วิชัย สายทอง',
        initials: 'วส',
        team: 'network',
        status: 'en_route',
        distanceKm: 0,
        etaMinutes: 10,
        sameCustomer: true,
        fitsSla: true
      })
      expect(items.find((i) => i.engineerId === 'eng-thanakorn')).toStrictEqual({
        engineerId: 'eng-thanakorn',
        name: 'ธนกร รุ่งเรือง',
        initials: 'ธร',
        team: 'network',
        status: 'onsite',
        distanceKm: 29.9,
        etaMinutes: 100,
        sameCustomer: false,
        fitsSla: false,
        lateByMinutes: 75
      })
    })

    it('ไม่แสดงช่างที่ไม่ได้เข้างาน แม้หน้างานค้างของช่างเป็นของลูกค้าเดียวกัน', async () => {
      await db
        .update(engineers)
        .set({ currentSiteId: 'site-vejthara-opd' })
        .where(eq(engineers.id, 'eng-kittipong'))

      const ids = (await suggestions('ND-2042')).items.map((i) => i.engineerId)

      expect(ids).toHaveLength(8)
      expect(ids).not.toContain('eng-kittipong')
      expect(ids).not.toContain('eng-narong')
    })

    it('คืนรายการว่างเมื่อช่างทุกคนไม่ได้เข้างาน', async () => {
      await db.update(engineers).set({ status: 'off' })

      expect((await suggestions('ND-2042')).items).toEqual([])
    })
  })

  describe('AC-3: ช่างที่อยู่กับลูกค้ารายเดียวกัน', () => {
    it('คำนวณระยะจากหน้างานที่ช่างกำลังไป ไม่ใช่จากตำแหน่งล่าสุดของช่าง', async () => {
      // วิชัยกำลังไปอาคารผู้ป่วยนอก ส่วน ND-2038 อยู่อาคารอำนวยการ
      const { items } = await suggestions('ND-2038')

      expect(items.find((i) => i.engineerId === 'eng-wichai')).toMatchObject({
        distanceKm: 0.1,
        etaMinutes: 11,
        sameCustomer: true
      })
    })

    it.each([
      { reportedAgo: 10, remaining: 110 },
      { reportedAgo: 31, remaining: 89 }
    ])(
      'แนะนำช่างของลูกค้าเดียวกันก่อนเมื่อไปทัน (เหลือ $remaining นาที ETA 89 นาที)',
      async ({ reportedAgo, remaining }) => {
        await addTicket('ND-9001', { ...NAPALAI, reportedAgo })

        const body = await suggestions('ND-9001')

        expect(body.remainingMinutes).toBe(remaining)
        expect(body.items[0]).toMatchObject({
          engineerId: 'eng-thanakorn',
          etaMinutes: 89,
          sameCustomer: true,
          fitsSla: true
        })
        expect(body.items[1]!.etaMinutes).toBe(36)
      }
    )

    it('ไม่ยกช่างของลูกค้าเดียวกันขึ้นก่อนเมื่อไปไม่ทัน', async () => {
      await addTicket('ND-9001', { ...NAPALAI, reportedAgo: 60 })

      const { items } = await suggestions('ND-9001')

      expect(items.map((i) => i.engineerId)).toEqual([
        'eng-sukanya',
        'eng-pimchanok',
        'eng-somchai',
        'eng-anan',
        'eng-piyanuch',
        'eng-wichai',
        'eng-thanakorn',
        'eng-malee'
      ])
      expect(items[6]).toMatchObject({ sameCustomer: true, fitsSla: false, lateByMinutes: 29 })
    })
  })

  describe('AC-4: เวลาที่เหลือของขั้นถึงหน้างาน', () => {
    const sukanyaAt = async (minutes: number) => {
      at(minutes)
      const body = await suggestions('ND-2042')
      return {
        remaining: body.remainingMinutes,
        item: body.items.find((i) => i.engineerId === 'eng-sukanya')!
      }
    }

    it('ถือว่าทันเมื่อ ETA เท่ากับเวลาที่เหลือพอดี', async () => {
      const { remaining, item } = await sukanyaAt(5)

      expect(remaining).toBe(20)
      expect(item).toMatchObject({ etaMinutes: 20, fitsSla: true })
      expect(item).not.toHaveProperty('lateByMinutes')
    })

    it('บอกว่าช้า 1 นาทีเมื่อเวลาที่เหลือน้อยกว่า ETA 1 นาที', async () => {
      const { remaining, item } = await sukanyaAt(6)

      expect(remaining).toBe(19)
      expect(item).toMatchObject({ fitsSla: false, lateByMinutes: 1 })
    })

    it('บอกเวลาที่ช้ารวมส่วนที่เกิน SLA มาแล้วเมื่อเวลาที่เหลือติดลบ', async () => {
      const { remaining, item } = await sukanyaAt(35)

      expect(remaining).toBe(-10)
      expect(item).toMatchObject({ fitsSla: false, lateByMinutes: 30 })
    })

    it.each([
      {
        tier: 'Premium',
        fixture: { reportedAgo: 24 },
        remaining: 96
      },
      {
        tier: 'Standard',
        fixture: {
          customerId: 'cus-sriaksorn',
          contractId: 'ma-2569-021',
          siteId: 'site-sriaksorn-hq',
          reportedAgo: 24
        },
        // รับแจ้ง 13:36 ครบ 4 ชม. ทำการวันรุ่งขึ้น 08:36 เทียบ ETA ด้วยนาทีตามนาฬิกาจริง
        remaining: 1116
      },
      {
        tier: 'Basic',
        fixture: {
          customerId: 'cus-weerawat-law',
          contractId: 'ma-2569-027',
          siteId: 'site-weerawat-sathorn',
          reportedAgo: 100
        },
        remaining: 1340
      }
    ])('ใช้เป้าหมายถึงหน้างานของสัญญา $tier แม้ Ticket ยังไม่ตอบรับ', async ({ fixture, remaining }) => {
      await addTicket('ND-9001', { ...fixture, status: 'new', ackAfter: undefined })

      expect((await suggestions('ND-9001')).remainingMinutes).toBe(remaining)
      // การคำนวณใช้สำเนา Ticket ต้องไม่บันทึกการตอบรับลงฐานข้อมูล
      expect((await findTicket('ND-9001')).acknowledgedAt).toBeNull()
    })

    it.each([
      { label: 'P4 ที่ตอบรับแล้ว', fixture: { priority: 4, reportedAgo: 5000 } },
      {
        label: 'P4 ที่ยังไม่ตอบรับ',
        fixture: { priority: 4, status: 'new' as const, ackAfter: undefined }
      },
      { label: 'ที่มีเวลาถึงหน้างานแล้ว', fixture: { reportedAgo: 300, onsiteAfter: 60 } }
    ])('Ticket $label ไม่มีเวลาให้เทียบ ทุกคนจึงถือว่าทัน', async ({ fixture }) => {
      await addTicket('ND-9001', fixture)

      const body = await suggestions('ND-9001')

      expect(body.remainingMinutes).toBeNull()
      expect(body.items).toHaveLength(8)
      for (const item of body.items) {
        expect(item.fitsSla).toBe(true)
        expect(item).not.toHaveProperty('lateByMinutes')
      }
    })

    it('ยังคำนวณเวลาที่เหลือเมื่อสถานะเป็นรอลูกค้า (ข้อจำกัดที่ยอมรับ)', async () => {
      await addTicket('ND-9001', { status: 'waiting_customer', reportedAgo: 95 })

      expect((await suggestions('ND-9001')).remainingMinutes).toBe(25)
    })
  })

  describe('Error ของการแนะนำช่าง (AC-1 และ Error ที่เสนอเพิ่ม)', () => {
    it('ตอบ 400 VALIDATION_ERROR เมื่อเลข Ticket ผิดรูปแบบ', async () => {
      await expectError(await getSuggestions('abc'), 400, 'VALIDATION_ERROR')
    })

    it('ตอบ 404 NOT_FOUND พร้อมเลข Ticket เมื่อไม่พบ Ticket', async () => {
      const message = await expectError(await getSuggestions('ND-9999'), 404, 'NOT_FOUND')

      expect(message).toContain('ND-9999')
    })

    it('ตอบ 422 SITE_REQUIRED เมื่อ Ticket ยังไม่ระบุหน้างาน', async () => {
      await addTicket('ND-9001', { siteId: null })

      const message = await expectError(await getSuggestions('ND-9001'), 422, 'SITE_REQUIRED')

      expect(message).toContain('ND-9001')
    })

    it('ตอบ 422 TICKET_RESOLVED เมื่อ Ticket ปิดแล้ว', async () => {
      await addTicket('ND-9001', { status: 'resolved', resolvedAfter: 20 })

      const message = await expectError(await getSuggestions('ND-9001'), 422, 'TICKET_RESOLVED')

      expect(message).toContain('ND-9001')
    })
  })
})

describe('AC-5: POST /api/tickets/:code/dispatches', () => {
  it('ตอบ 201 พร้อมรายการส่งช่างสถานะ assigned และเวลาที่ส่ง', async () => {
    const res = await postDispatch('ND-2042', { engineerId: 'eng-wichai' })

    expect(res.status).toBe(201)
    expect(await res.json()).toStrictEqual({
      id: expect.any(Number),
      ticketCode: 'ND-2042',
      engineerId: 'eng-wichai',
      status: 'assigned',
      assignedAt: TEST_NOW.toISOString(),
      enRouteAt: null,
      onsiteAt: null,
      doneAt: null
    })
  })

  it('กำหนดช่างให้ Ticket และเปลี่ยนช่างว่างเป็น busy โดยไม่เปลี่ยนสถานะ Ticket', async () => {
    const before = await findEngineer('eng-sukanya')

    await dispatchEngineer('ND-2042', 'eng-sukanya')

    expect(await findTicket('ND-2042')).toMatchObject({
      engineerId: 'eng-sukanya',
      status: 'acknowledged',
      onsiteAt: null
    })
    expect(await findEngineer('eng-sukanya')).toEqual({ ...before, status: 'busy' })
  })

  it.each(['eng-piyanuch', 'eng-wichai', 'eng-thanakorn'])(
    'คงสถานะและตำแหน่งเดิมของช่างที่ไม่ว่าง (%s)',
    async (engineerId) => {
      const before = await findEngineer(engineerId)

      await dispatchEngineer('ND-2042', engineerId)

      expect(await findEngineer(engineerId)).toEqual(before)
    }
  )

  it('ให้ช่างคนเดียวรับงานของหลาย Ticket ได้', async () => {
    const first = await dispatchEngineer('ND-2042', 'eng-sukanya')
    const second = await dispatchEngineer('ND-2040', 'eng-sukanya')

    expect(second.id).not.toBe(first.id)
  })

  it('ตอบ 422 ONSITE_NOT_REQUIRED เมื่อ Ticket ไม่ได้ระบุว่าต้องไปหน้างาน', async () => {
    const res = await postDispatch('ND-2044', { engineerId: 'eng-sukanya' })

    const message = await expectError(res, 422, 'ONSITE_NOT_REQUIRED')
    expect(message).toContain('ND-2044')
  })

  it.each([
    { reached: 'assigned', steps: [] },
    { reached: 'en_route', steps: ['en_route'] },
    { reached: 'onsite', steps: ['en_route', 'onsite'] }
  ] satisfies { reached: string; steps: DispatchStatus[] }[])(
    'ตอบ 409 DISPATCH_ALREADY_ACTIVE เมื่อมีการส่งช่างเดิมสถานะ $reached',
    async ({ steps }) => {
      const first = await dispatchEngineer('ND-2042', 'eng-sukanya')
      if (steps.length) await moveTo(first.id, ...steps)

      const res = await postDispatch('ND-2042', { engineerId: 'eng-somchai' })

      const message = await expectError(res, 409, 'DISPATCH_ALREADY_ACTIVE')
      expect(message).toContain('ND-2042')
      expect((await findTicket('ND-2042')).engineerId).toBe('eng-sukanya')
      expect((await findEngineer('eng-somchai')).status).toBe('available')
    }
  )

  it('ส่งช่างใหม่ได้หลังการส่งช่างเดิมเสร็จแล้ว', async () => {
    const first = await dispatchEngineer('ND-2042', 'eng-sukanya')
    await moveTo(first.id, 'en_route', 'onsite', 'done')

    const second = await dispatchEngineer('ND-2042', 'eng-somchai')

    expect(second.id).not.toBe(first.id)
    expect(second.status).toBe('assigned')
  })

  it('รับเพียงคำขอเดียวเมื่อส่งช่างให้ Ticket เดียวกันพร้อมกัน', async () => {
    const responses = await Promise.all([
      postDispatch('ND-2042', { engineerId: 'eng-sukanya' }),
      postDispatch('ND-2042', { engineerId: 'eng-somchai' })
    ])

    expect(responses.map((r) => r.status).sort()).toEqual([201, 409])
    await expectError(
      responses.find((r) => r.status === 409)!,
      409,
      'DISPATCH_ALREADY_ACTIVE'
    )
    expect(await eventsOf('ND-2042')).toHaveLength(2)
  })

  it('ฐานข้อมูลกันการส่งช่างที่ยังไม่จบซ้ำใน Ticket เดียวกัน แต่ยอมเมื่อรายการเดิมจบแล้ว', async () => {
    const first = await dispatchEngineer('ND-2042', 'eng-sukanya')
    const { id: ticketId } = await findTicket('ND-2042')
    const insertDirectly = async () => {
      await db.run(
        sql`insert into dispatches (ticket_id, engineer_id, assigned_at)
            values (${ticketId}, 'eng-somchai', ${TEST_NOW.toISOString()})`
      )
    }

    await expect(insertDirectly()).rejects.toThrow()

    await moveTo(first.id, 'en_route', 'onsite', 'done')
    await expect(insertDirectly()).resolves.toBeUndefined()
  })

  it('ข้อมูลตั้งต้นของเครื่องพัฒนามีการส่งช่างของ ND-2019, ND-2034 และ ND-2038', async () => {
    db = createTestDb()
    await seedDev(db, TEST_NOW)
    app = createApp({ db, now: () => clock })

    for (const code of ['ND-2019', 'ND-2034', 'ND-2038']) {
      const res = await postDispatch(code, { engineerId: 'eng-sukanya' })
      await expectError(res, 409, 'DISPATCH_ALREADY_ACTIVE')
    }
    const rows = await db.all(
      sql`select t.code, d.engineer_id, d.status from dispatches d
          join tickets t on t.id = d.ticket_id order by t.code`
    )
    expect(rows).toEqual([
      ['ND-2019', 'eng-thanakorn', 'onsite'],
      ['ND-2034', 'eng-malee', 'en_route'],
      ['ND-2038', 'eng-wichai', 'en_route']
    ])
  })

  describe('ตรวจข้อมูลขาเข้าและ Error ที่เสนอเพิ่ม', () => {
    it.each([
      { label: 'ไม่ส่ง engineerId', body: {} },
      { label: 'engineerId เป็นข้อความว่าง', body: { engineerId: '' } },
      { label: 'engineerId ไม่ใช่ข้อความ', body: { engineerId: 5 } },
      { label: 'Body ไม่ใช่ object', body: null }
    ])('ตอบ 400 VALIDATION_ERROR เมื่อ$label', async ({ body }) => {
      await expectError(await postDispatch('ND-2042', body), 400, 'VALIDATION_ERROR')
    })

    it('บอกให้เลือกช่างเมื่อไม่ส่ง engineerId', async () => {
      const message = await expectError(await postDispatch('ND-2042', {}), 400, 'VALIDATION_ERROR')

      expect(message).toContain('engineerId')
      expect(message).toContain('ต้องเลือกช่าง')
    })

    it('ตอบ 400 VALIDATION_ERROR เมื่อเลข Ticket ผิดรูปแบบ', async () => {
      const res = await postDispatch('abc', { engineerId: 'eng-sukanya' })

      await expectError(res, 400, 'VALIDATION_ERROR')
    })

    it('ตอบ 400 INVALID_JSON เมื่อ Body อ่านไม่ได้', async () => {
      const res = await send('POST', '/api/tickets/ND-2042/dispatches', '{ไม่ใช่ JSON')

      await expectError(res, 400, 'INVALID_JSON')
    })

    it('ตอบ 404 NOT_FOUND พร้อมเลข Ticket เมื่อไม่พบ Ticket', async () => {
      const res = await postDispatch('ND-9999', { engineerId: 'eng-sukanya' })

      const message = await expectError(res, 404, 'NOT_FOUND')
      expect(message).toContain('ND-9999')
    })

    it.each([
      {
        code: 'TICKET_RESOLVED',
        fixture: { status: 'resolved' as const, resolvedAfter: 20 },
        engineerId: 'eng-sukanya'
      },
      { code: 'SITE_REQUIRED', fixture: { siteId: null }, engineerId: 'eng-sukanya' },
      { code: 'ENGINEER_NOT_FOUND', fixture: {}, engineerId: 'eng-unknown' },
      { code: 'ENGINEER_OFF', fixture: {}, engineerId: 'eng-kittipong' }
    ])('ตอบ 422 $code และไม่เปลี่ยนข้อมูลใด', async ({ code, fixture, engineerId }) => {
      await addTicket('ND-9001', fixture)
      const ticketBefore = await findTicket('ND-9001')
      const engineersBefore = await db.select().from(engineers)

      await expectError(await postDispatch('ND-9001', { engineerId }), 422, code)

      expect(await findTicket('ND-9001')).toEqual(ticketBefore)
      expect(await db.select().from(engineers)).toEqual(engineersBefore)
      expect(await eventsOf('ND-9001')).toHaveLength(1)
    })
  })

  describe('ลำดับการตรวจเมื่อผิดหลายข้อพร้อมกัน', () => {
    it('ตรวจรูปแบบข้อมูลก่อนค้นหา Ticket', async () => {
      await expectError(await postDispatch('ND-9999', {}), 400, 'VALIDATION_ERROR')
    })

    it('ตรวจว่าพบ Ticket ก่อนตรวจช่าง', async () => {
      const res = await postDispatch('ND-9999', { engineerId: 'eng-unknown' })

      await expectError(res, 404, 'NOT_FOUND')
    })

    it('ตรวจว่าต้องไปหน้างานก่อนตรวจว่า Ticket ปิดแล้ว', async () => {
      // ND-2001 ปิดแล้วและไม่ต้องไปหน้างาน
      const res = await postDispatch('ND-2001', { engineerId: 'eng-unknown' })

      await expectError(res, 422, 'ONSITE_NOT_REQUIRED')
    })

    it('ตรวจว่า Ticket ปิดแล้วก่อนตรวจหน้างาน', async () => {
      await addTicket('ND-9001', { status: 'resolved', resolvedAfter: 20, siteId: null })

      const res = await postDispatch('ND-9001', { engineerId: 'eng-unknown' })

      await expectError(res, 422, 'TICKET_RESOLVED')
    })

    it.each(['eng-unknown', 'eng-kittipong'])('ตรวจหน้างานก่อนตรวจช่าง (%s)', async (engineerId) => {
      await addTicket('ND-9001', { siteId: null })

      await expectError(await postDispatch('ND-9001', { engineerId }), 422, 'SITE_REQUIRED')
    })

    it.each([
      { engineerId: 'eng-unknown', code: 'ENGINEER_NOT_FOUND' },
      { engineerId: 'eng-kittipong', code: 'ENGINEER_OFF' }
    ])('ตรวจช่างก่อนตรวจการส่งช่างซ้ำ ($code)', async ({ engineerId, code }) => {
      await dispatchEngineer('ND-2042', 'eng-sukanya')

      await expectError(await postDispatch('ND-2042', { engineerId }), 422, code)
    })
  })
})

describe('AC-6: PATCH /api/dispatches/:id', () => {
  const PATH_TO: Record<DispatchStatus, DispatchStatus[]> = {
    assigned: [],
    en_route: ['en_route'],
    onsite: ['en_route', 'onsite'],
    done: ['en_route', 'onsite', 'done']
  }

  /** ส่งสุกัญญา (ว่าง) ไป ND-2042 แล้วเลื่อนไปถึงสถานะที่ต้องการ */
  const sukanyaDispatch = async (status: DispatchStatus = 'assigned') => {
    const dispatch = await dispatchEngineer('ND-2042', 'eng-sukanya')
    if (PATH_TO[status].length) await moveTo(dispatch.id, ...PATH_TO[status])
    return dispatch.id
  }

  it('เปลี่ยนครบทุกขั้นตามลำดับและบันทึกเวลาของแต่ละขั้น', async () => {
    const assignedAt = at(0)
    const { id } = await dispatchEngineer('ND-2042', 'eng-sukanya')
    const base = { id, ticketCode: 'ND-2042', engineerId: 'eng-sukanya', assignedAt }

    const enRouteAt = at(3)
    expect(await moveTo(id, 'en_route')).toStrictEqual({
      ...base,
      status: 'en_route',
      enRouteAt,
      onsiteAt: null,
      doneAt: null
    })
    const onsiteAt = at(20)
    expect(await moveTo(id, 'onsite')).toStrictEqual({
      ...base,
      status: 'onsite',
      enRouteAt,
      onsiteAt,
      doneAt: null
    })
    const doneAt = at(80)
    expect(await moveTo(id, 'done')).toStrictEqual({
      ...base,
      status: 'done',
      enRouteAt,
      onsiteAt,
      doneAt
    })
  })

  it('สร้างเหตุการณ์ของระบบทุกขั้นพร้อมเวลาเดียวกับการเปลี่ยนสถานะ', async () => {
    const assignedAt = at(0)
    const { id } = await dispatchEngineer('ND-2042', 'eng-sukanya')
    const enRouteAt = at(3)
    await moveTo(id, 'en_route')
    const onsiteAt = at(20)
    await moveTo(id, 'onsite')
    const doneAt = at(80)
    await moveTo(id, 'done')

    const added = (await eventsOf('ND-2042')).slice(1)

    // สเปกเขียน {ชื่อ} โดยไม่บอกว่ารวมนามสกุลหรือไม่ จึงยอมรับทั้งสองแบบ
    const name = 'สุกัญญา(?: กล้าหาญ)?'
    const expected = [
      { body: `^ส่ง${name}ไปหน้างานแล้ว$`, createdAt: assignedAt },
      { body: `^${name}กำลังเดินทางไปหน้างาน$`, createdAt: enRouteAt },
      { body: `^${name}ถึงหน้างานแล้ว$`, createdAt: onsiteAt },
      { body: `^${name}ทำงานที่หน้างานเสร็จแล้ว$`, createdAt: doneAt }
    ]
    expect(added).toHaveLength(expected.length)
    expected.forEach(({ body, createdAt }, index) => {
      expect(added[index]).toMatchObject({ kind: 'system', author: 'ระบบ', createdAt })
      expect(added[index]!.body).toMatch(new RegExp(body))
    })
  })

  it('เมื่อออกเดินทาง Ticket และช่างเป็น en_route โดยตำแหน่งช่างยังไม่เปลี่ยน', async () => {
    const before = await findEngineer('eng-sukanya')

    await sukanyaDispatch('en_route')

    expect(await findTicket('ND-2042')).toMatchObject({ status: 'en_route', onsiteAt: null })
    expect(await findEngineer('eng-sukanya')).toEqual({
      ...before,
      status: 'en_route',
      currentSiteId: 'site-vejthara-opd'
    })
  })

  it('เมื่อถึงหน้างาน บันทึก onsiteAt ของ Ticket และย้ายตำแหน่งช่างไปที่หน้างาน', async () => {
    const id = await sukanyaDispatch('en_route')
    const onsiteAt = at(20)

    await moveTo(id, 'onsite')

    expect(await findTicket('ND-2042')).toMatchObject({ status: 'in_progress', onsiteAt })
    expect(await findEngineer('eng-sukanya')).toMatchObject({
      status: 'onsite',
      currentSiteId: 'site-vejthara-opd',
      lat: 13.7645,
      lng: 100.5312
    })
  })

  it('ไม่เขียนทับ onsiteAt เดิมของ Ticket เมื่อช่างคนถัดไปถึงหน้างาน', async () => {
    const firstOnsiteAt = at(0)
    await sukanyaDispatch('done')
    const second = await dispatchEngineer('ND-2042', 'eng-somchai')
    const secondOnsiteAt = at(120)

    const result = await moveTo(second.id, 'en_route', 'onsite')

    expect(result.onsiteAt).toBe(secondOnsiteAt)
    expect((await findTicket('ND-2042')).onsiteAt).toBe(firstOnsiteAt)
  })

  it.each(['waiting_customer', 'resolved'] as const)(
    'ไม่เปลี่ยนสถานะ Ticket ที่เป็น %s แต่ยังบันทึก onsiteAt',
    async (status) => {
      const id = await sukanyaDispatch()
      await db.update(tickets).set({ status }).where(eq(tickets.code, 'ND-2042'))

      await moveTo(id, 'en_route')
      expect((await findTicket('ND-2042')).status).toBe(status)

      const onsiteAt = at(20)
      await moveTo(id, 'onsite')
      expect(await findTicket('ND-2042')).toMatchObject({ status, onsiteAt })
    }
  )

  describe('เมื่อทำงานที่หน้างานเสร็จ', () => {
    it('ไม่ปิด Ticket และช่างที่ไม่มีงานค้างกลับเป็นว่างโดยไม่มีหน้างานปัจจุบัน', async () => {
      await sukanyaDispatch('done')

      expect(await findTicket('ND-2042')).toMatchObject({
        status: 'in_progress',
        resolvedAt: null
      })
      expect(await findEngineer('eng-sukanya')).toMatchObject({
        status: 'available',
        currentSiteId: null
      })
    })

    it('ช่างเป็น busy เมื่อยังมีงานที่ได้รับมอบแต่ยังไม่ออกเดินทาง', async () => {
      const id = await sukanyaDispatch()
      await dispatchEngineer('ND-2040', 'eng-sukanya')

      await moveTo(id, 'en_route', 'onsite', 'done')

      expect((await findEngineer('eng-sukanya')).status).toBe('busy')
    })

    it('ช่างเป็น en_route ไปหน้างานของงานที่กำลังเดินทาง ก่อนงานที่เพิ่งได้รับมอบ', async () => {
      const id = await sukanyaDispatch()
      await dispatchEngineer('ND-2038', 'eng-sukanya')
      const travelling = await dispatchEngineer('ND-2040', 'eng-sukanya')
      await moveTo(travelling.id, 'en_route')

      await moveTo(id, 'en_route', 'onsite', 'done')

      expect(await findEngineer('eng-sukanya')).toMatchObject({
        status: 'en_route',
        currentSiteId: 'site-sriaksorn-chonburi'
      })
    })

    it('ช่างเป็น onsite ตามงานที่อยู่หน้างาน ก่อนงานที่กำลังเดินทาง', async () => {
      const id = await sukanyaDispatch()
      const onsite = await dispatchEngineer('ND-2038', 'eng-sukanya')
      const travelling = await dispatchEngineer('ND-2040', 'eng-sukanya')
      await moveTo(onsite.id, 'en_route', 'onsite')
      await moveTo(travelling.id, 'en_route')

      await moveTo(id, 'en_route', 'onsite', 'done')

      expect(await findEngineer('eng-sukanya')).toMatchObject({
        status: 'onsite',
        currentSiteId: 'site-vejthara-admin'
      })
    })
  })

  it.each([
    { from: 'assigned', to: 'assigned' },
    { from: 'assigned', to: 'onsite' },
    { from: 'assigned', to: 'done' },
    { from: 'en_route', to: 'assigned' },
    { from: 'en_route', to: 'en_route' },
    { from: 'en_route', to: 'done' },
    { from: 'onsite', to: 'assigned' },
    { from: 'onsite', to: 'en_route' },
    { from: 'onsite', to: 'onsite' },
    { from: 'done', to: 'assigned' },
    { from: 'done', to: 'en_route' },
    { from: 'done', to: 'onsite' },
    { from: 'done', to: 'done' }
  ] satisfies { from: DispatchStatus; to: DispatchStatus }[])(
    'ตอบ 409 INVALID_TRANSITION และไม่เปลี่ยนข้อมูล เมื่อเปลี่ยนจาก $from เป็น $to',
    async ({ from, to }) => {
      const id = await sukanyaDispatch(from)
      const ticketBefore = await findTicket('ND-2042')
      const engineerBefore = await findEngineer('eng-sukanya')
      const eventsBefore = await eventsOf('ND-2042')
      at(90)

      await expectError(await patchDispatch(id, { status: to }), 409, 'INVALID_TRANSITION')

      expect(await findTicket('ND-2042')).toEqual(ticketBefore)
      expect(await findEngineer('eng-sukanya')).toEqual(engineerBefore)
      expect(await eventsOf('ND-2042')).toEqual(eventsBefore)
    }
  )

  it('บอกสถานะปัจจุบันและขั้นที่ต้องทำก่อนเมื่อข้ามขั้น', async () => {
    const id = await sukanyaDispatch()

    const message = await expectError(
      await patchDispatch(id, { status: 'onsite' }),
      409,
      'INVALID_TRANSITION'
    )

    expect(message).toContain('assigned')
    expect(message).toContain('onsite')
    expect(message).toContain('en_route')
  })

  it('สร้างเหตุการณ์เพียงครั้งเดียวเมื่อเปลี่ยนสถานะเดียวกันพร้อมกัน', async () => {
    const id = await sukanyaDispatch()

    const responses = await Promise.all([
      patchDispatch(id, { status: 'en_route' }),
      patchDispatch(id, { status: 'en_route' })
    ])

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409])
    // รับแจ้งเหตุ + ส่งช่าง + กำลังเดินทาง
    expect(await eventsOf('ND-2042')).toHaveLength(3)
  })

  it.each([
    { label: 'status ที่ไม่รู้จัก', body: { status: 'cancelled' } },
    { label: 'ไม่ส่ง status', body: {} },
    { label: 'status ไม่ใช่ข้อความ', body: { status: 1 } }
  ])('ตอบ 400 VALIDATION_ERROR เมื่อ$label', async ({ body }) => {
    const id = await sukanyaDispatch()

    await expectError(await patchDispatch(id, body), 400, 'VALIDATION_ERROR')
  })

  it.each(['abc', '0', '-1', '1.5'])(
    'ตอบ 400 VALIDATION_ERROR เมื่อ id เป็น %s ซึ่งไม่ใช่จำนวนเต็มบวก',
    async (id) => {
      const res = await patchDispatch(id, { status: 'en_route' })

      await expectError(res, 400, 'VALIDATION_ERROR')
    }
  )

  it('ตอบ 400 INVALID_JSON เมื่อ Body อ่านไม่ได้', async () => {
    const id = await sukanyaDispatch()

    const res = await send('PATCH', `/api/dispatches/${id}`, '{ไม่ใช่ JSON')

    await expectError(res, 400, 'INVALID_JSON')
  })

  it('ตอบ 404 NOT_FOUND เมื่อไม่พบรายการส่งช่าง', async () => {
    const res = await patchDispatch(999_999, { status: 'en_route' })

    await expectError(res, 404, 'NOT_FOUND')
  })
})
