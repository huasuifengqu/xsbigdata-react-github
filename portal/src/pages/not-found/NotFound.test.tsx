import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { renderWithRouter } from '../../test/renderWithRouter'
import { NotFound } from './NotFound'

describe('404(NotFound)', () => {
  it('占位文案与返回首页出路', async () => {
    await renderWithRouter(<NotFound />, {
      path: '/nowhere',
      extra: [{ path: '/', element: <div>门户首页探针</div> }],
    })

    expect(screen.getByText('页面不存在')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /返\s*回\s*首\s*页/ }))
    expect(await screen.findByText('门户首页探针')).toBeTruthy()
  })
})
