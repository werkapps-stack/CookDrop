'use server'

import { redirect } from 'next/navigation'
import type { ActionResult } from '@/lib/action-result'
import { claimHandle } from '@/lib/dal/creators'
import { requireViewer } from '@/lib/dal/viewer'
import type { ClaimHandleInput } from '@/lib/schemas/creator'

export async function claimHandleAction(input: ClaimHandleInput): Promise<ActionResult> {
  const viewer = await requireViewer('/studio/onboarding')
  const result = await claimHandle(viewer, input)
  if (!result.ok) return result
  redirect('/studio')
}
