/** Input comes from validated plan or study fields. Blank entries remain blank. */
export function csvField(value: unknown) {
  if (typeof value === 'number' && !Number.isFinite(value)) throw Error('Invalid CSV value')
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}
export function csvRows(rows: Record<string, unknown>[]) {
  if (!rows.length) throw Error('Empty CSV')
  const keys = Object.keys(rows[0])
  const content = rows.map((row) => {
    if (Object.keys(row).length !== keys.length || !keys.every((k) => Object.hasOwn(row, k)))
      throw Error('Mismatched CSV fields')
    return keys.map((k) => csvField(row[k])).join(',')
  })
  return [keys.map(csvField).join(','), ...content].join('\r\n') + '\r\n'
}
