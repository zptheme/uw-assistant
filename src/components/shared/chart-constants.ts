// Recharts 坐标轴 / 网格统一样式常量（与组件分开成文件，满足 react-refresh only-export-components）。
// 颜色一律语义 token，禁止硬编码（lint:tokens 守门）。

/** Recharts 坐标轴统一样式：10px muted 刻度、细边框线、无刻度线 */
export const CHART_AXIS = {
  tick: { fontSize: 10, fill: 'var(--muted-foreground)' },
  axisLine: { stroke: 'var(--border)' },
  tickLine: false as const,
};

/** 横向淡网格：3-3 虚线、border 色、只留横线 */
export const CHART_GRID = {
  strokeDasharray: '3 3',
  stroke: 'var(--border)',
  strokeOpacity: 0.5,
  vertical: false as const,
};
