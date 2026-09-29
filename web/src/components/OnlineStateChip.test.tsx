import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { OnlineStateChip } from './OnlineStateChip'

/** 在线状态徽标:枚举 → 文案/语义色,未知值回退"未知"。 */
describe('OnlineStateChip', () => {
  it.each([
    ['Online', '在线'],
    ['Alarm', '报警'],
    ['Offline', '离线'],
  ])('%s → %s', (state, label) => {
    render(<OnlineStateChip state={state} />)
    expect(screen.getByText(label)).toBeTruthy()
  })

  it.each([[null], [undefined], [42], ['Whatever']])('未知值(%p)回退"未知"', (state) => {
    render(<OnlineStateChip state={state} />)
    expect(screen.getByText('未知')).toBeTruthy()
  })
})
