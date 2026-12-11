// รูปแบบวันและเวลาบนหน้าจอ (เวลาประเทศไทย ปีพุทธศักราช)

const TIME_ZONE = 'Asia/Bangkok'

const timeFormat = new Intl.DateTimeFormat('th-TH', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit'
})
const shortDateFormat = new Intl.DateTimeFormat('th-TH', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short'
})
const dateFormat = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  year: 'numeric'
})

export const formatDate = (value: string) => dateFormat.format(new Date(value))

const isToday = (date: Date) => shortDateFormat.format(date) === shortDateFormat.format(new Date())

/** เวลา เช่น "12:45" ถ้าไม่ใช่วันนี้จะมีวันที่นำหน้า */
export const formatWhen = (iso: string) => {
  const date = new Date(iso)
  const time = timeFormat.format(date)
  return isToday(date) ? time : `${shortDateFormat.format(date)} ${time}`
}

export const formatReportedAt = (iso: string) =>
  isToday(new Date(iso)) ? `วันนี้ ${formatWhen(iso)}` : formatWhen(iso)

export const firstName = (name: string) => name.split(' ')[0] ?? name

/** อักษรย่อ 2 ตัวจากชื่อและนามสกุล ข้ามสระหน้า */
export const initialsOf = (name: string) =>
  name
    .split(' ')
    .slice(0, 2)
    .map((word) => word.replace(/^[เแโใไ]/, '').charAt(0))
    .join('')
