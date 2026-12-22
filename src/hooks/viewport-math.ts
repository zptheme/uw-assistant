// 可视视口 → 可用高度的换算规则（纯函数，便于单测；hook 只负责读值、写 CSS 变量）。
//
// 为什么单独抽出来：Android 上软键盘有两种表现，而且会同时出现——
//   ① WebView 跟着键盘缩：visualViewport.height 变小；
//   ② 整窗不缩：只有原生 IME insets 知道键盘高度（window.__nativeKb）。
// 两条信号各扣一次就会把可用高度扣成 0 → .app-shell 塌陷 → 整页白屏。
// 0.2.2~0.2.5 的白屏就是这么来的：IHM 弹出动画期间 vv 一帧一帧缩小，
// 每帧差值都小于阈值，旧逻辑把「基准高度」一路咬合到缩小后的高度，
// 再拿「基准 − 原生键盘」去算，等于同一段高度被扣了两遍。
//
// 现在的原则只有三条：
//   1. 基准高度只在一个「键盘确实关闭」的时刻更新，动画期间绝不追着缩小值跑；
//   2. 键盘高度只扣一次：WebView 已经缩了就直接用可视高度，没缩才用原生值扣；
//   3. 无论信号多离谱，可用高度都不允许跌破基准的一半（宁可输入条贴低，也不整页空白）。
export const KB_THRESHOLD = 90;
export const WIDTH_TOLERANCE = 24;

export interface ViewportInput {
  /** 当前可视视口高度（CSS px） */
  height: number;
  /** 上一轮基准高度（CSS px，键盘关闭时的屏幕可用高度） */
  screenBase: number;
  /** 原生推来的键盘高度（CSS px）；浏览器路径为 0 */
  nativeKb: number;
  /** 触屏设备（(pointer: coarse)） */
  coarse: boolean;
  /** 视口宽度是否发生变化（旋转 / 分屏 / 桌面拖窗） */
  widthChanged: boolean;
}

export interface ViewportState {
  /** 页面可用高度：唯一高度来源，已且仅扣一次键盘 */
  usable: number;
  /** 键盘是否展开（决定隐藏底部导航） */
  kbOpen: boolean;
  /** 本轮更新后的基准高度，供下一轮继续使用 */
  screenBase: number;
}

export function computeViewport(input: ViewportInput): ViewportState {
  const height = Math.max(0, Math.round(input.height));
  const nativeKb = Math.max(0, Math.round(input.nativeKb));
  const zeroKb = nativeKb <= KB_THRESHOLD;

  // 1) 基准：换屏时重建；键盘关闭且视口回到/超过基准时（地址栏收起、键盘收起）抬高基准。
  //    只在“高度 ≥ 基准”时抬高，绝不因键盘把页面压小就下调基准——那正是白屏的起点。
  let screenBase = Math.max(0, Math.round(input.screenBase));
  if (input.widthChanged || screenBase <= 0) screenBase = height;
  else if (zeroKb && height >= screenBase) screenBase = height;

  const vvKb = Math.max(0, screenBase - height);

  if (!input.coarse) {
    // 桌面端：视口变小就是拖窗口，照实用；不隐藏底部导航，也不认原生键盘
    return { usable: height, kbOpen: false, screenBase };
  }

  const kbOpen = Math.max(vvKb, nativeKb) > KB_THRESHOLD;

  let usable = height;
  if (kbOpen) {
    // 2) 只扣一次：WebView 自己缩了（vvKb 超阈值）→ 可视高度已扣过，直接用；
    //    没缩（vvKb 很小）→ 才用原生键盘高度从基准里扣。
    usable = vvKb > KB_THRESHOLD ? height : Math.max(0, screenBase - nativeKb);
  }

  // 3) 白屏护栏：软键盘最多按屏高 45% 计，可用高度必须 ≥ 基准一半。
  //    万一某条信号异常（旧 ROM 把整屏当键盘、动画中途误判），至少保证页面还在。
  if (kbOpen) {
    const floor = Math.round(screenBase * 0.5);
    usable = Math.max(usable, Math.min(height, floor));
  }

  usable = Math.min(usable, height);

  return { usable, kbOpen, screenBase };
}
