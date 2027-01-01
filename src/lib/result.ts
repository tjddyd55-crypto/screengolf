export type Ok<T> = { ok: true; data: T };
export type Err = { ok: false; code: string; message: string; retryAfterSec?: number };
export type Result<T> = Ok<T> | Err;

export function ok<T>(data: T): Ok<T> {
  return { ok: true, data };
}

export function fail(code: string, message: string, retryAfterSec?: number): Err {
  return retryAfterSec == null ? { ok: false, code, message } : { ok: false, code, message, retryAfterSec };
}
