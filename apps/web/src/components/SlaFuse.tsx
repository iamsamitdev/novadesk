import type { CSSProperties } from 'react'
import type { SlaState } from '../lib/api'

type Props = {
  state: SlaState
  usedPercent: number
  label: string
  target: string
}

// แถบสัดส่วนเวลาที่ใช้ไปของ SLA ขั้นถัดไป มีข้อความกำกับเสมอ (design.md หัวข้อ 4)
export const SlaFuse = ({ state, usedPercent, label, target }: Props) => (
  <div className="fuse" data-state={state} style={{ '--used': usedPercent } as CSSProperties}>
    <div className="fuse-track" aria-hidden="true">
      <div className="fuse-fill" />
    </div>
    <div className="fuse-label">
      <strong>{label}</strong>
      <span>{target}</span>
    </div>
  </div>
)
