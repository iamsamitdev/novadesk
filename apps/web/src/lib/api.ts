// ชนิดข้อมูลและตัวช่วยเรียก NovaDesk API (Vite ส่งต่อ /api ไปที่พอร์ต 3000)

export type ContractTier = 'premium' | 'standard' | 'basic'
export type TicketStatus =
  'new' | 'acknowledged' | 'in_progress' | 'en_route' | 'waiting_customer' | 'resolved'
export type SlaState = 'ok' | 'risk' | 'breach' | 'paused'
export type TicketChannel = 'phone' | 'email' | 'line' | 'portal'

export type Customer = { id: string; name: string }

export type Contract = {
  id: string
  number: string
  customerId: string
  tier: ContractTier
  startDate: string
  endDate: string
}

export type TicketListItem = {
  id: number
  code: string
  title: string
  priority: 1 | 2 | 3 | 4
  status: TicketStatus
  statusLabel: string
  requiresOnsite: boolean
  customer: { id: string; name: string }
  contract: { id: string; number: string; tier: ContractTier; tierLabel: string }
  engineer: { id: string; name: string; initials: string } | null
  sla: { state: SlaState; label: string; target: string; usedPercent: number }
}

export type SlaStage = 'ack' | 'onsite' | 'resolve'
export type EngineerStatus = 'available' | 'busy' | 'en_route' | 'onsite' | 'off'

export type TicketEvent = {
  id: number
  kind: 'customer_message' | 'reply' | 'internal_note' | 'system'
  author: string
  body: string
  createdAt: string
}

export type TicketDetail = {
  code: string
  title: string
  priority: 1 | 2 | 3 | 4
  status: TicketStatus
  channel: TicketChannel | null
  requiresOnsite: boolean
  pausedReason: string | null
  reportedAt: string
  acknowledgedAt: string | null
  onsiteAt: string | null
  resolvedAt: string | null
  customer: Customer
  contract: Contract
  site: { name: string } | null
  engineer: { id: string; name: string; initials: string } | null
  sla: {
    stage: SlaStage | null
    stageName: string
    state: SlaState
    label: string
    target: string
    usedPercent: number
    targets: Record<SlaStage, string>
  }
  slaDueAt: { ack: string; onsite: string | null; resolve: string }
  events: TicketEvent[]
}

export type SlaDashboard = {
  asOf: string
  compliance: { percent: number | null; targetPercent: number }
  breached: { count: number; longest: string | null }
  dueSoon: { count: number; unassigned: number }
  paused: { count: number; longest: string | null }
  urgent: TicketListItem[]
  targets: ({ tier: ContractTier } & Record<SlaStage, string>)[]
}

export type EngineerSuggestion = {
  engineerId: string
  name: string
  initials: string
  status: EngineerStatus
  etaMinutes: number
  fitsSla: boolean
  lateByMinutes?: number
}

export type EngineerSuggestions = {
  remainingMinutes: number | null
  items: EngineerSuggestion[]
}

type ApiError = { error: { code: string; message: string } }

const request = async <T>(path: string, init: RequestInit): Promise<T> => {
  const res = await fetch(path, init).catch((error: unknown) => {
    if (init.signal?.aborted) throw error
    throw new Error('เชื่อมต่อระบบไม่ได้ ตรวจเครือข่ายและว่า API ทำงานอยู่ แล้วลองอีกครั้ง')
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ApiError | null
    throw new Error(
      body?.error.message ?? `ระบบไม่ตอบสนอง (${res.status}) ตรวจว่า API ทำงานอยู่ แล้วลองอีกครั้ง`
    )
  }
  return (await res.json()) as T
}

export const getJson = <T>(path: string, signal?: AbortSignal) => request<T>(path, { signal })

export const postJson = <T>(path: string, body: unknown) =>
  request<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body)
  })
