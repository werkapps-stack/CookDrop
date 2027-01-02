import { notFound } from 'next/navigation'

/** Any path no page matches gets the localized "not found" page (the layout lives under [locale]). */
export default function CatchAll() {
  notFound()
}
