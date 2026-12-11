import type { EngineerStatus } from '../../db/schema'

// กติกาการแนะนำช่างตาม docs/specs/dispatch.md ข้อ 3 (ฟังก์ชันล้วน ไม่แตะฐานข้อมูล)

const EARTH_RADIUS_KM = 6371
const SPEED_KMH = 30
const PREP_READY_MINUTES = 10
const PREP_BUSY_MINUTES = 40

type Point = { lat: number; lng: number }

const toRadians = (degrees: number) => (degrees * Math.PI) / 180

/** ระยะทางแบบ Haversine เป็นกิโลเมตร (ไม่ปัด) */
export const haversineKm = (from: Point, to: Point) => {
  const a =
    Math.sin(toRadians(to.lat - from.lat) / 2) ** 2 +
    Math.cos(toRadians(from.lat)) *
      Math.cos(toRadians(to.lat)) *
      Math.sin(toRadians(to.lng - from.lng) / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a))
}

export const etaMinutes = (km: number, prepMinutes: number) =>
  Math.ceil((km * 60) / SPEED_KMH) + prepMinutes

/**
 * จุดเริ่มและเวลาเตรียมตัวของช่าง ช่างที่กำลังไปหรืออยู่หน้างานของลูกค้ารายเดียวกัน
 * เริ่มจากหน้างานนั้นและใช้เวลาเตรียมตัวเท่าช่างว่าง
 */
export const travelStart = (
  engineer: Point & { status: EngineerStatus },
  currentSite: (Point & { customerId: string }) | null,
  ticketCustomerId: string
) => {
  const travellingOrOnsite = engineer.status === 'en_route' || engineer.status === 'onsite'
  const site = travellingOrOnsite && currentSite?.customerId === ticketCustomerId && currentSite
  const origin = site || engineer
  return {
    from: { lat: origin.lat, lng: origin.lng },
    prepMinutes: site || engineer.status === 'available' ? PREP_READY_MINUTES : PREP_BUSY_MINUTES,
    sameCustomer: Boolean(site)
  }
}

/** เทียบ ETA กับเวลาที่เหลือของขั้นถึงหน้างาน (null = ไม่มีขั้นให้เทียบ) */
export const slaFit = (eta: number, remainingMinutes: number | null) =>
  remainingMinutes === null || eta <= remainingMinutes
    ? { fitsSla: true as const }
    : { fitsSla: false as const, lateByMinutes: eta - remainingMinutes }

type Sortable = {
  engineerId: string
  etaMinutes: number
  sameCustomer: boolean
  fitsSla: boolean
}

const isPreferred = (item: Sortable) => item.sameCustomer && item.fitsSla

/** ช่างของลูกค้าเดียวกันที่ไปทันขึ้นก่อน จากนั้นเรียง ETA แล้วตามรหัสช่าง */
export const sortSuggestions = <T extends Sortable>(items: readonly T[]): T[] =>
  [...items].sort(
    (a, b) =>
      Number(isPreferred(b)) - Number(isPreferred(a)) ||
      a.etaMinutes - b.etaMinutes ||
      a.engineerId.localeCompare(b.engineerId)
  )
