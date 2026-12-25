export function parseByteRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header)
  if (!match || size <= 0) return null

  const [, first, last] = match
  if (!first) {
    // bytes=-N 表示文件末尾的 N 个字节。
    const length = Number(last)
    if (!length) return null
    return { start: Math.max(0, size - length), end: size - 1 }
  }

  const start = Number(first)
  const end = last ? Math.min(Number(last), size - 1) : size - 1
  return start <= end ? { start, end } : null
}
