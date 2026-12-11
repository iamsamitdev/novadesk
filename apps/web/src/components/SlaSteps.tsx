import { Check } from 'lucide-react'
import type { SlaStage, SlaState, TicketDetail } from '../lib/api'
import { formatWhen } from '../lib/format'

const CURRENT_ACCENT: Record<SlaState, string> = {
  ok: 'shadow-[inset_0_3px_0_var(--color-sla-ok)]',
  risk: 'shadow-[inset_0_3px_0_var(--color-sla-risk)]',
  breach: 'shadow-[inset_0_3px_0_var(--color-sla-breach)]',
  paused: 'shadow-[inset_0_3px_0_var(--color-sla-paused)]'
}

const CURRENT_TEXT: Record<SlaState, string> = {
  ok: 'text-sla-ok',
  risk: 'text-sla-risk',
  breach: 'text-sla-breach',
  paused: 'text-ink-2'
}

type Step = {
  stage: SlaStage | 'reported'
  name: string
  doneAt: string | null
  dueAt: string | null
}

const buildSteps = (ticket: TicketDetail): Step[] => {
  const { slaDueAt } = ticket
  const onsite: Step[] = slaDueAt.onsite
    ? [{ stage: 'onsite', name: 'ถึงหน้างาน', doneAt: ticket.onsiteAt, dueAt: slaDueAt.onsite }]
    : []
  return [
    { stage: 'reported', name: 'รับแจ้ง', doneAt: ticket.reportedAt, dueAt: null },
    { stage: 'ack', name: 'ตอบรับ', doneAt: ticket.acknowledgedAt, dueAt: slaDueAt.ack },
    ...onsite,
    { stage: 'resolve', name: 'แก้ไขเสร็จ', doneAt: ticket.resolvedAt, dueAt: slaDueAt.resolve }
  ]
}

const isLate = (step: Step) =>
  step.doneAt !== null && step.dueAt !== null && step.doneAt > step.dueAt

const StepDetail = ({ step, ticket }: { step: Step; ticket: TicketDetail }) => {
  const { sla } = ticket

  if (step.doneAt) {
    return (
      <span className="block text-sm text-ink-2 tabular-nums">
        {formatWhen(step.doneAt)}
        {step.dueAt &&
          (isLate(step) ? (
            <span className="text-sla-breach"> เกิน SLA</span>
          ) : (
            step.stage !== 'reported' && ` ภายใน ${sla.targets[step.stage].replace('SLA ', '')}`
          ))}
      </span>
    )
  }

  if (step.stage === sla.stage) {
    const remaining = sla.label.replace(`${sla.stageName} `, '')
    return (
      <span className={`block text-sm font-semibold tabular-nums ${CURRENT_TEXT[sla.state]}`}>
        {sla.state === 'paused' || !step.dueAt
          ? `${sla.label} ${sla.target}`
          : `ภายใน ${formatWhen(step.dueAt)} ${remaining}`}
      </span>
    )
  }

  return (
    <span className="block text-sm text-ink-2 tabular-nums">
      {step.dueAt && `ภายใน ${formatWhen(step.dueAt)}`}
    </span>
  )
}

export const SlaSteps = ({ ticket }: { ticket: TicketDetail }) => (
  <ol
    aria-label="ขั้น SLA"
    className="grid auto-cols-fr grid-flow-col divide-x divide-line rounded-md border border-line bg-surface"
  >
    {buildSteps(ticket).map((step) => {
      const current = !step.doneAt && step.stage === ticket.sla.stage
      return (
        <li
          key={step.stage}
          aria-current={current ? 'step' : undefined}
          className={`px-4 py-3 ${current ? CURRENT_ACCENT[ticket.sla.state] : ''}`}
        >
          <b className="flex items-center gap-1 font-semibold">
            {step.name}
            {step.doneAt && !isLate(step) && (
              <Check aria-label="ผ่านแล้ว" className="size-4 text-sla-ok" />
            )}
          </b>
          <StepDetail step={step} ticket={ticket} />
        </li>
      )
    })}
  </ol>
)
