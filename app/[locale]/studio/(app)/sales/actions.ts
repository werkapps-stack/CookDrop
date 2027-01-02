'use server'

import { refresh } from 'next/cache'
import { requireCreator } from '@/lib/dal/creators'
import { setSaleEmails } from '@/lib/dal/sales'

/** Turns the "New sale" email on or off (DECISIONS D29). */
export async function setSaleEmailsAction(formData: FormData): Promise<void> {
  const { creator } = await requireCreator('/studio/sales')
  await setSaleEmails(creator, formData.get('on') === 'true')
  refresh()
}
