// 打开外部链接：桌面端（Windows EXE / Android App）与网页端的统一入口
// EXPORTS: openExternal, openOfficialSite
//
// ⚠️ 为什么不能直接写 <a href target="_blank">：桌面端是 Tauri 的 WebView2 / Android WebView，
//    里面点击外链不会有任何反应（没有宿主浏览器接管导航），Windows 安装包里表现为「点了没动静」。
//    所以统一走这里：Tauri 下用 opener 插件交给系统浏览器，网页端仍是 window.open。
import { toast } from 'sonner';
import { isTauri } from './platform';
import { OFFICIAL_SITE } from './brand';
import { copyText } from './clipboard';

export async function openExternal(url: string): Promise<void> {
  const target = url || OFFICIAL_SITE;
  if (isTauri()) {
    // 动态引入：网页端不会加载 @tauri-apps/plugin-opener 这个 chunk
    //
    // ⚠️ 该命令会先过 opener 的 scope 白名单（tauri.conf.json 的 plugins.opener.scope）：
    //    没配就抛 Error::ForbiddenUrl，表现为「打开失败」。改官网域名时两边要同步。
    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(target);
    return;
  }
  window.open(target, '_blank', 'noopener,noreferrer');
}

/**
 * 打开官网（首启引导、设置页、页脚共用）。
 *
 * 失败时不再只丢一句「打开失败」：带上真实原因，并把网址复制到剪贴板，
 * 用户至少能粘到浏览器里打开 —— 桌面端没有地址栏，否则就彻底没路了。
 */
export async function openOfficialSite(): Promise<boolean> {
  try {
    await openExternal(OFFICIAL_SITE);
    return true;
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    console.error('[open] 打开官网失败：', e);
    const copied = await copyText(OFFICIAL_SITE).catch(() => false);
    toast.error(
      copied
        ? `打开官网失败：${reason}；网址已复制，粘到浏览器即可打开`
        : `打开官网失败：${reason}；网址 ${OFFICIAL_SITE}`,
      { duration: 8000 },
    );
    return false;
  }
}
