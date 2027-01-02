import type { ReactNode } from 'react'
import { SiteHeader } from '@/components/page-shell'
import { BuyerNav } from './buyer-nav'

/**
 * Header of every buyer page. The nav (spec: Library, Search, Shopping list, Account) is a bottom
 * bar on phones and sits in the header from 768 px; pages leave room for it with `pb-24 md:pb-12`.
 */
export function LibraryHeader({ children }: { children?: ReactNode }) {
  return (
    <SiteHeader>
      <BuyerNav />
      {children}
    </SiteHeader>
  )
}
