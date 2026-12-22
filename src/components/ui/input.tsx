import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        // 规范输入框：48 高 / 12 圆角 / 白底 / 1px 强描边 / 内边距 12-14 / 聚焦品牌蓝 + 3px 光环
        "file:text-foreground placeholder:text-[var(--ink-faint)] selection:bg-primary selection:text-primary-foreground dark:bg-input/30 h-12 w-full min-w-0 rounded-[0.75rem] border bg-card px-3.5 py-3 text-base transition-[color,box-shadow,border-color] outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-[0.75rem] file:font-medium disabled:cursor-not-allowed disabled:opacity-45",
        "[border-color:var(--border-strong)]",
        "enabled:hover:[border-color:var(--primary)] focus-visible:[border-color:var(--primary)] focus-visible:ring-[3px] focus-visible:ring-primary/[0.18]",
        "aria-invalid:[border-color:var(--destructive)] aria-invalid:bg-[var(--danger-soft)] aria-invalid:ring-destructive/20",
        className
      )}
      {...props}
    />
  )
}

export { Input }
