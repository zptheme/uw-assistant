"use client"

import * as React from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"

import { cn } from "@/lib/utils"

function Tabs({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function TabsList({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List>) {
  // 移动端/窄屏：tab 超出屏宽时横向滚动，不互相挤压。
  // 触屏本来就能滑动；鼠标用户这里补「按住拖动」——Radix 在 mousedown 阶段就切 tab，
  // 所以拖动开始时要把选中态还原回原来那个，避免拖一下就被切走。
  const ref = React.useRef<HTMLDivElement | null>(null);
  const drag = React.useRef<{ id: number; x: number; left: number; moved: boolean } | null>(null);
  const activeBefore = React.useRef<HTMLElement | null>(null);

  const scrollable = () => {
    const el = ref.current;
    return !!el && el.scrollWidth > el.clientWidth + 1;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || !scrollable() || e.pointerType === 'touch') return;
    drag.current = { id: e.pointerId, x: e.clientX, left: el.scrollLeft, moved: false };
    activeBefore.current = el.querySelector<HTMLElement>('[data-state="active"]');
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = ref.current;
    if (!d || !el || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) < 5) return;
    if (!d.moved) {
      d.moved = true;
      el.setPointerCapture(e.pointerId);
      el.style.cursor = 'grabbing';
      // 把 Radix 已经切走的 tab 切回来（合成 mousedown 会触发它的选中逻辑）
      activeBefore.current?.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, button: 0, ctrlKey: false }),
      );
      activeBefore.current = null;
    }
    el.scrollLeft = d.left - dx;
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (drag.current?.moved) {
      el.style.cursor = '';
      // 拖完的这次 click 不再往下传，避免误触
      const swallow = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      el.addEventListener('click', swallow, { capture: true, once: true });
      window.setTimeout(() => el.removeEventListener('click', swallow, true), 0);
    }
    drag.current = null;
    activeBefore.current = null;
  };

  return (
    <TabsPrimitive.List
      ref={ref}
      data-slot="tabs-list"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className={cn(
        // v2.0 展业中台 · 参考图式下划线页签：透明底 + 底部 1px 边框，激活项主色下划线
        // 保留横滑 + 拖动机制（移动端验收项），仅改视觉：去掉灰底胶囊容器
        "text-muted-foreground inline-flex h-9 w-fit max-w-full items-center justify-start overflow-x-auto border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        className
      )}
      {...props}
    />
  )
}

function TabsTrigger({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      className={cn(
        // v2.0 展业中台 · 下划线式：激活=主色文字 + 主色 2px 下划线；未激活=灰字透明下划线
        // 保留 grow/basis-auto 宽度策略与横滑拖动（见 TabsList）
        "data-[state=active]:border-primary data-[state=active]:text-primary dark:data-[state=active]:text-primary focus-visible:border-ring focus-visible:ring-ring/20 focus-visible:outline-ring text-muted-foreground dark:text-muted-foreground inline-flex h-9 grow shrink-0 basis-auto min-w-max items-center justify-center gap-1.5 border-b-2 border-transparent px-3 text-sm whitespace-nowrap transition-[color,border-color,box-shadow] hover:text-foreground data-[state=active]:font-medium focus-visible:ring-[3px] focus-visible:outline-1 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    />
  )
}

function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      data-slot="tabs-content"
      className={cn("flex-1 outline-none", className)}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsContent }
