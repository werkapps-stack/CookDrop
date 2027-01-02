import { Suspense } from 'react'
import { getViewer } from '@/lib/dal/viewer'
import { StudioNav, StudioNavLinks } from './studio-nav'

/** Studio chrome only. Access checks live in each page and action (DECISIONS D12). */
export default function StudioLayout({ children }: LayoutProps<'/[locale]/studio'>) {
  return (
    <div className="flex flex-1 flex-col lg:flex-row">
      <Suspense fallback={<StudioNavLinks />}>
        <StudioNavForViewer />
      </Suspense>
      <div className="flex flex-1 flex-col pb-24 lg:pb-0">{children}</div>
    </div>
  )
}

/** Admins also get a link to /admin. */
async function StudioNavForViewer() {
  const viewer = await getViewer()
  return <StudioNav isAdmin={viewer?.role === 'admin'} />
}
