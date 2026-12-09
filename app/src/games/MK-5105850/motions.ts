// The playable characters' motions (JETRADIO/PLAYER.AFS). A character's data entry ("PLAY", see textures.ts) keeps, after the six slots
// of its part table (a node tree each: the character's bodies), the offset of a motion table at +0x64 of that table: one offset per
// motion. A motion is two words: the frame count in the high half of the first and the kinds of track it has in the low half (1
// positions, 0x10 angles, 4 scales), then the offset of its node records, one per node of the tree, in the tree's own order. A node
// record is 16 bytes: which tracks this node has (the same bits) and the offsets of its positions (3 floats a frame), its angles (3
// signed 16-bit values a frame, 0x10000 a turn) and its scales (3 floats a frame). Every frame is stored: there are no keys to blend
// between. A node without a track keeps the tree's own value. Every offset counts from the entry's start. The table has no count: it
// ends at the first offset that is not a motion. Nor does a motion say how many nodes it has: it has as many as its records stay
// valid for (what follows them is track data, which does not read as a record), and it is given to the trees of that many objects:
// the bodies' motions come first, then a few for a small tree of another slot.
import type { DiscView, TreeKeys, TreeMotionRef } from '../../lib/plugin-api'
import { slots } from './textures'

const FILE = 'JETRADIO/PLAYER.AFS'
const KINDS: [number, 'position' | 'angle' | 'scale'][] = [[1, 'position'], [0x10, 'angle'], [4, 'scale']]
const MOST = 1024

interface Entry { offset: number; size: number }
function playEntries(d: Uint8Array): Entry[] {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength)
  if (d.length < 8 || v.getUint32(0, true) !== 0x00534641) return []
  const n = v.getUint32(4, true), out: Entry[] = []
  for (let i = 0; i < n && 16 + 8 * i <= d.length; i++) {
    const e = { offset: v.getUint32(8 + 8 * i, true), size: v.getUint32(12 + 8 * i, true) }
    if (e.size >= 12 && e.offset + e.size <= d.length && v.getUint32(e.offset, true) === 0x59414C50) out.push(e)      // "PLAY"
  }
  return out
}

interface Head { at: number; frames: number; kinds: number; records: number }       // at, records: offsets in the file
/** The motion whose two words are at `at` of the file, when it is one for a tree of `nodes` objects inside the entry. */
function head(v: DataView, e: Entry, at: number, nodes: number): Head | null {
  if (at < e.offset || at + 8 > e.offset + e.size || (at & 3)) return null
  const w = v.getUint32(at, true), frames = w >>> 16, kinds = w & 0xFFFF, records = e.offset + v.getUint32(at + 4, true)
  if (!frames || !kinds || (kinds & ~0x15) || (records & 3) || records + 16 * nodes > e.offset + e.size) return null
  for (let i = 0; i < nodes; i++) {
    const flags = v.getUint32(records + 16 * i, true)
    if (flags & ~kinds) return null
    for (const [k, [bit]] of KINDS.entries()) {
      const p = e.offset + v.getUint32(records + 16 * i + 4 + 4 * k, true)
      if ((flags & bit) && p + frames * (bit === 0x10 ? 6 : 12) > e.offset + e.size) return null
    }
  }
  return { at, frames, kinds, records }
}

const NODES_MOST = 64
/** How many nodes the motion at `at` has: the most its records stay valid for (0: not a motion). */
function nodesOf(v: DataView, e: Entry, at: number): number {
  let n = 0
  while (n < NODES_MOST && head(v, e, at, n + 1)) n++
  return n
}

/** The motions of the entry that have `nodes` nodes. */
function motionsOf(v: DataView, e: Entry, nodes: number): Head[] {
  const table = e.offset + v.getUint32(e.offset + 8, true)
  if (table + 0x68 > e.offset + e.size) return []
  const list = e.offset + v.getUint32(table + 0x64, true), out: Head[] = []
  for (let i = 0; i < MOST && list + 4 * i + 4 <= e.offset + e.size; i++) {
    const at = e.offset + v.getUint32(list + 4 * i, true), n = nodesOf(v, e, at)
    if (!n) break
    if (n === nodes) out.push(head(v, e, at, nodes)!)
  }
  return out
}

async function open(disc: DiscView, file: string) {
  if (file.replace(/^\//, '').toUpperCase() !== FILE) return null
  const d = await disc.read(file), v = new DataView(d.buffer, d.byteOffset, d.byteLength)
  return { d, v, entries: playEntries(d) }
}

/** The motions of a character's tree: the tree must be one of the bodies of a data entry (a slot of its part table). */
export async function treeMotions(disc: DiscView, file: string, offset: number, nodes: number): Promise<TreeMotionRef[] | null> {
  const f = await open(disc, file)
  if (!f) return null
  const e = f.entries.find((x) => offset >= x.offset && offset < x.offset + x.size)
  if (!e || !slots(f.d, e).includes(offset - e.offset)) return null
  return motionsOf(f.v, e, nodes).map((h) => {
    let moving = 0
    for (let i = 0; i < nodes; i++) if (h.frames > 1 && f.v.getUint32(h.records + 16 * i, true)) moving++
    return { file: FILE, offset: h.at, frames: h.frames, kinds: KINDS.filter(([bit]) => h.kinds & bit).map(([, k]) => k).join('+'), moving }
  })
}

/** One of them: a key a frame for every track of every node. */
export async function treeMotionKeys(disc: DiscView, file: string, offset: number, nodes: number): Promise<TreeKeys | null> {
  const f = await open(disc, file)
  if (!f) return null
  const e = f.entries.find((x) => offset >= x.offset && offset < x.offset + x.size)
  const h = e ? head(f.v, e, offset, nodes) : null
  if (!e || !h) return null
  const out: TreeKeys = []
  for (let i = 0; i < nodes; i++) {
    const flags = f.v.getUint32(h.records + 16 * i, true), one: TreeKeys[number] = []
    KINDS.forEach(([bit, kind], k) => {
      if (!(flags & bit)) return
      const p = e.offset + f.v.getUint32(h.records + 16 * i + 4 + 4 * k, true), keys: number[][] = []
      for (let t = 0; t < h.frames; t++) {
        keys.push(bit === 0x10 ? [t, f.v.getInt16(p + 6 * t, true), f.v.getInt16(p + 6 * t + 2, true), f.v.getInt16(p + 6 * t + 4, true)]
          : [t, f.v.getFloat32(p + 12 * t, true), f.v.getFloat32(p + 12 * t + 4, true), f.v.getFloat32(p + 12 * t + 8, true)])
      }
      one.push({ kind, keys })
    })
    out.push(one)
  }
  return out
}
