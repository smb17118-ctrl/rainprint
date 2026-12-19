/** Keep the temporary URL alive while the browser hands off the file. */
export function downloadText(name: string, text: string, type: string) {
  const blob = new Blob([text], { type: type + ';charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
