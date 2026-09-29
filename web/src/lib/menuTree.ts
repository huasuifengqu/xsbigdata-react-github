/**
 * 菜单授权勾选语义(纯函数,与 MenuCheckTree 组件分文件——react-refresh 边界):
 * - 回显契约:集合只放"叶子 ∩ 已授权",父级勾选/半勾态由级联推导呈现
 *   全勾/半勾,避免把父 id 塞进去导致整棵子树被强制全勾。
 * - 提交契约:全勾节点 ∪ 半勾祖先节点(保证完整祖先链),后端整体替换角色授权。
 */

export interface MenuCheckNode {
  id: number
  label: string
  children?: MenuCheckNode[]
}

/** 后端菜单树(MenuNode)→ 勾选树(仅 Directory/Page/Button 名称与 id)。 */
export function toCheckNodes(
  menus: readonly { id: number; name: string; children: unknown[] }[],
): MenuCheckNode[] {
  return menus.map((m) => {
    const children =
      m.children.length > 0
        ? toCheckNodes(m.children as Parameters<typeof toCheckNodes>[0])
        : undefined
    // exactOptionalPropertyTypes:无子节点时不写 children 键
    return children ? { id: m.id, label: m.name, children } : { id: m.id, label: m.name }
  })
}

/** 提交值推导:全勾节点 ∪ 半勾祖先(半勾目录本身也入集合,父级权限行随子级一并提交)。 */
export function collectMenuIds(
  nodes: readonly MenuCheckNode[],
  checked: ReadonlySet<number>,
): number[] {
  const fullyChecked = new Set<number>()
  const halfChecked = new Set<number>()
  const walk = (list: readonly MenuCheckNode[]): void => {
    for (const node of list) {
      if (!node.children || node.children.length === 0) {
        if (checked.has(node.id)) fullyChecked.add(node.id)
        continue
      }
      walk(node.children)
      const allChecked = node.children.every((c) => fullyChecked.has(c.id))
      const anyTouched = node.children.some((c) => fullyChecked.has(c.id) || halfChecked.has(c.id))
      if (allChecked) fullyChecked.add(node.id)
      else if (anyTouched) halfChecked.add(node.id)
    }
  }
  walk(nodes)
  return [...fullyChecked, ...halfChecked]
}

/** 回显:叶子 ∩ 已授权 id(父级靠推导)。 */
export function echoCheckedLeaves(
  nodes: readonly MenuCheckNode[],
  granted: ReadonlySet<number>,
): Set<number> {
  const leaves = new Set<number>()
  const walk = (list: readonly MenuCheckNode[]): void => {
    for (const node of list) {
      if (!node.children || node.children.length === 0) {
        if (granted.has(node.id)) leaves.add(node.id)
      } else {
        walk(node.children)
      }
    }
  }
  walk(nodes)
  return leaves
}
