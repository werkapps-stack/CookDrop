import { getTranslations } from 'next-intl/server'
import { signOut } from '@/app/actions/auth'
import { Button } from '@/components/ui/button'

export async function SignOutButton() {
  const t = await getTranslations('common')
  return (
    <form action={signOut}>
      <Button type="submit" variant="ghost">
        {t('logOut')}
      </Button>
    </form>
  )
}
