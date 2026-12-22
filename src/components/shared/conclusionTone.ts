// 核保结论色阶工具（从 ConclusionBadge 拆出：fast-refresh 要求组件文件只导出组件）。
// 两个出口：徽章用整块底色（conclusionToneClass），符号/大字用纯前景色（conclusionToneText）。
// EXPORTS: conclusionToneClass, conclusionToneText, conclusionToneBg, conclusionAvatarClass
import { CONCLUSION_META, type UwConclusion } from '@/data/types';

const TONE_CLASS: Record<string, string> = {
  success: 'border-transparent bg-[var(--success-soft)] text-[var(--success)]',
  info: 'border-transparent bg-[var(--primary-soft)] text-[var(--primary)]',
  warning: 'border-transparent bg-[var(--warning-soft)] text-[var(--warning)]',
  violet: 'border-transparent bg-[var(--violet-soft)] text-[var(--violet)]',
  danger: 'border-transparent bg-[var(--danger-soft)] text-[var(--destructive)]',
  muted: 'border-transparent bg-[var(--panel-2)] text-[var(--ink-soft)]',
};

/** 只有前景色：给档位盘、结论大字这类不铺底的元素用 */
const TONE_TEXT: Record<string, string> = {
  success: 'text-[var(--success)]',
  info: 'text-[var(--primary)]',
  warning: 'text-[var(--warning)]',
  violet: 'text-[var(--violet)]',
  danger: 'text-[var(--destructive)]',
  muted: 'text-[var(--ink-soft)]',
};

/** 纯底色：给结论分布条这类需要实心色块的图表元素用 */
const TONE_BG: Record<string, string> = {
  success: 'bg-[var(--success)]',
  info: 'bg-[var(--primary)]',
  warning: 'bg-[var(--warning)]',
  violet: 'bg-[var(--violet)]',
  danger: 'bg-[var(--destructive)]',
  muted: 'bg-ink-faint/50',
};

/** 2.0 头像色块：按结论着色（mint / violet / amber / purple / rose） */
const TONE_AVATAR: Record<string, string> = {
  success: 'avatar-tone t-mint',
  info: 'avatar-tone t-violet',
  warning: 'avatar-tone t-amber',
  violet: 'avatar-tone t-purple',
  danger: 'avatar-tone t-rose',
  muted: 'avatar-tone t-violet',
};

export function conclusionToneClass(c: UwConclusion): string {
  return TONE_CLASS[CONCLUSION_META[c].tone] ?? TONE_CLASS.muted;
}

export function conclusionToneBg(c: UwConclusion): string {
  return TONE_BG[CONCLUSION_META[c].tone] ?? TONE_BG.muted;
}

export function conclusionToneText(c: UwConclusion): string {
  return TONE_TEXT[CONCLUSION_META[c].tone] ?? TONE_TEXT.muted;
}

export function conclusionAvatarClass(c: UwConclusion): string {
  return TONE_AVATAR[CONCLUSION_META[c].tone] ?? TONE_AVATAR.muted;
}