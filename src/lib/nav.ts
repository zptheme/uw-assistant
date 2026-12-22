// 路由与导航单源：侧边栏 / 底部导航 / 快捷入口都从这份声明派生。
//
// 保鉴 2.0 移动端 4 Tab：工作台 / 案例 / 问小保 / 知识库（选中项凸起渐变圆球）；
// 「评估历史」移出底栏（首页快捷胶囊 + 案例页进入）；「设置」收进顶栏右侧齿轮。
// 桌面端保留完整侧栏（含评估历史、官网、更新记录、设置）。
// EXPORTS: NAV_ITEMS, MOBILE_NAV_ITEMS, navOf, type NavItem
import {
  IcFolder,
  IcGear,
  IcHistory,
  IcShield,
  TabAsk,
  TabCase,
  TabHome,
  TabKnowledge,
  type AppIcon,
} from '@/components/icons';

export interface NavItem {
  path: string;
  label: string;
  /** 底部导航短标签 */
  short?: string;
  icon: AppIcon;
  /** 描述（侧栏 tooltip、帮助页） */
  desc: string;
  /** 是否出现在底部移动导航（4 个） */
  mobile?: boolean;
  /** 角色权限门槛：viewer 也能进的才不标 */
  adminOnly?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { path: '/', label: '工作台', short: '工作台', icon: TabHome, desc: '今日待办、快捷入口与最近案例', mobile: true },
  { path: '/cases', label: '核保案例', short: '案例', icon: TabCase, desc: '客户核保案例列表与新建', mobile: true },
  { path: '/ai-chat', label: '问小保', short: '问小保', icon: TabAsk, desc: 'AI 核保助手：疾病核保问答与解读', mobile: true },
  { path: '/knowledge', label: '核保知识库', short: '知识', icon: TabKnowledge, desc: '按疾病查核保口径', mobile: true },
  { path: '/history', label: '评估历史', short: '历史', icon: IcHistory, desc: '全部评估记录的查询与筛选' },
  { path: '/official', label: '官方网站', short: '官网', icon: IcShield, desc: '在 APP 内浏览 zptheme.com' },
  { path: '/guide', label: '指南须知', short: '指南', icon: IcFolder, desc: '使用指南与版本更新记录' },
  { path: '/settings', label: '设置', short: '设置', icon: IcGear, desc: 'AI 模型、角色与密码、备份恢复、数据管理', adminOnly: true },
];

export const MOBILE_NAV_ITEMS = NAV_ITEMS.filter((i) => i.mobile);

export function navOf(path: string): NavItem | undefined {
  return NAV_ITEMS.find((i) => i.path === path);
}