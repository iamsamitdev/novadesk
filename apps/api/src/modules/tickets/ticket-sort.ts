// ลำดับของรายการ Ticket

type SortableRow = {
  code: string
  sla: { state: string; remainingMinutes: number }
}

const codeNumber = (code: string) => Number(code.slice(code.indexOf('-') + 1))

const isPaused = (row: SortableRow) => Number(row.sla.state === 'paused')

/** คิวงาน: เวลาที่เหลือน้อยไปมาก หยุดนับอยู่ท้าย เวลาเท่ากันเรียงตามเลข */
export const sortBySlaRemaining = <T extends SortableRow>(rows: T[]) =>
  rows.toSorted(
    (a, b) =>
      isPaused(a) - isPaused(b) ||
      a.sla.remainingMinutes - b.sla.remainingMinutes ||
      codeNumber(a.code) - codeNumber(b.code)
  )

/** Ticket ที่ปิดแล้ว: เลขใหม่ไปเก่า */
export const sortByNewest = <T extends SortableRow>(rows: T[]) =>
  rows.toSorted((a, b) => codeNumber(b.code) - codeNumber(a.code))
