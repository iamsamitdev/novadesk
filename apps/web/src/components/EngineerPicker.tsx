import { ChevronDown, User } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react'
import type { EngineerSuggestion } from '../lib/api'
import { Avatar } from './Avatar'

export type EngineerOption = EngineerSuggestion & { activity: string }

type Props = {
  engineers: EngineerOption[]
  /** ช่างที่แสดงในช่องเลือก (ที่เลือกไว้หรือที่รับผิดชอบอยู่) */
  value: { name: string; initials: string } | null
  selectedId: string | null
  /** false เมื่อ Ticket ไม่มีขั้นถึงหน้างานให้เทียบ */
  showSla: boolean
  onSelect: (engineerId: string) => void
}

const EtaCell = ({ engineer, showSla }: { engineer: EngineerOption; showSla: boolean }) => (
  <span
    className={`text-right text-sm leading-tight font-semibold tabular-nums ${engineer.fitsSla ? 'text-ink' : 'text-sla-breach'}`}
  >
    {engineer.etaMinutes} นาที
    {showSla && (
      <small
        className={`block text-xs font-medium ${engineer.fitsSla ? 'text-ink-2' : 'text-sla-breach'}`}
      >
        {engineer.fitsSla ? 'ทัน SLA' : `ไม่ทัน ${engineer.lateByMinutes} นาที`}
      </small>
    )}
  </span>
)

export const EngineerPicker = ({ engineers, value, selectedId, showSla, onSelect }: Props) => {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const id = useId()
  const optionId = (index: number) => `${id}-option-${index}`

  useEffect(() => {
    if (open) listRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (open)
      document.getElementById(`${id}-option-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
  }, [open, activeIndex, id])

  const openList = () => {
    const selected = engineers.findIndex((e) => e.engineerId === selectedId)
    setActiveIndex(Math.max(selected, 0))
    setOpen(true)
  }

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }

  const choose = (index: number) => {
    const engineer = engineers[index]
    if (engineer) onSelect(engineer.engineerId)
    close()
  }

  const onButtonKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    openList()
  }

  const onListKeyDown = (event: KeyboardEvent) => {
    const last = engineers.length - 1
    const moves: Record<string, number> = {
      ArrowDown: Math.min(activeIndex + 1, last),
      ArrowUp: Math.max(activeIndex - 1, 0),
      Home: 0,
      End: last
    }
    const next = moves[event.key]
    if (next !== undefined) {
      event.preventDefault()
      setActiveIndex(next)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      choose(activeIndex)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }

  const onBlur = (event: FocusEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }

  return (
    <div onBlur={onBlur}>
      <div id={`${id}-label`} className="mb-1 text-sm text-ink-2">
        ช่างผู้รับผิดชอบ
      </div>
      <button
        ref={buttonRef}
        id={`${id}-button`}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-button`}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onButtonKeyDown}
        className="flex w-full items-center justify-between rounded-sm border border-line-strong bg-surface px-2.5 py-1 aria-expanded:border-brand aria-expanded:ring-3 aria-expanded:ring-brand/35"
      >
        <span className="inline-flex items-center gap-2">
          {value ? (
            <Avatar initials={value.initials} />
          ) : (
            <span className="inline-grid size-6.5 place-items-center rounded-full border border-dashed border-line-strong text-ink-2">
              <User aria-hidden="true" className="size-3.5" />
            </span>
          )}
          {value ? value.name : 'ยังไม่มีช่าง'}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={`size-4 text-ink-2 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div className="mt-2 rounded-md border border-line-strong bg-surface">
          <div className="px-3 pt-2 text-xs text-ink-2">เรียงตามเวลาเดินทางถึงหน้างานโดยประมาณ</div>
          <ul
            ref={listRef}
            role="listbox"
            tabIndex={-1}
            aria-label="เลือกช่าง"
            aria-activedescendant={optionId(activeIndex)}
            onKeyDown={onListKeyDown}
            className="max-h-44 overflow-y-auto p-1 focus-visible:ring-0"
          >
            {engineers.map((engineer, index) => (
              <li
                key={engineer.engineerId}
                id={optionId(index)}
                role="option"
                aria-selected={index === activeIndex}
                onMouseMove={() => setActiveIndex(index)}
                onClick={() => choose(index)}
                className="grid cursor-pointer grid-cols-[26px_1fr_auto] items-center gap-2 rounded-sm px-2 py-1.5 aria-selected:bg-brand-soft"
              >
                <Avatar initials={engineer.initials} />
                <span>
                  {engineer.name}
                  <small className="block text-xs leading-snug text-ink-2">
                    {engineer.activity}
                  </small>
                </span>
                <EtaCell engineer={engineer} showSla={showSla} />
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-3 py-2 text-xs text-ink-2">
            กด Enter เพื่อเลือก, Esc เพื่อปิด
          </div>
        </div>
      )}
    </div>
  )
}
