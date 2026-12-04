import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../app'
import type { Db } from '../../db/client'
import { seedReference, seedTickets } from '../../db/seed'
import { tickets } from '../../db/schema'
import { createTestDb, seedBasic, TEST_NOW } from '../../db/test-utils'
import { nextTicketCode } from './ticket-code'
import { createTicket } from './ticket-service'

const VALID = {
  customerId: 'cus-vejthara',
  contractId: 'ma-2569-014',
  title: 'เครื่องพิมพ์ห้องจ่ายยาไม่พิมพ์',
  priority: 3,
  channel: 'phone' as const,
  requiresOnsite: false
}

const postRaw = (app: ReturnType<typeof createApp>, body: string) =>
  app.request('/api/tickets', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body
  })

const post = (app: ReturnType<typeof createApp>, body: unknown) =>
  postRaw(app, JSON.stringify(body))

const countTickets = async (db: Db) => (await db.select().from(tickets)).length

/** ฐานข้อมูลที่มีเฉพาะ Ticket ตามเลขที่ระบุ */
const dbWithCodes = async (codes: string[]) => {
  const db = createTestDb()
  await seedReference(db)
  await seedTickets(
    db,
    codes.map((code) => ({
      code,
      customerId: 'cus-vejthara',
      contractId: 'ma-2569-014',
      title: `Ticket เก่า ${code}`,
      priority: 3,
      reportedAgo: 60
    })),
    TEST_NOW
  )
  return db
}

let db: Db
let app: ReturnType<typeof createApp>

beforeEach(async () => {
  db = createTestDb()
  await seedBasic(db)
  app = createApp({ db, now: () => TEST_NOW })
})

describe('AC-1 และ AC-3: POST /api/tickets', () => {
  it('ตอบ 201 พร้อมเลขถัดไป สถานะ new เวลารับแจ้ง และช่องทางแจ้ง', async () => {
    const res = await post(app, VALID)

    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.code).toBe('ND-2045')
    expect(body.status).toBe('new')
    expect(body.reportedAt).toBe(TEST_NOW.toISOString())
    expect(body.channel).toBe('phone')
    expect(body.contract.tier).toBe('premium')

    const detail = await (await app.request('/api/tickets/ND-2045')).json()
    expect(detail.channel).toBe('phone')
    expect(detail.events.map((e: { body: string }) => e.body)).toEqual(['รับแจ้งเหตุ ND-2045'])
  })

  it.each(['phone', 'email', 'line', 'portal'])('รับช่องทางแจ้ง %s', async (channel) => {
    const res = await post(app, { ...VALID, channel })

    expect(res.status).toBe(201)
    expect((await res.json()).channel).toBe(channel)
  })

  it.each([1, 4])('รับระดับความสำคัญ P%i', async (priority) => {
    const res = await post(app, { ...VALID, priority })

    expect(res.status).toBe(201)
    expect((await res.json()).priority).toBe(priority)
  })

  it('รับเรื่องยาว 200 ตัวอักษร', async () => {
    const res = await post(app, { ...VALID, title: 'ก'.repeat(200) })

    expect(res.status).toBe(201)
  })

  it.each<[string, Record<string, unknown>, string]>([
    ['ไม่ส่งลูกค้า', { customerId: undefined }, 'ต้องเลือกลูกค้า'],
    ['ลูกค้าผิดชนิด', { customerId: 5 }, 'ต้องเลือกลูกค้า'],
    ['ลูกค้าเป็นค่าว่าง', { customerId: '' }, 'ต้องเลือกลูกค้า'],
    ['ไม่ส่งสัญญา', { contractId: undefined }, 'ต้องเลือกสัญญา'],
    ['สัญญาผิดชนิด', { contractId: null }, 'ต้องเลือกสัญญา'],
    ['ไม่ส่งเรื่อง', { title: undefined }, 'ต้องระบุเรื่อง'],
    ['เรื่องผิดชนิด', { title: 123 }, 'ต้องระบุเรื่อง'],
    ['เรื่องมีแต่ช่องว่าง', { title: '   ' }, 'ต้องระบุเรื่อง'],
    ['เรื่องยาว 201 ตัว', { title: 'ก'.repeat(201) }, 'เรื่องยาวเกิน 200 ตัวอักษร'],
    ['ไม่ส่งระดับ', { priority: undefined }, 'ต้องเลือกระดับความสำคัญ'],
    ['ระดับผิดชนิด', { priority: '2' }, 'ต้องเลือกระดับความสำคัญ'],
    ['ระดับ 0', { priority: 0 }, 'ต้องเลือกระดับความสำคัญ'],
    ['ระดับ 5', { priority: 5 }, 'ต้องเลือกระดับความสำคัญ'],
    ['ระดับ 1.5', { priority: 1.5 }, 'ต้องเลือกระดับความสำคัญ'],
    ['ไม่ส่งช่องทาง', { channel: undefined }, 'ต้องเลือกช่องทางแจ้ง'],
    ['ช่องทางนอกรายการ', { channel: 'fax' }, 'ต้องเลือกช่องทางแจ้ง'],
    ['ต้องไปหน้างานผิดชนิด', { requiresOnsite: 'yes' }, 'ระบุว่าต้องไปหน้างานหรือไม่'],
    ['หน้างานผิดชนิด', { siteId: 7 }, 'เลือกหน้างาน'],
    ['รายละเอียดผิดชนิด', { description: 7 }, 'รายละเอียดต้องเป็นข้อความ']
  ])('ตอบ 400 ภาษาไทยเมื่อ%s', async (_name, override, message) => {
    const before = await countTickets(db)
    const res = await post(app, { ...VALID, ...override })

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error.code).toBe('VALIDATION_ERROR')
    expect(body.error.message).toContain(message)
    expect(body.error.message).not.toMatch(/Invalid|expected|Too (big|small)/)
    expect(await countTickets(db)).toBe(before)
  })

  it.each(['null', '[]', '"ข้อความ"'])('ตอบ 400 ภาษาไทยเมื่อส่ง %s', async (raw) => {
    const res = await postRaw(app, raw)

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error.code).toBe('VALIDATION_ERROR')
    expect(body.error.message).not.toMatch(/Invalid|expected/)
  })

  it('ตอบ 400 INVALID_JSON เมื่อ JSON เสีย', async () => {
    const res = await postRaw(app, '{"title":')

    expect(res.status).toBe(400)
    expect((await res.json()).error).toEqual({
      code: 'INVALID_JSON',
      message: 'อ่านข้อมูลไม่ได้ ตรวจว่าส่ง JSON ที่ถูกต้อง'
    })
  })
})

describe('AC-2: ตรวจสัญญาก่อนรับแจ้งเหตุ', () => {
  const expectRejected = async (override: Record<string, unknown>, code: string) => {
    const before = await countTickets(db)
    const res = await post(app, { ...VALID, ...override })

    expect(res.status).toBe(422)
    const body = await res.json()
    expect(body.error.code).toBe(code)
    expect(await countTickets(db)).toBe(before)
    return body.error.message as string
  }

  it('ปฏิเสธสัญญาหมดอายุด้วยข้อความตาม design.md', async () => {
    const message = await expectRejected(
      { customerId: 'cus-pruksa-foods', contractId: 'ma-2568-031' },
      'CONTRACT_EXPIRED'
    )

    expect(message).toBe(
      'บันทึกไม่ได้ สัญญา MA-2568-031 สิ้นสุดแล้วเมื่อ 30 ก.ย. 2569 เลือกสัญญาที่ยังใช้งานอยู่ หรือแจ้งผู้ดูแลลูกค้า'
    )
  })

  it('ปฏิเสธสัญญาของลูกค้ารายอื่น', async () => {
    const message = await expectRejected(
      { contractId: 'ma-2569-003' },
      'CONTRACT_CUSTOMER_MISMATCH'
    )

    expect(message).toContain('MA-2569-003')
  })

  it('ปฏิเสธสัญญาที่ไม่มีในระบบ', async () => {
    await expectRejected({ contractId: 'ma-0000-000' }, 'CONTRACT_NOT_FOUND')
  })

  it('ปฏิเสธหน้างานของลูกค้ารายอื่น', async () => {
    await expectRejected({ siteId: 'site-napalai-bangna' }, 'SITE_CUSTOMER_MISMATCH')
  })

  it('ปฏิเสธหน้างานที่ไม่มีในระบบ', async () => {
    await expectRejected({ siteId: 'site-unknown' }, 'SITE_CUSTOMER_MISMATCH')
  })

  it('รับหน้างานของลูกค้ารายเดียวกัน', async () => {
    const res = await post(app, { ...VALID, siteId: 'site-vejthara-opd' })

    expect(res.status).toBe(201)
  })

  // ขอบวันที่นับตามเวลาประเทศไทย (UTC+7)
  it.each<[string, string, string, string, number]>([
    ['วันสิ้นสุด 23:59', 'cus-napalai-logis', 'ma-2569-003', '2026-12-31T16:59:00.000Z', 201],
    ['หลังสิ้นสุด 00:00', 'cus-napalai-logis', 'ma-2569-003', '2026-12-31T17:00:00.000Z', 422],
    ['ก่อนเริ่ม 23:59', 'cus-chaopraya-school', 'ma-2569-030', '2026-07-31T16:59:00.000Z', 422],
    ['วันเริ่ม 00:00', 'cus-chaopraya-school', 'ma-2569-030', '2026-07-31T17:00:00.000Z', 201]
  ])('ขอบวันที่: %s', async (_name, customerId, contractId, at, status) => {
    const atApp = createApp({ db, now: () => new Date(at) })
    const res = await post(atApp, { ...VALID, customerId, contractId })

    expect(res.status).toBe(status)
  })

  it('บอกวันเริ่มเมื่อสัญญายังไม่ถึงกำหนด', async () => {
    const early = createApp({ db, now: () => new Date('2026-07-01T05:00:00.000Z') })
    const res = await post(early, {
      ...VALID,
      customerId: 'cus-chaopraya-school',
      contractId: 'ma-2569-030'
    })

    expect(res.status).toBe(422)
    const body = await res.json()
    expect(body.error.code).toBe('CONTRACT_NOT_STARTED')
    expect(body.error.message).toContain('1 ส.ค. 2569')
  })
})

describe('การออกเลข Ticket (docs/issues/001)', () => {
  const codesUpTo = (max: number) => Array.from({ length: max }, (_, i) => `ND-${i + 1}`)

  it('มี ND-1 ถึง ND-1000 แล้วรับแจ้งเหตุได้เลข ND-1001', async () => {
    const legacyDb = await dbWithCodes(codesUpTo(1000))

    const ticket = await createTicket(legacyDb, VALID, TEST_NOW)

    expect(ticket.code).toBe('ND-1001')
  })

  it.each([
    [['ND-9', 'ND-10'], 'ND-11'],
    [['ND-9999', 'ND-10000'], 'ND-10001'],
    [['ND-9999'], 'ND-10000']
  ])('มี %j ได้เลขถัดไป %s', async (codes, expected) => {
    expect(await nextTicketCode(await dbWithCodes(codes))).toBe(expected)
  })

  it('สร้างพร้อมกัน 2 คำขอได้คนละเลข', async () => {
    const created = await Promise.all([
      createTicket(db, VALID, TEST_NOW),
      createTicket(db, VALID, TEST_NOW)
    ])

    expect(created.map((t) => t.code).sort()).toEqual(['ND-2045', 'ND-2046'])
  })
})
