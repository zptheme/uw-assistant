// motion kit —— 参考 beUI Pro 组件清单自研的动效 / 交互等价组件，全站共用一套弹簧参数。
// EXPORTS: AnimatedModal, MorphicCardModal, FlipCard, AnimatedSelect, MorphTipGroup, MorphTip, SwapText,
//          BlurHighlight, AIThinkingLoader, ThinkingDots, AnimatedEmpty, StepFlow, StepIndicator, StepSuccess,
//          SegmentedTabs, AnnouncementBanner, WhatsNew, NotificationCenter, CommandPalette, openCommandPalette,
//          ProgressRing, ChecklistFlow, ModelPicker, AIChatComposer, PromptLibrary, LogExplorer
export { AnimatedModal, type AnimatedModalProps } from './AnimatedModal';
export { MorphicCardModal, type MorphicCardModalProps } from './MorphicCardModal';
export { FlipCard, type FlipCardProps } from './FlipCard';
export { AnimatedSelect, type AnimatedSelectOption, type AnimatedSelectProps } from './AnimatedSelect';
export { MorphTipGroup, MorphTip, type MorphTipProps } from './MorphicTooltip';
export { SwapText, BlurHighlight, type SwapTextProps, type BlurHighlightProps } from './AnimatedText';
export { AIThinkingLoader, ThinkingDots, type ThinkingVariant, type AIThinkingLoaderProps } from './AIThinkingLoader';
export { AnimatedEmpty, type AnimatedEmptyProps } from './AnimatedEmpty';
export { StepFlow, StepIndicator, StepSuccess, type StepFlowProps, type StepIndicatorProps, type StepSuccessProps } from './StepFlow';
export { SegmentedTabs, type SegmentItem, type SegmentedTabsProps } from './SegmentedTabs';
export { AnnouncementBanner, type AnnouncementBannerProps, type BannerVariant } from './AnnouncementBanner';
export { WhatsNew } from './WhatsNew';
export { NotificationCenter } from './NotificationCenter';
export { CommandPalette, openCommandPalette } from './CommandPalette';
export { ProgressRing, type ProgressRingProps } from './ProgressRing';
export { ChecklistFlow, type ChecklistEntry, type ChecklistFlowProps } from './ChecklistFlow';
export { ModelPicker, type ModelPickerOption, type ModelPickerProps } from './ModelPicker';
export { AIChatComposer, type AIChatComposerProps } from './AIChatComposer';
export { PromptLibrary, type PromptGroup, type PromptLibraryProps } from './PromptLibrary';
export { LogExplorer, type LogEntry, type LogExplorerProps } from './LogExplorer';
export { SuggestDropdown, highlightMatch, type SuggestItem, type SuggestDropdownProps } from './SuggestDropdown';
export { FilterChips, type FilterChipItem, type FilterChipsProps } from './FilterChips';
export { SPRING, SPRING_SOFT, SPRING_SNAPPY, EASE_OUT, prefersReducedMotion } from './presets';