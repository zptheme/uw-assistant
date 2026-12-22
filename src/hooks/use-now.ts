import { useEffect, useState } from 'react';

/**
 * 全项目唯一的「现在戳」读取口：数据落定时刻优先，其次按低频心跳推进。
 *
 * 两个来源缺一不可：
 *  ① store 的 `dataAsOf` —— 每次增删改 / 整表读取都会推进它，数据一变派生立刻重算；
 *  ② 活时钟心跳 —— 应用开着过夜、跨周、跨月时没有任何数据写入，
 *     但「今日提醒 / 逾期 / 本周进度 / 近 30 天」这些口径必须自己往前走。
 *
 * ⚠️ 踩过的坑：早期版本是 `useState(() => Date.now())` —— 挂载时取一次就冻结，
 *    写进 useMemo 依赖也不会变，于是开一整天页面上的「今天」永远是打开那一刻。
 *
 * @param intervalMs 心跳间隔，默认 60 秒；图表一类重渲染昂贵的画面传更长的间隔。
 */
export function useNow(intervalMs = 60_000): number {
  const [tick, setTick] = useState(() => Date.now());
  useEffect(() => {
    const beat = () => setTick(Date.now());
    const id = setInterval(beat, intervalMs);
    // 手机切后台再回来、或屏幕熄灭一整夜：立刻校准一次，不等下一个心跳
    const onVis = () => { if (document.visibilityState === 'visible') beat(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [intervalMs]);
  return tick;
}
