import { Hono } from 'hono'
import type { Db } from '../../db/client'
import { parseOrThrow } from '../../lib/validate'
import { dashboardQuery } from './sla-schema'
import { getSlaDashboard } from './sla-service'

export const slaRoutes = (db: Db, now: () => Date) =>
  new Hono().get('/dashboard', async (c) => {
    parseOrThrow(dashboardQuery, c.req.query())
    return c.json(await getSlaDashboard(db, now()))
  })
