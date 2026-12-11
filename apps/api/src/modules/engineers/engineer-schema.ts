import { z } from 'zod'
import { ENGINEER_TEAMS } from '../../db/schema'

export const engineerIdParam = z.object({
  id: z.string().min(1, 'ต้องระบุรหัสช่าง')
})

export const engineerListQuery = z.object({
  team: z.enum(ENGINEER_TEAMS, { error: `ต้องเป็น ${ENGINEER_TEAMS.join(', ')}` }).optional()
})

export type EngineerListQuery = z.infer<typeof engineerListQuery>
