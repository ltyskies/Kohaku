import type { BtStreamFileInfo } from '@shared/types'

const VIDEO_EXT = /\.(?:mp4|mkv|webm|mov|m4v|avi|ts|flv)$/i
const EXTRA = /(?:^|[^a-z0-9])(?:ncop|nced|pv|cm|sample|menu|creditless)\d*(?![a-z0-9])/i

function isExcludedEpisodeNumber(num: number): boolean {
  return !Number.isFinite(num) || num < 0 || num >= 1980 ||
    [480, 720, 1080].includes(num)
}

export function parseEpisodeGuess(title: string): {
  episodeSort: number | null
  isCollection: boolean
} {
  const cleaned = title.trim().replace(VIDEO_EXT, '').trim()
  const range = cleaned.match(
    /(?:^|[\s\[【(_])(\d{1,3})\s*[-~～]\s*(\d{1,3})(?=[话話集\]】)\s_.]|$)/
  )
  if (
    (range && Number(range[1]) < Number(range[2])) ||
    /全\s*\d*\s*[话話集]|合集|\b(?:complete|batch)\b/i.test(cleaned)
  ) {
    return { episodeSort: null, isCollection: true }
  }

  // 按集数标记和分隔符识别 264、265，避免把 H.264、x265 当成集数。
  const patterns = [
    /第\s*(\d+(?:\.\d+)?)\s*[话話集]/g,
    /(?:^|[\s\[【(\-_.])(?:S\d{1,2}E|EP?)(\d+(?:\.\d+)?)(?:v\d+)?(?=[\s\[【(\]】)\-_.]|$)/gi,
    /\s[-–—]\s*(\d{1,4}(?:\.\d+)?)(?:v\d+)?(?=[\s\[【(_.】\]]|$)/gi,
    /[\[【](\d{1,4}(?:\.\d+)?)(?:v\d+)?[\]】]/gi,
    /^(\d{1,4}(?:\.\d+)?)(?:v\d+)?$/gi
  ]
  for (const pattern of patterns) {
    for (const match of cleaned.matchAll(pattern)) {
      const n = Number(match[1])
      if (!isExcludedEpisodeNumber(n)) return { episodeSort: n, isCollection: false }
    }
  }
  return { episodeSort: null, isCollection: false }
}

export function describeBtFile(
  file: Pick<BtStreamFileInfo, 'name' | 'path' | 'length'>,
  index: number
): BtStreamFileInfo {
  const { name, path, length } = file
  const isVideo = VIDEO_EXT.test(name)
  const episodeGuess = isVideo ? parseEpisodeGuess(name).episodeSort : null
  return { index, name, path, length, isVideo, episodeGuess }
}

function mainVideos(files: BtStreamFileInfo[]): BtStreamFileInfo[] {
  return files.filter((f) => f.isVideo && f.length > 0 && !EXTRA.test(f.name))
}

function bestFile(files: BtStreamFileInfo[]): BtStreamFileInfo | undefined {
  // 大小接近时优先使用内置播放器兼容性较好的 MP4。
  const bySize = files.slice().sort((a, b) => b.length - a.length)
  return bySize.find((f) => /\.mp4$/i.test(f.name) && f.length > bySize[0].length * 0.6)
    ?? bySize[0]
}

export function findEpisodeFile(files: BtStreamFileInfo[], sort: number): BtStreamFileInfo | undefined {
  return bestFile(mainVideos(files).filter((f) => f.episodeGuess === sort))
}

export function pickVideoIndices(files: BtStreamFileInfo[], sorts: number[]): number[] {
  const pool = mainVideos(files)
  if (!pool.length) throw new Error('种子内未找到有效的正片视频文件')
  if (!sorts.length) return [bestFile(pool)!.index]

  const targets = [...new Set(sorts)]
  // 仅单集、单个无编号正片允许回退，已识别的其他集数不能顶替目标集。
  if (targets.length === 1 && pool.length === 1 && pool[0].episodeGuess === null) {
    return [pool[0].index]
  }
  const picked: number[] = []
  const missing: number[] = []
  for (const sort of targets) {
    const file = findEpisodeFile(pool, sort)
    if (file) picked.push(file.index)
    else missing.push(sort)
  }
  if (missing.length) {
    const label = missing.slice(0, 10).join('、') + (missing.length > 10 ? ' 等' : '')
    throw new Error('未匹配到第 ' + label + ' 集，请更换片源或调整选集')
  }
  return picked.sort((a, b) => a - b)
}
