// 首页头像区点按弹出的「个性设置」半屏面板：改头像（小保机器人 / 上传照片）、昵称、签名。
// 只保存在本机（与设置页「个性设置」共用同一份 store），保存后首页顶栏即时生效。
// EXPORTS: ProfileSheet
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useDragControls } from 'framer-motion';
import { Camera, Check, Loader2, X } from 'lucide-react';
import { useOverlayBack } from '@/lib/overlayStack';
import { toast } from 'sonner';
import { AVATAR_PRESETS, DEFAULT_AVATAR, isCustomAvatar, readAvatarFile } from '@/lib/avatar';
import { haptic } from '@/lib/haptics';
import { shouldDismissSwipe, startSwipeDown } from '@/lib/swipeDismiss';
import { EASE_OUT } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { useAppStore } from '@/stores/app-store';
import { UserAvatar } from './UserAvatar';

interface ProfileSheetProps {
  open: boolean;
  onClose: () => void;
}

export function ProfileSheet({ open, onClose }: ProfileSheetProps) {
  const uiNickname = useAppStore((s) => s.uiNickname);
  const uiSignature = useAppStore((s) => s.uiSignature);
  const uiAvatar = useAppStore((s) => s.uiAvatar);
  const setNickname = useAppStore((s) => s.setNickname);
  const setSignature = useAppStore((s) => s.setSignature);
  const setAvatar = useAppStore((s) => s.setAvatar);

  const [nickDraft, setNickDraft] = useState(uiNickname);
  const [sigDraft, setSigDraft] = useState(uiSignature);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const dragControls = useDragControls();
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlayBack(open, onClose);

  // 每次打开都同步一次最新值，避免在上次未保存的草稿上继续改
  useEffect(() => {
    if (!open) return;
    setNickDraft(uiNickname);
    setSigDraft(uiSignature);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const pickAvatar = (value: string) => {
    if (value === uiAvatar) return;
    haptic();
    setAvatar(value);
  };

  const uploadAvatar = async (file: File) => {
    setAvatarBusy(true);
    try {
      const dataUrl = await readAvatarFile(file);
      setAvatar(dataUrl);
      haptic(8);
      toast.success('头像已更新');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '头像处理失败，请重试');
    } finally {
      setAvatarBusy(false);
    }
  };

  const save = () => {
    const nick = nickDraft.trim().slice(0, 8) || '核保师';
    const sig = sigDraft.trim().slice(0, 24);
    const changed = nick !== uiNickname || sig !== uiSignature;
    setNickname(nick);
    setSignature(sig);
    haptic(8);
    toast.success(changed ? '个性设置已保存' : '个性设置已是最新');
    onClose();
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[85] flex flex-col justify-end bg-black/45 backdrop-blur-[2px]"
          onClick={onClose}
        >
          <motion.div
            ref={panelRef}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ duration: 0.3, ease: EASE_OUT }}
            drag="y"
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.35 }}
            onDragEnd={(_, info) => {
              if (shouldDismissSwipe(info, panelRef.current)) onClose();
            }}
            role="dialog"
            aria-modal="true"
            aria-label="个性设置"
            className="flex max-h-[88%] flex-col overflow-hidden rounded-t-[28px] bg-card shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex h-8 shrink-0 touch-none items-center justify-center"
              aria-hidden
              onPointerDown={(e) => startSwipeDown(e, panelRef.current, dragControls)}
            >
              <div className="h-1 w-9 rounded-full bg-border" />
            </div>

            <div
            className="flex shrink-0 touch-none select-none items-center justify-between gap-2 px-5 pb-2 pt-2"
            onPointerDown={(e) => startSwipeDown(e, panelRef.current, dragControls, { zone: 100 })}
          >
              <div className="min-w-0">
                <h3 className="text-[17px] font-extrabold tracking-[-0.01em] text-ink">个性设置</h3>
                <p className="mt-0.5 text-[11px] text-ink-faint">头像、昵称与签名，仅保存在本机</p>
              </div>
              <button
                type="button"
                aria-label="关闭个性设置"
                onClick={onClose}
                className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-ink-soft active:scale-90"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[calc(env(safe-area-inset-bottom)+18px)] pt-1">
              {/* 实时预览：与首页顶栏保持一致的头像 + 昵称 + 签名 */}
              <div className="flex items-center gap-3 rounded-[20px] border border-border bg-background/70 px-3.5 py-3">
                <UserAvatar value={uiAvatar} size={50} label="我的头像" className="shadow-[var(--shadow-card)]" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-bold text-ink">{nickDraft.trim() || '核保师'}</p>
                  <p className="mt-0.5 truncate text-[11.5px] text-ink-faint">{sigDraft.trim() || '点击下方填写个性签名'}</p>
                </div>
              </div>

              {/* 头像选择 */}
              <div className="mt-4 flex items-center justify-between gap-2">
                <p className="text-[13px] font-bold text-ink">头像</p>
                <div className="flex shrink-0 items-center gap-1.5">
                  {isCustomAvatar(uiAvatar) ? (
                    <button
                      type="button"
                      onClick={() => pickAvatar(DEFAULT_AVATAR)}
                      className="h-7 rounded-full border border-border bg-background px-2.5 text-[11px] font-semibold text-ink-soft active:scale-[0.97]"
                    >
                      恢复小保
                    </button>
                  ) : null}
                  <label
                    title="上传照片"
                    className={cn(
                      'inline-flex h-7 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition-colors active:scale-[0.97]',
                      isCustomAvatar(uiAvatar) ? 'border-primary/30 bg-primary-soft text-primary' : 'border-border bg-background text-ink-soft',
                    )}
                  >
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void uploadAvatar(f);
                      }}
                    />
                    {avatarBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
                    <span>{isCustomAvatar(uiAvatar) ? '换照片' : '上传照片'}</span>
                  </label>
                </div>
              </div>
              <div className="no-scrollbar -mx-1 mt-2.5 flex gap-2.5 overflow-x-auto px-1 pb-1.5">
                {AVATAR_PRESETS.map((p) => {
                  const v = `robot:${p.id}`;
                  const active = uiAvatar === v;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      title={p.label}
                      aria-label={p.label}
                      aria-pressed={active}
                      onClick={() => pickAvatar(v)}
                      className={cn(
                        'relative shrink-0 rounded-full transition-transform active:scale-95',
                        active && 'ring-2 ring-primary ring-offset-2 ring-offset-card',
                      )}
                    >
                      <UserAvatar value={v} size={48} />
                      {active ? (
                        <span className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
                          <Check className="size-2.5" strokeWidth={3.2} />
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {/* 昵称 */}
              <div className="mt-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="profile-sheet-nick" className="text-[13px] font-bold text-ink">昵称</label>
                  <span className="text-[10.5px] tabular-nums text-ink-faint">{nickDraft.length}/8</span>
                </div>
                <input
                  id="profile-sheet-nick"
                  value={nickDraft}
                  maxLength={8}
                  onChange={(e) => setNickDraft(e.target.value)}
                  placeholder="核保师"
                  className="h-11 w-full rounded-[14px] border border-input bg-background px-3.5 text-[14px] text-ink outline-none placeholder:text-ink-faint focus:border-primary/50"
                />
              </div>

              {/* 个性签名 */}
              <div className="mt-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="profile-sheet-sig" className="text-[13px] font-bold text-ink">个性签名</label>
                  <span className="text-[10.5px] tabular-nums text-ink-faint">{sigDraft.length}/24</span>
                </div>
                <input
                  id="profile-sheet-sig"
                  value={sigDraft}
                  maxLength={24}
                  onChange={(e) => setSigDraft(e.target.value)}
                  placeholder="选填，如：专业核保，安心展业"
                  className="h-11 w-full rounded-[14px] border border-input bg-background px-3.5 text-[14px] text-ink outline-none placeholder:text-ink-faint focus:border-primary/50"
                />
              </div>

              <button
                type="button"
                onClick={save}
                className="cta-grad mt-5 flex h-11 w-full items-center justify-center rounded-full text-[14px] font-bold active:scale-[0.98]"
              >
                保存并应用
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export default ProfileSheet;