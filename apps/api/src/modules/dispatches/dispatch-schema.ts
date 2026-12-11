import { z } from 'zod'
import { DISPATCH_STATUSES } from '../../db/schema'

const ENGINEER_REQUIRED = 'ต้องเลือกช่าง'

export const dispatchIdParam = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d*$/, 'รหัสการส่งช่างต้องเป็นจำนวนเต็มบวก')
    .transform(Number)
})

export const createDispatchInput = z.object(
  {
    engineerId: z.string({ error: ENGINEER_REQUIRED }).min(1, ENGINEER_REQUIRED)
  },
  { error: 'ต้องส่งข้อมูลการส่งช่างเป็น JSON object' }
)

export const updateDispatchInput = z.object(
  {
    status: z.enum(DISPATCH_STATUSES, {
      error: `สถานะต้องเป็น ${DISPATCH_STATUSES.join(', ')}`
    })
  },
  { error: 'ต้องส่งข้อมูลสถานะเป็น JSON object' }
)

export type CreateDispatchInput = z.infer<typeof createDispatchInput>
export type UpdateDispatchInput = z.infer<typeof updateDispatchInput>
