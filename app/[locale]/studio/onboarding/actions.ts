'use server'

import { updateTag } from 'next/cache'
import { redirect } from 'next/navigation'
import type { ActionResult } from '@/lib/action-result'
import { tags } from '@/lib/cache-tags'
import { claimHandle } from '@/lib/dal/creators'
import { requireViewer } from '@/lib/dal/viewer'
import type { ClaimHandleInput } from '@/lib/schemas/creator'

export async function claimHandleAction(input: ClaimHandleInput): Promise<ActionResult> {
  const viewer = await requireViewer('/studio/onboarding')
  const result = await claimHandle(viewer, input)
  if (!result.ok) return result
  updateTag(tags.handle(result.handle)) // a cached "not found" for this handle must go
  redirect('/studio')
}
