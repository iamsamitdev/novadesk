import { Phone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { CustomerPanel } from '../components/CustomerPanel'
import { DispatchPanel } from '../components/DispatchPanel'
import { NextSlaPanel } from '../components/NextSlaPanel'
import { SlaSteps } from '../components/SlaSteps'
import { PriorityBars, TIER_LABELS, TierBadge } from '../components/TicketBadges'
import { TicketHistory } from '../components/TicketHistory'
import { getJson, type TicketChannel, type TicketDetail } from '../lib/api'
import { formatReportedAt } from '../lib/format'

const TOAST_MS = 6000

const CHANNEL_TEXT: Record<TicketChannel, string> = {
  phone: 'แจ้งทางโทรศัพท์',
  email: 'แจ้งทางอีเมล',
  line: 'แจ้งทาง LINE',
  portal: 'แจ้งทาง Portal'
}

const TicketDetailView = ({ code }: { code: string }) => {
  const [ticket, setTicket] = useState<TicketDetail | null>(null)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [toast, setToast] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    getJson<TicketDetail>(`/api/tickets/${encodeURIComponent(code)}`, controller.signal)
      .then((data) => {
        setTicket(data)
        setError('')
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        setError(cause instanceof Error ? cause.message : 'โหลด Ticket ไม่สำเร็จ')
      })
    return () => controller.abort()
  }, [code, version])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), TOAST_MS)
    return () => clearTimeout(timer)
  }, [toast])

  const handleDispatched = (message: string) => {
    setToast(message)
    setVersion((current) => current + 1)
  }

  return (
    <div className="px-8 pt-6 pb-8">
      <nav aria-label="Breadcrumb" className="mb-2 text-sm text-ink-2">
        <Link to="/tickets" className="text-brand hover:underline">
          คิวงาน
        </Link>{' '}
        / {code}
      </nav>

      {error && (
        <p role="alert" className="rounded-md border border-line bg-surface px-4 py-3">
          {error}
        </p>
      )}
      {!ticket && !error && <p className="text-ink-2">กำลังโหลด Ticket...</p>}

      {ticket && (
        <>
          <header className="mb-4">
            <h1 className="text-xl font-semibold">{ticket.title}</h1>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-ink-2">
              {ticket.customer.name}
              <TierBadge tier={ticket.contract.tier} label={TIER_LABELS[ticket.contract.tier]} />
              <PriorityBars level={ticket.priority} showWord />
              <span className="inline-flex items-center gap-1">
                <Phone aria-hidden="true" className="size-3.5" />
                {ticket.channel ? CHANNEL_TEXT[ticket.channel] : 'รับแจ้ง'}{' '}
                {formatReportedAt(ticket.reportedAt)}
              </span>
            </div>
          </header>

          <div className="mb-6">
            <SlaSteps ticket={ticket} />
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_348px] items-start gap-6">
            <TicketHistory events={ticket.events} />
            <aside aria-label="รายละเอียด Ticket" className="grid gap-4">
              <NextSlaPanel ticket={ticket} />
              {ticket.requiresOnsite && ticket.status !== 'resolved' && (
                <DispatchPanel ticket={ticket} onDispatched={handleDispatched} />
              )}
              <CustomerPanel ticket={ticket} />
            </aside>
          </div>
        </>
      )}

      <p
        role="status"
        className={
          toast
            ? 'fixed right-8 bottom-8 rounded-md bg-ink px-4 py-3 font-medium text-surface shadow-lg'
            : 'sr-only'
        }
      >
        {toast}
      </p>
    </div>
  )
}

export const TicketDetailPage = () => {
  const { code = '' } = useParams()
  // key ทำให้ State เริ่มใหม่เมื่อเปลี่ยน Ticket
  return <TicketDetailView key={code} code={code} />
}
