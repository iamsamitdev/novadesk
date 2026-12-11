import type { ContractTier } from '../../db/schema'
import type { Holidays } from '../sla/sla-calendar'
import { calcSla } from '../sla/sla-engine'

type DueTicket = { reportedAt: string; priority: number; requiresOnsite: boolean }

/** เวลาครบกำหนดของแต่ละขั้น (ไม่รวมช่วงหยุดนับ) */
export const slaDueAt = (ticket: DueTicket, tier: ContractTier, holidays: Holidays) => {
  const open = {
    ...ticket,
    status: 'new' as const,
    pausedReason: null,
    acknowledgedAt: null,
    onsiteAt: null
  }
  return calcSla(open, tier, new Date(ticket.reportedAt), { holidays, pauses: [] }).dueAt
}
