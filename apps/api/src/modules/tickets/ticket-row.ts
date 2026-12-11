import type { Contract, Customer, Engineer, Ticket } from '../../db/schema'
import {
  formatThaiDate,
  formatThaiTime,
  priorityLabel,
  statusLabel,
  tierLabel
} from '../../legacy/ticket-utils'
import { calcSla, type SlaContext } from '../sla/sla-engine'

export type TicketJoinRow = {
  ticket: Ticket
  customer: Customer
  contract: Contract
  engineer: Engineer | null
}

/** แถวของ Ticket ที่ส่งให้หน้าคิวงานและหน้า SLA */
export const toTicketRow = (
  { ticket, customer, contract, engineer }: TicketJoinRow,
  now: Date,
  context: SlaContext
) => ({
  id: ticket.id,
  code: ticket.code,
  title: ticket.title,
  priority: ticket.priority,
  priorityLabel: priorityLabel(ticket.priority) as string,
  status: ticket.status,
  statusLabel: statusLabel(ticket.status) as string,
  requiresOnsite: ticket.requiresOnsite,
  reportedAt: ticket.reportedAt,
  reportedAtText: `${formatThaiDate(ticket.reportedAt)} ${formatThaiTime(ticket.reportedAt)}`,
  customer: { id: customer.id, name: customer.name },
  contract: {
    id: contract.id,
    number: contract.number,
    tier: contract.tier,
    tierLabel: tierLabel(contract.tier) as string
  },
  engineer: engineer ? { id: engineer.id, name: engineer.name, initials: engineer.initials } : null,
  sla: calcSla(ticket, contract.tier, now, context)
})
