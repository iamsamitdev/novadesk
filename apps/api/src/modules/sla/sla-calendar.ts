// เวลาทำการของสัญญา Standard และ Basic: จ.-ศ. 08:30-17:30 เวลาประเทศไทย ยกเว้นวันหยุด

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const THAI_OFFSET = 7 * 60 * MINUTE
const OPEN = (8 * 60 + 30) * MINUTE
const CLOSE = (17 * 60 + 30) * MINUTE

export const BUSINESS_DAY_MINUTES = (CLOSE - OPEN) / MINUTE

export type Holidays = ReadonlySet<string>

// เวลาภายในไฟล์นี้เป็น "เวลาไทย" ในรูปมิลลิวินาที (บวก Offset แล้ว)
const dayStart = (local: number) => Math.floor(local / DAY) * DAY

const isWorkingDay = (start: number, holidays: Holidays) => {
  const date = new Date(start)
  const weekday = date.getUTCDay()
  return weekday !== 0 && weekday !== 6 && !holidays.has(date.toISOString().slice(0, 10))
}

/** นาทีทำการระหว่างสองเวลา ติดลบเมื่อ to อยู่ก่อน from */
export const businessMinutesBetween = (from: Date, to: Date, holidays: Holidays): number => {
  if (to < from) return -businessMinutesBetween(to, from, holidays)
  const start = from.getTime() + THAI_OFFSET
  const end = to.getTime() + THAI_OFFSET
  let total = 0
  for (let day = dayStart(start); day < end; day += DAY) {
    if (!isWorkingDay(day, holidays)) continue
    total += Math.max(0, Math.min(end, day + CLOSE) - Math.max(start, day + OPEN))
  }
  return total / MINUTE
}

/** เวลาที่ครบจำนวนนาทีทำการนับจาก from */
export const addBusinessMinutes = (from: Date, minutes: number, holidays: Holidays) => {
  const start = from.getTime() + THAI_OFFSET
  let left = minutes * MINUTE
  for (let day = dayStart(start); ; day += DAY) {
    if (!isWorkingDay(day, holidays)) continue
    const begin = Math.max(start, day + OPEN)
    const available = Math.max(0, day + CLOSE - begin)
    if (available > 0 && left <= available) return new Date(begin + left - THAI_OFFSET)
    left -= available
  }
}
