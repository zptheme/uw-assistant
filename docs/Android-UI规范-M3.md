# 保鉴 · Android UI 规范（Material 3 / M3 Expressive）

适用范围：`保鉴`（com.zptheme.uw_assistant）Android 端。全部尺寸为 dp，字号为 sp。标注 **[Expressive]** 的为 M3 Expressive 推荐做法，标注 **[弃用]** 的为不应再使用的旧规范。

---

## 0. 窗口尺寸分级

| 断点 | 宽度 | 导航形态 |
| --- | --- | --- |
| Compact | < 600dp | 底部 Navigation Bar |
| Medium | 600–839dp | Navigation Rail（宽 80dp） |
| Expanded | ≥ 840dp | Navigation Rail / Drawer |

---

## 1. 顶部 App Bar

### 1.1 变体与高度

| 变体 | Expanded 高度 | Collapsed 高度 | 适用 |
| --- | --- | --- | --- |
| Small | 64dp（无展开态） | 64dp | 二级页、详情页、表单页 |
| Medium flexible **[Expressive]** | 112dp | 64dp | 列表主页、需标题+副标题的页面 |
| Large flexible **[Expressive]** | 120dp | 64dp | 首页、品牌页 |

- 上述高度均为**组件内容高度**，不含状态栏；含安全区总占位 = 内容高度 + 状态栏 inset（常见 24dp）。
- 折叠规则：滚动 ≥ 12dp 开始折叠，滚动 0–96dp 区间内线性插值收起，标题字号在 112→64dp 过程中由 28sp 过渡到 22sp。
- **[弃用]** M2 的 56dp 顶栏；M3 旧版 `medium / large top app bar`（标题固定贴底、不可随滚动收起的实现）已被 flexible 取代。

### 1.2 水平内边距与元素尺寸

- 容器左右内边距：16dp（含 leading 图标按钮时，图标按钮自身留 4dp 内缩，视觉左边距仍为 16dp）。
- 导航图标按钮：48 × 48dp 触控热区，图标图形 24dp。
- 标题起始位置：leading 图标右侧间距 4dp（有返回键时标题中心线不再居中，改为左对齐 16dp）。
- 右侧操作按钮：每个 48 × 48dp，相邻间距 4dp，右端内边距 4dp。
- 标题：Small 22sp / Regular（400）/ 行高 28sp；Medium expanded 28sp / Regular / 行高 36sp；Large expanded 32sp / Regular / 行高 40sp。副标题 14sp / 行高 20sp / `onSurfaceVariant`。
- 数字类标题（金额、件数）使用 `actuarial-num` 等宽字形，字号不变。

### 1.3 操作按钮数量

- 最多 **3 个** 直接可见的操作按钮；第 4 个起收进「更多」溢出菜单（48dp 按钮 + 24dp 图标）。
- 排列规则：主操作最右、次操作居左，禁止并列两个同等权重的主操作；文字按钮高度 40dp，仅用于 ≤ 4 字符的场景。

### 1.4 滚动与颜色分隔

- 未滚动：容器 `surface`，无阴影。
- 滚动后：容器切换 `surfaceContainer`，底部 1dp 分隔线 `outlineVariant`；不使用投影堆叠。
- 折叠时标题做 opacity + 位移过渡（时长 200ms，标准缓动）。
- **[弃用]** 通过 elevation 阴影表达层级；改用 tonal surface 色阶。

### 1.5 颜色 Token

| 用途 | Token |
| --- | --- |
| 容器（默认） | `surface` |
| 容器（滚动后） | `surfaceContainer` |
| 标题 | `onSurface` |
| 副标题 / 未选中图标 | `onSurfaceVariant` |
| 分隔线 | `outlineVariant` |
| 图标（选中/激活） | `onSurface`（本项目主色 `primary`） |

### 1.6 安全区避让

- 状态栏：`WindowInsets.statusBars`，内容从状态栏底部开始。
- 刘海/挖孔：`WindowInsets.displayCutout`，短边横屏时左右各让出 cutout 宽度，标题不得进入 cutout 区域。
- 顶部 App Bar 不透明铺满状态栏底色（edge-to-edge），状态栏图标用浅色/深色随主题切换。

---

## 2. 底部 Navigation Bar

### 2.1 容器

- 容器高度 **80dp**（仅 compact 窗口，宽度 < 600dp）。
- 含安全区总占位 = 80dp + 底部 inset（手势导航 24dp / 三键导航 48dp），背景延伸到屏幕底边。
- 圆角：本项目采用悬浮玻璃形态，容器圆角 22dp，左右外边距 12dp，底部外边距 `10dp + inset`；规范态（无悬浮）为全宽直角、`surfaceContainer` 底色。

### 2.2 导航项布局

- 项数：3–5 个，等分宽度（`flex: 1`），水平居中；超过 5 项必须改用 Drawer。
- 结构：上图标、下标签，垂直排列。
- 图标：24dp（本项目视觉图标 22dp，占位仍按 24dp 计算）。
- Active indicator：**64 × 32dp**，圆角 16dp（全圆角胶囊）；图标居中于 indicator 内。
- 图标与标签垂直间距 **4dp**；单个导航项总高 32（indicator）+ 4 + 16（标签行高）= 52dp，上下留白各 14dp，合计 80dp。
- 标签：12sp / Medium（500）/ 行高 16sp，单行，超长省略，不得换行。

### 2.3 颜色 Token

| 状态 | 图标 | 标签 | Indicator |
| --- | --- | --- | --- |
| 选中 | `onSecondaryContainer`（本项目 `primary`） | `onSurface` | `secondaryContainer` |
| 未选中 | `onSurfaceVariant` | `onSurfaceVariant` | 无（透明） |

### 2.4 安全区与切换规则

- 底部避让：`WindowInsets.navigationBars`（手势区 24dp / 三键 48dp），导航项中心线不得落入手势热区。
- ≥ 600dp（medium 及以上）切换为 Navigation Rail：宽 80dp，indicator 56 × 32dp，图标与标签可只保留图标（带 tooltip）；不再使用底部 Navigation Bar。
- **[弃用]** M2 底栏 56dp 高、图标 24dp + 8sp 标签、无 indicator 的实现；BottomAppBar 的 FAB 缺口（notched）样式。

---

## 3. 通用 UI Token

### 3.1 间距

- 基础网格 **4dp**；常用档位：4 / 8 / 12 / 16 / 20 / 24 / 32 / 48dp。
- 页面左右内边距 16dp；卡片内边距 14–16dp；卡片间距 10–12dp；分组间距 16–24dp。

### 3.2 圆角

| 档位 | 值 | 用途 |
| --- | --- | --- |
| XS | 4dp | 徽标、标签 |
| S | 8dp | 输入框内元素、小按钮 |
| M | 12dp | 次级卡片 |
| L | 16dp | 主卡片、按钮 |
| XL | 28dp | 弹层、底部抽屉 |
| Full | 999dp | 胶囊按钮、筛选 chip |

### 3.3 触控热区

- 最小 **48 × 48dp**；视觉尺寸可小于热区（如 32dp 圆形按钮，热区扩到 48dp）。
- 相邻可点元素最小间距 8dp。

### 3.4 动效

| 场景 | 时长 | 缓动 |
| --- | --- | --- |
| 状态切换（选中、展开） | 200ms | `cubic-bezier(0.2, 0, 0, 1)`（emphasized decelerate） |
| 卡片/列表入场 | 240–300ms | `cubic-bezier(0.22, 1, 0.32, 1)`，逐条延迟 20ms，上限 140ms |
| 页面转场（前进/返回） | 300–480ms | 同上，返回时下层页差速跟随（0.48s / 位移 -24%） |
| 按压反馈 | 90–120ms | scale 0.96–0.98 |
| Indicator 位移 **[Expressive]** | spring，stiffness 420 / damping 34 | 跨项连续 morph，不用淡入淡出 |
| 图标选中 **[Expressive]** | spring，stiffness 520 / damping 26，scale 0.86 → 1 | — |

- 尊重系统「减弱动态效果」：关闭位移与缩放，仅保留 ≤ 100ms 的透明度过渡。

---

## 4. 设计稿标注要求

1. **区分两类高度**：每个顶/底栏必须同时标注「组件内容高度」与「含安全区总占位高度」，例：App Bar 内容 64dp / 含状态栏 88dp；Navigation Bar 内容 80dp / 含手势区 104dp。
2. 必须标注的尺寸：容器高宽、左右内边距、图标尺寸、indicator 尺寸与圆角、图标与标签间距、卡片圆角与内边距、触控热区。
3. 必须标注的颜色：容器 token、内容 token（`onSurface` / `onSurfaceVariant`）、indicator token、分隔线 token，并给出浅色/深色两套值。
4. 必须标注的字号：字号 / 字重 / 行高 / 字色，选中与未选中分别标注。
5. 必须标注的状态：默认、滚动后（折叠）、选中、按下、禁用、空态、加载态。
6. 一张标注稿只描述一个断点；compact 与 medium 分稿。
