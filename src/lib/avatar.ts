// 个性头像：内置 6 款「小保」机器人配色，也支持相册照片裁圆压缩后保存。
// 头像值保存为 `robot:<preset>` 或 `data:image/jpeg;base64,...`。
// EXPORTS: AVATAR_PRESETS, DEFAULT_AVATAR, avatarPresetId, isCustomAvatar, readAvatarFile
export interface AvatarPreset {
  id: string;
  label: string;
  from: string;
  to: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'violet', label: '星云紫', from: '#6D5BF7', to: '#A45BFF' },
  { id: 'blue', label: '医疗蓝', from: '#2F7CF6', to: '#5BB8FF' },
  { id: 'mint', label: '薄荷青', from: '#16A394', to: '#5ED8BC' },
  { id: 'amber', label: '暖阳橙', from: '#F0953C', to: '#FFCF66' },
  { id: 'rose', label: '霞光粉', from: '#E7689F', to: '#FFA8C6' },
  { id: 'night', label: '深空蓝', from: '#2A3A8F', to: '#586AE6' },
];

export const DEFAULT_AVATAR = `robot:${AVATAR_PRESETS[0].id}`;

export function avatarPresetId(value: string | undefined | null): string | null {
  if (!value || !value.startsWith('robot:')) return null;
  const id = value.slice('robot:'.length);
  return AVATAR_PRESETS.some((p) => p.id === id) ? id : AVATAR_PRESETS[0].id;
}

export function isCustomAvatar(value: string | undefined | null): boolean {
  return Boolean(value && value.startsWith('data:image/'));
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片无法读取，请换一张试试'));
    img.src = url;
  });
}

/** 从相册选择照片 → 居中裁成方形 → 压缩为 256×256 JPEG data URL */
export async function readAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件');
  if (file.size > 12 * 1024 * 1024) throw new Error('图片太大，请选择 12MB 以内的照片');
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前环境无法处理图片');
    // 透明 PNG 转 JPEG 前先垫白底，避免透明区域发黑
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    if (!side) throw new Error('图片尺寸异常');
    const sx = ((img.naturalWidth || img.width) - side) / 2;
    const sy = ((img.naturalHeight || img.height) - side) / 2;
    ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(url);
  }
}