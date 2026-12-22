// 启动锁与本地角色权限：PIN 哈希校验、角色权限矩阵。
// PIN 不明文存储：sha256(salt + pin)，salt 每次设置随机生成，两者都存 settings 表。
// EXPORTS: hashPin, setupPin, verifyPin, hasPin, changePin, ROLE_PERMISSIONS, can,
//          readCurrentRole, setCurrentRole
import { getSetting, setSetting } from '@/db/repositories';
import type { AppRole } from '@/data/types';

const KEY_PIN = 'auth_pin';
const KEY_SALT = 'auth_salt';
const KEY_ROLE = 'auth_role';

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomSalt(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  return sha256Hex(`${salt}::${pin}`);
}

export function hasPin(): boolean {
  return getSetting<string>(KEY_PIN, '').length > 0;
}

/** 首次设置 PIN（返回后立即落盘由调用方 persistNow） */
export async function setupPin(pin: string): Promise<void> {
  const salt = randomSalt();
  setSetting(KEY_SALT, salt);
  setSetting(KEY_PIN, await hashPin(pin, salt));
}

/** 修改 PIN：先验旧 PIN 再设新 PIN（旧 PIN 错误抛错） */
export async function changePin(oldPin: string, newPin: string): Promise<void> {
  if (!(await verifyPin(oldPin))) throw new Error('原密码不正确');
  await setupPin(newPin);
}

export async function verifyPin(pin: string): Promise<boolean> {
  const stored = getSetting<string>(KEY_PIN, '');
  const salt = getSetting<string>(KEY_SALT, '');
  if (!stored || !salt) return false;
  return (await hashPin(pin, salt)) === stored;
}

// ── 角色权限矩阵 ──────────────────────────────────────────────────────
export type Permission =
  | 'view'        // 查看案例 / 结论 / 知识库
  | 'edit'        // 新建 / 编辑案例与病史资料
  | 'assess'      // 发起评估
  | 'remove'      // 归档 / 删除
  | 'export'      // 导出 CSV / PDF / 备份
  | 'admin';      // 设置、PIN、角色切换、清空数据、恢复备份

const ROLE_PERMISSIONS: Record<AppRole, Permission[]> = {
  viewer: ['view'],
  underwriter: ['view', 'edit', 'assess', 'remove', 'export'],
  admin: ['view', 'edit', 'assess', 'remove', 'export', 'admin'],
};

export function can(role: AppRole, p: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(p) ?? false;
}

/** 当前会话角色（存 settings，管理员切换后全端一致） */
export function readCurrentRole(): AppRole {
  return getSetting<AppRole>(KEY_ROLE, 'admin');
}

export function setCurrentRole(role: AppRole): void {
  setSetting(KEY_ROLE, role);
}
