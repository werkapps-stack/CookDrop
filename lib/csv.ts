/** CSV for spreadsheets (RFC 4180). Pure. */

export type Cell = string | number | null

/**
 * One cell: quoted when needed, and text that a spreadsheet would run as a formula (= + - @, tab,
 * carriage return at the start) gets a leading apostrophe. Numbers stay numbers.
 */
export function csvCell(value: Cell): string {
  if (value === null) return ''
  if (typeof value === 'number') return String(value)
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export const toCsv = (rows: Cell[][]) => rows.map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
