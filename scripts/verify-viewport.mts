// 键盘弹出自检：模拟软键盘逐帧展开（IHM 动画会一帧一帧改 visualViewport 高度），
// 对比 0.2.5 旧算法与 viewport-math.ts 新算法的可用高度，
// 锁死「整页白屏（可用高度趋近 0）」这个回归。
// 运行：node --experimental-strip-types scripts/verify-viewport.mts
import { computeViewport } from '../src/hooks/viewport-math.ts';

const KB_THRESHOLD = 90;

/** 旧算法（0.2.5 及之前）：基准会追着缩小的视口一路咬合，再按原生键盘值扣一次 */
function legacyUsable(heights: number[], nativeKb: number, coarse = true, baseStart = heights[0]) {
  let base = baseStart;
  let usable = baseStart;
  let kbOpen = false;
  for (const height of heights) {
    if (coarse) {
      if (height > base) base = height;
      if (base - height <= KB_THRESHOLD) base = height; // ← 白屏根因：动画中途把基准下调
    } else {
      base = height;
    }
    const vvKb = base - height;
    kbOpen = Math.max(nativeKb, vvKb) > KB_THRESHOLD;
    usable = Math.max(0, Math.min(height, base - Math.max(0, nativeKb)));
  }
  return { usable, kbOpen, base };
}

/** 新算法：按真实事件序列跑 computeViewport */
function newUsable(heights: number[], nativeKb: number, coarse = true) {
  let screenBase = heights[0];
  let usable = heights[0];
  let kbOpen = false;
  for (const height of heights) {
    const state = computeViewport({ height, screenBase, nativeKb, coarse, widthChanged: false });
    screenBase = state.screenBase;
    usable = state.usable;
    kbOpen = state.kbOpen;
  }
  return { usable, kbOpen, base: screenBase };
}

type Case = {
  name: string;
  heights: number[];
  nativeKb: number;
  coarse?: boolean;
  expect: { usable: number; kbOpen: boolean };
};

const frameAt = (from: number, to: number, step: number) => {
  const out: number[] = [];
  for (let v = from; v >= to; v -= step) out.push(v);
  if (out[out.length - 1] !== to) out.push(to);
  return out;
};

const cases: Case[] = [
  {
    name: '② WebView 随键盘缩 + 原生 kb=380（逐帧 40px 动画）',
    heights: frameAt(860, 472, 40),
    nativeKb: 380,
    expect: { usable: 472, kbOpen: true },
  },
  {
    name: '② WebView 随键盘缩 + 原生 kb=380（一帧到位）',
    heights: [860, 472],
    nativeKb: 380,
    expect: { usable: 472, kbOpen: true },
  },
  {
    name: '① WebView 不缩 + 原生 kb=380（只能靠原生扣）',
    heights: [860, 860, 860],
    nativeKb: 380,
    expect: { usable: 480, kbOpen: true },
  },
  {
    name: '键盘收起：472 → 860',
    heights: frameAt(860, 472, 40).concat(frameAt(472, 860, 40)),
    nativeKb: 0,
    expect: { usable: 860, kbOpen: false },
  },
  {
    name: '桌面拖窗口（非触屏，不应隐藏导航）',
    heights: [860, 700, 500],
    nativeKb: 0,
    coarse: false,
    expect: { usable: 500, kbOpen: false },
  },
];

let failed = 0;
for (const c of cases) {
  const legacy = legacyUsable(c.heights, c.nativeKb, c.coarse ?? true);
  const next = newUsable(c.heights, c.nativeKb, c.coarse ?? true);
  const ok = next.usable === c.expect.usable && next.kbOpen === c.expect.kbOpen;
  if (!ok) failed += 1;
  console.log(
    `[${ok ? 'PASS' : 'FAIL'}] ${c.name}\n` +
      `         旧算法 usable=${legacy.usable}px kbOpen=${legacy.kbOpen}（${legacy.usable < 160 ? '白屏' : 'ok'}）\n` +
      `         新算法 usable=${next.usable}px kbOpen=${next.kbOpen}  期望 usable=${c.expect.usable}px kbOpen=${c.expect.kbOpen}`,
  );
}

if (failed) {
  console.error(`\n${failed} 个场景未通过`);
  process.exit(1);
}
console.log('\n全部场景通过：键盘展开不再把可用高度扣成 0。');
