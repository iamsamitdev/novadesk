// ลำดับของรายการ Ticket

type SortableRow = {
  code: string
  sla: {
    state: string
    stage: 'ack' | 'onsite' | 'resolve' | null
    dueAt: { ack: string; onsite: string | null; resolve: string }
  }
}

const codeNumber = (code: string) => Number(code.slice(code.indexOf('-') + 1))

const isPaused = (row: SortableRow) => Number(row.sla.state === 'paused')

// เรียงด้วยเวลาครบกำหนดจริง เพราะ remainingMinutes ของ Standard และ Basic เป็นนาทีทำการ
// จึงเทียบกับ Premium ตรง ๆ ไม่ได้
const dueTime = ({ sla }: SortableRow) => {
  const due = sla.stage ? sla.dueAt[sla.stage] : null
  return due ? Date.parse(due) : Number.MAX_SAFE_INTEGER
}

/** คิวงาน: ครบกำหนดก่อนอยู่บน หยุดนับอยู่ท้าย เวลาเท่ากันเรียงตามเลข */
export const sortBySlaRemaining = <T extends SortableRow>(rows: T[]) =>
  rows.toSorted(
    (a, b) =>
      isPaused(a) - isPaused(b) ||
      dueTime(a) - dueTime(b) ||
      codeNumber(a.code) - codeNumber(b.code)
  )

/** Ticket ที่ปิดแล้ว: เลขใหม่ไปเก่า */
export const sortByNewest = <T extends SortableRow>(rows: T[]) =>
  rows.toSorted((a, b) => codeNumber(b.code) - codeNumber(a.code))
