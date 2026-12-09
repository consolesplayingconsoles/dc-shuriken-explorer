// The playable characters' textures (JETRADIO/PLAYER.AFS). Each character is two entries of the archive, <name>dat.bin and <name>txr.bin.
// The texture entry starts "PTEX", then the offset of a pointer table (not needed here) and of a part table; every offset counts from the
// entry's start (the game adds the address it loaded the entry at: its loader is at 8C0C8344). The part table is records of an id and six
// slots of four pointers, ended by a negative id; each slot points at a Ninja texture list (entries, count; the entries are blank, the
// game fills them) followed by one offset per texture, each to a GBIX / PVRT texture inside the entry. The data entry ("PLAY", loader at 8C0C802C) has the same part table with a node tree per slot: the
// tree of slot k draws with the list of slot k. So each tree gets a texture set of its own, named <data entry>.<slot>; the decomp's
// models.txt gives each tree its set. Checked on the entries of two characters (bis, gum): 4 textures each, every list entry lands on a GBIX.
import type { DiscView, TextureRow } from '../../lib/plugin-api'

const FILE = 'JETRADIO/PLAYER.AFS'
const SLOTS = 6

interface Entry { offset: number; size: number }
function entries(d: Uint8Array): Entry[] {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength)
  if (d.length < 8 || v.getUint32(0, true) !== 0x00534641) return []
  const n = v.getUint32(4, true), out: Entry[] = []
  for (let i = 0; i < n && 16 + 8 * i <= d.length; i++) out.push({ offset: v.getUint32(8 + 8 * i, true), size: v.getUint32(12 + 8 * i, true) })
  return out
}

/** The slots of the part table at the start of a PLAY or PTEX entry: [slot] -> the offset in the entry of what the slot points at (0: none). */
export function slots(d: Uint8Array, e: Entry): number[] {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength), table = e.offset + v.getUint32(e.offset + 8, true), out: number[] = []
  if (table + 4 + 16 * SLOTS > e.offset + e.size || v.getInt32(table, true) < 0) return out
  for (let k = 0; k < SLOTS; k++) out.push(v.getUint32(table + 4 + 16 * k, true))
  return out
}

export async function playerTextureRows(disc: DiscView): Promise<TextureRow[]> {
  const name = disc.names().find((n) => n.replace(/^\//, '').toUpperCase() === FILE)
  if (!name) return []
  const d = await disc.read(name), v = new DataView(d.buffer, d.byteOffset, d.byteLength), all = entries(d), rows: TextureRow[] = []
  const magic = (e: Entry) => (e.size >= 12 ? v.getUint32(e.offset, true) : 0)
  for (let i = 0; i + 1 < all.length; i++) {
    const dat = all[i], txr = all[i + 1]
    if (magic(dat) !== 0x59414C50 || magic(txr) !== 0x58455450) continue          // "PLAY" then "PTEX"
    slots(d, txr).forEach((list, k) => {
      if (!list || list + 8 > txr.size) return
      const count = v.getUint32(txr.offset + list + 4, true)
      if (count > 256 || list + 8 + 4 * count > txr.size) return
      for (let t = 0; t < count; t++) {
        let p = txr.offset + v.getUint32(txr.offset + list + 8 + 4 * t, true)
        if (p + 32 > d.length) continue
        if (v.getUint32(p, true) === 0x58494247) p += 8 + v.getUint32(p + 4, true)   // "GBIX": the global index, then the texture
        if (v.getUint32(p, true) !== 0x54525650) continue                              // "PVRT"
        const size = v.getUint32(p + 4, true), format = v.getUint8(p + 8), type = v.getUint8(p + 9), w = v.getUint16(p + 12, true), h = v.getUint16(p + 14, true)
        rows.push({ file: FILE, number: String(t), texture_file: FILE, offset: (p + 16).toString(16), size: String(size - 8), width: String(w), height: String(h),
          type: type.toString(16), format: String(format), set: i + '.' + k })
      }
    })
  }
  return rows
}
