import { User } from 'lucide-react'
import type { TicketListItem } from '../lib/api'

const AVATAR = 'inline-grid size-6.5 shrink-0 place-items-center rounded-full'

export const EngineerCell = ({ engineer }: { engineer: TicketListItem['engineer'] }) => (
  <span className="inline-flex items-center gap-2 whitespace-nowrap">
    {engineer ? (
      <>
        <span aria-hidden="true" className={`${AVATAR} bg-avatar text-2xs font-semibold`}>
          {engineer.initials}
        </span>
        {engineer.name}
      </>
    ) : (
      <>
        <span className={`${AVATAR} border border-dashed border-line-strong text-ink-2`}>
          <User aria-hidden="true" className="size-3.5" />
        </span>
        <span className="text-ink-2">ยังไม่มีช่าง</span>
      </>
    )}
  </span>
)
