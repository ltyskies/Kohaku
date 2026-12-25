import path from 'path'
import { ensureWritableDir, resolveInstallSubdir } from '@main/services/paths'
import { getSettingsBundle } from '@main/services/settings'

const udpTrackers = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://exodus.desync.com:6969/announce'
]
const httpTrackers = [
  'https://tracker.moeblog.cn:443/announce',
  'http://tr.bangumi.moe:6969/announce'
]

// 仅引擎额外使用 dler，不写入分享的磁力链接。
export const MAGNET_TRACKERS = [...udpTrackers, ...httpTrackers]
export const ENGINE_TRACKERS = [
  ...udpTrackers,
  'udp://tracker.dler.org:6969/announce',
  ...httpTrackers
]

const defaultDirs = { btCacheDir: 'bt-cache', downloadDir: 'downloads' }

export function resolveBtRoot(key: keyof typeof defaultDirs): string {
  try {
    const customDir = getSettingsBundle().tools[key].trim()
    if (customDir) return ensureWritableDir(path.resolve(customDir))
  } catch {
    // 设置尚未就绪或指定路径不可用，沿用安装目录和 userData 的回退顺序。
  }
  return resolveInstallSubdir(defaultDirs[key])
}
