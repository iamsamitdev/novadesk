import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { ZodError } from 'zod'

// รูปแบบ Error มาตรฐานของ NovaDesk: { error: { code, message } }
// message เป็นภาษาไทย บอกว่าเกิดอะไรขึ้นและต้องทำอะไรต่อ
export type ErrorBody = { error: { code: string; message: string } }

export class AppError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'AppError'
  }

  toBody(): ErrorBody {
    return { error: { code: this.code, message: this.message } }
  }
}

export const notFound = (message: string) => new AppError(404, 'NOT_FOUND', message)

/** ข้อมูลถูกรูปแบบ แต่ขัดกับกติกาของระบบ */
export const unprocessable = (code: string, message: string) => new AppError(422, code, message)

export const invalidJson = () =>
  new AppError(400, 'INVALID_JSON', 'อ่านข้อมูลไม่ได้ ตรวจว่าส่ง JSON ที่ถูกต้อง')

export const validationError = (error: ZodError) => {
  const detail = error.issues
    .map((issue) =>
      issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message
    )
    .join(', ')
  return new AppError(400, 'VALIDATION_ERROR', `ข้อมูลไม่ถูกต้อง ${detail}`)
}
