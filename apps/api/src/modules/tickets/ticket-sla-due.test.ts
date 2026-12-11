import { describe, expect, it } from 'vitest'
import { buildHolidays } from '../../db/seed'
import { slaDueAt } from './ticket-sla-due'

// 7 ธ.ค. 2569 เป็นวันหยุดชดเชย
const holidays = new Set(buildHolidays([2026]).map((holiday) => holiday.date))

const ticket = {
  reportedAt: '2026-12-03T05:00:00.000Z',
  priority: 2,
  requiresOnsite: true
}

describe('เวลาครบกำหนดของแต่ละขั้น SLA (ตามเวลาให้บริการของสัญญา)', () => {
  it.each([
    {
      tier: 'premium' as const,
      expected: ['2026-12-03T05:15', '2026-12-03T07:00', '2026-12-03T11:00']
    },
    {
      tier: 'standard' as const,
      expected: ['2026-12-03T05:30', '2026-12-03T09:00', '2026-12-04T05:00']
    },
    {
      tier: 'basic' as const,
      expected: ['2026-12-03T07:00', '2026-12-04T05:00', '2026-12-09T05:00']
    }
  ])('สัญญา $tier', ({ tier, expected }) => {
    const [ack, onsite, resolve] = expected.map((time) => `${time}:00.000Z`)

    expect(slaDueAt(ticket, tier, holidays)).toEqual({ ack, onsite, resolve })
  })

  it('ไม่มีขั้นถึงหน้างานเมื่อไม่ต้องไปหน้างาน', () => {
    expect(slaDueAt({ ...ticket, requiresOnsite: false }, 'premium', holidays).onsite).toBeNull()
  })

  it('P4 ไม่มีขั้นถึงหน้างาน และแก้ไขเสร็จภายใน 3 วันทำการ', () => {
    expect(slaDueAt({ ...ticket, priority: 4 }, 'premium', holidays)).toMatchObject({
      onsite: null,
      resolve: '2026-12-09T05:00:00.000Z'
    })
  })
})
