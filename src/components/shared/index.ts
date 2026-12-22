// 公共组件统一出口。业务层统一写 `import { X } from '@/components/shared'`。
export { default as ConfirmDialog } from './ConfirmDialog';
export { default as Disclaimer } from './Disclaimer';
export { default as FormDialog } from './FormDialog';
export { default as FormItem } from './FormItem';
export { default as PageHeader } from './PageHeader';
export { default as PaginationBar } from './PaginationBar';
export { default as TagInput } from './TagInput';
export { default as EmptyHint } from './EmptyHint';
export { StatCard } from './StatCard';
export { ConclusionBadge } from './ConclusionBadge';
export { conclusionToneClass } from './conclusionTone';
export type { StatCardProps, StatCardDelta } from './StatCard';
export type { EmptyHintProps } from './EmptyHint';
export type { FormDialogProps } from './FormDialog';
export type { FilterBarProps } from './FilterBar';
