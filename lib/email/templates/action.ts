import { html } from '../html'
import { emailLayout, styles as s } from './layout'

type Notice = { preview: string; heading: string; body: string }
type Action = Notice & { button: string; ignore: string }

/** One message, one button (login link, confirm deletion). The plain-text part carries the bare link. */
export function actionEmail({ url, t, lang }: { url: string; t: Action; lang?: string }) {
  return {
    html: emailLayout({
      lang,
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

/** A message without a button (e.g. "your account is deleted"). */
export function noticeEmail({ origin, t, lang }: { origin: string; t: Notice; lang?: string }) {
  return {
    html: emailLayout({
      lang,
      origin,
      preview: t.preview,
      body: html`<h1 style="${s.heading}">${t.heading}</h1>
        <p style="${s.text}">${t.body}</p>`,
    }),
    text: `${t.heading}\n\n${t.body}\n`,
  }
}
