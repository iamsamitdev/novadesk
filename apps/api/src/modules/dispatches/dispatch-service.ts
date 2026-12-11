import { and, eq, ne } from 'drizzle-orm'
import { runInTransaction, type Db, type Tx } from '../../db/client'
import {
  contracts,
  DISPATCH_STATUSES,
  dispatches,
  engineers,
  sites,
  ticketEvents,
  tickets,
  type Contract,
  type Dispatch,
  type DispatchStatus,
  type Engineer,
  type Site,
  type Ticket
} from '../../db/schema'
import { AppError, notFound, unprocessable } from '../../lib/errors'
import { loadSlaContext } from '../sla/sla-context'
import { calcSla, type SlaContext } from '../sla/sla-engine'
import type { CreateDispatchInput, UpdateDispatchInput } from './dispatch-schema'
import { etaMinutes, haversineKm, slaFit, sortSuggestions, travelStart } from './eta'

// Drizzle ห่อ Error ของ SQLite ไว้ใน cause
const isActiveDispatchConflict = (error: unknown): boolean =>
  error instanceof Error &&
  (error.message.includes('UNIQUE constraint failed: dispatches.ticket_id') ||
    isActiveDispatchConflict(error.cause))

const findTicket = async (db: Db | Tx, code: string) => {
  const [row] = await db
    .select({ ticket: tickets, contract: contracts, site: sites })
    .from(tickets)
    .innerJoin(contracts, eq(tickets.contractId, contracts.id))
    .leftJoin(sites, eq(tickets.siteId, sites.id))
    .where(eq(tickets.code, code))
  if (!row) throw notFound(`ไม่พบ Ticket ${code} ตรวจเลข Ticket อีกครั้ง`)
  return row
}

/** Ticket ต้องยังไม่ปิดและระบุหน้างานแล้ว จึงจะคำนวณเวลาเดินทางและส่งช่างได้ */
const requireOpenWithSite = (ticket: Ticket, site: Site | null): Site => {
  if (ticket.status === 'resolved') {
    throw unprocessable('TICKET_RESOLVED', `Ticket ${ticket.code} ปิดแล้ว ไม่ต้องส่งช่าง`)
  }
  if (!site) {
    throw unprocessable(
      'SITE_REQUIRED',
      `Ticket ${ticket.code} ยังไม่ระบุหน้างาน จึงคำนวณเวลาเดินทางไม่ได้ ระบุหน้างานก่อน`
    )
  }
  return site
}

/**
 * นาทีตามนาฬิกาจริงจนถึงเวลาครบกำหนดของขั้น "ถึงหน้างาน" เพื่อเทียบกับเวลาเดินทางของช่าง
 * คืน null เมื่อไม่มีขั้นนี้
 */
const remainingOnsiteMinutes = (
  ticket: Ticket,
  tier: Contract['tier'],
  now: Date,
  context: SlaContext
) => {
  if (ticket.onsiteAt) return null
  const due = calcSla(ticket, tier, now, context).dueAt.onsite
  return due === null ? null : Math.round((Date.parse(due) - now.getTime()) / 60_000)
}

/** ช่างที่เข้างานอยู่ พร้อมเวลาเดินทางถึงหน้างานของ Ticket โดยประมาณ */
export const suggestEngineers = async (db: Db, code: string, now: Date) => {
  const { ticket, contract, site } = await findTicket(db, code)
  const destination = requireOpenWithSite(ticket, site)
  const contextOf = await loadSlaContext(db, [ticket.id])
  const remainingMinutes = remainingOnsiteMinutes(ticket, contract.tier, now, contextOf(ticket.id))

  const rows = await db
    .select({ engineer: engineers, currentSite: sites })
    .from(engineers)
    .leftJoin(sites, eq(engineers.currentSiteId, sites.id))
    .where(ne(engineers.status, 'off'))

  const items = rows.map(({ engineer, currentSite }) => {
    const { from, prepMinutes, sameCustomer } = travelStart(
      engineer,
      currentSite,
      ticket.customerId
    )
    const km = haversineKm(from, destination)
    const eta = etaMinutes(km, prepMinutes)
    return {
      engineerId: engineer.id,
      name: engineer.name,
      initials: engineer.initials,
      team: engineer.team,
      status: engineer.status,
      distanceKm: Math.round(km * 10) / 10,
      etaMinutes: eta,
      sameCustomer,
      ...slaFit(eta, remainingMinutes)
    }
  })

  return { ticketCode: ticket.code, remainingMinutes, items: sortSuggestions(items) }
}

const toDispatchResponse = (dispatch: Dispatch, ticketCode: string) => ({
  id: dispatch.id,
  ticketCode,
  engineerId: dispatch.engineerId,
  status: dispatch.status,
  assignedAt: dispatch.assignedAt,
  enRouteAt: dispatch.enRouteAt,
  onsiteAt: dispatch.onsiteAt,
  doneAt: dispatch.doneAt
})

const EVENT_TEXT: Record<DispatchStatus, (name: string) => string> = {
  assigned: (name) => `ส่ง${name}ไปหน้างานแล้ว`,
  en_route: (name) => `${name}กำลังเดินทางไปหน้างาน`,
  onsite: (name) => `${name}ถึงหน้างานแล้ว`,
  done: (name) => `${name}ทำงานที่หน้างานเสร็จแล้ว`
}

const addDispatchEvent = async (
  tx: Tx,
  ticketId: number,
  engineer: Engineer,
  status: DispatchStatus,
  createdAt: string
) => {
  const [firstName = engineer.name] = engineer.name.split(' ')
  await tx.insert(ticketEvents).values({
    ticketId,
    kind: 'system',
    author: 'ระบบ',
    body: EVENT_TEXT[status](firstName),
    createdAt
  })
}

/** บันทึกรายการส่งช่าง Partial unique index กันไม่ให้ Ticket มีรายการที่ยังไม่จบซ้ำ */
const insertDispatch = async (tx: Tx, code: string, values: typeof dispatches.$inferInsert) => {
  try {
    const [dispatch] = await tx.insert(dispatches).values(values).returning()
    if (!dispatch) throw new Error('บันทึกการส่งช่างไม่สำเร็จ')
    return dispatch
  } catch (error) {
    if (!isActiveDispatchConflict(error)) throw error
    throw new AppError(
      409,
      'DISPATCH_ALREADY_ACTIVE',
      `ส่งช่างไม่ได้ Ticket ${code} มีช่างที่ยังทำงานไม่เสร็จ ปิดการส่งช่างเดิมก่อน`
    )
  }
}

export const createDispatch = (
  db: Db,
  code: string,
  { engineerId }: CreateDispatchInput,
  now: Date
) =>
  runInTransaction(db, async (tx) => {
    const { ticket, site } = await findTicket(tx, code)
    if (!ticket.requiresOnsite) {
      throw unprocessable(
        'ONSITE_NOT_REQUIRED',
        `ส่งช่างไม่ได้ Ticket ${code} ไม่ได้ระบุว่าต้องไปหน้างาน ตรวจจากระยะไกลต่อ`
      )
    }
    requireOpenWithSite(ticket, site)

    const [engineer] = await tx.select().from(engineers).where(eq(engineers.id, engineerId))
    if (!engineer) {
      throw unprocessable('ENGINEER_NOT_FOUND', 'ไม่พบช่างที่เลือก เลือกช่างจากรายการ')
    }
    if (engineer.status === 'off') {
      throw unprocessable('ENGINEER_OFF', 'ช่างที่เลือกไม่ได้เข้างาน เลือกช่างคนอื่น')
    }

    const assignedAt = now.toISOString()
    const dispatch = await insertDispatch(tx, code, {
      ticketId: ticket.id,
      engineerId,
      assignedAt
    })

    await tx.update(tickets).set({ engineerId }).where(eq(tickets.id, ticket.id))
    if (engineer.status === 'available') {
      await tx.update(engineers).set({ status: 'busy' }).where(eq(engineers.id, engineerId))
    }
    await addDispatchEvent(tx, ticket.id, engineer, 'assigned', assignedAt)

    return toDispatchResponse(dispatch, ticket.code)
  })

const invalidTransition = (from: DispatchStatus, to: DispatchStatus) => {
  const next = DISPATCH_STATUSES[DISPATCH_STATUSES.indexOf(from) + 1]
  const advice = next ? `เปลี่ยนเป็น ${next} ก่อน` : 'การส่งช่างนี้จบแล้ว ส่งช่างใหม่ถ้าต้องไปอีก'
  return new AppError(409, 'INVALID_TRANSITION', `เปลี่ยนสถานะจาก ${from} เป็น ${to} ไม่ได้ ${advice}`)
}

const updateTicketProgress = async (tx: Tx, ticket: Ticket, status: DispatchStatus, at: string) => {
  if (status !== 'en_route' && status !== 'onsite') return
  // Ticket ที่รอลูกค้าหรือปิดแล้วคงสถานะเดิม แต่ยังบันทึกเวลาถึงหน้างาน
  const keepStatus = ticket.status === 'waiting_customer' || ticket.status === 'resolved'
  const progress = status === 'en_route' ? 'en_route' : 'in_progress'
  await tx
    .update(tickets)
    .set({
      status: keepStatus ? ticket.status : progress,
      onsiteAt: status === 'onsite' ? (ticket.onsiteAt ?? at) : ticket.onsiteAt
    })
    .where(eq(tickets.id, ticket.id))
}

/** สถานะของช่างหลังจบงาน ดูจากงานอื่นที่ยังไม่จบ: อยู่หน้างาน, กำลังเดินทาง, รอออกเดินทาง ตามลำดับ */
const stateFromOpenDispatches = async (tx: Tx, engineerId: string) => {
  const open = await tx
    .select({ status: dispatches.status, siteId: tickets.siteId })
    .from(dispatches)
    .innerJoin(tickets, eq(dispatches.ticketId, tickets.id))
    .where(and(eq(dispatches.engineerId, engineerId), ne(dispatches.status, 'done')))

  for (const status of ['onsite', 'en_route'] as const) {
    const current = open.find((row) => row.status === status)
    if (current) return { status, currentSiteId: current.siteId }
  }
  return { status: open.length ? ('busy' as const) : ('available' as const), currentSiteId: null }
}

const engineerStateAfter = async (
  tx: Tx,
  engineerId: string,
  status: Exclude<DispatchStatus, 'assigned'>,
  site: Site | null
) => {
  if (status === 'done') return stateFromOpenDispatches(tx, engineerId)
  if (status === 'en_route') return { status, currentSiteId: site?.id ?? null }
  return { status, currentSiteId: site?.id ?? null, lat: site?.lat, lng: site?.lng }
}

const TIMESTAMP_FIELD = {
  en_route: 'enRouteAt',
  onsite: 'onsiteAt',
  done: 'doneAt'
} as const

/** เลื่อนสถานะการส่งช่างทีละขั้น พร้อมอัปเดต Ticket ช่าง และประวัติ */
export const updateDispatch = (db: Db, id: number, { status }: UpdateDispatchInput, now: Date) =>
  runInTransaction(db, async (tx) => {
    const [row] = await tx
      .select({ dispatch: dispatches, ticket: tickets, engineer: engineers, site: sites })
      .from(dispatches)
      .innerJoin(tickets, eq(dispatches.ticketId, tickets.id))
      .innerJoin(engineers, eq(dispatches.engineerId, engineers.id))
      .leftJoin(sites, eq(tickets.siteId, sites.id))
      .where(eq(dispatches.id, id))
    if (!row) throw notFound(`ไม่พบการส่งช่างรหัส ${id} ตรวจรหัสอีกครั้ง`)

    const { dispatch, ticket, engineer, site } = row
    const expected = DISPATCH_STATUSES[DISPATCH_STATUSES.indexOf(dispatch.status) + 1]
    if (status === 'assigned' || status !== expected) {
      throw invalidTransition(dispatch.status, status)
    }

    const at = now.toISOString()
    const [updated] = await tx
      .update(dispatches)
      .set({ status, [TIMESTAMP_FIELD[status]]: at })
      .where(and(eq(dispatches.id, id), eq(dispatches.status, dispatch.status)))
      .returning()
    if (!updated) throw invalidTransition(dispatch.status, status)

    await updateTicketProgress(tx, ticket, status, at)
    const engineerState = await engineerStateAfter(tx, engineer.id, status, site)
    await tx.update(engineers).set(engineerState).where(eq(engineers.id, engineer.id))
    await addDispatchEvent(tx, ticket.id, engineer, status, at)

    return toDispatchResponse(updated, ticket.code)
  })
