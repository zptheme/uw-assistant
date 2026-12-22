import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"
import { Ripple } from "@/components/ui/ripple"
import { haptic } from "@/lib/haptics"

const buttonVariants = cva(
  // 规范：线性图标按钮，圆角 12，按下 scale(0.98)，禁用 45%，聚焦 3px 浅蓝光环
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[0.75rem] text-base font-medium focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/[0.18] active:scale-[0.98] transition-[transform,background-color,opacity] duration-150 ease-out disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground border border-primary-border",
        destructive:
          "bg-destructive text-destructive-foreground border border-destructive-border",
        outline:
          // 规范描边按钮：透明底 + 品牌蓝字 + 强描边
          "border bg-transparent text-primary [border-color:var(--border-strong)] hover:bg-[var(--primary-soft)]",
        secondary:
          // 规范次按钮：浅蓝底 + 品牌蓝字，无边框
          "bg-[var(--primary-soft)] text-primary border border-transparent",
        ghost: "border border-transparent text-[var(--ink-soft)] hover:bg-[var(--panel-2)]",
      },
      size: {
        // 规范：常规 48 / 小按钮 36；水平内边距 20
        default: "min-h-12 px-5 py-2",
        sm: "min-h-9 rounded-[0.5rem] px-3 text-[0.875rem]",
        lg: "min-h-12 rounded-[0.75rem] px-5",
        icon: "h-11 w-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant,
  size,
  asChild = false,
  children,
  onClick,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot : "button"

  // 标准按钮：叠加点击波纹（父需 relative + overflow-hidden）与轻量触觉反馈
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!asChild) haptic()
    onClick?.(e)
  }

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }), !asChild && "relative overflow-hidden")}
      onClick={handleClick}
      {...props}
    >
      {asChild ? children : (<><Ripple />{children}</>)}
    </Comp>
  )
}

export { Button, buttonVariants }
