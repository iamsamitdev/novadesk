import { describe, expect, it } from 'vitest'
import { slaDueAt } from './ticket-sla-due'

const ticket = {
  reportedAt: '2026-12-03T05:00:00.000Z',
  priority: 2,
  requiresOnsite: true
}

describe('เวลาครบกำหนดของแต่ละขั้น SLA (Logic เดิม นับเวลาแบบนาฬิกา)', () => {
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
      expected: ['2026-12-03T07:00', '2026-12-04T05:00', '2026-12-06T05:00']
    }
  ])('สัญญา $tier', ({ tier, expected }) => {
    const [ack, onsite, resolve] = expected.map((time) => `${time}:00.000Z`)

    expect(slaDueAt(ticket, tier)).toEqual({ ack, onsite, resolve })
  })

  it('ไม่มีขั้นถึงหน้างานเมื่อไม่ต้องไปหน้างาน', () => {
    expect(slaDueAt({ ...ticket, requiresOnsite: false }, 'premium').onsite).toBeNull()
  })

  it('P4 ไม่มีขั้นถึงหน้างาน และแก้ไขเสร็จภายใน 3 วัน', () => {
    expect(slaDueAt({ ...ticket, priority: 4 }, 'premium')).toMatchObject({
      onsite: null,
      resolve: '2026-12-06T05:00:00.000Z'
    })
  })
})
