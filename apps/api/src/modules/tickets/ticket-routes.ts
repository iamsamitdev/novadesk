import { Hono } from 'hono'
import type { Db } from '../../db/client'
import { invalidJson } from '../../lib/errors'
import { parseOrThrow } from '../../lib/validate'
import { createTicketInput, listTicketsQuery, ticketCodeParam } from './ticket-schema'
import { createTicket, getTicketByCode, listTickets } from './ticket-service'

export const ticketRoutes = (db: Db, now: () => Date) =>
  new Hono()
    .get('/', async (c) => {
      const filter = parseOrThrow(listTicketsQuery, c.req.query())
      const items = await listTickets(db, filter, now())
      return c.json({ items, total: items.length })
    })
    .post('/', async (c) => {
      const body: unknown = await c.req.json().catch(() => {
        throw invalidJson()
      })
      const input = parseOrThrow(createTicketInput, body)
      return c.json(await createTicket(db, input, now()), 201)
    })
    .get('/:code', async (c) => {
      const { code } = parseOrThrow(ticketCodeParam, c.req.param())
      return c.json(await getTicketByCode(db, code, now()))
    })
