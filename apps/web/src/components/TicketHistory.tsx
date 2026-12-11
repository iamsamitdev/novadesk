import type { TicketEvent } from '../lib/api'
import { formatWhen, initialsOf } from '../lib/format'
import { Avatar } from './Avatar'

const Message = ({ event }: { event: TicketEvent }) => {
  const internal = event.kind === 'internal_note'
  return (
    <article className="grid grid-cols-[26px_1fr] gap-3">
      <Avatar initials={initialsOf(event.author)} />
      <div
        className={`rounded-md border px-4 py-3 ${internal ? 'border-note-line bg-note' : 'border-line bg-surface'}`}
      >
        <div className="mb-1 flex justify-between gap-3 text-sm text-ink-2">
          <b className="font-semibold text-ink">
            {event.author}
            {internal && ' (บันทึกภายใน)'}
          </b>
          <span className="tabular-nums">{formatWhen(event.createdAt)}</span>
        </div>
        <div className="grid max-w-[68ch] gap-2">
          {event.body.split('\n').map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
      </div>
    </article>
  )
}

export const TicketHistory = ({ events }: { events: TicketEvent[] }) => (
  <section aria-label="ประวัติการสนทนา" className="grid gap-4">
    {events.map((event) =>
      event.kind === 'system' ? (
        <p key={event.id} className="pl-9.5 text-sm text-ink-2">
          {event.body} · <span className="tabular-nums">{formatWhen(event.createdAt)}</span>
        </p>
      ) : (
        <Message key={event.id} event={event} />
      )
    )}
  </section>
)
