import type { CSSProperties } from 'react'
import type { SlaState, TicketDetail } from '../lib/api'
import { formatWhen } from '../lib/format'
import { Panel } from './Panel'

const LABEL_TEXT: Record<SlaState, string> = {
  ok: 'text-ink',
  risk: 'text-sla-risk',
  breach: 'text-sla-breach',
  paused: 'text-ink-2'
}

export const NextSlaPanel = ({ ticket }: { ticket: TicketDetail }) => {
  const { sla, slaDueAt } = ticket
  if (!sla.stage) return null

  const paused = sla.state === 'paused'
  const dueAt = slaDueAt[sla.stage]
  const aside = paused ? undefined : `${sla.stageName}ภายใน ${sla.target.replace('SLA ', '')}`

  return (
    <Panel title="SLA ขั้นถัดไป" aside={aside}>
      <p className={`mb-2 text-lg font-semibold tabular-nums ${LABEL_TEXT[sla.state]}`}>
        {paused ? `${sla.label} ${sla.target}` : sla.label}
      </p>
      <div
        className="fuse"
        data-state={sla.state}
        style={{ '--used': sla.usedPercent } as CSSProperties}
      >
        <div className="fuse-track" aria-hidden="true">
          <div className="fuse-fill" />
        </div>
        <div className="fuse-label">
          <span>รับแจ้ง {formatWhen(ticket.reportedAt)}</span>
          {!paused && dueAt && <span>ครบกำหนด {formatWhen(dueAt)}</span>}
        </div>
      </div>
    </Panel>
  )
}
