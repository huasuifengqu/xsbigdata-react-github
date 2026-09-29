/**
 * antd Modal 的 busy 关闭守卫:提交在途时禁掉遮罩点击/Esc/右上角关闭,其余不受
 * 影响。以 props 对象形式 spread 到 Modal 上(busy 时三关闭通道一起锁,主动取消
 * 按钮不在此列,由调用方自行决定是否禁用)。
 */
export function busyModalClose(busy: boolean) {
  return { mask: { closable: !busy }, keyboard: !busy, closable: !busy } as const
}
