// 导出脱敏（P2）：客户个人信息一旦离开本机就要降级，别把「可识别到人」的数据原样发出去。
// 为什么放在 domain：脱敏规则是业务口径（哪些字段算敏感、留几位才够用），不是渲染细节；
// 纯函数，页面/设置页共用同一套，避免每处导出各写一遍导致漏字段。
// ⚠️ 只做「导出前打码」，不改库内数据；是否打码由代理人在确认弹窗里决定。
// EXPORTS: SensitiveKind, SENSITIVE_RULES, maskValue, maskPhone, maskWechat, maskId, maskBirth, maskEmail, maskAddress,
//          detectSensitiveFields, maskRows, MaskField

export type SensitiveKind = 'name' | 'phone' | 'wechat' | 'id' | 'birth' | 'email' | 'address';

export interface SensitiveRule {
  kind: SensitiveKind;
  /** 给代理人看的字段类别名 */
  label: string;
  /** 命中导出列名（表头关键字匹配，中英文都覆盖） */
  test: RegExp;
  /** 打码后的样子，用于弹窗里给用户预览「会变成什么」 */
  sample: string;
}

// ⚠️ 姓名不打码：代理人的客户档案里，姓名是本人识别客户的最小必要信息，
// 打掉之后导出文件就没法用了。真正需要降级的是「能直接联系到人」的那几类。
export const SENSITIVE_RULES: SensitiveRule[] = [
  { kind: 'name', label: '姓名', test: /姓名|投保人|被保人|name/i, sample: '张**' },
  { kind: 'phone', label: '手机号', test: /电话|手机|联系方式|联系电话|手机号|phone|mobile|tel/i, sample: '138****8888' },
  { kind: 'wechat', label: '微信号', test: /微信|wechat/i, sample: 'wx****' },
  { kind: 'id', label: '证件号', test: /身份证|证件|唯一标识|客户号|会员号|external_id/i, sample: '3301**********1234' },
  { kind: 'birth', label: '出生日期', test: /生日|出生日期|birth/i, sample: '1990-**-**' },
  { kind: 'email', label: '邮箱', test: /邮箱|e-?mail/i, sample: 'l***@example.com' },
  { kind: 'address', label: '地址', test: /地址|住址|address/i, sample: '浙江省杭州市******' },
];

const str = (v: unknown): string => (v === null || v === undefined ? '' : String(v));

/** 姓名：留姓，名字打码 */
export function maskName(v: unknown): string {
  const s = str(v);
  if (!s) return '';
  return s.length <= 1 ? s : s.slice(0, 1) + '*'.repeat(s.length - 1);
}

/** 手机号：留前 3 后 4（够本人核对，不够直接拨打） */
export function maskPhone(v: unknown): string {
  const digits = str(v).replace(/\D/g, '');
  if (digits.length < 7) return str(v) ? '***' : '';
  return `${digits.slice(0, 3)}****${digits.slice(-4)}`;
}

/** 微信号：留前 2 位 */
export function maskWechat(v: unknown): string {
  const s = str(v);
  if (!s) return '';
  if (s.length <= 2) return '**';
  return `${s.slice(0, 2)}${'*'.repeat(Math.min(s.length - 2, 6))}`;
}

/** 证件号：留前 6 后 4（末位可能是校验位 X） */
export function maskId(v: unknown): string {
  const s = str(v).trim();
  if (!s) return '';
  if (s.length <= 6) return '******';
  return `${s.slice(0, 6)}${'*'.repeat(Math.max(s.length - 10, 1))}${s.slice(-4)}`;
}

/** 出生日期：只留年份 */
export function maskBirth(v: unknown): string {
  const s = str(v).trim();
  if (!s) return '';
  const y = s.slice(0, 4);
  return /^\d{4}$/.test(y) ? `${y}-**-**` : '****-**-**';
}

/** 邮箱：首字母 + 域名 */
export function maskEmail(v: unknown): string {
  const s = str(v).trim();
  if (!s) return '';
  const at = s.indexOf('@');
  if (at <= 0) return '***';
  return `${s.slice(0, 1)}***${s.slice(at)}`;
}

/** 地址：留前 6 个字（省市区一般够），其余隐去 */
export function maskAddress(v: unknown): string {
  const s = str(v).trim();
  if (!s) return '';
  if (s.length <= 6) return `${s}***`;
  return `${s.slice(0, 6)}******`;
}

const MASKERS: Record<SensitiveKind, (v: unknown) => string> = {
  name: maskName,
  phone: maskPhone,
  wechat: maskWechat,
  id: maskId,
  birth: maskBirth,
  email: maskEmail,
  address: maskAddress,
};

export function maskValue(kind: SensitiveKind, v: unknown): string {
  return MASKERS[kind](v);
}

/** 按字段名匹配敏感类别；没命中返回 null（不脱敏原样保留） */
export function ruleForField(field: string): SensitiveRule | null {
  return SENSITIVE_RULES.find((r) => r.test.test(field)) ?? null;
}

export interface MaskField {
  field: string;
  kind: SensitiveKind;
  label: string;
  /** 命中该字段且非空的行数 */
  count: number;
}

/**
 * 扫描待导出记录，列出其中会被脱敏的字段。
 * 返回空数组 = 这份导出不含敏感字段，无需弹确认框。
 */
export function detectSensitiveFields(rows: Record<string, unknown>[]): MaskField[] {
  if (rows.length === 0) return [];
  const fields = new Set<string>();
  rows.forEach((r) => Object.keys(r).forEach((k) => fields.add(k)));
  const out: MaskField[] = [];
  for (const field of fields) {
    const rule = ruleForField(field);
    if (!rule) continue;
    const count = rows.filter((r) => str(r[field]).trim() !== '').length;
    // 全空列没有脱敏价值，不列入提示，避免弹窗噪音
    if (count === 0) continue;
    out.push({ field, kind: rule.kind, label: rule.label, count });
  }
  return out;
}

/** 对整份记录按字段打码；未命中的字段原样返回 */
export function maskRows(
  rows: Record<string, unknown>[],
  only?: SensitiveKind[],
): Record<string, unknown>[] {
  return rows.map((row) => {
    const next: Record<string, unknown> = { ...row };
    for (const key of Object.keys(next)) {
      const rule = ruleForField(key);
      if (!rule) continue;
      if (only && !only.includes(rule.kind)) continue;
      if (str(next[key]).trim() === '') continue;
      next[key] = maskValue(rule.kind, next[key]);
    }
    return next;
  });
}
