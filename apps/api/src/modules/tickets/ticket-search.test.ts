import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../../app'
import type { Db } from '../../db/client'
import { seedReference, seedTickets } from '../../db/seed'
import { createTestDb, seedBasic, TEST_NOW } from '../../db/test-utils'

type Item = {
  code: string
  sla: { state: string; remainingMinutes: number; label: string; target: string }
}

const OPEN_BY_SLA = ['ND-2038', 'ND-2040', 'ND-2042', 'ND-2044', 'ND-2027']

let db: Db
let app: ReturnType<typeof createApp>

beforeEach(async () => {
  db = createTestDb()
  await seedBasic(db)
  app = createApp({ db, now: () => TEST_NOW })
})

const search = async (params: Record<string, string> = {}) => {
  const res = await app.request(`/api/tickets?${new URLSearchParams(params)}`)
  expect(res.status).toBe(200)
  const body = (await res.json()) as { items: Item[]; total: number }
  expect(body.total).toBe(body.items.length)
  return body.items.map((t) => t.code)
}

describe('AC-4: ค้นหา', () => {
  it.each([
    ['เลข Ticket', '2042', ['ND-2042']],
    ['เรื่อง', 'RAID', ['ND-2038']],
    ['ชื่อลูกค้า', 'เวชธารา', ['ND-2038', 'ND-2042']],
    ['เลขสัญญา', 'MA-2569-021', ['ND-2040']]
  ])('ค้นด้วย%s', async (_name, q, expected) => {
    expect(await search({ q })).toEqual(expected)
  })

  it('ไม่สนตัวพิมพ์เล็กใหญ่', async () => {
    expect(await search({ q: 'raid' })).toEqual(['ND-2038'])
    expect(await search({ q: 'nd-2042' })).toEqual(['ND-2042'])
    expect(await search({ q: 'ma-2569-021' })).toEqual(['ND-2040'])
  })

  it('ตัดช่องว่างหัวท้าย', async () => {
    expect(await search({ q: '  RAID  ' })).toEqual(['ND-2038'])
  })

  it.each(['%', '_'])('ถือ %s เป็นตัวอักษรธรรมดา', async (q) => {
    expect(await search({ q })).toEqual([])
  })

  it('พบ % และ _ ที่อยู่ในเรื่องจริง', async () => {
    await seedTickets(
      db,
      [
        {
          code: 'ND-2050',
          customerId: 'cus-vejthara',
          contractId: 'ma-2569-014',
          title: 'ดิสก์ srv_01 เหลือ 5%',
          priority: 3,
          reportedAgo: 1
        }
      ],
      TEST_NOW
    )

    expect(await search({ q: '%' })).toEqual(['ND-2050'])
    expect(await search({ q: '_' })).toEqual(['ND-2050'])
  })

  it('คืนรายการว่างเมื่อไม่พบ', async () => {
    expect(await search({ q: 'ไม่มีเรื่องนี้' })).toEqual([])
  })

  it('ถือค่าว่างว่าไม่ได้ส่ง', async () => {
    expect(await search({ q: '  ', status: '', tier: '', customerId: '' })).toEqual(OPEN_BY_SLA)
  })
})

describe('AC-4: ตัวกรอง', () => {
  it('กรองตามสถานะ', async () => {
    expect(await search({ status: 'new' })).toEqual(['ND-2040'])
  })

  it('กรองตามระดับสัญญา', async () => {
    expect(await search({ tier: 'standard' })).toEqual(['ND-2040', 'ND-2027'])
  })

  it('กรองตามลูกค้า', async () => {
    expect(await search({ customerId: 'cus-vejthara' })).toEqual(['ND-2038', 'ND-2042'])
  })

  it('ใช้คำค้นและตัวกรองพร้อมกัน', async () => {
    const params = {
      q: 'Wi-Fi',
      status: 'acknowledged',
      tier: 'premium',
      customerId: 'cus-vejthara'
    }

    expect(await search(params)).toEqual(['ND-2042'])
    expect(await search({ ...params, tier: 'basic' })).toEqual([])
  })

  it('ไม่ส่ง status แล้วไม่แสดงใบที่ปิด', async () => {
    expect(await search({ q: 'ND-2001' })).toEqual([])
  })

  it('status=resolved แสดงเฉพาะใบที่ปิด เรียงเลขใหม่ไปเก่า', async () => {
    await seedTickets(
      db,
      [
        {
          code: 'ND-10000',
          customerId: 'cus-vejthara',
          contractId: 'ma-2569-014',
          title: 'ปิดแล้ว',
          priority: 3,
          status: 'resolved',
          reportedAgo: 500,
          resolvedAfter: 10
        }
      ],
      TEST_NOW
    )

    expect(await search({ status: 'resolved' })).toEqual(['ND-10000', 'ND-2001'])
  })

  it.each([
    ['status', 'closed', 'สถานะ'],
    ['tier', 'gold', 'ระดับสัญญา']
  ])('ตอบ 400 เมื่อ %s ผิด', async (key, value, message) => {
    const res = await app.request(`/api/tickets?${key}=${value}`)

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error.code).toBe('VALIDATION_ERROR')
    expect(body.error.message).toContain(message)
    expect(body.error.message).not.toMatch(/Invalid|expected/)
  })
})

describe('AC-4: ลำดับในคิวงาน', () => {
  it('เกินเวลาอยู่บนสุด เวลาน้อยไปมาก หยุดนับอยู่ท้าย', async () => {
    expect(await search()).toEqual(OPEN_BY_SLA)
  })

  it('เวลาเท่ากันเรียงตามเลข (เทียบเป็นตัวเลข)', async () => {
    const tie = {
      customerId: 'cus-vejthara',
      contractId: 'ma-2569-014',
      title: 'เวลาเท่ากัน',
      priority: 2,
      reportedAgo: 1
    }
    await seedTickets(
      db,
      [
        { ...tie, code: 'ND-10000' },
        { ...tie, code: 'ND-9999' }
      ],
      TEST_NOW
    )

    expect(await search({ q: 'เวลาเท่ากัน' })).toEqual(['ND-9999', 'ND-10000'])
  })
})

describe('ลำดับคิวเมื่อปนสัญญาที่นับเวลาต่างกัน', () => {
  it('เรียงตามเวลาครบกำหนดจริง ไม่ใช่จำนวนนาทีทำการที่เหลือ', async () => {
    // พฤหัส 17:20 น.: Standard เหลือ 20 นาทีทำการ (ครบพรุ่งนี้ 08:40) Premium เหลือ 25 นาทีจริง
    const now = new Date('2026-12-03T10:20:00.000Z')
    const mixedDb = createTestDb()
    await seedReference(mixedDb)
    await seedTickets(
      mixedDb,
      [
        {
          code: 'ND-1',
          customerId: 'cus-sriaksorn',
          contractId: 'ma-2569-021',
          title: 'Standard',
          priority: 2,
          reportedAgo: 10
        },
        {
          code: 'ND-2',
          customerId: 'cus-vejthara',
          contractId: 'ma-2569-014',
          title: 'Premium',
          priority: 2,
          requiresOnsite: true,
          reportedAgo: 95,
          ackAfter: 5
        }
      ],
      now
    )
    const mixedApp = createApp({ db: mixedDb, now: () => now })

    const body = (await (await mixedApp.request('/api/tickets')).json()) as { items: Item[] }

    expect(body.items.map((item) => [item.code, item.sla.remainingMinutes])).toEqual([
      ['ND-2', 25],
      ['ND-1', 20]
    ])
  })
})

// AC-6: SLA ที่หน้าจอแสดง คำนวณด้วย modules/sla
describe('AC-6: SLA ที่ส่งให้หน้าจอ', () => {
  const slaOf = async (ticket: {
    contractId: 'ma-2569-014' | 'ma-2569-021' | 'ma-2569-027'
    priority: number
    reportedAgo: number
    ackAfter?: number
    requiresOnsite?: boolean
    status?: 'new' | 'acknowledged' | 'waiting_customer'
  }) => {
    const customerId = {
      'ma-2569-014': 'cus-vejthara',
      'ma-2569-021': 'cus-sriaksorn',
      'ma-2569-027': 'cus-weerawat-law'
    }[ticket.contractId]
    const slaDb = createTestDb()
    await seedReference(slaDb)
    await seedTickets(slaDb, [{ ...ticket, customerId, code: 'ND-1', title: 'SLA' }], TEST_NOW)
    const slaApp = createApp({ db: slaDb, now: () => TEST_NOW })
    const body = (await (await slaApp.request('/api/tickets')).json()) as { items: Item[] }
    return body.items[0]!.sla
  }

  // เป้าหมายตอบรับ: Premium 15, Standard 30, Basic 120 นาที (ทุกกรณีอยู่ในเวลาทำการ)
  it.each<['ma-2569-014' | 'ma-2569-021' | 'ma-2569-027', number, string, number]>([
    ['ma-2569-014', 11, 'ok', 4],
    ['ma-2569-014', 12, 'risk', 3],
    ['ma-2569-014', 15, 'breach', 0],
    ['ma-2569-021', 22, 'ok', 8],
    ['ma-2569-021', 23, 'risk', 7],
    ['ma-2569-021', 31, 'breach', -1],
    ['ma-2569-027', 89, 'ok', 31],
    ['ma-2569-027', 90, 'risk', 30],
    ['ma-2569-027', 121, 'breach', -1]
  ])('ตอบรับ %s ผ่านไป %i นาที เป็น %s', async (contractId, reportedAgo, state, remaining) => {
    const sla = await slaOf({ contractId, priority: 2, reportedAgo })

    expect(sla.state).toBe(state)
    expect(sla.remainingMinutes).toBe(remaining)
  })

  it('P4 แก้ไขเสร็จภายใน 3 วัน', async () => {
    const sla = await slaOf({
      contractId: 'ma-2569-027',
      priority: 4,
      requiresOnsite: true,
      status: 'acknowledged',
      reportedAgo: 1440,
      ackAfter: 10
    })

    expect(sla.target).toBe('SLA 3 วันทำการ')
    expect(sla.label).toBe('แก้ไขเสร็จ เหลือ 2 วันทำการ')
    expect(sla.state).toBe('ok')
  })

  it('รอลูกค้าเป็น paused', async () => {
    const sla = await slaOf({
      contractId: 'ma-2569-027',
      priority: 3,
      status: 'waiting_customer',
      reportedAgo: 100,
      ackAfter: 10
    })

    expect(sla.state).toBe('paused')
    expect(sla.label).toBe('หยุดนับ')
  })
})
