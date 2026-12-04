import { z } from 'zod'
import { CONTRACT_TIERS, TICKET_CHANNELS, TICKET_STATUSES } from '../../db/schema'

export const ticketCodeParam = z.object({
  code: z.string().regex(/^ND-\d+$/, 'เลข Ticket ต้องอยู่ในรูปแบบ ND-1234')
})

const CUSTOMER_REQUIRED = 'ต้องเลือกลูกค้า'
const CONTRACT_REQUIRED = 'ต้องเลือกสัญญา'
const TITLE_REQUIRED = 'ต้องระบุเรื่อง'
const PRIORITY_REQUIRED = 'ต้องเลือกระดับความสำคัญ P1 ถึง P4'
const SITE_INVALID = 'เลือกหน้างานจากรายการของลูกค้า'

// ตัวกรองที่เป็นค่าว่าง เช่น ?status= ถือว่าไม่ได้ส่ง
const dropBlankValues = (query: unknown) =>
  Object.fromEntries(
    Object.entries(query as Record<string, string>).filter(([, value]) => value.trim() !== '')
  )

export const listTicketsQuery = z.preprocess(
  dropBlankValues,
  z.object({
    q: z.string().trim().max(200, 'คำค้นยาวเกิน 200 ตัวอักษร ย่อให้สั้นลง').optional(),
    status: z.enum(TICKET_STATUSES, { error: 'ไม่รู้จักสถานะที่เลือก เลือกสถานะจากรายการ' }).optional(),
    tier: z
      .enum(CONTRACT_TIERS, {
        error: 'ไม่รู้จักระดับสัญญาที่เลือก เลือก premium, standard หรือ basic'
      })
      .optional(),
    customerId: z.string().optional()
  })
)

export type ListTicketsQuery = z.infer<typeof listTicketsQuery>

export const createTicketInput = z.object(
  {
    customerId: z.string({ error: CUSTOMER_REQUIRED }).min(1, CUSTOMER_REQUIRED),
    contractId: z.string({ error: CONTRACT_REQUIRED }).min(1, CONTRACT_REQUIRED),
    siteId: z.string({ error: SITE_INVALID }).min(1, SITE_INVALID).optional(),
    title: z
      .string({ error: TITLE_REQUIRED })
      .trim()
      .min(1, TITLE_REQUIRED)
      .max(200, 'เรื่องยาวเกิน 200 ตัวอักษร ย่อให้สั้นลง'),
    description: z
      .string({ error: 'รายละเอียดต้องเป็นข้อความ' })
      .max(5000, 'รายละเอียดยาวเกิน 5000 ตัวอักษร ย่อให้สั้นลง')
      .optional(),
    priority: z
      .number({ error: PRIORITY_REQUIRED })
      .int(PRIORITY_REQUIRED)
      .min(1, PRIORITY_REQUIRED)
      .max(4, PRIORITY_REQUIRED),
    channel: z.enum(TICKET_CHANNELS, {
      error: 'ต้องเลือกช่องทางแจ้ง: โทรศัพท์ อีเมล LINE หรือ Portal'
    }),
    requiresOnsite: z.boolean({ error: 'ระบุว่าต้องไปหน้างานหรือไม่ (true หรือ false)' }).default(false)
  },
  { error: 'ต้องส่งข้อมูล Ticket เป็น JSON object' }
)

export type CreateTicketInput = z.infer<typeof createTicketInput>
