import {
  ApartmentOutlined,
  CloudOutlined,
  ClusterOutlined,
  DashboardOutlined,
  DatabaseOutlined,
  DesktopOutlined,
  FileTextOutlined,
  FolderOutlined,
  LineChartOutlined,
  SettingOutlined,
  SyncOutlined,
  TagOutlined,
  UserOutlined,
} from '@ant-design/icons'
import type { ReactNode } from 'react'

/**
 * 菜单 icon 字段(后端菜单种子存 Element Plus 图标名)→ antd 图标元素映射
 * (按语义对应,Element Plus 与 antd 图标体系不同名)。
 * 存 ReactElement 而非组件引用:模块级元素是不可变描述符,合规于 react-hooks/static-components
 * (渲染期"创建组件"形态会触发该规则)。覆盖 DbSeeder 全部顶级目录图标;未识别名字回退通用图标,
 * 新增菜单种子无需改前端也能显示。
 */
const MENU_ICONS: Record<string, ReactNode> = {
  // DbSeeder 顶级目录
  Odometer: <DashboardOutlined />,
  DocumentCopy: <FileTextOutlined />,
  Setting: <SettingOutlined />,
  Files: <FolderOutlined />,
  OfficeBuilding: <ApartmentOutlined />,
  User: <UserOutlined />,
  Cloudy: <CloudOutlined />,
  Cpu: <ClusterOutlined />,
  DataLine: <LineChartOutlined />,
  Monitor: <DesktopOutlined />,
  // 预留常用二级图标
  Sync: <SyncOutlined />,
  Database: <DatabaseOutlined />,
}

export function menuIcon(name: string | null): ReactNode {
  return (name && MENU_ICONS[name]) || <TagOutlined />
}
