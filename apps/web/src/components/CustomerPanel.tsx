import { Building2, Calendar, FileText, MapPin, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { TicketDetail } from '../lib/api'
import { formatDate } from '../lib/format'
import { Panel } from './Panel'
import { TIER_LABELS, TierBadge } from './TicketBadges'

const Row = ({
  icon: Icon,
  label,
  children
}: {
  icon: LucideIcon
  label: string
  children: ReactNode
}) => (
  <>
    <dt className="flex items-center gap-1.5 text-ink-2">
      <Icon aria-hidden="true" className="size-3.5" />
      {label}
    </dt>
    <dd>{children}</dd>
  </>
)

export const CustomerPanel = ({ ticket }: { ticket: TicketDetail }) => {
  const { contract } = ticket
  return (
    <Panel title="ลูกค้าและสัญญา">
      <dl className="grid grid-cols-[112px_1fr] gap-x-3 gap-y-2 text-sm">
        <Row icon={Building2} label="ลูกค้า">
          {ticket.customer.name}
        </Row>
        <Row icon={FileText} label="สัญญา">
          {contract.number} <TierBadge tier={contract.tier} label={TIER_LABELS[contract.tier]} />
        </Row>
        <Row icon={Calendar} label="เวลาบริการ">
          {contract.tier === 'premium' ? '24 ชม. ทุกวัน' : 'จ.-ศ. 08:30-17:30'}
        </Row>
        <Row icon={MapPin} label="หน้างาน">
          {ticket.site?.name ?? 'ยังไม่ระบุหน้างาน'}
        </Row>
        <Row icon={Calendar} label="สิ้นสุดสัญญา">
          {formatDate(contract.endDate)}
        </Row>
      </dl>
    </Panel>
  )
}
