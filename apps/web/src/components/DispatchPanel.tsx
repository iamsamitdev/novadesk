import { Truck } from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  getJson,
  postJson,
  type EngineerStatus,
  type EngineerSuggestion,
  type EngineerSuggestions,
  type TicketDetail,
  type TicketListItem
} from '../lib/api'
import { firstName } from '../lib/format'
import { EngineerPicker } from './EngineerPicker'
import { Panel } from './Panel'

const STATUS_TEXT: Record<EngineerStatus, string> = {
  available: 'ว่าง',
  busy: 'กำลังทำงานอื่น',
  en_route: 'กำลังเดินทาง',
  onsite: 'อยู่ที่หน้างาน',
  off: 'ไม่ได้เข้างาน'
}

/** งานที่ช่างทำอยู่ หาได้จากคิวงานที่ยังไม่ปิด ถ้าไม่พบใช้สถานะของช่าง */
const activityOf = (engineer: EngineerSuggestion, openTickets: TicketListItem[]) => {
  const mine = openTickets.filter((ticket) => ticket.engineer?.id === engineer.engineerId)
  if (engineer.status === 'en_route') {
    const going = mine.find((ticket) => ticket.status === 'en_route')
    if (going) return `กำลังไป ${going.customer.name} (${going.code})`
  }
  if (engineer.status === 'onsite') {
    const working = mine.find((ticket) => ticket.requiresOnsite && ticket.status === 'in_progress')
    if (working) return `กำลังแก้ ${working.code} ที่ ${working.customer.name}`
  }
  return STATUS_TEXT[engineer.status]
}

type Data = { suggestions: EngineerSuggestions; openTickets: TicketListItem[] }

type Props = {
  ticket: TicketDetail
  /** เรียกหลังส่งช่างสำเร็จ พร้อมข้อความ Toast */
  onDispatched: (message: string) => void
}

export const DispatchPanel = ({ ticket, onDispatched }: Props) => {
  const [data, setData] = useState<Data | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      getJson<EngineerSuggestions>(
        `/api/tickets/${ticket.code}/engineer-suggestions`,
        controller.signal
      ),
      getJson<{ items: TicketListItem[] }>('/api/tickets', controller.signal)
    ])
      .then(([suggestions, list]) => setData({ suggestions, openTickets: list.items }))
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setError(cause instanceof Error ? cause.message : 'โหลดรายชื่อช่างไม่สำเร็จ')
      })
    return () => controller.abort()
  }, [ticket.code, version])

  const engineers =
    data?.suggestions.items.map((item) => ({
      ...item,
      activity: activityOf(item, data.openTickets)
    })) ?? []
  const selected = engineers.find((engineer) => engineer.engineerId === selectedId)

  const cancel = () => {
    setSelectedId(null)
    setError('')
  }

  const send = async () => {
    if (!selected) return
    setSending(true)
    setError('')
    try {
      await postJson(`/api/tickets/${ticket.code}/dispatches`, { engineerId: selected.engineerId })
      setSelectedId(null)
      setVersion((current) => current + 1)
      onDispatched(`ส่ง${firstName(selected.name)}ไปหน้างานแล้ว`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ส่งช่างไม่สำเร็จ ลองอีกครั้ง')
    } finally {
      setSending(false)
    }
  }

  return (
    <Panel title="ส่งช่างไปหน้างาน">
      {data && (
        <EngineerPicker
          engineers={engineers}
          value={selected ?? ticket.engineer}
          selectedId={selectedId}
          showSla={data.suggestions.remainingMinutes !== null}
          onSelect={(engineerId) => {
            setSelectedId(engineerId)
            setError('')
          }}
        />
      )}
      {!data && !error && <p className="text-ink-2">กำลังโหลดรายชื่อช่าง...</p>}
      {error && (
        <p role="alert" className="mt-2 rounded-sm border border-line-strong px-3 py-2 text-sm">
          {error}
        </p>
      )}
      <div className="mt-3 flex justify-end gap-2">
        {selected && (
          <button
            type="button"
            onClick={cancel}
            className="rounded-sm border border-line-strong bg-surface px-3.5 py-1.5 font-medium hover:bg-paper"
          >
            ยกเลิก
          </button>
        )}
        <button
          type="button"
          onClick={send}
          disabled={!selected || sending}
          className="inline-flex items-center gap-1.5 rounded-sm border border-brand bg-brand px-3.5 py-1.5 font-medium text-surface hover:bg-brand-hover disabled:opacity-50"
        >
          <Truck aria-hidden="true" className="size-4" />
          {selected ? `ส่ง${firstName(selected.name)}ไปหน้างาน` : 'ส่งช่างไปหน้างาน'}
        </button>
      </div>
    </Panel>
  )
}
