import { APP_NAME } from '@/lib/config'
import { html, type SafeHtml } from '../html'

const colors = { bg: '#FBF8F3', text: '#1F1B16', muted: '#6B6259', primary: '#C9461F' }

export const styles = {
  heading: 'font-size:24px;font-weight:600;margin:0 0 12px',
  text: 'font-size:16px;line-height:24px;margin:0 0 20px',
  muted: `font-size:13px;line-height:20px;color:${colors.muted};margin:24px 0 0`,
  button: `display:inline-block;background-color:${colors.primary};color:#FFFFFF;border-radius:999px;padding:14px 28px;font-size:16px;font-weight:600;text-decoration:none`,
}

/**
 * Email-safe shell: one centred 480 px column, inline styles, hidden preview text.
 * The logo is a PNG on the site (`origin`): mail clients strip SVG and inline images.
 */
export function emailLayout({
  preview,
  body,
  origin,
  lang = 'en',
}: {
  preview: string
  body: SafeHtml
  origin: string
  lang?: string
}): string {
  return `<!DOCTYPE html>${html`<html lang="${lang}">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width,initial-scale=1" />
      <title>${APP_NAME}</title>
    </head>
    <body style="margin:0;background-color:${colors.bg};color:${colors.text};font-family:Inter,Arial,sans-serif">
      <div style="display:none;max-height:0;overflow:hidden">${preview}</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${colors.bg}">
        <tr>
          <td align="center">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px">
              <tr>
                <td style="padding:32px 24px">
                  <img
                    src="${origin}/brand/cookdrop-wordmark.png"
                    width="198"
                    height="32"
                    alt="${APP_NAME}"
                    style="display:block;border:0;margin:0 0 28px"
                  />
                  ${body}
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </body>
  </html>`}`
}
