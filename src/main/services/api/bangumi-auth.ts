import { BrowserWindow, nativeImage, session } from 'electron'
import appIconPath from '../../../../build/icon.ico?asset'
import {
  getSettingsBundle,
  setSecret,
  updateSettingsSection
} from '@main/services/settings'
import type { BgmLoginResult } from '@shared/types'
import { clearBangumiMeCache, fetchBangumiMe } from './bangumi'

const BGM_CREATE_TOKEN_URL = 'https://next.bgm.tv/demo/access-token/create'

let activeAuthWindow: BrowserWindow | null = null
let activeAuthPromise: Promise<BgmLoginResult> | null = null

export function closeBangumiAuthWindow(): void {
  if (activeAuthWindow && !activeAuthWindow.isDestroyed()) {
    activeAuthWindow.close()
  }
  activeAuthWindow = null
}

/**
 * 注入到 Bangumi Token 创建页的轻量脚本：
 * 1) 顶部显示友好引导条，告知用户登录后点击生成即可自动完成授权；
 * 2) 尝试为备注名预填 Kohaku Desktop 并默认选择较长有效期；
 * 3) 不绕过任何登录校验或验证码，完全由用户自行交互完成。
 */
const HELPER_BANNER_SCRIPT = `
(() => {
  try {
    let bar = document.getElementById('kohaku-bgm-guide');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'kohaku-bgm-guide';
      bar.style.cssText = [
        'position:fixed',
        'top:0',
        'left:0',
        'right:0',
        'z-index:2147483647',
        'background:linear-gradient(90deg,#181924,#251d36)',
        'color:#f4f4f8',
        'font-family:system-ui,-apple-system,"Segoe UI",sans-serif',
        'font-size:13px',
        'padding:10px 16px',
        'border-bottom:1px solid rgba(255,255,255,0.14)',
        'box-shadow:0 4px 16px rgba(0,0,0,0.35)',
        'display:flex',
        'align-items:center',
        'justify-content:space-between',
        'gap:12px'
      ].join(';');
      bar.innerHTML = '<span id="kohaku-bgm-guide-text"><strong>Kohaku 一键授权：</strong>请正常登录 Bangumi，填写备注并点击<strong>生成</strong>，Kohaku 将自动检测并加密保存。</span>';
      document.body.prepend(bar);
      document.body.style.paddingTop = '48px';
    }
  } catch {}
})();
`

function buildBannerStatusScript(message: string, tone: 'info' | 'success'): string {
  const bg =
    tone === 'success'
      ? 'linear-gradient(90deg,#113322,#1a4d34)'
      : 'linear-gradient(90deg,#181924,#251d36)'
  return `(() => {
    try {
      const bar = document.getElementById('kohaku-bgm-guide');
      const text = document.getElementById('kohaku-bgm-guide-text');
      if (bar) bar.style.background = ${JSON.stringify(bg)};
      if (text) text.textContent = ${JSON.stringify(message)};
    } catch {}
  })();`
}

/**
 * 从 Bangumi Token 页面扫描疑似新生成的 Access Token 候选字符串。
 * 优先扫描只读输入框与代码块，所有候选值均在主进程通过 /v0/me 真实校验。
 */
const SCAN_TOKEN_CANDIDATES_SCRIPT = `
(() => {
  try {
    const priority = new Set();
    const fallback = new Set();
    const tokenPattern = /\\b[A-Za-z0-9_-]{32,80}\\b/g;

    const addFromText = (text, target) => {
      if (!text) return;
      const matches = text.match(tokenPattern);
      if (!matches) return;
      for (const m of matches) {
        if (/[A-Za-z]/.test(m) && /[0-9]/.test(m) && !/^https?|^mozilla|^webkit/i.test(m)) {
          target.add(m);
        }
      }
    };

    const priorityEls = document.querySelectorAll(
      'code, pre, input[readonly], textarea[readonly], [class*="token"], [data-token]'
    );
    for (const el of priorityEls) {
      if ('value' in el && typeof el.value === 'string') {
        addFromText(el.value, priority);
      }
      addFromText(el.textContent || '', priority);
    }

    if (priority.size === 0 && document.body) {
      addFromText(document.body.innerText || '', fallback);
    }

    return [...priority, ...fallback].slice(0, 8);
  } catch {
    return [];
  }
})();
`

export function loginBangumiWithWindow(
  getParentWindow: () => BrowserWindow | null
): Promise<BgmLoginResult> {
  if (activeAuthWindow && !activeAuthWindow.isDestroyed() && activeAuthPromise) {
    if (activeAuthWindow.isMinimized()) activeAuthWindow.restore()
    activeAuthWindow.focus()
    return activeAuthPromise
  }

  activeAuthPromise = new Promise<BgmLoginResult>((resolve) => {
    const partitionName = `bgm-auth-${Date.now()}`
    const authSession = session.fromPartition(partitionName, { cache: false })

    const { proxy } = getSettingsBundle()
    const applyProxyPromise =
      proxy.enabled && proxy.host.trim() && proxy.port > 0
        ? authSession.setProxy({
            proxyRules: `${proxy.protocol}://${proxy.host.trim()}:${proxy.port}`
          })
        : Promise.resolve()

    const parent = getParentWindow()
    const win = new BrowserWindow({
      width: 540,
      height: 760,
      minWidth: 440,
      minHeight: 600,
      parent: parent && !parent.isDestroyed() ? parent : undefined,
      modal: false,
      show: true,
      autoHideMenuBar: true,
      icon: (() => {
        const icon = nativeImage.createFromPath(appIconPath)
        return icon.isEmpty() ? appIconPath : icon
      })(),
      title: '登录 Bangumi (番组计划)',
      backgroundColor: '#16171f',
      webPreferences: {
        partition: partitionName,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true
      }
    })

    activeAuthWindow = win

    let settled = false
    let pollTimer: ReturnType<typeof setInterval> | null = null
    let isValidating = false
    let redirectedBackCount = 0
    const testedCandidates = new Set<string>()

    let closeTimer: ReturnType<typeof setTimeout> | null = null

    const cleanup = () => {
      if (pollTimer) {
        clearInterval(pollTimer)
        pollTimer = null
      }
      if (closeTimer) {
        clearTimeout(closeTimer)
        closeTimer = null
      }
      if (activeAuthWindow === win) {
        activeAuthWindow = null
      }
      activeAuthPromise = null
    }

    const updateBannerStatus = (message: string, tone: 'info' | 'success') => {
      if (win.isDestroyed()) return
      void win.webContents
        .executeJavaScript(buildBannerStatusScript(message, tone))
        .catch(() => {})
    }

    const finish = (result: BgmLoginResult, closeDelayMs = 0) => {
      if (settled) return
      settled = true
      if (pollTimer) {
        clearInterval(pollTimer)
        pollTimer = null
      }
      resolve(result)

      if (closeDelayMs > 0 && !win.isDestroyed()) {
        closeTimer = setTimeout(() => {
          closeTimer = null
          cleanup()
          if (!win.isDestroyed()) {
            win.close()
          }
        }, closeDelayMs)
      } else {
        cleanup()
        if (!win.isDestroyed()) {
          win.close()
        }
      }
    }

    const injectHelperIfNeeded = () => {
      if (win.isDestroyed()) return
      const currentUrl = win.webContents.getURL()
      if (/^https:\/\/next\.bgm\.tv\/demo\/access-token/i.test(currentUrl)) {
        void win.webContents.executeJavaScript(HELPER_BANNER_SCRIPT).catch(() => {})
      }
    }

    const maybeRedirectToTokenPage = (url: string) => {
      if (win.isDestroyed()) return
      // 登录完成后如果跳转到了首页或个人页，自动引导回 Token 创建页
      const isHomeOrProfile =
        /^https:\/\/(next\.)?bgm\.tv\/?(\?.*)?$/i.test(url) ||
        /^https:\/\/(next\.)?bgm\.tv\/user\//i.test(url)
      if (isHomeOrProfile && redirectedBackCount < 3) {
        redirectedBackCount += 1
        void win.loadURL(BGM_CREATE_TOKEN_URL).catch(() => {})
      }
    }

    win.webContents.on('did-finish-load', () => {
      injectHelperIfNeeded()
      maybeRedirectToTokenPage(win.webContents.getURL())
    })

    win.webContents.on('did-navigate', (_event, url) => {
      injectHelperIfNeeded()
      maybeRedirectToTokenPage(url)
    })

    win.webContents.on('did-navigate-in-page', (_event, url) => {
      injectHelperIfNeeded()
      maybeRedirectToTokenPage(url)
    })

    // 定期扫描 Token 创建页上的新生成字符串，并用 /v0/me 真实校验
    pollTimer = setInterval(() => {
      if (settled || isValidating || win.isDestroyed()) return
      const currentUrl = win.webContents.getURL()
      if (!/^https:\/\/next\.bgm\.tv\/demo\/access-token/i.test(currentUrl)) {
        return
      }

      isValidating = true
      void (async () => {
        try {
          const candidates = (await win.webContents.executeJavaScript(
            SCAN_TOKEN_CANDIDATES_SCRIPT
          )) as string[]

          if (!Array.isArray(candidates) || candidates.length === 0) {
            return
          }

          const freshCandidates = candidates.filter((c) => !testedCandidates.has(c))
          if (freshCandidates.length === 0) {
            return
          }
          for (const c of freshCandidates) {
            testedCandidates.add(c)
          }

          updateBannerStatus('检测到令牌，正在校验 Bangumi 身份...', 'info')

          const results = await Promise.allSettled(
            freshCandidates.map(async (candidate) => {
              const profile = await fetchBangumiMe(candidate)
              return { candidate, profile }
            })
          )

          for (const item of results) {
            if (settled) return
            if (item.status === 'fulfilled' && item.value.profile) {
              const { candidate, profile } = item.value
              // 真实校验通过：加密保存 Token 并自动同步用户名
              setSecret('bangumi_token', candidate)
              const { general } = getSettingsBundle()
              if (general.bangumiUsername !== profile.username) {
                updateSettingsSection('general', {
                  ...general,
                  bangumiUsername: profile.username
                })
              }
              clearBangumiMeCache()
              updateBannerStatus(
                `授权成功！已登录 ${profile.nickname}，正在返回 Kohaku...`,
                'success'
              )
              finish(
                {
                  success: true,
                  profile
                },
                650
              )
              return
            }
          }

          if (!settled) {
            updateBannerStatus(
              'Kohaku 一键授权：请正常登录 Bangumi，填写备注并点击生成，Kohaku 将自动检测并加密保存。',
              'info'
            )
          }
        } catch {
          // 页面正在导航或已销毁时静默忽略
        } finally {
          isValidating = false
        }
      })()
    }, 900)

    win.on('closed', () => {
      cleanup()
      if (!settled) {
        settled = true
        resolve({
          success: false,
          cancelled: true,
          message: '已取消 Bangumi 登录'
        })
      }
      // 等待窗口底层 webContents 彻底释放后再清理临时 session，避免触发 Electron 闪退
      setTimeout(() => {
        void authSession.clearStorageData().catch(() => {})
      }, 300)
    })

    void applyProxyPromise
      .catch(() => {})
      .finally(() => {
        if (!win.isDestroyed()) {
          void win.loadURL(BGM_CREATE_TOKEN_URL).catch(() => {})
        }
      })
  })

  return activeAuthPromise
}
