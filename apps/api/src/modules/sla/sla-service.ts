import { and, eq, gte, ne, or } from 'drizzle-orm'
import type { Db } from '../../db/client'
import { CONTRACT_TIERS, contracts, customers, engineers, tickets } from '../../db/schema'
import { toTicketRow } from '../tickets/ticket-row'
import { sortBySlaRemaining } from '../tickets/ticket-sort'
import { loadSlaContext } from './sla-context'
import { calcSla, formatDuration, targetTexts, type SlaContext } from './sla-engine'

const TARGET_PERCENT = 95
const WINDOW_DAYS = 30
const DUE_SOON_MINUTES = 60

type TicketRecord = typeof tickets.$inferSelect

/** ทำได้ตาม SLA เมื่อทุกขั้นเสร็จไม่ช้ากว่าเวลาครบกำหนด */
const metAllStages = (
  ticket: TicketRecord,
  tier: (typeof CONTRACT_TIERS)[number],
  now: Date,
  context: SlaContext
) => {
  const { dueAt } = calcSla(ticket, tier, now, context)
  const onTime = (doneAt: string | null, due: string | null) =>
    due === null || (doneAt !== null && doneAt <= due)
  return (
    onTime(ticket.acknowledgedAt, dueAt.ack) &&
    onTime(ticket.onsiteAt, dueAt.onsite) &&
    onTime(ticket.resolvedAt, dueAt.resolve)
  )
}

/** ข้อมูลหน้า SLA วันนี้ */
export const getSlaDashboard = async (db: Db, now: Date) => {
  const since = new Date(now.getTime() - WINDOW_DAYS * 1440 * 60_000).toISOString()
  const rows = await db
    .select({ ticket: tickets, customer: customers, contract: contracts, engineer: engineers })
    .from(tickets)
    .innerJoin(customers, eq(tickets.customerId, customers.id))
    .innerJoin(contracts, eq(tickets.contractId, contracts.id))
    .leftJoin(engineers, eq(tickets.engineerId, engineers.id))
    .where(
      or(
        ne(tickets.status, 'resolved'),
        and(eq(tickets.status, 'resolved'), gte(tickets.resolvedAt, since))
      )
    )
  const contextOf = await loadSlaContext(
    db,
    rows.map((row) => row.ticket.id)
  )

  const resolved = rows.filter((row) => row.ticket.status === 'resolved')
  const met = resolved.filter((row) =>
    metAllStages(row.ticket, row.contract.tier, now, contextOf(row.ticket.id))
  ).length

  const open = sortBySlaRemaining(
    rows
      .filter((row) => row.ticket.status !== 'resolved')
      .map((row) => toTicketRow(row, now, contextOf(row.ticket.id)))
  )
  const breached = open.filter((row) => row.sla.state === 'breach')
  const dueSoon = open.filter((row) => {
    if (row.sla.state === 'paused' || row.sla.state === 'breach' || !row.sla.stage) return false
    const due = row.sla.dueAt[row.sla.stage]
    return due !== null && Date.parse(due) - now.getTime() <= DUE_SOON_MINUTES * 60_000
  })
  const paused = open.filter((row) => row.sla.state === 'paused')
  const pausedSince = paused.flatMap((row) =>
    contextOf(row.id)
      .pauses.filter((pause) => pause.endedAt === null)
      .map((pause) => Date.parse(pause.startedAt))
  )
  const worst = breached[0]

  return {
    asOf: now.toISOString(),
    compliance: {
      percent: resolved.length ? Math.round((met / resolved.length) * 100) : null,
      met,
      total: resolved.length,
      targetPercent: TARGET_PERCENT
    },
    breached: {
      count: breached.length,
      longest: worst ? formatDuration(worst.sla.remainingMinutes, worst.sla.business) : null
    },
    dueSoon: {
      count: dueSoon.length,
      unassigned: dueSoon.filter((row) => !row.engineer).length
    },
    paused: {
      count: paused.length,
      longest: pausedSince.length
        ? formatDuration((now.getTime() - Math.min(...pausedSince)) / 60_000, false)
        : null
    },
    urgent: open.filter((row) => row.sla.state === 'breach' || row.sla.state === 'risk'),
    targets: CONTRACT_TIERS.map((tier) => ({ tier, ...targetTexts(tier) }))
  }
}
