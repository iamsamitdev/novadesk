import type { ContractTier, TicketStatus } from '../../db/schema'
import {
  addBusinessMinutes,
  BUSINESS_DAY_MINUTES,
  businessMinutesBetween,
  type Holidays
} from './sla-calendar'

export type SlaStage = 'ack' | 'onsite' | 'resolve'
export type SlaState = 'ok' | 'risk' | 'breach' | 'paused'

export type SlaTicket = {
  status: TicketStatus
  priority: number
  requiresOnsite: boolean
  pausedReason: string | null
  reportedAt: string
  acknowledgedAt: string | null
  onsiteAt: string | null
}

/** ช่วงที่หยุดนับ endedAt เป็น null เมื่อยังหยุดอยู่ */
export type SlaPause = { startedAt: string; endedAt: string | null; reason: string }
export type SlaContext = { holidays: Holidays; pauses: readonly SlaPause[] }

type Target = { minutes: number; business: boolean }

const clock = (minutes: number): Target => ({ minutes, business: false })
const work = (minutes: number): Target => ({ minutes, business: true })

// design.md หัวข้อ 5
const TARGETS: Record<ContractTier, Record<SlaStage, Target>> = {
  premium: { ack: clock(15), onsite: clock(120), resolve: clock(360) },
  standard: { ack: work(30), onsite: work(240), resolve: work(BUSINESS_DAY_MINUTES) },
  basic: { ack: work(120), onsite: work(BUSINESS_DAY_MINUTES), resolve: work(1620) }
}
const SERVICE_REQUEST_RESOLVE = work(3 * BUSINESS_DAY_MINUTES)
const RISK_RATIO = 0.25

const STAGE_NAMES: Record<SlaStage, string> = {
  ack: 'ตอบรับ',
  onsite: 'ถึงหน้างาน',
  resolve: 'แก้ไขเสร็จ'
}

/** ข้อความระยะเวลาไม่เกิน 2 หน่วย เมื่อนับเฉพาะเวลาทำการจะระบุ "ทำการ" ตั้งแต่หน่วยชั่วโมง */
export const formatDuration = (value: number, business: boolean) => {
  const total = Math.abs(Math.round(value))
  const dayLength = business ? BUSINESS_DAY_MINUTES : 1440
  const days = Math.floor(total / dayLength)
  const hours = Math.floor((total % dayLength) / 60)
  const minutes = (total % dayLength) % 60

  if (days > 0) {
    const head = business ? `${days} วันทำการ` : `${days} วัน`
    return hours > 0 ? `${head} ${hours} ชม.` : head
  }
  if (hours === 0) return `${minutes} นาที`
  const text = minutes > 0 ? `${hours} ชม. ${minutes} นาที` : `${hours} ชม.`
  return business ? `${text} ทำการ` : text
}

const targetFor = (ticket: SlaTicket, tier: ContractTier, stage: SlaStage) =>
  ticket.priority === 4 && stage === 'resolve' ? SERVICE_REQUEST_RESOLVE : TARGETS[tier][stage]

const hasOnsiteStage = (ticket: SlaTicket) => ticket.requiresOnsite && ticket.priority !== 4

export const nextStage = (ticket: SlaTicket): SlaStage | null => {
  if (ticket.status === 'resolved') return null
  if (!ticket.acknowledgedAt) return 'ack'
  if (hasOnsiteStage(ticket) && !ticket.onsiteAt) return 'onsite'
  return 'resolve'
}

const measure = (from: Date, to: Date, business: boolean, holidays: Holidays) =>
  business ? businessMinutesBetween(from, to, holidays) : (to.getTime() - from.getTime()) / 60_000

const advance = (from: Date, minutes: number, business: boolean, holidays: Holidays) =>
  business
    ? addBusinessMinutes(from, minutes, holidays)
    : new Date(from.getTime() + minutes * 60_000)

/** เวลาครบกำหนด เลื่อนออกตามช่วงหยุดนับที่เริ่มก่อนครบกำหนด */
const dueDate = (ticket: SlaTicket, target: Target, now: Date, context: SlaContext) => {
  const { business, minutes } = target
  const { holidays } = context
  const ordered = context.pauses.toSorted((a, b) => a.startedAt.localeCompare(b.startedAt))
  let due = advance(new Date(ticket.reportedAt), minutes, business, holidays)
  for (const pause of ordered) {
    const start = new Date(pause.startedAt)
    if (start >= due) break
    const end = pause.endedAt ? new Date(pause.endedAt) : now
    const paused = measure(start, end, business, holidays)
    if (paused > 0) due = advance(due, paused, business, holidays)
  }
  return due
}

/** ข้อความเป้าหมายของแต่ละขั้น เช่น "4 ชม. ทำการ" */
export const targetTexts = (tier: ContractTier, priority = 1) => {
  const text = (stage: SlaStage) => {
    const target =
      priority === 4 && stage === 'resolve' ? SERVICE_REQUEST_RESOLVE : TARGETS[tier][stage]
    return formatDuration(target.minutes, target.business)
  }
  return { ack: text('ack'), onsite: text('onsite'), resolve: text('resolve') }
}

export const calcSla = (ticket: SlaTicket, tier: ContractTier, now: Date, context: SlaContext) => {
  const due = (stage: SlaStage) =>
    dueDate(ticket, targetFor(ticket, tier, stage), now, context).toISOString()
  const dueAt = {
    ack: due('ack'),
    onsite: hasOnsiteStage(ticket) ? due('onsite') : null,
    resolve: due('resolve')
  }
  const texts = targetTexts(tier, ticket.priority)
  const targets = {
    ack: `SLA ${texts.ack}`,
    onsite: `SLA ${texts.onsite}`,
    resolve: `SLA ${texts.resolve}`
  }

  const stage = nextStage(ticket)
  if (!stage) {
    return {
      stage,
      stageName: '',
      state: 'ok' as SlaState,
      remainingMinutes: 0,
      usedPercent: 100,
      label: 'แก้ไขแล้ว',
      target: '',
      business: false,
      dueAt,
      targets
    }
  }

  const { minutes, business } = targetFor(ticket, tier, stage)
  const stageDue = dueDate(ticket, targetFor(ticket, tier, stage), now, context)
  const exact = measure(now, stageDue, business, context.holidays)
  const remainingMinutes = Math.round(exact)
  const usedPercent = Math.min(100, Math.max(0, Math.round(((minutes - exact) / minutes) * 100)))
  const common = {
    stage,
    stageName: STAGE_NAMES[stage],
    remainingMinutes,
    usedPercent,
    business,
    dueAt,
    targets
  }

  if (ticket.status === 'waiting_customer') {
    const open = context.pauses.find((pause) => pause.endedAt === null)
    return {
      ...common,
      state: 'paused' as SlaState,
      label: 'หยุดนับ',
      target: open?.reason ?? ticket.pausedReason ?? 'รอลูกค้า'
    }
  }

  const state: SlaState =
    remainingMinutes <= 0 ? 'breach' : remainingMinutes <= minutes * RISK_RATIO ? 'risk' : 'ok'
  const verb = state === 'breach' ? 'เกิน' : 'เหลือ'
  return {
    ...common,
    state,
    label: `${STAGE_NAMES[stage]} ${verb} ${formatDuration(remainingMinutes, business)}`,
    target: targets[stage]
  }
}
