/** What every Server Action returns. `error` is a key under "errors" in messages/*.json. */
export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string }
