import type { ReactNode } from 'react'
import { Body, Container, Head, Html, Preview, Section, Text } from '@react-email/components'
import { APP_NAME } from '@/lib/config'

const colors = { bg: '#FBF8F3', text: '#1F1B16', muted: '#6B6259', primary: '#C9461F' }

export function EmailLayout({ preview, children }: { preview: string; children: ReactNode }) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: colors.bg, color: colors.text, fontFamily: 'Inter, Arial, sans-serif' }}>
        <Container style={{ maxWidth: 480, padding: '32px 24px' }}>
          <Text style={{ fontFamily: 'Georgia, serif', fontSize: 22, fontWeight: 700, margin: '0 0 24px' }}>
            {APP_NAME}
          </Text>
          <Section>{children}</Section>
        </Container>
      </Body>
    </Html>
  )
}

export const emailStyles = {
  heading: { fontSize: 24, fontWeight: 600, margin: '0 0 12px' },
  text: { fontSize: 16, lineHeight: '24px', margin: '0 0 20px' },
  muted: { fontSize: 13, lineHeight: '20px', color: colors.muted, margin: '24px 0 0' },
  button: {
    backgroundColor: colors.primary,
    color: '#FFFFFF',
    borderRadius: 999,
    padding: '14px 28px',
    fontSize: 16,
    fontWeight: 600,
    textDecoration: 'none',
    display: 'inline-block',
  },
} as const
