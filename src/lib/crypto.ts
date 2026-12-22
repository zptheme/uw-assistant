// SQLite 备份加密：可选密码保护 .db 备份文件（AES-GCM）
// EXPORTS: encryptBytes, decryptBytes, isEncryptedBlob
const enc = new TextEncoder();

async function keyFromPassword(pwd: string, salt: Uint8Array): Promise<CryptoKey> {
  const saltBuf = salt.buffer as ArrayBuffer;
  const base = await crypto.subtle.importKey('raw', enc.encode(pwd) as BufferSource, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBuf, iterations: 150000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** 加密任意字节（SQLite 备份文件） */
export async function encryptBytes(bytes: Uint8Array, password: string): Promise<Blob> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFromPassword(password, salt);
  const src = bytes.buffer as ArrayBuffer;
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv.buffer as ArrayBuffer }, key, src);
  const out = new Uint8Array(1 + salt.length + iv.length + ct.byteLength);
  out.set([1], 0);
  out.set(salt, 1);
  out.set(iv, 1 + salt.length);
  out.set(new Uint8Array(ct), 1 + salt.length + iv.length);
  return new Blob([out], { type: 'application/octet-stream' });
}

/** 解密备份字节（密码错误会抛异常） */
export async function decryptBytes(blob: Blob, password: string): Promise<Uint8Array> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  if (buf[0] !== 1) throw new Error('非加密备份文件');
  const salt = buf.slice(1, 17);
  const iv = buf.slice(17, 29);
  const ct = buf.slice(29);
  const key = await keyFromPassword(password, salt);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv.buffer as ArrayBuffer }, key, ct);
  return new Uint8Array(pt);
}

/** 首字节为 1 表示加密备份 */
export function isEncryptedBlob(blob: Blob | File): Promise<boolean> {
  return blob.slice(0, 1).arrayBuffer().then((b) => new Uint8Array(b)[0] === 1);
}
