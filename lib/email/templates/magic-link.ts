import { html } from '../html'
import { emailLayout, styles as s } from './layout'

type Copy = { preview: string; heading: string; body: string; button: string; ignore: string }

export function magicLinkEmail({ url, t }: { url: string; t: Copy }) {
  return {
    html: emailLayout({
      origin: new URL(url).origin,
      preview: t.preview,
      body: html`<h1 style="${s.heading}">${t.heading}</h1>
        <p style="${s.text}">${t.body}</p>
        <a href="${url}" style="${s.button}">${t.button}</a>
        <p style="${s.muted}">${t.ignore}</p>`,
    }),
    text: `${t.heading}\n\n${t.body}\n\n${url}\n\n${t.ignore}\n`,
  }
}
