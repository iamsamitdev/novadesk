import { describe, expect, it } from 'vitest'
import type { ContractTier } from '../../db/schema'
import { calcSla, formatDuration, type SlaTicket } from './sla-engine'

const holidays = new Set(['2026-12-07'])
const thai = (value: string) => new Date(`${value}:00+07:00`)
const iso = (value: string) => thai(value).toISOString()

const ticket = (over: Partial<SlaTicket> = {}): SlaTicket => ({
  status: 'new',
  priority: 2,
  requiresOnsite: true,
  pausedReason: null,
  reportedAt: iso('2026-12-03T09:00'),
  acknowledgedAt: null,
  onsiteAt: null,
  ...over
})

const sla = (tier: ContractTier, now: string, over: Partial<SlaTicket> = {}, pauses = [] as []) =>
  calcSla(ticket(over), tier, thai(now), { holidays, pauses })

describe('เป้าหมายของแต่ละสัญญา', () => {
  it.each([
    ['premium', 'SLA 15 นาที', 'SLA 2 ชม.', 'SLA 6 ชม.'],
    ['standard', 'SLA 30 นาที', 'SLA 4 ชม. ทำการ', 'SLA 1 วันทำการ'],
    ['basic', 'SLA 2 ชม. ทำการ', 'SLA 1 วันทำการ', 'SLA 3 วันทำการ']
  ] as const)('%s', (tier, ack, onsite, resolve) => {
    expect(sla(tier, '2026-12-03T09:00').targets).toEqual({ ack, onsite, resolve })
  })

  it('P4 ทุกสัญญาแก้ไขเสร็จใน 3 วันทำการ และไม่มีขั้นถึงหน้างาน', () => {
    const result = sla('premium', '2026-12-03T09:00', {
      priority: 4,
      acknowledgedAt: iso('2026-12-03T09:05')
    })

    expect(result.stage).toBe('resolve')
    expect(result.target).toBe('SLA 3 วันทำการ')
    expect(result.dueAt.onsite).toBeNull()
  })
})

describe('นับเวลาตามสัญญา', () => {
  it('Premium นับตลอด 24 ชม. รวมวันหยุด', () => {
    const result = sla('premium', '2026-12-05T10:10', { reportedAt: iso('2026-12-05T10:00') })

    expect(result.label).toBe('ตอบรับ เหลือ 5 นาที')
    expect(result.dueAt.ack).toBe(iso('2026-12-05T10:15'))
  })

  it.each(['standard', 'basic'] as const)('%s ไม่นับนอกเวลาทำการ', (tier) => {
    const result = sla(tier, '2026-12-06T12:00', { reportedAt: iso('2026-12-04T18:00') })

    expect(result.state).toBe('ok')
    expect(result.dueAt.ack).toBe(
      tier === 'standard' ? iso('2026-12-08T09:00') : iso('2026-12-08T10:30')
    )
  })

  it('บอกเวลาที่เหลือเป็นเวลาทำการ', () => {
    const result = sla('standard', '2026-12-03T11:00', {
      acknowledgedAt: iso('2026-12-03T09:05')
    })

    expect(result.label).toBe('ถึงหน้างาน เหลือ 2 ชม. ทำการ')
  })
})

describe('สถานะ SLA', () => {
  // Premium ถึงหน้างาน 120 นาที: ใกล้เกินเมื่อเหลือไม่เกิน 30 นาที
  it.each([
    ['2026-12-03T10:29', 'ok'],
    ['2026-12-03T10:30', 'risk'],
    ['2026-12-03T11:00', 'breach']
  ])('เวลา %s เป็น %s', (now, state) => {
    expect(sla('premium', now, { acknowledgedAt: iso('2026-12-03T09:05') }).state).toBe(state)
  })

  it('ปิดแล้วไม่มีขั้นถัดไป', () => {
    expect(sla('basic', '2026-12-09T10:00', { status: 'resolved' }).stage).toBeNull()
  })
})

describe('หยุดนับช่วงรอลูกค้า', () => {
  const pause = (startedAt: string, endedAt: string | null) => ({
    startedAt: iso(startedAt),
    endedAt: endedAt === null ? null : iso(endedAt),
    reason: 'รออนุมัติ Downtime'
  })
  const acknowledged = { acknowledgedAt: iso('2026-12-03T09:05') }

  it.each([
    ['premium', iso('2026-12-03T12:00')],
    ['standard', iso('2026-12-03T14:00')],
    ['basic', iso('2026-12-04T10:00')]
  ] as const)('%s เลื่อนเวลาครบกำหนดออกไปเท่าช่วงที่หยุด', (tier, due) => {
    const result = calcSla(ticket(acknowledged), tier, thai('2026-12-03T10:30'), {
      holidays,
      pauses: [pause('2026-12-03T09:30', '2026-12-03T10:30')]
    })

    expect(result.dueAt.onsite).toBe(due)
  })

  it('ระหว่างหยุด เวลาที่เหลือคงที่และบอกเหตุผล', () => {
    const at = (now: string) =>
      calcSla(ticket({ ...acknowledged, status: 'waiting_customer' }), 'premium', thai(now), {
        holidays,
        pauses: [pause('2026-12-03T09:30', null)]
      })

    expect(at('2026-12-03T10:00')).toMatchObject({
      state: 'paused',
      label: 'หยุดนับ',
      target: 'รออนุมัติ Downtime',
      remainingMinutes: 90
    })
    expect(at('2026-12-04T10:00').remainingMinutes).toBe(90)
  })

  it('ช่วงหยุดหลังครบกำหนดไม่เลื่อนขั้นที่ครบไปแล้ว', () => {
    const result = calcSla(ticket(acknowledged), 'premium', thai('2026-12-03T14:00'), {
      holidays,
      pauses: [pause('2026-12-03T12:00', '2026-12-03T13:00')]
    })

    expect(result.dueAt.ack).toBe(iso('2026-12-03T09:15'))
    expect(result.dueAt.onsite).toBe(iso('2026-12-03T11:00'))
    expect(result.dueAt.resolve).toBe(iso('2026-12-03T16:00'))
  })
})

describe('ข้อความเวลา ไม่เกิน 2 หน่วย', () => {
  it.each([
    [6, false, '6 นาที'],
    [75, false, '1 ชม. 15 นาที'],
    [-25, false, '25 นาที'],
    [1500, false, '1 วัน 1 ชม.'],
    [30, true, '30 นาที'],
    [75, true, '1 ชม. 15 นาที ทำการ'],
    [540, true, '1 วันทำการ'],
    [1080, true, '2 วันทำการ'],
    [660, true, '1 วันทำการ 2 ชม.']
  ])('%i นาที (ทำการ: %s)', (minutes, business, text) => {
    expect(formatDuration(minutes, business)).toBe(text)
  })
})
