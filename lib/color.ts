/** WCAG contrast helpers for creator brand colours (spec: keep AA with white button text). */

export const HEX_COLOR = /^#[0-9a-f]{6}$/i

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi! + 0.05) / (lo! + 0.05)
}

/** Darkens `hex` until white text on it reaches `min` contrast (AA = 4.5). */
export function accessibleOnWhite(hex: string, min = 4.5): string {
  if (!HEX_COLOR.test(hex)) return '#C9461F'
  let [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  let color = hex.toUpperCase()
  while (contrastRatio(color, '#FFFFFF') < min) {
    ;[r, g, b] = [r!, g!, b!].map((c) => Math.floor(c * 0.95))
    color = `#${[r, g, b].map((c) => c!.toString(16).padStart(2, '0')).join('')}`.toUpperCase()
  }
  return color
}
