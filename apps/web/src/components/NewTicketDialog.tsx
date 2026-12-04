import { Plus } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  getJson,
  postJson,
  type Contract,
  type ContractTier,
  type Customer,
  type TicketChannel
} from '../lib/api'

const TIER_LABELS: Record<ContractTier, string> = {
  premium: 'Premium',
  standard: 'Standard',
  basic: 'Basic'
}

const PRIORITIES = [
  { value: '1', label: 'P1 วิกฤต' },
  { value: '2', label: 'P2 สูง' },
  { value: '3', label: 'P3 ปานกลาง' },
  { value: '4', label: 'P4 คำขอบริการ' }
]

const CHANNELS: { value: TicketChannel; label: string }[] = [
  { value: 'phone', label: 'โทรศัพท์' },
  { value: 'email', label: 'อีเมล' },
  { value: 'line', label: 'LINE' },
  { value: 'portal', label: 'Portal' }
]

const CONTROL =
  'w-full rounded-sm border border-line-strong bg-surface px-3 py-1.5 disabled:bg-paper disabled:text-ink-2'

// วันที่ YYYY-MM-DD เป็นแบบไทย เช่น 30 ก.ย. 2569
const thaiDate = new Intl.DateTimeFormat('th-TH', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})

// ข้อความตรวจข้อมูลของ API มีชื่อ field นำหน้า (เช่น "contractId: ต้องเลือกสัญญา") ผู้ใช้ไม่ต้องเห็น
const withoutFieldNames = (message: string) =>
  message.replace(/\b(customerId|contractId|title|priority|channel|requiresOnsite): /g, '')

const errorMessage = (error: unknown) =>
  error instanceof Error ? withoutFieldNames(error.message) : 'บันทึกไม่สำเร็จ ลองอีกครั้ง'

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="grid gap-1">
    <span className="text-sm text-ink-2">{label}</span>
    {children}
  </label>
)

type Props = {
  customers: Customer[]
  onClose: () => void
  onCreated: (code: string) => void
}

/** ฟอร์มรับแจ้งเหตุ แสดงเมื่อถูก mount และให้ API เป็นผู้ตรวจข้อมูลและสัญญา */
export const NewTicketDialog = ({ customers, onClose, onCreated }: Props) => {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const savingRef = useRef(false)
  const [customerId, setCustomerId] = useState('')
  const [contractId, setContractId] = useState('')
  const [title, setTitle] = useState('')
  const [priority, setPriority] = useState('')
  const [channel, setChannel] = useState('')
  const [requiresOnsite, setRequiresOnsite] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState<{ customerId: string; items: Contract[] }>({
    customerId: '',
    items: []
  })
  const contracts = loaded.customerId === customerId ? loaded.items : []

  useEffect(() => {
    const dialog = dialogRef.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])

  useEffect(() => {
    if (!customerId) return
    const controller = new AbortController()
    getJson<{ items: Contract[] }>(
      `/api/contracts?${new URLSearchParams({ customerId })}`,
      controller.signal
    )
      .then((data) => setLoaded({ customerId, items: data.items }))
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(cause))
      })
    return () => controller.abort()
  }, [customerId])

  const changeCustomer = (value: string) => {
    setCustomerId(value)
    setContractId('')
    setError('')
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (savingRef.current) return
    savingRef.current = true
    setSaving(true)
    setError('')
    try {
      const ticket = await postJson<{ code: string }>('/api/tickets', {
        customerId,
        contractId,
        title,
        priority: priority ? Number(priority) : undefined,
        channel: channel || undefined,
        requiresOnsite
      })
      onCreated(ticket.code)
      dialogRef.current?.close()
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="new-ticket-title"
      className="m-auto w-[520px] max-w-[calc(100vw-2rem)] rounded-md border border-line bg-surface p-0 text-ink backdrop:bg-ink/40"
    >
      <form noValidate onSubmit={submit} className="grid gap-4 p-6">
        <h2 id="new-ticket-title" className="text-lg font-semibold">
          รับแจ้งเหตุ
        </h2>

        <Field label="ลูกค้า">
          <select
            autoFocus
            value={customerId}
            onChange={(event) => changeCustomer(event.target.value)}
            className={CONTROL}
          >
            <option value="">เลือกลูกค้า</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="สัญญา">
          <select
            value={contractId}
            disabled={!customerId}
            onChange={(event) => setContractId(event.target.value)}
            className={CONTROL}
          >
            <option value="">{customerId ? 'เลือกสัญญา' : 'เลือกลูกค้าก่อน'}</option>
            {contracts.map((contract) => (
              <option key={contract.id} value={contract.id}>
                {contract.number} · {TIER_LABELS[contract.tier]} · สิ้นสุด{' '}
                {thaiDate.format(new Date(contract.endDate))}
              </option>
            ))}
          </select>
        </Field>

        <Field label="เรื่อง">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className={CONTROL}
          />
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="ระดับ">
            <select
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
              className={CONTROL}
            >
              <option value="">เลือกระดับ</option>
              {PRIORITIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="ช่องทางแจ้ง">
            <select
              value={channel}
              onChange={(event) => setChannel(event.target.value)}
              className={CONTROL}
            >
              <option value="">เลือกช่องทาง</option>
              {CHANNELS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={requiresOnsite}
            onChange={(event) => setRequiresOnsite(event.target.checked)}
            className="size-4 accent-brand"
          />
          ต้องไปหน้างาน
        </label>

        {error && (
          <p role="alert" className="rounded-sm border border-line-strong bg-paper px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded-sm border border-line-strong bg-surface px-3.5 py-1.5 hover:bg-paper"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-sm border border-brand bg-brand px-3.5 py-1.5 font-medium text-surface hover:bg-brand-hover disabled:opacity-60"
          >
            <Plus aria-hidden="true" className="size-4" />
            {saving ? 'กำลังบันทึก...' : 'รับแจ้งเหตุ'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
