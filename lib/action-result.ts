/**
 * What every Server Action returns. `error` is a key under "errors" in messages/*.json;
 * `details` carries extra keys when one error has several causes (e.g. publish problems).
 */
export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string; details?: string[] }
