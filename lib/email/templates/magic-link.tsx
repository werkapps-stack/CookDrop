import { Button, Heading, Text } from '@react-email/components'
import { EmailLayout, emailStyles as s } from './layout'

type Props = {
  url: string
  t: { preview: string; heading: string; body: string; button: string; ignore: string }
}

export function MagicLinkEmail({ url, t }: Props) {
  return (
    <EmailLayout preview={t.preview}>
      <Heading style={s.heading}>{t.heading}</Heading>
      <Text style={s.text}>{t.body}</Text>
      <Button href={url} style={s.button}>
        {t.button}
      </Button>
      <Text style={s.muted}>{t.ignore}</Text>
    </EmailLayout>
  )
}
