'use server'

import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import type { ActionResult } from '@/lib/action-result'
import { auth } from '@/lib/auth'
import { clientIp, rateLimit } from '@/lib/dal/rate-limit'
import { safePath } from '@/lib/safe-path'
import { loginSchema, type LoginInput } from '@/lib/schemas/auth'

const HOUR = 60 * 60

export async function requestMagicLink(input: LoginInput): Promise<ActionResult> {
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'emailInvalid' }
  const { email, next } = parsed.data

  // Spec: login 5/hour per IP and per user.
  const allowed =
    (await rateLimit(`login:ip:${await clientIp()}`, 5, HOUR)) && (await rateLimit(`login:email:${email}`, 5, HOUR))
  if (!allowed) return { ok: false, error: 'rateLimited' }

  await auth.api.signInMagicLink({
    body: { email, metadata: { next: safePath(next, '') } },
    headers: await headers(),
  })
  return { ok: true }
}

export async function verifyMagicLink(token: string, next: string | undefined): Promise<ActionResult> {
  if (typeof token !== 'string' || token.length === 0 || token.length > 512) {
    return { ok: false, error: 'linkInvalid' }
  }

  let role: string
  try {
    const result = await auth.api.magicLinkVerify({ query: { token }, headers: await headers() })
    // Better Auth's verify result type omits additionalFields; `role` is present at runtime (lib/auth.ts).
    role = (result.user as typeof result.user & { role: string }).role
  } catch {
    return { ok: false, error: 'linkInvalid' }
  }
  redirect(safePath(next, role === 'creator' ? '/studio' : '/library'))
}

export async function signOut(): Promise<void> {
  await auth.api.signOut({ headers: await headers() })
  redirect('/')
}
