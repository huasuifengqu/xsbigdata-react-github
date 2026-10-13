import {
  applyThemeToDom,
  persistTheme,
  readThemeFromStorage,
  type ThemeMode,
} from '@shared/effects/themeStorage'
import { create } from 'zustand'

/**
 * 主题状态机(纯状态):切换/同步只 set mode,浏览器 IO(DOM 属性、cookie+localStorage
 * 双写、跨标签读取)全部归 @shared/effects/themeStorage——R2-4 分界判据"是否持有 store 状态"。
 * THEME_KEY 的唯一出处随 IO 移入 effects,storage 监听(main.tsx)从那里取键。
 * 初值直读存储(防闪脚本 2026-10-13 移除,刷新首帧接受亮色空窗)。
 */
interface ThemeState {
  mode: ThemeMode
  init: () => void
  toggle: () => void
  /** 其它标签页切换主题后同步(storage 事件只在其它标签页触发)。 */
  syncFromStorage: () => void
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  mode: readThemeFromStorage(),
  init: () => {
    applyThemeToDom(get().mode)
  },
  toggle: () => {
    const next: ThemeMode = get().mode === 'dark' ? 'light' : 'dark'
    persistTheme(next)
    applyThemeToDom(next)
    set({ mode: next })
  },
  syncFromStorage: () => {
    const next = readThemeFromStorage()
    applyThemeToDom(next)
    set({ mode: next })
  },
}))
