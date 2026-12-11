import { describe, expect, it } from 'vitest'
import { etaMinutes, haversineKm, slaFit, sortSuggestions, travelStart } from './eta'

// เทสต์ฟังก์ชันคำนวณ ETA แบบ pure ตามสเปก docs/specs/dispatch.md ข้อ 3 และตัวอย่างข้อ 6

const OPD = { customerId: 'cus-vejthara', lat: 13.7645, lng: 100.5312 }
const RANGSIT = { customerId: 'cus-napalai-logis', lat: 14.0208, lng: 100.615 }
const SUKANYA_POSITION = { lat: 13.721, lng: 100.529 }
const OWN = { lat: 13.7563, lng: 100.5418 }

describe('AC-2: ระยะทาง Haversine', () => {
  it('ได้ 4.843 กม. จากตำแหน่งสุกัญญาถึงอาคารผู้ป่วยนอก', () => {
    expect(haversineKm(SUKANYA_POSITION, OPD)).toBeCloseTo(4.843, 3)
  })

  it('ได้ 29.900 กม. จากคลังสินค้ารังสิตถึงอาคารผู้ป่วยนอก', () => {
    expect(haversineKm(RANGSIT, OPD)).toBeCloseTo(29.9, 2)
  })

  it('ได้ 0 กม. เมื่อจุดเริ่มคือหน้างานเอง', () => {
    expect(haversineKm(OPD, OPD)).toBe(0)
  })

  it('ได้ระยะทางเท่ากันเมื่อสลับต้นทางกับปลายทาง', () => {
    expect(haversineKm(OPD, RANGSIT)).toBeCloseTo(haversineKm(RANGSIT, OPD), 9)
  })
})

describe('AC-2: เวลาเดินทางถึงหน้างานโดยประมาณ', () => {
  it.each([
    { km: 4.843, prep: 10, expected: 20 },
    { km: 29.9, prep: 40, expected: 100 }
  ])('ระยะ $km กม. เตรียมตัว $prep นาที ได้ ETA $expected นาที', ({ km, prep, expected }) => {
    expect(etaMinutes(km, prep)).toBe(expected)
  })

  it('เหลือเฉพาะเวลาเตรียมตัวเมื่อระยะทางเป็นศูนย์', () => {
    expect(etaMinutes(0, 10)).toBe(10)
    expect(etaMinutes(0, 40)).toBe(40)
  })

  it('ไม่ปัดเพิ่มเมื่อเวลาเดินทางลงตัวเป็นนาทีพอดี', () => {
    expect(etaMinutes(5, 10)).toBe(20)
    expect(etaMinutes(15, 40)).toBe(70)
  })

  it('ปัดเวลาเดินทางขึ้นจากระยะทางที่ยังไม่ปัดเป็นทศนิยม 1 ตำแหน่ง', () => {
    // 5.04 กม. = 10.08 นาที ปัดขึ้นเป็น 11 (ถ้าปัดเป็น 5.0 กม. ก่อนจะได้ 10 ซึ่งผิด)
    expect(etaMinutes(5.04, 10)).toBe(21)
  })
})

describe('AC-2 และ AC-3: จุดเริ่ม เวลาเตรียมตัว และ sameCustomer', () => {
  it('ช่างว่างเริ่มจากตำแหน่งล่าสุดของตัวเองและเตรียมตัว 10 นาที', () => {
    expect(travelStart({ status: 'available', ...OWN }, null, 'cus-vejthara')).toStrictEqual({
      from: OWN,
      prepMinutes: 10,
      sameCustomer: false
    })
  })

  it.each(['busy', 'en_route', 'onsite'] as const)(
    'ช่างสถานะ %s ที่ไม่มีหน้างานปัจจุบัน เริ่มจากตำแหน่งตัวเองและเตรียมตัว 40 นาที',
    (status) => {
      expect(travelStart({ status, ...OWN }, null, 'cus-vejthara')).toStrictEqual({
        from: OWN,
        prepMinutes: 40,
        sameCustomer: false
      })
    }
  )

  it.each(['en_route', 'onsite'] as const)(
    'ช่างสถานะ %s ของลูกค้ารายอื่น เริ่มจากตำแหน่งตัวเองและเตรียมตัว 40 นาที',
    (status) => {
      expect(travelStart({ status, ...OWN }, RANGSIT, 'cus-vejthara')).toStrictEqual({
        from: OWN,
        prepMinutes: 40,
        sameCustomer: false
      })
    }
  )

  it.each(['en_route', 'onsite'] as const)(
    'ช่างสถานะ %s ของลูกค้ารายเดียวกัน เริ่มจากหน้างานนั้นและเตรียมตัวเพียง 10 นาที',
    (status) => {
      expect(travelStart({ status, ...OWN }, OPD, 'cus-vejthara')).toStrictEqual({
        from: { lat: OPD.lat, lng: OPD.lng },
        prepMinutes: 10,
        sameCustomer: true
      })
    }
  )

  it('ช่างสถานะ busy ไม่นับเป็น sameCustomer แม้หน้างานปัจจุบันเป็นของลูกค้าเดียวกัน', () => {
    expect(travelStart({ status: 'busy', ...OWN }, OPD, 'cus-vejthara')).toStrictEqual({
      from: OWN,
      prepMinutes: 40,
      sameCustomer: false
    })
  })

  it('ช่างว่างไม่นับเป็น sameCustomer แม้ยังมีหน้างานของลูกค้าเดียวกันค้างอยู่', () => {
    expect(travelStart({ status: 'available', ...OWN }, OPD, 'cus-vejthara')).toStrictEqual({
      from: OWN,
      prepMinutes: 10,
      sameCustomer: false
    })
  })
})

describe('AC-4: เทียบ ETA กับเวลาที่เหลือของขั้นถึงหน้างาน', () => {
  it('ถือว่าทันและไม่มี lateByMinutes เมื่อ ETA น้อยกว่าเวลาที่เหลือ', () => {
    expect(slaFit(20, 25)).toStrictEqual({ fitsSla: true })
  })

  it('ถือว่าทันเมื่อ ETA เท่ากับเวลาที่เหลือพอดี', () => {
    expect(slaFit(25, 25)).toStrictEqual({ fitsSla: true })
  })

  it('บอกว่าช้า 1 นาทีเมื่อ ETA เกินเวลาที่เหลือ 1 นาที', () => {
    expect(slaFit(26, 25)).toStrictEqual({ fitsSla: false, lateByMinutes: 1 })
  })

  it('บอกว่าช้า 75 นาทีตามตัวอย่างของธนกร', () => {
    expect(slaFit(100, 25)).toStrictEqual({ fitsSla: false, lateByMinutes: 75 })
  })

  it('นับ ETA ทั้งหมดเป็นเวลาที่ช้าเมื่อเวลาที่เหลือเป็นศูนย์', () => {
    expect(slaFit(10, 0)).toStrictEqual({ fitsSla: false, lateByMinutes: 10 })
  })

  it('รวมเวลาที่เกินมาแล้วเข้าไปใน lateByMinutes เมื่อเวลาที่เหลือติดลบ', () => {
    expect(slaFit(10, -10)).toStrictEqual({ fitsSla: false, lateByMinutes: 20 })
  })

  it('ถือว่าทันทุกกรณีเมื่อไม่มีขั้นถึงหน้างานให้เทียบ (เวลาที่เหลือเป็น null)', () => {
    expect(slaFit(10_000, null)).toStrictEqual({ fitsSla: true })
  })
})

describe('AC-1 และ AC-3: การเรียงรายชื่อช่าง', () => {
  const row = (engineerId: string, eta: number, sameCustomer = false, fitsSla = true) => ({
    engineerId,
    etaMinutes: eta,
    sameCustomer,
    fitsSla
  })
  const ids = (items: { engineerId: string }[]) => items.map((item) => item.engineerId)

  it('เรียง ETA น้อยไปมากแบบตัวเลข ไม่ใช่แบบข้อความ', () => {
    const sorted = sortSuggestions([row('eng-a', 100), row('eng-b', 20), row('eng-c', 9)])

    expect(ids(sorted)).toEqual(['eng-c', 'eng-b', 'eng-a'])
  })

  it('เรียงตาม engineerId เมื่อ ETA เท่ากัน', () => {
    const sorted = sortSuggestions([row('eng-somchai', 15), row('eng-pimchanok', 15)])

    expect(ids(sorted)).toEqual(['eng-pimchanok', 'eng-somchai'])
  })

  it('ยกช่าง sameCustomer ที่ไปทันขึ้นก่อน แม้ ETA มากกว่าคนอื่น', () => {
    const sorted = sortSuggestions([row('eng-near', 15), row('eng-same', 89, true)])

    expect(ids(sorted)).toEqual(['eng-same', 'eng-near'])
  })

  it('ไม่ยกช่าง sameCustomer ที่ไปไม่ทันขึ้นก่อน', () => {
    const sorted = sortSuggestions([row('eng-same', 89, true, false), row('eng-near', 15)])

    expect(ids(sorted)).toEqual(['eng-near', 'eng-same'])
  })

  it('เรียง ETA แล้วตาม engineerId ภายในกลุ่ม sameCustomer ที่ไปทัน', () => {
    const sorted = sortSuggestions([
      row('eng-d', 5),
      row('eng-c', 30, true),
      row('eng-b', 20, true),
      row('eng-a', 30, true)
    ])

    expect(ids(sorted)).toEqual(['eng-b', 'eng-a', 'eng-c', 'eng-d'])
  })

  it('ได้ลำดับครบทุกคนตามตารางตัวอย่างข้อ 6', () => {
    const sorted = sortSuggestions([
      row('eng-thanakorn', 100, false, false),
      row('eng-somchai', 15),
      row('eng-piyanuch', 45, false, false),
      row('eng-malee', 77, false, false),
      row('eng-sukanya', 20),
      row('eng-pimchanok', 15),
      row('eng-anan', 45, false, false),
      row('eng-wichai', 10, true)
    ])

    expect(ids(sorted)).toEqual([
      'eng-wichai',
      'eng-pimchanok',
      'eng-somchai',
      'eng-sukanya',
      'eng-anan',
      'eng-piyanuch',
      'eng-malee',
      'eng-thanakorn'
    ])
  })

  it('คืนรายการว่างเมื่อไม่มีช่าง', () => {
    expect(sortSuggestions([])).toEqual([])
  })

  it('ไม่แก้ไขลำดับของรายการต้นฉบับ', () => {
    const input = [row('eng-b', 20), row('eng-a', 10)]

    sortSuggestions(input)

    expect(ids(input)).toEqual(['eng-b', 'eng-a'])
  })
})
