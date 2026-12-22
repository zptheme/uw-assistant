import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  // 规范标签：26px 高 / 999 圆角 / 12.5px / 字重 500 / 左右 10px
  "whitespace-nowrap inline-flex h-[26px] items-center rounded-full border px-2.5 text-[0.78125rem] font-medium leading-none",
  {
    variants: {
      variant: {
        default:
          "border-transparent bg-primary text-primary-foreground",
        secondary:
          "border-transparent bg-[var(--primary-soft)] text-primary",
        destructive:
          "border-transparent bg-[var(--danger-soft)] text-destructive",
        // 规范：按结论语义走浅底色 + 深字色（描边透明，不再用灰描边）
        outline: "border-transparent bg-[var(--primary-soft)] text-primary",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
)

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge, badgeVariants }
