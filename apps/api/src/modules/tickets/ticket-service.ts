import { and, asc, eq, ne, or, sql, type AnyColumn } from 'drizzle-orm'
import type { Db } from '../../db/client'
import {
  contracts,
  customers,
  engineers,
  sites,
  ticketEvents,
  tickets,
  type NewTicket
} from '../../db/schema'
import { notFound, unprocessable } from '../../lib/errors'
import { formatThaiDate } from '../../legacy/ticket-utils'
import { isContractActive, toThaiDate } from '../contracts/contract-service'
import { loadSlaContext } from '../sla/sla-context'
import { calcSla } from '../sla/sla-engine'
import { nextTicketCode } from './ticket-code'
import { toTicketRow } from './ticket-row'
import type { CreateTicketInput, ListTicketsQuery } from './ticket-schema'
import { sortByNewest, sortBySlaRemaining } from './ticket-sort'

const MAX_CODE_ATTEMPTS = 3

// Drizzle ห่อ Error ของ SQLite ไว้ใน cause
const isDuplicateCode = (error: unknown): boolean =>
  error instanceof Error &&
  (error.message.includes('UNIQUE constraint failed: tickets.code') || isDuplicateCode(error.cause))

/** บันทึก Ticket ด้วยเลขถัดไป ถ้าคำขออื่นใช้เลขนั้นไปก่อนจะออกเลขใหม่ */
const insertWithNextCode = async (db: Db, values: Omit<NewTicket, 'code'>) => {
  for (let attempt = 1; ; attempt++) {
    const code = await nextTicketCode(db)
    try {
      const [ticket] = await db
        .insert(tickets)
        .values({ ...values, code })
        .returning()
      if (!ticket) throw new Error('บันทึก Ticket ไม่สำเร็จ')
      return ticket
    } catch (error) {
      if (attempt >= MAX_CODE_ATTEMPTS || !isDuplicateCode(error)) throw error
    }
  }
}

const ticketRows = (db: Db) =>
  db
    .select({ ticket: tickets, customer: customers, contract: contracts, engineer: engineers })
    .from(tickets)
    .innerJoin(customers, eq(tickets.customerId, customers.id))
    .innerJoin(contracts, eq(tickets.contractId, contracts.id))
    .leftJoin(engineers, eq(tickets.engineerId, engineers.id))

// ใช้ instr แทน LIKE เพื่อให้ % และ _ ในคำค้นเป็นตัวอักษรธรรมดา
const contains = (column: AnyColumn, text: string) =>
  sql`instr(lower(${column}), lower(${text})) > 0`

const matchesText = (text: string) =>
  or(
    contains(tickets.code, text),
    contains(tickets.title, text),
    contains(customers.name, text),
    contains(contracts.number, text)
  )

/**
 * รายการ Ticket ตามคำค้นและตัวกรอง ไม่ระบุสถานะจะได้เฉพาะที่ยังไม่ปิด
 */
export const listTickets = async (db: Db, filter: ListTicketsQuery, now: Date) => {
  const { q, status, tier, customerId } = filter
  const rows = await ticketRows(db).where(
    and(
      status ? eq(tickets.status, status) : ne(tickets.status, 'resolved'),
      tier ? eq(contracts.tier, tier) : undefined,
      customerId ? eq(tickets.customerId, customerId) : undefined,
      q ? matchesText(q) : undefined
    )
  )
  const contextOf = await loadSlaContext(
    db,
    rows.map((row) => row.ticket.id)
  )
  const items = rows.map((row) => toTicketRow(row, now, contextOf(row.ticket.id)))
  return status === 'resolved' ? sortByNewest(items) : sortBySlaRemaining(items)
}

/** สัญญาต้องเป็นของลูกค้ารายนี้และยังใช้งานอยู่ หน้างาน (ถ้าระบุ) ต้องเป็นของลูกค้ารายนี้ */
const checkContractAndSite = async (db: Db, input: CreateTicketInput, now: Date) => {
  const [contract] = await db.select().from(contracts).where(eq(contracts.id, input.contractId))
  if (!contract) {
    throw unprocessable(
      'CONTRACT_NOT_FOUND',
      `บันทึกไม่ได้ ไม่พบสัญญารหัส ${input.contractId} เลือกสัญญาจากรายการของลูกค้า`
    )
  }
  if (contract.customerId !== input.customerId) {
    throw unprocessable(
      'CONTRACT_CUSTOMER_MISMATCH',
      `บันทึกไม่ได้ สัญญา ${contract.number} ไม่ใช่ของลูกค้าที่เลือก เลือกสัญญาจากรายการของลูกค้า`
    )
  }

  const today = toThaiDate(now)
  if (!isContractActive(contract, today)) {
    const expired = today > contract.endDate
    const reason = expired
      ? `สิ้นสุดแล้วเมื่อ ${formatThaiDate(contract.endDate)}`
      : `ยังไม่เริ่ม จะเริ่มวันที่ ${formatThaiDate(contract.startDate)}`
    throw unprocessable(
      expired ? 'CONTRACT_EXPIRED' : 'CONTRACT_NOT_STARTED',
      `บันทึกไม่ได้ สัญญา ${contract.number} ${reason} เลือกสัญญาที่ยังใช้งานอยู่ หรือแจ้งผู้ดูแลลูกค้า`
    )
  }

  if (input.siteId) {
    const [site] = await db.select().from(sites).where(eq(sites.id, input.siteId))
    if (site?.customerId !== input.customerId) {
      throw unprocessable(
        'SITE_CUSTOMER_MISMATCH',
        'บันทึกไม่ได้ หน้างานที่เลือกไม่ใช่ของลูกค้ารายนี้ เลือกหน้างานจากรายการของลูกค้า'
      )
    }
  }

  return contract
}

/**
 * สร้าง Ticket ใหม่พร้อมบันทึกเหตุการณ์ "รับแจ้งเหตุ"
 *
 * ขั้นตอน
 * 1. ตรวจสัญญาและหน้างานด้วย checkContractAndSite (ไม่ผ่านตอบ 422 และไม่ออกเลข)
 * 2. ออกเลข Ticket ถัดไปด้วย nextTicketCode
 * 3. บันทึก Ticket สถานะ new พร้อมเวลารับแจ้ง
 * 4. บันทึกเหตุการณ์ของระบบใน ticket_events
 */
export const createTicket = async (db: Db, input: CreateTicketInput, now: Date) => {
  const reportedAt = now.toISOString()
  const contract = await checkContractAndSite(db, input, now)

  const ticket = await insertWithNextCode(db, {
    customerId: input.customerId,
    contractId: input.contractId,
    siteId: input.siteId ?? null,
    title: input.title,
    description: input.description ?? '',
    priority: input.priority,
    channel: input.channel,
    requiresOnsite: input.requiresOnsite,
    status: 'new',
    reportedAt
  })

  await db.insert(ticketEvents).values({
    ticketId: ticket.id,
    kind: 'system',
    author: 'ระบบ',
    body: `รับแจ้งเหตุ ${ticket.code}`,
    createdAt: reportedAt
  })

  return { ...ticket, contract }
}

/** รายละเอียด Ticket พร้อมลูกค้า สัญญา หน้างาน ช่าง SLA และประวัติ */
export const getTicketByCode = async (db: Db, code: string, now: Date) => {
  const [row] = await ticketRows(db).where(eq(tickets.code, code))
  if (!row) throw notFound(`ไม่พบ Ticket ${code} ตรวจเลข Ticket อีกครั้ง`)

  const [site] = row.ticket.siteId
    ? await db.select().from(sites).where(eq(sites.id, row.ticket.siteId))
    : []
  const events = await db
    .select()
    .from(ticketEvents)
    .where(eq(ticketEvents.ticketId, row.ticket.id))
    .orderBy(asc(ticketEvents.createdAt), asc(ticketEvents.id))

  const contextOf = await loadSlaContext(db, [row.ticket.id])
  const sla = calcSla(row.ticket, row.contract.tier, now, contextOf(row.ticket.id))

  return {
    ...row.ticket,
    customer: row.customer,
    contract: row.contract,
    site: site ?? null,
    engineer: row.engineer,
    sla,
    slaDueAt: sla.dueAt,
    events
  }
}
