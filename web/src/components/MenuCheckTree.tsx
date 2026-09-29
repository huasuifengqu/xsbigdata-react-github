import type { MenuCheckNode } from '@/lib/menuTree'

import { Checkbox, Typography } from 'antd'

import { useMemo } from 'react'

/**
 * 菜单授权勾选树(勾选/半勾/级联状态自管):
 * 显示状态自底向上推导——叶子勾选 = 集合含其 id;目录全勾 = 全部子节点全勾;
 * 半勾 = 未全勾但子树内有勾选。勾选/取消任一节点 = 整棵子树加入/移出集合。
 * 回显与提交的契约语义见 @/lib/menuTree(纯函数层)。
 * 不换 antd Tree checkable:其 checkedKeys 级联语义无法表达"服务端下发目录 id
 * 而子节点部分勾选"的回显形态(会把目录级联成全勾),契约层保持自管。
 */

function descendants(node: MenuCheckNode, into: Set<number>): void {
  into.add(node.id)
  node.children?.forEach((c) => descendants(c, into))
}

interface NodeState {
  checked: boolean
  half: boolean
}

function deriveStates(
  nodes: readonly MenuCheckNode[],
  checked: ReadonlySet<number>,
): Map<number, NodeState> {
  const states = new Map<number, NodeState>()
  const walk = (list: readonly MenuCheckNode[]): void => {
    for (const node of list) {
      if (!node.children || node.children.length === 0) {
        states.set(node.id, { checked: checked.has(node.id), half: false })
        continue
      }
      walk(node.children)
      const allChecked = node.children.every((c) => states.get(c.id)?.checked)
      const anyTouched = node.children.some((c) => {
        const s = states.get(c.id)
        return s?.checked || s?.half
      })
      states.set(node.id, { checked: allChecked, half: !allChecked && anyTouched })
    }
  }
  walk(nodes)
  return states
}

function CheckNodeRow({
  node,
  states,
  onToggle,
  depth,
}: {
  node: MenuCheckNode
  states: Map<number, NodeState>
  onToggle: (node: MenuCheckNode, next: boolean) => void
  depth: number
}) {
  const state = states.get(node.id) ?? { checked: false, half: false }
  return (
    <div>
      <div
        style={{ display: 'flex', alignItems: 'center', paddingLeft: depth * 24, paddingBlock: 2 }}
      >
        <Checkbox
          checked={state.checked}
          indeterminate={state.half}
          onChange={(e) => onToggle(node, e.target.checked)}
          style={{ paddingBlock: 1, marginInlineEnd: 8 }}
        />
        <Typography.Text
          style={{ cursor: 'pointer' }}
          onClick={() => onToggle(node, !state.checked)}
        >
          {node.label}
        </Typography.Text>
      </div>
      {node.children?.map((child) => (
        <CheckNodeRow
          key={child.id}
          node={child}
          states={states}
          onToggle={onToggle}
          depth={depth + 1}
        />
      ))}
    </div>
  )
}

/** 勾选树组件:value 为"用户勾选集合",受控于父组件。 */
export function MenuCheckTree({
  nodes,
  value,
  onChange,
}: {
  nodes: readonly MenuCheckNode[]
  value: ReadonlySet<number>
  onChange: (next: Set<number>) => void
}) {
  const states = useMemo(() => deriveStates(nodes, value), [nodes, value])
  // 勾选/取消都在受控集合上做子树增删;deriveStates 负责把集合折算成显示状态
  const onToggle = (node: MenuCheckNode, next: boolean) => {
    const nextState = new Set(value)
    const subtree = new Set<number>()
    descendants(node, subtree)
    if (next) subtree.forEach((id) => nextState.add(id))
    else subtree.forEach((id) => nextState.delete(id))
    onChange(nextState)
  }
  return (
    <div>
      {nodes.map((node) => (
        <CheckNodeRow key={node.id} node={node} states={states} onToggle={onToggle} depth={0} />
      ))}
    </div>
  )
}
