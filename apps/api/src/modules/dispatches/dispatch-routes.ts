import { Hono } from 'hono'
import type { Db } from '../../db/client'
import { invalidJson } from '../../lib/errors'
import { parseOrThrow } from '../../lib/validate'
import { ticketCodeParam } from '../tickets/ticket-schema'
import { createDispatchInput, dispatchIdParam, updateDispatchInput } from './dispatch-schema'
import { createDispatch, suggestEngineers, updateDispatch } from './dispatch-service'

const rejectInvalidJson = (): never => {
  throw invalidJson()
}

/** Route ใต้ /api/tickets */
export const ticketDispatchRoutes = (db: Db, now: () => Date) =>
  new Hono()
    .get('/:code/engineer-suggestions', async (c) => {
      const { code } = parseOrThrow(ticketCodeParam, c.req.param())
      return c.json(await suggestEngineers(db, code, now()))
    })
    .post('/:code/dispatches', async (c) => {
      const { code } = parseOrThrow(ticketCodeParam, c.req.param())
      const body: unknown = await c.req.json().catch(rejectInvalidJson)
      const input = parseOrThrow(createDispatchInput, body)
      return c.json(await createDispatch(db, code, input, now()), 201)
    })

/** Route ใต้ /api/dispatches */
export const dispatchRoutes = (db: Db, now: () => Date) =>
  new Hono().patch('/:id', async (c) => {
    const { id } = parseOrThrow(dispatchIdParam, c.req.param())
    const body: unknown = await c.req.json().catch(rejectInvalidJson)
    const input = parseOrThrow(updateDispatchInput, body)
    return c.json(await updateDispatch(db, id, input, now()))
  })
