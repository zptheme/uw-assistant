import * as React from "react";

import { cn } from "@/lib/utils";

interface RippleItem {
  id: number;
  x: number;
  y: number;
  size: number;
}

/**
 * 点击 / 触摸波纹。放在需要反馈的可点击元素内部，
 * 父元素需 `position: relative; overflow: hidden`（组件已自带 overflow-hidden）。
 * 监听父元素 pointerdown，自动计算坐标注入波纹，动画结束后移除。
 */
export function Ripple({ className }: { className?: string }) {
  const hostRef = React.useRef<HTMLSpanElement>(null);
  const [items, setItems] = React.useState<RippleItem[]>([]);
  const idRef = React.useRef(0);

  React.useEffect(() => {
    const host = hostRef.current;
    const parent = host?.parentElement;
    if (!parent) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const handler = (e: PointerEvent) => {
      const rect = parent.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2;
      const x = e.clientX - rect.left - size / 2;
      const y = e.clientY - rect.top - size / 2;
      const id = idRef.current++;
      setItems((prev) => [...prev, { id, x, y, size }]);
      window.setTimeout(() => {
        setItems((prev) => prev.filter((r) => r.id !== id));
      }, 600);
    };

    parent.addEventListener("pointerdown", handler);
    return () => parent.removeEventListener("pointerdown", handler);
  }, []);

  return (
    <span
      ref={hostRef}
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]",
        className
      )}
    >
      {items.map((r) => (
        <span
          key={r.id}
          className="ripple-dot absolute rounded-full"
          style={{ left: r.x, top: r.y, width: r.size, height: r.size }}
        />
      ))}
    </span>
  );
}
