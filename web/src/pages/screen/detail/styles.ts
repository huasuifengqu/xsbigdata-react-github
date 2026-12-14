import type { CSSProperties } from 'react'

/**
 * 产业详情大屏子件的内联样式单件(R3-4 拆解自 IndustryDetailScreen.tsx,逐字段搬运):
 * 大屏嵌套 ScreenTheme 深色域,子件不引 antd 组件、样式内联维持原观感。
 */

/** 小号按钮内联样式:实心=色底白字,描边=色字+色描边(可覆写描边色)。 */
export function smallBtnStyle(filled: boolean, color: string, borderColor?: string): CSSProperties {
  const common: CSSProperties = {
    fontFamily: 'inherit',
    fontSize: 13,
    lineHeight: 1.75,
    fontWeight: 500,
    minWidth: 64,
    borderRadius: 4,
    cursor: 'pointer',
  }
  return filled
    ? { ...common, border: 'none', padding: '4px 10px', backgroundColor: color, color: '#fff' }
    : {
        ...common,
        padding: '3px 9px',
        backgroundColor: 'transparent',
        color,
        border: `1px solid ${borderColor ?? color}`,
      }
}

/** 文本按钮内联样式(无边框透明底,#8fd8c6 字色)。 */
export const TEXT_BTN_STYLE: CSSProperties = {
  fontFamily: 'inherit',
  fontSize: 13,
  lineHeight: 1.75,
  fontWeight: 500,
  color: '#8fd8c6',
  backgroundColor: 'transparent',
  border: 'none',
  padding: '4px 8px',
  cursor: 'pointer',
}
