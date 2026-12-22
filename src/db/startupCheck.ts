// 启动完整性自检（数据解耦 S4）：魔数 / 版本 / 外键 / 结构，异常才跑全库 integrity_check
//
// 设计取向：启动路径上**只跑便宜的三项**（迁移版本、外键违规、结构 diff），全库 `integrity_check`
// 只在「上次自检不干净」或用户手动触发时才跑 —— 知识库 11 MB，每次启动全扫会白白发几百毫秒。
//
// ⚠️ 本模块被 database.ts **惰性 import**（与 schemaCheck 一样）：它依赖 prefs（→ repositories → database），
//    静态引入会形成循环，也会把这段校验代码压进首屏模块图。
//
// EXPORTS: StartupCheck, runStartupCheck, getStartupCheck
import { queryAll } from './database';
import { MIGRATIONS } from './migrations';
import { diffSchemaAgainstDb } from './schemaCheck';
import { readPref, writePref } from '@/lib/prefs';

export interface StartupCheck {
  ok: boolean;
  /** 库里记录的迁移版本 */
  version: number;
  /** 代码期望的版本 */
  expected: number;
  /** `PRAGMA foreign_key_check` 命中的行数 */
  fkViolations: number;
  /** 结构与声明不一致的表数 */
  schemaDiffs: number;
  integrity: 'ok' | 'failed' | 'skipped';
  integrityDetail?: string;
  checkedAt: number;
  /** 人话结论（给设置页展示） */
  problems: string[];
}

const LAST_BAD_KEY = 'db:last-check-bad';

let last: StartupCheck | null = null;

/** 上次自检的结果（没跑过就是 null） */
export function getStartupCheck(): StartupCheck | null {
  return last;
}

function runIntegrity(): { state: StartupCheck['integrity']; detail?: string } {
  try {
    const rows = queryAll<{ integrity_check: string }>('PRAGMA integrity_check');
    const bad = rows
      .map((r) => String(r.integrity_check ?? ''))
      .filter((s) => s && s.toLowerCase() !== 'ok');
    return bad.length > 0
      ? { state: 'failed', detail: bad.slice(0, 3).join('；') }
      : { state: 'ok' };
  } catch (e) {
    return { state: 'failed', detail: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * 跑一次自检。**只读**，失败也只是记录问题，不打断启动。
 * @param deep 是否强制跑全库 integrity_check（设置页手动体检用 true）
 */
export function runStartupCheck(deep = false): StartupCheck {
  const problems: string[] = [];
  let version = 0;
  let fkViolations = 0;
  let schemaDiffs = 0;
  let integrity: StartupCheck['integrity'] = 'skipped';
  let integrityDetail: string | undefined;

  // ① 迁移版本：库比代码旧说明迁移没跑完，比代码新说明用旧版本打开了新库
  try {
    const rows = queryAll<{ v: number | null }>('SELECT MAX(version) AS v FROM migrations');
    version = Number(rows[0]?.v ?? 0);
    if (version !== MIGRATIONS.length) {
      problems.push(`迁移版本不一致：库 v${version} / 程序 v${MIGRATIONS.length}`);
    }
  } catch {
    problems.push('读不到迁移版本记录');
  }

  // ② 外键违规：老数据可能天生缺主体，只提示不阻断
  try {
    fkViolations = queryAll<Record<string, unknown>>('PRAGMA foreign_key_check').length;
  } catch {
    // 没有外键约束的表不会报错
  }

  // ③ 结构 diff：声明与库对不上会让新列永远写不进去
  try {
    schemaDiffs = diffSchemaAgainstDb().length;
    if (schemaDiffs > 0) problems.push(`${schemaDiffs} 张表的结构与程序声明不一致`);
  } catch {
    // 结构自检失败不影响启动
  }

  // ④ 全库完整性：只有「上次不干净」或手动触发才跑 —— 这是唯一一项有实际开销的
  const lastBad = readPref<boolean>(LAST_BAD_KEY, false);
  if (deep || lastBad || problems.length > 0) {
    const r = runIntegrity();
    integrity = r.state;
    integrityDetail = r.detail;
    if (r.state === 'failed') problems.push('数据库文件内部一致性检查未通过');
  }

  const result: StartupCheck = {
    ok: problems.length === 0,
    version,
    expected: MIGRATIONS.length,
    fkViolations,
    schemaDiffs,
    integrity,
    ...(integrityDetail ? { integrityDetail } : {}),
    checkedAt: Date.now(),
    problems,
  };
  last = result;
  // 只在不干净时落一个标记：下次启动才会自动跑全库检查（干净时零开销）
  try {
    if (result.ok && lastBad) writePref(LAST_BAD_KEY, false);
    else if (!result.ok && !lastBad) writePref(LAST_BAD_KEY, true);
  } catch {
    // 记不住就算了，下次顶多少跑一次检查
  }
  return result;
}
