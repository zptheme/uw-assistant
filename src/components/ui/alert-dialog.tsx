"use client"

import * as React from "react"
import * as AlertDialogPrimitive from "@radix-ui/react-alert-dialog"
import { motion, useDragControls } from "framer-motion"

import { cn } from "@/lib/utils"
import { shouldDismissSwipe, startSwipeDown } from "@/lib/swipeDismiss"
import { buttonVariants } from "@/components/ui/button"

function AlertDialog({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Root>) {
  return <AlertDialogPrimitive.Root data-slot="alert-dialog" {...props} />
}

function AlertDialogTrigger({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Trigger>) {
  return (
    <AlertDialogPrimitive.Trigger data-slot="alert-dialog-trigger" {...props} />
  )
}

function AlertDialogPortal({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Portal>) {
  return (
    <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />
  )
}

function AlertDialogOverlay({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Overlay>) {
  return (
    <AlertDialogPrimitive.Overlay
      data-slot="alert-dialog-overlay"
      className={cn(
        "data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]",
        className
      )}
      {...props}
    />
  )
}

function AlertDialogContent({
  className,
  children,
  onRequestClose,
  swipeEnabled = true,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Content> & {
  /** 移动端下滑关闭回调（不传则禁用下滑手势） */
  onRequestClose?: () => void
  /** 是否允许下滑关闭 */
  swipeEnabled?: boolean
}) {
  const panelRef = React.useRef<HTMLDivElement>(null)
  const dragControls = useDragControls()
  const canSwipe = !!onRequestClose && swipeEnabled
  return (
    <AlertDialogPortal>
      <AlertDialogOverlay />
      <AlertDialogPrimitive.Content asChild {...props}>
        <motion.div
          ref={panelRef}
          data-slot="alert-dialog-content"
          drag={canSwipe ? "y" : false}
          dragControls={dragControls}
          dragListener={false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0, bottom: 0.35 }}
          onDragEnd={(_, info) => {
            if (canSwipe && shouldDismissSwipe(info, panelRef.current)) onRequestClose?.()
          }}
          className={cn(
            // 移动端（<lg）：底部弹层 + 抓手，可下滑或返回手势关闭，内容区独立滚动、底部避开手势条；
            // lg 及以上保持居中桌面对话框。项目断点约定只有 lg，不使用 sm:。
            "solid-panel data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 fixed top-[50%] left-[50%] z-50 flex w-full flex-col translate-x-[-50%] translate-y-[-50%] rounded-lg border p-6 shadow-[var(--shadow-panel)] duration-200 max-w-lg lg:max-h-[calc(100dvh-2rem)] max-lg:inset-x-0 max-lg:bottom-0 max-lg:top-auto max-lg:left-0 max-lg:translate-x-0 max-lg:translate-y-0 max-lg:max-w-none max-lg:max-h-[86dvh] max-lg:rounded-b-none max-lg:rounded-t-[24px] max-lg:border-x-0 max-lg:border-b-0 max-lg:pb-[calc(1.5rem+env(safe-area-inset-bottom))]",
            className
          )}
        >
          <div
            aria-hidden
            className="mx-auto -mt-2 mb-1 flex h-6 w-full shrink-0 touch-none items-center justify-center lg:hidden"
            onPointerDown={(e) =>
              startSwipeDown(e, panelRef.current, dragControls, { enabled: canSwipe, zone: 40 })
            }
          >
            <div className="h-1 w-10 rounded-full bg-muted" />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="grid gap-4">{children}</div>
          </div>
        </motion.div>
      </AlertDialogPrimitive.Content>
    </AlertDialogPortal>
  )
}

function AlertDialogHeader({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-header"
      className={cn("flex flex-col gap-2 text-center lg:text-left", className)}
      {...props}
    />
  )
}

function AlertDialogFooter({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-dialog-footer"
      className={cn(
        // 移动端竖排全宽按钮（确认在上、取消在下），lg 起恢复桌面右对齐横排
        "flex flex-col-reverse gap-2 lg:flex-row lg:justify-end",
        className
      )}
      {...props}
    />
  )
}

function AlertDialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn("text-lg font-semibold", className)}
      {...props}
    />
  )
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  )
}

function AlertDialogAction({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Action>) {
  return (
    <AlertDialogPrimitive.Action
      className={cn(buttonVariants(), className)}
      {...props}
    />
  )
}

function AlertDialogCancel({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Cancel>) {
  return (
    <AlertDialogPrimitive.Cancel
      className={cn(buttonVariants({ variant: "outline" }), className)}
      {...props}
    />
  )
}

export {
  AlertDialog,
  AlertDialogPortal,
  AlertDialogOverlay,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogCancel,
}
