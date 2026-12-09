import { definePlugin } from '../../lib/plugin-api'
import { playerTextureRows } from './textures'
import { treeMotions, treeMotionKeys } from './motions'

export default definePlugin({
  name: 'Jet Set Radio (Europe)',
  versions: ['V1.002'],
  executable: 'JET_PAL.BIN',            // 1ST_READ.BIN is only the loader (JetMenu) that starts it
  textures: () => ({ rows: playerTextureRows }),
  motions: () => ({ tree: treeMotions, treeKeys: treeMotionKeys }),
})
