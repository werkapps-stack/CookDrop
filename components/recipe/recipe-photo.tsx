import Image from 'next/image'
import { ChefHat } from 'lucide-react'
import { assetUrl } from '@/lib/assets'
import { cn } from '@/lib/utils'

/** Photo in a fixed aspect (crop at display time, DECISIONS D13), with a calm placeholder. */
export function RecipePhoto({
  path,
  alt,
  aspect = '4/5',
  sizes,
  priority = false,
  className,
}: {
  path: string | null
  alt: string
  aspect?: '4/5' | '16/9' | '1/1'
  sizes: string
  priority?: boolean
  className?: string
}) {
  return (
    <div className={cn('relative overflow-hidden bg-muted', className)} style={{ aspectRatio: aspect }}>
      {path ? (
        <Image src={assetUrl(path)} alt={alt} fill sizes={sizes} priority={priority} className="object-cover" />
      ) : (
        <ChefHat aria-hidden className="absolute inset-0 m-auto size-10 text-muted-foreground/40" />
      )}
    </div>
  )
}
