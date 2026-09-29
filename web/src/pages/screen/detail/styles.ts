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

/** 表头单元格内联样式:sticky 置顶白底表头,#e0e0e0 分隔线。 */
export const TH_STYLE: CSSProperties = {
  padding: '6px 16px',
  borderBottom: '1px solid #e0e0e0',
  fontSize: 11,
  lineHeight: '24px',
  fontWeight: 500,
  textAlign: 'left',
  color: '#8fd8c6',
  position: 'sticky',
  top: 0,
  zIndex: 2,
  backgroundColor: '#fff',
}

export const tdStyle = (color: string): CSSProperties => ({
  padding: '6px 16px',
  borderBottom: '1px solid #e0e0e0',
  fontSize: 11,
  lineHeight: '20px',
  color,
})
