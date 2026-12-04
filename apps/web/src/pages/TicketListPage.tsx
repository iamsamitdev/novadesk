import { Plus, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NewTicketDialog } from '../components/NewTicketDialog'
import { TicketFilters } from '../components/TicketFilters'
import { TicketTable } from '../components/TicketTable'
import { getJson, type Customer, type TicketListItem } from '../lib/api'

const SEARCH_DELAY_MS = 300

type State =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; items: TicketListItem[]; filtered: boolean }

const isTypingTarget = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || target.matches('input, textarea, select'))

const useDebounced = (value: string, delay: number) => {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

/** กด / เพื่อเริ่มค้นหา ยกเว้นตอนพิมพ์อยู่ กดร่วมปุ่มลัด หรือเปิด Dialog อยู่ */
const useSlashToFocus = () => {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.altKey || event.metaKey) return
      if (isTypingTarget(event.target) || document.querySelector('dialog[open]')) return
      event.preventDefault()
      ref.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
  return ref
}

const summary = (state: State) => {
  if (state.kind !== 'ready') return 'Ticket ที่ยังไม่ปิด'
  const contractCount = new Set(state.items.map((t) => t.contract.id)).size
  const scope = state.filtered ? 'ตรงกับการค้นหา' : 'Ticket ที่ยังไม่ปิด'
  if (state.items.length === 0) return `${scope} 0 รายการ`
  return `${scope} ${state.items.length} รายการ จากลูกค้า ${contractCount} สัญญา เรียงตามเวลาที่เหลือของ SLA ขั้นถัดไป`
}

export const TicketListPage = () => {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [customers, setCustomers] = useState<Customer[]>([])
  const [search, setSearch] = useState('')
  const [customerId, setCustomerId] = useState('')
  const [tier, setTier] = useState('')
  const [reloadCount, setReloadCount] = useState(0)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [createdCode, setCreatedCode] = useState('')
  const q = useDebounced(search.trim(), SEARCH_DELAY_MS)
  const searchRef = useSlashToFocus()

  // โหลดรายชื่อลูกค้าใหม่เมื่อเปิด Dialog เผื่อรอบก่อนโหลดไม่สำเร็จ
  useEffect(() => {
    const controller = new AbortController()
    getJson<{ items: Customer[] }>('/api/customers', controller.signal)
      .then((data) => setCustomers(data.items))
      .catch(() => {
        // รายการ Ticket แสดง Error ของ API ให้ผู้ใช้เห็นอยู่แล้ว
      })
    return () => controller.abort()
  }, [dialogOpen])

  // ยกเลิกคำขอเก่าเมื่อคำค้นหรือตัวกรองเปลี่ยน ผลที่มาช้าจึงไม่ทับผลใหม่
  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams(
      Object.entries({ q, customerId, tier }).filter(([, value]) => value !== '')
    )
    getJson<{ items: TicketListItem[] }>(`/api/tickets?${params}`, controller.signal)
      .then((data) => setState({ kind: 'ready', items: data.items, filtered: params.size > 0 }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const message = error instanceof Error ? error.message : 'โหลดรายการ Ticket ไม่สำเร็จ'
        setState({ kind: 'error', message })
      })
    return () => controller.abort()
  }, [q, customerId, tier, reloadCount])

  const openDialog = () => {
    setCreatedCode('')
    setDialogOpen(true)
  }

  const handleCreated = (code: string) => {
    setCreatedCode(code)
    setReloadCount((count) => count + 1)
  }

  return (
    <>
      <header className="flex items-center gap-4 border-b border-line bg-surface px-8 py-3">
        <div
          role="search"
          className="flex max-w-[480px] flex-1 items-center gap-2 rounded-sm border border-line-strong bg-paper px-3 py-1.5 focus-within:ring-3 focus-within:ring-brand/35"
        >
          <Search aria-hidden="true" className="size-4 text-ink-2" />
          <input
            ref={searchRef}
            type="search"
            maxLength={200}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="ค้นหา Ticket"
            aria-keyshortcuts="/"
            placeholder="ค้นหาเลข Ticket, เรื่อง, ลูกค้า หรือเลขสัญญา"
            className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-3 focus-visible:ring-0"
          />
          <kbd
            aria-hidden="true"
            className="rounded-sm border border-line-strong bg-surface px-1.5 font-sans text-xs text-ink-2"
          >
            /
          </kbd>
        </div>
        <button
          type="button"
          onClick={openDialog}
          className="inline-flex items-center gap-1.5 rounded-sm border border-brand bg-brand px-3.5 py-1.5 font-medium text-surface hover:bg-brand-hover"
        >
          <Plus aria-hidden="true" className="size-4" />
          รับแจ้งเหตุ
        </button>
      </header>

      <section className="grid gap-3 px-8 pt-6 pb-8">
        <header>
          <h1 className="text-xl font-semibold">คิวงาน</h1>
          <p className="text-sm text-ink-2">{summary(state)}</p>
        </header>

        <p
          role="status"
          className={
            createdCode ? 'rounded-md border border-brand bg-brand-soft px-4 py-2' : 'sr-only'
          }
        >
          {createdCode && `รับแจ้งเหตุแล้ว ${createdCode}`}
        </p>

        <TicketFilters
          customers={customers}
          customerId={customerId}
          tier={tier}
          onCustomerChange={setCustomerId}
          onTierChange={setTier}
        />

        {state.kind === 'loading' && <p className="text-ink-2">กำลังโหลดรายการ Ticket...</p>}

        {state.kind === 'error' && (
          <p role="alert" className="rounded-md border border-line bg-surface px-4 py-3">
            {state.message}
          </p>
        )}

        {state.kind === 'ready' &&
          (state.items.length > 0 ? (
            <TicketTable items={state.items} />
          ) : (
            <p className="rounded-md border border-line bg-surface px-4 py-8 text-center text-ink-2">
              {state.filtered
                ? 'ไม่พบ Ticket ที่ตรงกับการค้นหา ลองคำค้นอื่นหรือล้างตัวกรอง'
                : 'ไม่มี Ticket ที่ยังไม่ปิด กด "รับแจ้งเหตุ" เมื่อมีเหตุใหม่'}
            </p>
          ))}
      </section>

      {dialogOpen && (
        <NewTicketDialog
          customers={customers}
          onClose={() => setDialogOpen(false)}
          onCreated={handleCreated}
        />
      )}
    </>
  )
}
