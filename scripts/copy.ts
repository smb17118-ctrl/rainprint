/** Extract numeric literals from user-visible prose. Computed values have a
 * separate register, checked against typed scenario records. */
import { readFileSync, readdirSync } from 'node:fs'
import { parseSync } from 'vite'

export type Occurrence = { file: string; line: number; text: string; values: string[] }

export function numbers(text: string) {
  return text.match(/(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]+)?(?:[eE][−+-]?[0-9]+)?/g) ?? []
}

function visible(input: string) {
  // Retain accessible labels, descriptions and help text. Ignore URLs,
  // selectors, vector geometry, color components and file paths.
  const extra = [
    ...input.matchAll(
      /(?:aria-label|aria-description|title|data-tip|placeholder|alt)=(?:"([^"]*)"|'([^']*)')/g,
    ),
  ].map((m) => m[1] ?? m[2])
  const text = input.replace(/<\/?[a-zA-Z][^<>]*?>/g, ' ')
  return [text, ...extra]
    .join(' ')
    .replace(/(?:https?:\/\/|(?:\.\.\/|\.\/))\S+/g, ' ')
    .replace(/(?:#(?:[A-Fa-f0-9]{3,8})\b|\b(?:rgb|hsl)a?\([^)]+\))/g, ' ')
    .replace(/&(?:#\d+|nbsp|ensp|thinsp|amp|lt|gt|rarr|middot|ndash);/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

type Node = {
  type?: string
  value?: unknown
  start?: number
  end?: number
  quasis?: { value: { cooked: string } }[]
  expressions?: unknown[]
}

export function literalCopy(file: string, source: string): Occurrence[] {
  const result: Occurrence[] = []
  function add(node: Node, raw: string) {
    const text = visible(raw)
    const values = numbers(text)
    if (values.length === 0) return
    const line = source.slice(0, node.start).split('\n').length
    result.push({ file, line, text, values })
  }
  function walk(value: unknown): void {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) return value.forEach(walk)
    const node = value as Node
    if (node.type === 'TemplateLiteral') {
      add(node, node.quasis!.map((q) => q.value.cooked).join('…'))
      walk(node.expressions)
      return
    }
    if (node.type === 'Literal' && typeof node.value === 'string') add(node, node.value)
    else for (const child of Object.values(node)) walk(child)
  }
  if (file.endsWith('.html'))
    add({ start: 0 }, source.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/g, ''))
  else {
    const ast = parseSync(file, source)
    if (ast.errors.length) throw new Error('Cannot inspect copy in ' + file)
    walk(ast.program)
  }
  return result
}

export function appCopy() {
  const files = [
    'index.html',
    'scripts/watch.html',
    ...['src', 'src/view', 'src/model'].flatMap((dir) =>
      readdirSync(dir)
        .filter((name) => name.endsWith('.ts'))
        .map((name) => dir + '/' + name),
    ),
  ]
  return files.sort().flatMap((file) => literalCopy(file, readFileSync(file, 'utf8')))
}

export function markdownCopy(file: string, source: string) {
  const result: Occurrence[] = []
  for (const [i, line] of source.split(/\r?\n/).entries()) {
    const text = visible(
      line.replace(/\]\([^)]+\)/g, ']').replace(/(?:^|\s)\[\^?[^\]]*\]:\s*https?:.*/g, ''),
    )
    const values = numbers(text)
    if (values.length) result.push({ file, line: i + 1, text, values })
  }
  return result
}
