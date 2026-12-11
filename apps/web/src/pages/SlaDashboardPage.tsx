import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { EngineerCell } from '../components/EngineerCell'
import { SlaFuse } from '../components/SlaFuse'
import { TIER_LABELS, TierBadge } from '../components/TicketBadges'
import { getJson, type ContractTier, type SlaDashboard } from '../lib/api'
import { formatWhen } from '../lib/format'

const REFRESH_MS = 60_000

const SERVICE_HOURS: Record<ContractTier, string> = {
  premium: '24 ชม. ทุกวัน',
  standard: 'จ.-ศ. 08:30-17:30',
  basic: 'จ.-ศ. 08:30-17:30'
}

type State = { data: SlaDashboard | null; error: string }

/** โหลดใหม่ทุก 1 นาที ถ้ารอบใหม่ล้มเหลวยังแสดงข้อมูลเดิมพร้อมข้อความ Error */
const useDashboard = () => {
  const [state, setState] = useState<State>({ data: null, error: '' })

  useEffect(() => {
    const controller = new AbortController()
    const load = () =>
      getJson<SlaDashboard>('/api/sla/dashboard', controller.signal)
        .then((data) => setState({ data, error: '' }))
        .catch((error: unknown) => {
          if (controller.signal.aborted) return
          const message = error instanceof Error ? error.message : 'โหลดข้อมูล SLA ไม่สำเร็จ'
          setState((current) => ({ ...current, error: message }))
        })
    void load()
    const timer = setInterval(() => void load(), REFRESH_MS)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [])

  return state
}

const Card = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="rounded-md border border-line bg-surface px-4 py-3">
    <h2 className="text-sm text-ink-2">{title}</h2>
    {children}
  </section>
)

const Count = ({ value, tone }: { value: number; tone: string }) => (
  <p className="my-1">
    <span className={`text-2xl font-semibold tabular-nums ${value > 0 ? tone : ''}`}>{value}</span>
    <span className="ml-1.5 text-ink-2">Ticket</span>
  </p>
)

const Summary = ({ data }: { data: SlaDashboard }) => {
  const { compliance, breached, dueSoon, paused } = data
  return (
    <div className="grid grid-cols-4 gap-4">
      <Card title="ทำได้ตาม SLA (30 วัน)">
        <p className="my-1">
          <span className="text-2xl font-semibold tabular-nums">
            {compliance.percent === null ? '-' : `${compliance.percent}%`}
          </span>
          <span className="ml-1.5 text-ink-2">เป้าหมาย {compliance.targetPercent}%</span>
        </p>
        <div aria-hidden="true" className="relative h-1.5 rounded-sm bg-line">
          <div
            className="h-full rounded-sm bg-ink"
            style={{ width: `${compliance.percent ?? 0}%` }}
          />
          <div
            className="absolute -top-1 h-3.5 w-0.5 bg-ink"
            style={{ left: `${compliance.targetPercent}%` }}
          />
        </div>
      </Card>
      <Card title="เกิน SLA ตอนนี้">
        <Count value={breached.count} tone="text-sla-breach" />
        <p className="text-sm text-ink-2">
          {breached.longest ? `เกินนานที่สุด ${breached.longest}` : 'ไม่มีงานที่เกิน'}
        </p>
      </Card>
      <Card title="จะเกินภายใน 1 ชม.">
        <Count value={dueSoon.count} tone="text-sla-risk" />
        <p className="text-sm text-ink-2">ยังไม่มีช่าง {dueSoon.unassigned} รายการ</p>
      </Card>
      <Card title="หยุดนับ (รอลูกค้า)">
        <Count value={paused.count} tone="" />
        <p className="text-sm text-ink-2">
          {paused.longest ? `นานที่สุด ${paused.longest}` : 'ไม่มีข้อมูลเวลาที่เริ่มหยุด'}
        </p>
      </Card>
    </div>
  )
}

const ACCENT = {
  risk: 'shadow-[inset_3px_0_0_var(--color-sla-risk)]',
  breach: 'shadow-[inset_3px_0_0_var(--color-sla-breach)]'
}

const Urgent = ({ items }: { items: SlaDashboard['urgent'] }) => (
  <section className="rounded-md border border-line bg-surface">
    <div className="flex items-center justify-between border-b border-line px-4 py-3">
      <h2 className="font-semibold">ต้องจัดการก่อน</h2>
      <Link to="/tickets" className="text-brand hover:underline">
        ดูในคิวงาน
      </Link>
    </div>
    {items.length === 0 ? (
      <p className="px-4 py-8 text-center text-ink-2">
        ไม่มี Ticket ที่เกินหรือใกล้เกิน SLA ดูงานทั้งหมดในคิวงาน
      </p>
    ) : (
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Ticket ที่เกินและใกล้เกิน SLA</caption>
        <tbody>
          {items.map((ticket) => (
            <tr
              key={ticket.id}
              className={`border-b border-line last:border-b-0 hover:bg-row-hover ${
                ticket.sla.state === 'breach' ? ACCENT.breach : ACCENT.risk
              }`}
            >
              <td className="w-[84px] px-4 py-3 text-sm whitespace-nowrap text-ink-2">
                {ticket.code}
              </td>
              <td className="px-3 py-3">
                <Link to={`/tickets/${ticket.code}`} className="font-medium hover:underline">
                  {ticket.title}
                </Link>
                <div className="text-sm text-ink-2">
                  {ticket.customer.name}, P{ticket.priority}
                </div>
              </td>
              <td className="w-[100px] px-3 py-3">
                <TierBadge tier={ticket.contract.tier} label={ticket.contract.tierLabel} />
              </td>
              <td className="w-[180px] px-3 py-3">
                {!ticket.engineer && ticket.requiresOnsite ? (
                  <Link to={`/tickets/${ticket.code}`} className="text-brand hover:underline">
                    ส่งช่าง
                  </Link>
                ) : (
                  <EngineerCell engineer={ticket.engineer} />
                )}
              </td>
              <td className="w-[300px] px-4 py-3">
                <SlaFuse
                  state={ticket.sla.state}
                  usedPercent={ticket.sla.usedPercent}
                  label={ticket.sla.label}
                  target={ticket.sla.target}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    )}
  </section>
)

const Targets = ({ targets }: { targets: SlaDashboard['targets'] }) => (
  <section className="rounded-md border border-line bg-surface">
    <h2 className="border-b border-line px-4 py-3 font-semibold">SLA ตามระดับสัญญา</h2>
    <table className="w-full border-collapse text-left text-sm">
      <thead className="border-b border-line text-ink-2">
        <tr>
          {['สัญญา', 'ตอบรับ', 'ถึงหน้างาน', 'แก้ไขเสร็จ'].map((label) => (
            <th key={label} className="px-4 py-2 font-medium">
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {targets.map((row) => (
          <tr key={row.tier} className="border-b border-line align-top">
            <td className="px-4 py-2">
              <TierBadge tier={row.tier} label={TIER_LABELS[row.tier]} />
              <div className="text-xs text-ink-2">{SERVICE_HOURS[row.tier]}</div>
            </td>
            <td className="px-4 py-2">{row.ack}</td>
            <td className="px-4 py-2">{row.onsite}</td>
            <td className="px-4 py-2">{row.resolve}</td>
          </tr>
        ))}
      </tbody>
    </table>
    <p className="px-4 py-2.5 text-sm text-ink-2">
      คำขอบริการ (P4) ทุกสัญญา: แก้ไขเสร็จภายใน 3 วันทำการ ไม่มีขั้นถึงหน้างาน
    </p>
  </section>
)

export const SlaDashboardPage = () => {
  const { data, error } = useDashboard()

  return (
    <section className="grid gap-6 px-8 pt-6 pb-8">
      <header>
        <h1 className="text-xl font-semibold">SLA วันนี้</h1>
        <p className="text-sm text-ink-2">
          ลูกค้าทุกสัญญา
          {data && ` ข้อมูล ณ ${formatWhen(data.asOf)}`} อัปเดตทุก 1 นาที
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-md border border-line bg-surface px-4 py-3">
          {error}
        </p>
      )}
      {!data && !error && <p className="text-ink-2">กำลังโหลดข้อมูล SLA...</p>}

      {data && (
        <>
          <Summary data={data} />
          <Urgent items={data.urgent} />
          <Targets targets={data.targets} />
        </>
      )}
    </section>
  )
}
