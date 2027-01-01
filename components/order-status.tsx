import { getTranslations } from 'next-intl/server'
import { cn } from '@/lib/utils'

const statusStyle: Record<string, string> = {
  paid: 'bg-success/10 text-success',
  pending: 'bg-muted text-muted-foreground',
  failed: 'bg-muted text-muted-foreground',
  partially_refunded: 'bg-muted text-foreground',
  refunded: 'bg-muted text-foreground',
  disputed: 'bg-destructive/10 text-destructive',
  dispute_lost: 'bg-destructive/10 text-destructive',
}

/** An order's status as a small pill, in admin and in the creator's sales list. */
export async function StatusBadge({ status }: { status: string }) {
  const t = await getTranslations('orderStatus')
  return (
    <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', statusStyle[status])}>
      {t(status)}
    </span>
  )
}
