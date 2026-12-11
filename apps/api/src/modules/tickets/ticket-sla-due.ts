import type { ContractTier } from '../../db/schema'
import { calcSla } from '../../legacy/sla'

type SlaTicket = { reportedAt: string; priority: number; requiresOnsite: boolean }

/**
 * เวลาครบกำหนดของแต่ละขั้นตาม Logic SLA เดิม
 * calcSla คืนเฉพาะขั้นถัดไป จึงจำลอง Ticket ให้อยู่ที่ขั้นนั้น แล้วคำนวณ ณ เวลารับแจ้ง
 */
export const slaDueAt = (ticket: SlaTicket, tier: ContractTier) => {
  const reported = new Date(ticket.reportedAt)
  const dueAfter = (acknowledgedAt: string | null, requiresOnsite: boolean) => {
    const atStage = { ...ticket, status: 'new', acknowledgedAt, onsiteAt: null, requiresOnsite }
    const minutes = calcSla(atStage, tier, reported).remainingMinutes
    return new Date(reported.getTime() + minutes * 60_000).toISOString()
  }
  const hasOnsite = ticket.requiresOnsite && ticket.priority !== 4

  return {
    ack: dueAfter(null, false),
    onsite: hasOnsite ? dueAfter(ticket.reportedAt, true) : null,
    resolve: dueAfter(ticket.reportedAt, false)
  }
}
