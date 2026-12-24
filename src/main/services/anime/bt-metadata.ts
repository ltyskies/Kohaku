import type { TorrentStreamEngine } from 'torrent-stream'

export function waitForMetadata(
  engine: TorrentStreamEngine,
  signal: AbortSignal,
  timeoutMs: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const finish = (error?: Error) => {
      clearTimeout(timer)
      engine.off('ready', onReady)
      engine.off('error', onError)
      signal.removeEventListener('abort', onAbort)
      if (error) reject(error)
      else resolve()
    }
    const onReady = () => finish()
    const onError = (err: Error) => finish(err)
    const onAbort = () => finish(new Error('已取消获取种子信息'))
    const timer = setTimeout(() => {
      finish(new Error('获取种子信息超时，可能当前无人做种或网络受限'))
    }, timeoutMs)
    engine.once('ready', onReady)
    engine.once('error', onError)
    signal.addEventListener('abort', onAbort, { once: true })
    // 引擎销毁后仍可能收到异步磁盘错误，避免无监听器的 error 导致主进程退出。
    engine.on('error', ignoreLateError)
  })
}

function ignoreLateError(): void {}
