import type { UseMutationResult } from '@tanstack/react-query'
import { useCallback, useRef } from 'react'
import { newIdempotencyKey } from '../api/idempotencyKey'

/**
 * 提交防重的单点出口(R4-2/R6-3):重入守卫 + busy 按钮面 + 幂等键持有收进一个 hook,
 * 各弹窗不再各自复制 `if (mutation.isPending) return` 三件套样板。
 *
 * run 接受提交 thunk 而非提交变量:表单弹窗的提交流程是 RHF-first(mutation 嵌在
 * handleSubmit 的回调里),前置校验各有各的形态,hook 只管"busy 期吞掉整个流程"与按钮面。
 *
 * 幂等键也在此持有:一枚键=一次提交意图,换键的时机只有"上一次尝试成功了"这一个。
 * - 失败后重试**不换**:服务端按(用户, 路由, 键)仲裁,同键才谈得上"这是同一发";
 * - 在途重入**不换**(当场被 busy 吞掉,走不到取键那一步);
 * - 成功后再点**换**:同一弹窗实例里连建两条是两个意图,复用旧键会把第二发回放成
 *   第一发的响应、静默丢掉一条记录。绝大多数发起弹窗成功后即关闭(条件挂载→下次打开
 *   是新实例、天然新键),这条只兜住"成功不关窗"的那些。
 * 键经 thunk 形参交出而非 ref 字段:调用点在 mutation 之后解构 guard,mutationFn 闭包读
 * ref.current 会陷入 guard↔mutation 的循环推断;形参把"这一次提交用这一枚键"变成数据流。
 */
export function useGuardedSubmit<TVars, TData, TError = Error>(
  mutation: UseMutationResult<TData, TError, TVars>,
) {
  const busy = mutation.isPending
  const idempotencyKey = useRef(newIdempotencyKey())
  const run = useCallback(
    (thunk: (idempotencyKey: string) => void) => {
      if (busy) return
      if (mutation.isSuccess) idempotencyKey.current = newIdempotencyKey()
      thunk(idempotencyKey.current)
    },
    [busy, mutation.isSuccess],
  )
  return {
    run,
    busy,
    /** Modal 确认/取消钮的 busy 面:busy 期禁用(不引入 loading 视觉变化,保持各弹窗原形态) */
    okButtonProps: { disabled: busy },
    cancelButtonProps: { disabled: busy },
  } as const
}
