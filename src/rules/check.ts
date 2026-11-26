import BLOCKS from './blocks.json'

// Checks a program against the shared list of blocks (blocks.json): the same rules as the
// Python engine's validate() (ml/grimoire_sim/blocks.py). Both are run on the same broken
// programs (bad-programs.json), so they agree.

/** One part in blocks.json: a list of values, or a type. */
interface Spec { values?: unknown[]; type?: string }
type Table = Record<string, Spec>

const WHENS = new Set<unknown>(BLOCKS.learn.whens)

function valueOk(value: unknown, spec: Spec): boolean {
  if (spec.values) return spec.values.includes(value)
  switch (spec.type) {
    case 'int': return Number.isInteger(value)
    case 'bool': return typeof value === 'boolean'
    case 'string': return typeof value === 'string'
    case 'list': return Array.isArray(value)
    case 'object': return isObject(value)
    case 'whens': return WHENS.has(value)
    default: return false
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** A part: exactly one kind from the table (plus any options), with a value it allows. */
function part(p: unknown, allowed: Table, options: Table, where: string): string[] {
  if (!isObject(p)) return [`${where}: not an object`]
  const keys = Object.keys(p)
  const kinds = keys.filter((k) => k in allowed)
  const extra = keys.filter((k) => !(k in allowed) && !(k in options))
  if (kinds.length !== 1 || extra.length) return [`${where}: unknown or mixed part [${keys.sort().join(', ')}]`]
  const kind = kinds[0]
  const out = valueOk(p[kind], allowed[kind]) ? [] : [`${where}: ${kind} = ${JSON.stringify(p[kind])}`]
  for (const [k, spec] of Object.entries(options)) if (k in p && !valueOk(p[k], spec)) out.push(`${where}: ${k} = ${JSON.stringify(p[k])}`)
  return out
}

function group(g: unknown, where: string): string[] {
  if (!isObject(g) || !Object.keys(g).length) return [`${where}: a group is a non-empty object`]
  const table: Table = BLOCKS.learn.group
  return Object.entries(g).filter(([k, v]) => !(k in table) || !valueOk(v, table[k])).map(([k, v]) => `${where}: ${k} = ${JSON.stringify(v)}`)
}

function question(q: unknown, where: string): string[] {
  if (typeof q === 'string') return BLOCKS.do.learn.values.includes(q) || q in BLOCKS.learn.aliases ? [] : [`${where}: learn = ${JSON.stringify(q)}`]
  if (!isObject(q) || typeof q.ask !== 'string' || !(q.ask in BLOCKS.learn.asks)) return [`${where}: learn: unknown question ${JSON.stringify(q)}`]
  const out = Object.keys(q).filter((k) => !BLOCKS.learn.questionKeys.includes(k)).map((k) => `${where}: learn: unknown key ${k}`)
  for (const k of q.ask === 'distance' ? ['from', 'to'] : ['of']) out.push(...group(q[k], `${where}.learn.${k}`))
  return out
}

function rule(r: unknown, where: string): string[] {
  if (!isObject(r)) return [`${where}: not an object`]
  const out = Object.keys(r).filter((k) => !BLOCKS.rule.keys.includes(k)).map((k) => `${where}: unknown key ${k}`)
  if (!('when' in r) || !('do' in r)) return [...out, `${where}: needs when and do`]
  out.push(...part(r.when, BLOCKS.when, {}, `${where}.when`))
  const ifs = Array.isArray(r.if) ? r.if : []
  ifs.forEach((c, i) => out.push(...part(c, BLOCKS.if, {}, `${where}.if[${i}]`)))
  if ('who' in r) out.push(...part(r.who, BLOCKS.who, BLOCKS.whoOptions, `${where}.who`))
  if (!BLOCKS.rule.by.values.includes((r.by ?? 'self') as string)) out.push(`${where}.by = ${JSON.stringify(r.by)}`)
  if (!(BLOCKS.rule.once.values as unknown[]).includes(r.once ?? false)) out.push(`${where}.once = ${JSON.stringify(r.once)}`)
  if (!Array.isArray(r.do)) return [...out, `${where}.do: not a list`]
  if (!r.do.length) out.push(`${where}.do: empty`)
  r.do.forEach((e: unknown, i: number) => {
    const at = `${where}.do[${i}]`
    if (isObject(e) && 'learn' in e) {
      out.push(...question(e.learn, at))
      out.push(...part({ ...e, learn: 'pair' }, BLOCKS.do, BLOCKS.doOptions, at))
      return
    }
    out.push(...part(e, BLOCKS.do, BLOCKS.doOptions, at))
    if (isObject(e)) {
      const effectIfs = Array.isArray(e.if) ? e.if : []
      effectIfs.forEach((c, j) => out.push(...part(c, BLOCKS.if, {}, `${at}.if[${j}]`)))
      if ('grant' in e) out.push(...rule(e.grant, `${at}.grant`))
    }
  })
  return out
}

/** Every problem with a program (empty if it is well formed). */
export function checkProgram(program: unknown): string[] {
  if (!Array.isArray(program)) return ['a program is a list of rules (empty: no ability, as a plain Villager)']
  return program.flatMap((r, i) => rule(r, `rule ${i}`))
}
