import { app } from 'electron'
import { accessSync, constants, mkdirSync } from 'fs'
import path from 'path'

/**
 * 获取软件安装目录：
 * - 打包后为可执行文件所在目录（例如 D:\Software\Kohaku）
 * - 开发模式下为项目根目录
 */
export function getAppInstallDir(): string {
  return app.isPackaged ? path.dirname(app.getPath('exe')) : app.getAppPath()
}

export function ensureWritableDir(dir: string): string {
  // recursive 可复用已有目录，遇到同名普通文件则抛错。
  mkdirSync(dir, { recursive: true })
  accessSync(dir, constants.W_OK)
  return dir
}

/**
 * 优先在软件安装目录下解析子目录；若安装目录不可写（例如装在 Program Files 且无管理员权限），
 * 自动回退到 Electron userData 目录，避免报错。
 */
export function resolveInstallSubdir(...segments: string[]): string {
  const preferred = path.join(getAppInstallDir(), ...segments)
  try {
    return ensureWritableDir(preferred)
  } catch {
    return ensureWritableDir(path.join(app.getPath('userData'), ...segments))
  }
}
