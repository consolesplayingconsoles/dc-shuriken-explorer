// The game plugins found in app/src/games/<product number>/index.ts, picked by the product number (and version) the disc's IP.BIN states. A plugin
// that throws is skipped, so the tab shows what the core found.
import type { Item } from './dcgs'
import type { DiscView, E16Motion, Encoding, GamePlugin, ImageRow, MotionRef, Split, TaggedNode, TextStrategy, TextureRow, TreeKeys, TreeMotionRef } from './plugin-api'

const found = import.meta.glob<{ default: GamePlugin }>('../games/*/index.ts', { eager: true })
const all = new Map<string, GamePlugin>(Object.entries(found).map(([path, m]) => [path.split('/')[2].toUpperCase(), m.default]))

export function pluginFor(product: string | undefined, version?: string) {
  const p = product ? all.get(product.toUpperCase().replace(/\s+/g, '_')) : undefined     // a product number with a space (T23001D 50) is the folder T23001D_50
  return p && (!p.versions || !version || p.versions.includes(version)) ? p : undefined
}

/** The disc file that holds the game's code: the plugin's `executable`, else the boot file every disc names. Upper case, as the disc's file table is keyed. */
export function executableName(product: string | undefined, version?: string): string {
  const p = pluginFor(product, version)
  return ((p && p.executable) || '1ST_READ.BIN').toUpperCase()
}

/** Marks the items the game's plugin asks to hide. Nothing is removed: the list can show them again. */
export function applyHidden(product: string | undefined, version: string | undefined, items: Item[]) {
  const p = pluginFor(product, version)
  if (!p || !p.hidden) return
  for (const m of items) {
    try { if (p.hidden(m)) m.hidden = true } catch (e) { console.warn('plugin', p.name, 'hidden', e); return }
  }
}

/** The text readers the game's plugin adds. */
export function textStrategies(product: string | undefined, version?: string): TextStrategy[] {
  const p = pluginFor(product, version)
  try { return (p && p.text && p.text().strategies) || [] } catch (e) { console.warn('plugin', p && p.name, 'text', e); return [] }
}

/** The encoding and split the game's plugin opens a text file with, when it names them. */
export function textDefaults(product: string | undefined, version: string | undefined, file: string): { encoding?: Encoding; split?: Split } {
  const p = pluginFor(product, version)
  try { return (p && p.text && p.text().defaults && p.text().defaults!(file)) || {} } catch (e) { console.warn('plugin', p && p.name, 'text defaults', e); return {} }
}

/** The game plugin's transform for tagged model nodes, when it has one (a node it fails on gets none). */
export function taggedTransform(product: string | undefined, version?: string): ((node: TaggedNode) => number[] | null) | undefined {
  const p = pluginFor(product, version)
  let f: ((node: TaggedNode) => number[] | null) | undefined
  try { f = p && p.models ? p.models().taggedTransform : undefined } catch (e) { console.warn('plugin', p && p.name, 'models', e); return undefined }
  return f && ((node) => { try { return f!(node) } catch { return null } })
}


/** The game plugin's decoder for files compressed in a way of its own, when it has one (a file it fails on is taken as it is). */
export function fileDecoder(product: string | undefined, version?: string): ((name: string, raw: Uint8Array) => Uint8Array | null) | undefined {
  const p = pluginFor(product, version)
  let f: ((name: string, raw: Uint8Array) => Uint8Array | null) | undefined
  try { f = p && p.files ? p.files().decode : undefined } catch (e) { console.warn('plugin', p && p.name, 'files', e); return undefined }
  return f && ((name, raw) => { try { return f!(name, raw) } catch { return null } })
}

/** The pictures the game's plugin adds to the core's. */
export async function imageRows(product: string | undefined, version: string | undefined, disc: DiscView): Promise<ImageRow[]> {
  const p = pluginFor(product, version)
  try { const f = p && p.images ? p.images().rows : undefined; return f ? await f(disc) : [] } catch (e) { console.warn('plugin', p && p.name, 'images', e); return [] }
}

/** The textures the game's plugin gives to the models the core finds. */
export async function textureRows(product: string | undefined, version: string | undefined, disc: DiscView): Promise<TextureRow[]> {
  const p = pluginFor(product, version)
  try { const f = p && p.textures ? p.textures().rows : undefined; return f ? await f(disc) : [] } catch (e) { console.warn('plugin', p && p.name, 'textures', e); return [] }
}

/** The motions of a file, read by the game's plugin (null when it has no reader or the file is not one of its own). */
export async function motionList(product: string | undefined, version: string | undefined, disc: DiscView, file: string): Promise<MotionRef[] | null> {
  const p = pluginFor(product, version)
  try { const f = p && p.motions ? p.motions().list : undefined; return f ? await f(disc, file) : null } catch (e) { console.warn('plugin', p && p.name, 'motions', e); return null }
}

/** One motion of a file, read by the game's plugin. */
export async function motionAt(product: string | undefined, version: string | undefined, disc: DiscView, file: string, offset: number): Promise<E16Motion | null> {
  const p = pluginFor(product, version)
  try { const f = p && p.motions ? p.motions().at : undefined; return f ? await f(disc, file, offset) : null } catch (e) { console.warn('plugin', p && p.name, 'motion', e); return null }
}

/** Does the game's plugin read motions for object trees? (Asked once a disc, so a game without one costs nothing per tree.) */
export function readsTreeMotions(product: string | undefined, version?: string): boolean {
  const p = pluginFor(product, version)
  try { return !!(p && p.motions && p.motions().tree) } catch { return false }
}

/** The motions the game's plugin has for an object tree the core found (none when it has no reader or the tree is not one of its own). */
export async function treeMotions(product: string | undefined, version: string | undefined, disc: DiscView, file: string, offset: number, nodes: number): Promise<TreeMotionRef[]> {
  const p = pluginFor(product, version)
  try { const f = p && p.motions ? p.motions().tree : undefined; return (f && await f(disc, file, offset, nodes)) || [] } catch (e) { console.warn('plugin', p && p.name, 'tree motions', e); return [] }
}

/** The keys of one of them. */
export async function treeMotionKeys(product: string | undefined, version: string | undefined, disc: DiscView, file: string, offset: number, nodes: number): Promise<TreeKeys | null> {
  const p = pluginFor(product, version)
  try { const f = p && p.motions ? p.motions().treeKeys : undefined; return f ? await f(disc, file, offset, nodes) : null } catch (e) { console.warn('plugin', p && p.name, 'tree motion', e); return null }
}
