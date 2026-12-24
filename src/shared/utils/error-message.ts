/**
 * 将后台/网络/IPC 抛出的原始错误转换为面向普通用户的简洁中文提示。
 * 绝不向界面直接暴露 Electron IPC 前缀、HTTP 状态码 JSON、英文报错或堆栈信息。
 */

const IPC_PREFIX_RE = /^Error invoking remote method '[^']+':\s*/i
const ERROR_PREFIX_RE = /^(?:[A-Za-z]*Error|DOMException):\s*/i
const HAS_CHINESE_RE = /[\u4e00-\u9fa5]/

export function formatHttpStatusMessage(status: number): string {
  switch (status) {
    case 400:
      return '请求参数异常，请重试'
    case 401:
      return '登录状态已失效或未授权，请重新登录账号'
    case 403:
      return '没有访问权限，或对方拒绝了此次请求'
    case 404:
      return '未找到对应的数据或页面'
    case 408:
    case 504:
      return '服务器响应超时，请稍后再试'
    case 429:
      return '请求过于频繁，请稍后再试'
    default:
      if (status >= 500 && status < 600) {
        return '对方服务器暂时异常，请稍后再试'
      }
      return '网络请求失败，请检查网络连接或代理设置'
  }
}

function stripTechnicalWrappers(raw: string): string {
  let msg = raw.trim()
  for (let i = 0; i < 4; i++) {
    const next = msg.replace(IPC_PREFIX_RE, '').replace(ERROR_PREFIX_RE, '').trim()
    if (next === msg) break
    msg = next
  }
  // 去掉换行后的堆栈信息
  const firstLine = msg.split(/\r?\n/)[0]?.trim() ?? ''
  return firstLine
}

function matchKnownTechnicalError(msg: string): string | null {
  const lower = msg.toLowerCase()

  // HTTP 状态码（例如 HTTP 401 : {"title":"Unauthorized"...}）
  const httpMatch = msg.match(/\bHTTP\s*(\d{3})\b/i)
  if (httpMatch) {
    const code = Number(httpMatch[1])
    if (Number.isFinite(code)) {
      return formatHttpStatusMessage(code)
    }
  }

  // 鉴权失效
  if (
    lower.includes('unauthorized') ||
    lower.includes('invalid token') ||
    lower.includes('token expired')
  ) {
    return '登录状态已失效或未授权，请重新登录账号'
  }
  if (lower.includes('forbidden')) {
    return '没有访问权限，或对方拒绝了此次请求'
  }

  // 超时
  if (
    lower.includes('aborterror') ||
    lower.includes('etimedout') ||
    lower.includes('err_timed_out') ||
    lower.includes('timed out') ||
    lower.includes('timeout')
  ) {
    return '连接超时，请检查网络连接或代理设置'
  }

  // 代理问题
  if (lower.includes('err_proxy_') || lower.includes('proxy connection')) {
    return '代理连接失败，请检查网络代理设置'
  }

  // 证书 / TLS 问题
  if (
    lower.includes('err_cert_') ||
    lower.includes('certificate') ||
    lower.includes('self signed') ||
    lower.includes('ssl') ||
    lower.includes('tls')
  ) {
    return '安全连接失败，请检查系统时间或网络代理设置'
  }

  // 网络连接失败
  if (
    lower.includes('econnrefused') ||
    lower.includes('econnreset') ||
    lower.includes('enotfound') ||
    lower.includes('eai_again') ||
    lower.includes('ehostunreach') ||
    lower.includes('enetunreach') ||
    lower.includes('err_name_not_resolved') ||
    lower.includes('err_connection_') ||
    lower.includes('err_internet_disconnected') ||
    lower.includes('err_network_') ||
    lower.includes('err_tunnel_') ||
    lower.includes('fetch failed') ||
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('socket hang up')
  ) {
    return '无法连接到服务器，请检查网络连接或代理设置'
  }

  // 本地文件与权限错误
  if (lower.includes('enoent')) {
    return '找不到对应的文件或文件夹，可能已被移动或删除'
  }
  if (lower.includes('eacces') || lower.includes('eperm')) {
    return '没有权限访问该文件或目录，请检查文件夹权限'
  }
  if (lower.includes('ebusy')) {
    return '文件正在被其他程序占用，请关闭后重试'
  }
  if (lower.includes('enospc')) {
    return '磁盘空间不足，请清理空间后再试'
  }
  if (lower.includes('eisdir') || lower.includes('enotdir')) {
    return '所选路径类型不正确，请重新选择'
  }

  // 数据库错误
  if (lower.includes('sqlite_') || lower.includes('database is locked')) {
    return '本地数据读写异常，请稍后重试'
  }

  // JSON / 解析错误
  if (
    lower.includes('unexpected token') ||
    lower.includes('unexpected end of json') ||
    lower.includes('is not valid json') ||
    lower.includes('syntaxerror')
  ) {
    return '返回的数据格式异常，请稍后重试'
  }

  return null
}

function looksTechnicalOrRaw(msg: string): boolean {
  if (!msg) return true
  if (!HAS_CHINESE_RE.test(msg)) return true
  // 包含原始 JSON、代码堆栈、IPC 标识、JS 运行时错误或原始路径报错
  if (/\{\s*"[^"]+"\s*:/.test(msg)) return true
  if (/\b(?:TypeError|ReferenceError|RangeError|SyntaxError|Error invoking|ENOENT|EACCES|EPERM|ECONN|SQLITE_|ERR_[A-Z_]+)\b/.test(msg)) {
    return true
  }
  if (/\bHTTP\s+\d{3}\b/i.test(msg)) return true
  if (msg.length > 140) return true
  return false
}

/**
 * 将任意异常转换为对用户友好的纯中文说明。
 * 如果 `prefix` 传入（如「备份失败」），且具体原因本身已经包含明确提示，则拼接为「备份失败：原因」。
 */
export function formatUserError(err: unknown, fallback: string, prefix?: string): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : ''

  const cleaned = stripTechnicalWrappers(raw)
  const translated = cleaned ? matchKnownTechnicalError(cleaned) : null

  const reason = translated ?? (cleaned && !looksTechnicalOrRaw(cleaned) ? cleaned : null)

  if (!reason) {
    return fallback
  }

  if (prefix) {
    if (reason.startsWith(prefix)) return reason
    return `${prefix}：${reason}`
  }
  return reason
}
