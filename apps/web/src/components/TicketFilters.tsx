import { ChevronDown } from 'lucide-react'
import type { ContractTier, Customer } from '../lib/api'

type Option = { value: string; label: string }

type FilterProps = {
  name: string
  value: string
  options: Option[]
  onChange: (value: string) => void
}

const Filter = ({ name, value, options, onChange }: FilterProps) => (
  <span className="relative inline-flex items-center">
    <select
      aria-label={`ตัวกรอง${name}`}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="appearance-none rounded-sm border border-line-strong bg-surface py-1 pr-7 pl-2.5 text-sm hover:bg-paper"
    >
      <option value="">{name}: ทั้งหมด</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {name}: {option.label}
        </option>
      ))}
    </select>
    <ChevronDown
      aria-hidden="true"
      className="pointer-events-none absolute right-2 size-3.5 text-ink-2"
    />
  </span>
)

const TIER_OPTIONS: { value: ContractTier; label: string }[] = [
  { value: 'premium', label: 'Premium' },
  { value: 'standard', label: 'Standard' },
  { value: 'basic', label: 'Basic' }
]

type Props = {
  customers: Customer[]
  customerId: string
  tier: string
  onCustomerChange: (customerId: string) => void
  onTierChange: (tier: string) => void
}

// "สัญญา" บนหน้าคิวงานหมายถึงระดับสัญญา (tier)
export const TicketFilters = ({
  customers,
  customerId,
  tier,
  onCustomerChange,
  onTierChange
}: Props) => (
  <div className="flex flex-wrap items-center gap-2">
    <Filter
      name="ลูกค้า"
      value={customerId}
      options={customers.map((c) => ({ value: c.id, label: c.name }))}
      onChange={onCustomerChange}
    />
    <Filter name="สัญญา" value={tier} options={TIER_OPTIONS} onChange={onTierChange} />
    <span className="ml-auto text-sm text-ink-2">เรียงตาม: เวลาที่เหลือของ SLA (น้อยไปมาก)</span>
  </div>
)
