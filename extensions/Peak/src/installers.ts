import { GAME_ID, typeId } from './constants'

type Entry = { source: string; path: string; lower: string }
type Section = 'plugin' | 'patcher' | 'config'
export type Kind = 'bepinex' | 'plugin' | 'patcher' | 'config'

const metadata = /^(manifest\.json|icon\.(?:png|jpe?g|webp)|preview\.(?:png|jpe?g|webp)|readme(?:\..*)?|changelog(?:\..*)?|license(?:\..*)?)$/i
const base = (p: string) => p.split('/').at(-1)!
const dir = (p: string) => p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : ''
const join = (...parts: string[]) => parts.filter(Boolean).join('/')
const isCfg = (e: Entry) => e.lower.endsWith('.cfg')
const isDll = (e: Entry) => e.lower.endsWith('.dll')

function entries(files: string[]): Entry[] {
  return files.flatMap(source => {
    const p = String(source).replace(/\\/g, '/').replace(/^(\.\/)+/, '')
    if (!p || p.endsWith('/')) return []
    if (p.startsWith('/') || p.split('/').some(s => !s || s === '..' || s === '.'
      || /[<>:"|?*\x00-\x1f]/.test(s) || /[. ]$/.test(s)
      || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s))) {
      throw new Error(`Unsafe archive path: ${source}`)
    }
    return [{ source, path: p, lower: p.toLowerCase() }]
  })
}

/** A full BepInEx 5 layout is identified by its single winhttp.dll anchor. */
function payloadRoot(es: Entry[]): string | undefined {
  const roots = [...new Set(es.filter(e => base(e.lower) === 'winhttp.dll').map(e => dir(e.lower)))]
  if (roots.length > 1) throw new Error('Multiple BepInEx payloads; select a single variant')
  return roots[0]
}

/** Loader artifacts bundled beside a plugin are not plugin content. */
function runtimeOnly(e: Entry): boolean {
  const segments = e.lower.split('/')
  const i = segments.indexOf('bepinex')
  if (i >= 0 && segments[i + 1] === 'core') return true
  if (i >= 0 && segments[i + 1] === 'config' && base(e.lower) === 'bepinex.cfg') return true
  if (segments.includes('doorstop_libs')) return true
  return ['doorstop_config.ini', '.doorstop_version'].includes(base(e.lower))
}

function mapped(e: Entry): { destination: string; section: Section } | undefined {
  const parts = e.path.split('/')
  const lower = e.lower.split('/')
  const i = lower.findIndex(s => ['bepinex', 'plugins', 'patchers', 'config'].includes(s))
  if (i < 0) return undefined
  const tail = parts.slice(i + 1)
  if (!tail.length) return undefined
  const key = lower[i]
  if (key === 'bepinex') {
    const next = lower[i + 1]
    if (next === 'core') return undefined
    if (next === 'plugins' || next === 'patchers' || next === 'config') {
      const rest = parts.slice(i + 2)
      if (!rest.length) return undefined
      const section: Section = next === 'plugins' ? 'plugin' : next === 'patchers' ? 'patcher' : 'config'
      return { destination: join('BepInEx', next, ...rest), section }
    }
    if (tail.length === 1 && isCfg({ source: e.source, path: tail[0], lower: tail[0].toLowerCase() })) {
      return { destination: join('BepInEx/config', tail[0]), section: 'config' }
    }
    return { destination: join('BepInEx/plugins', ...tail), section: 'plugin' }
  }
  const section: Section = key === 'plugins' ? 'plugin' : key === 'patchers' ? 'patcher' : 'config'
  return { destination: join('BepInEx', key, ...tail), section }
}

function classify(es: Entry[]): Kind | undefined {
  if (payloadRoot(es) !== undefined) return 'bepinex'
  const candidates = es.filter(e => !metadata.test(base(e.lower)) && !runtimeOnly(e))
  if (!candidates.length) return undefined
  const sections = new Set(candidates.flatMap(e => mapped(e)?.section ?? []))
  const loose = candidates.filter(e => !mapped(e))
  if (sections.has('plugin') || loose.some(isDll)) return 'plugin'
  if (sections.has('patcher')) return 'patcher'
  if (sections.has('config') || loose.some(isCfg)) return 'config'
  return undefined
}

export function testKind(kind: Kind, files: string[], gameId: number | string) {
  let supported = false
  try { supported = Number(gameId) === GAME_ID && classify(entries(files)) === kind } catch { /* reject unsafe or ambiguous archives */ }
  return { supported, requiredFiles: [] }
}

function commonRoot(es: Entry[]): string {
  const parts = es.map(e => dir(e.path).split('/').filter(Boolean))
  const root = parts[0]?.slice() ?? []
  while (root.length && !parts.every(p => root.every((s, i) => s.toLowerCase() === p[i]?.toLowerCase()))) root.pop()
  return root.join('/')
}

function relative(e: Entry, root: string): string | undefined {
  return !root ? e.path : e.lower.startsWith(root.toLowerCase() + '/') ? e.path.slice(root.length + 1) : undefined
}

export function installKind(kind: Kind, files: string[]) {
  const es = entries(files)
  const instructions: Array<{ type: 'copy'; source: string; destination: string; verification?: 'exists'; conflictPolicy?: 'overwrite' }> = []
  const used = new Set<string>()

  function copy(e: Entry, destination: string) {
    if (!destination) return
    const key = destination.toLowerCase()
    if (used.has(key)) throw new Error(`Conflicting archive destinations: ${destination}`)
    used.add(key)
    const mutable = /(^|\/)config\/.*\.(cfg|yml|yaml|json)$/i.test(destination) || key === 'doorstop_config.ini'
    instructions.push({
      type: 'copy',
      source: e.source,
      destination,
      ...(mutable ? { verification: 'exists' as const, conflictPolicy: 'overwrite' as const } : {}),
    })
  }

  if (kind === 'bepinex') {
    const root = payloadRoot(es)
    if (root === undefined) throw new Error('Incomplete PEAK BepInEx payload: winhttp.dll is missing')
    for (const e of es) {
      const p = relative(e, root)
      if (!p) continue
      // Release metadata beside the runtime is not part of the installed loader.
      if (!p.includes('/') && metadata.test(base(p))) continue
      copy(e, p)
    }
  } else {
    const candidates = es.filter(e => !metadata.test(base(e.path)) && !runtimeOnly(e))
    const loose = candidates.filter(e => !mapped(e))
    const root = commonRoot(loose)
    for (const e of candidates) {
      const target = mapped(e)
      if (target) {
        copy(e, target.destination)
        continue
      }
      const p = relative(e, root)
      if (!p) continue
      if (kind === 'config') {
        copy(e, join('BepInEx/config', p))
        continue
      }
      if (!p.includes('/') && isCfg(e)) {
        copy(e, join('BepInEx/config', p))
        continue
      }
      copy(e, join(kind === 'patcher' ? 'BepInEx/patchers' : 'BepInEx/plugins', p))
    }
  }

  if (!instructions.length) throw new Error('No supported PEAK files in archive')
  return { instructions, modType: typeId(kind) }
}

export const installers: Array<{ kind: Kind; priority: number; name: string }> = [
  { kind: 'bepinex', priority: 1, name: 'BepInEx 5 Runtime (PEAK)' },
  { kind: 'plugin', priority: 50, name: 'BepInEx Plugin' },
  { kind: 'patcher', priority: 40, name: 'BepInEx Patcher' },
  { kind: 'config', priority: 30, name: 'BepInEx Config' },
]
