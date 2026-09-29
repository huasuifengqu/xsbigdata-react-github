/**
 * 主题持久化的浏览器副作用模块(R2-4):cookie+localStorage 双写、DOM 属性应用、
 * 跨标签同步读取。分界判据="是否持有 store 状态"——mode 状态机在 web/src/stores/theme.ts
 * (zustand),本模块只承接它调用的 IO 写入与读取,自身零状态、零依赖。
 */

/** 主题持久化键(cookie 与 localStorage 同键;public/theme-init.js 防闪脚本同键)。 */
export const THEME_KEY = 'xs-theme'

export type ThemeMode = 'light' | 'dark'

/** html 属性与底色统一在此(防闪首绘由 public/theme-init.js 承担,这里只管切换后的同步)。 */
export function applyThemeToDom(mode: ThemeMode): void {
  const root = document.documentElement
  if (mode === 'dark') {
    root.setAttribute('data-theme', 'dark')
    root.style.colorScheme = 'dark'
    root.style.backgroundColor = '#141a16'
  } else {
    root.removeAttribute('data-theme')
    root.style.colorScheme = 'light'
    root.style.backgroundColor = ''
  }
}

/** 双写持久化:cookie 供服务端/防闪脚本读,localStorage 供跨标签 storage 事件与 JS 读。
 * HTTPS 下补 Secure(HTTP 内网部署不能强制,否则主题 cookie 写不进去)。 */
export function persistTheme(mode: ThemeMode): void {
  const flag = mode === 'dark' ? '1' : ''
  document.cookie = `${THEME_KEY}=${flag}; path=/; max-age=31536000; samesite=lax${
    location.protocol === 'https:' ? '; secure' : ''
  }`
  try {
    if (flag) localStorage.setItem(THEME_KEY, flag)
    else localStorage.removeItem(THEME_KEY)
  } catch {
    /* 隐私模式忽略 */
  }
}

/** 初值:防闪脚本已按持久化值设置好 data-theme,这里读 DOM 而非再读存储。
 * 模块加载期可能运行在无 DOM 环境(vitest 单测)——缺省亮色。 */
export function readThemeFromDom(): ThemeMode {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
}

/** 跨标签同步读(storage 事件只在"其它标签页"触发后调用)。 */
export function readThemeFromStorage(): ThemeMode {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(THEME_KEY) ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}
