export interface ParsedSubtitleTrack {
  url: string
  label: string
  cueCount: number
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0')
}

function pad3(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(3, '0')
}

function normalizeSrtTime(raw: string): string | null {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})$/)
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  const s = Number(match[3])
  const ms = Number(match[4].padEnd(3, '0').slice(0, 3))
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}.${pad3(ms)}`
}

function normalizeAssTime(raw: string): string | null {
  const match = raw.trim().match(/^(\d{1,2}):(\d{2}):(\d{2})\.(\d{1,3})$/)
  if (!match) return null
  const h = Number(match[1])
  const m = Number(match[2])
  const s = Number(match[3])
  const frac = match[4]
  const ms = frac.length === 2 ? Number(frac) * 10 : Number(frac.padEnd(3, '0').slice(0, 3))
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}.${pad3(ms)}`
}

function cleanAssText(raw: string): string {
  // 跳过矢量绘图命令（如 \p1 ... \p0）
  if (/\{[^}]*\\p[1-9]\b[^}]*\}/.test(raw)) return ''
  return raw
    .replace(/\{[^}]*\}/g, '')
    .replace(/\\N/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\\h/g, ' ')
    .trim()
}

function convertSrtToVtt(raw: string): { vtt: string; cueCount: number } {
  const blocks = raw.split(/\n{2,}/)
  const cues: string[] = []

  for (const block of blocks) {
    const lines = block
      .split('\n')
      .map((l) => l.trimEnd())
      .filter((l) => l.length > 0)
    if (lines.length < 2) continue

    const timeLineIndex = lines.findIndex((line) => line.includes('-->'))
    if (timeLineIndex === -1) continue

    const [startRaw, endRest] = lines[timeLineIndex].split('-->')
    if (!startRaw || !endRest) continue
    const endRaw = endRest.trim().split(/\s+/)[0]
    const start = normalizeSrtTime(startRaw)
    const end = normalizeSrtTime(endRaw)
    if (!start || !end) continue

    const text = lines
      .slice(timeLineIndex + 1)
      .join('\n')
      .replace(/<font[^>]*>/gi, '')
      .replace(/<\/font>/gi, '')
      .trim()
    if (!text) continue

    cues.push(`${start} --> ${end}\n${text}`)
  }

  return {
    vtt: `WEBVTT\n\n${cues.join('\n\n')}\n`,
    cueCount: cues.length
  }
}

function convertAssToVtt(raw: string): { vtt: string; cueCount: number } {
  const lines = raw.split('\n')
  let inEvents = false
  let startIdx = 1
  let endIdx = 2
  let textIdx = 9
  const cues: string[] = []

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) continue
    if (line.startsWith('[')) {
      inEvents = /^\[events\]$/i.test(line)
      continue
    }
    if (!inEvents) continue

    if (/^format:/i.test(line)) {
      const cols = line
        .slice(line.indexOf(':') + 1)
        .split(',')
        .map((c) => c.trim().toLowerCase())
      const s = cols.indexOf('start')
      const e = cols.indexOf('end')
      const t = cols.indexOf('text')
      if (s !== -1) startIdx = s
      if (e !== -1) endIdx = e
      if (t !== -1) textIdx = t
      continue
    }

    if (!/^dialogue:/i.test(line)) continue
    const body = line.slice(line.indexOf(':') + 1).trim()
    const parts: string[] = []
    let cursor = 0
    for (let col = 0; col < textIdx; col++) {
      const comma = body.indexOf(',', cursor)
      if (comma === -1) break
      parts.push(body.slice(cursor, comma))
      cursor = comma + 1
    }
    parts.push(body.slice(cursor))

    const start = normalizeAssTime(parts[startIdx] || '')
    const end = normalizeAssTime(parts[endIdx] || '')
    const text = cleanAssText(parts[textIdx] || '')
    if (!start || !end || !text) continue

    cues.push(`${start} --> ${end}\n${text}`)
  }

  return {
    vtt: `WEBVTT\n\n${cues.join('\n\n')}\n`,
    cueCount: cues.length
  }
}

async function decodeSubtitleFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer()
  const bytes = new Uint8Array(buf)

  // 检测 UTF-16 BOM
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes)
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes)
  }

  const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  // 若出现较多乱码替代符，回退尝试 GB18030（常见于中文旧字幕文件）
  const badCount = (utf8.match(/\uFFFD/g) || []).length
  if (badCount > 3) {
    try {
      return new TextDecoder('gb18030', { fatal: false }).decode(bytes)
    } catch {
      return utf8
    }
  }
  return utf8
}

export function parseSubtitleToVtt(
  rawContent: string,
  fileName: string
): { vtt: string; cueCount: number } {
  const normalized = rawContent
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')

  const ext = fileName.toLowerCase().split('.').pop() || ''
  if (ext === 'vtt' || /^WEBVTT\b/i.test(normalized.trimStart())) {
    const vtt = /^WEBVTT\b/i.test(normalized.trimStart())
      ? normalized
      : `WEBVTT\n\n${normalized}`
    const cueCount = (vtt.match(/-->/g) || []).length
    return { vtt, cueCount }
  }

  if (ext === 'ass' || ext === 'ssa' || /\[Events\]/i.test(normalized)) {
    return convertAssToVtt(normalized)
  }

  return convertSrtToVtt(normalized)
}

export async function createSubtitleTrackUrl(file: File): Promise<ParsedSubtitleTrack> {
  const text = await decodeSubtitleFile(file)
  const { vtt, cueCount } = parseSubtitleToVtt(text, file.name)
  const blob = new Blob([vtt], { type: 'text/vtt;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  return {
    url,
    label: file.name.replace(/\.[^.]+$/, '') || '外挂字幕',
    cueCount
  }
}
