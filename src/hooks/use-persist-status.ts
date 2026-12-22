// 订阅落盘状态（界面用）：数据层上报、界面呈现，两边不互相 import
// EXPORTS: usePersistStatus
import { useSyncExternalStore } from 'react';
import {
  getPersistStatus,
  subscribePersist,
  type PersistStatus,
} from '@/lib/persistGuard';

export function usePersistStatus(): PersistStatus {
  return useSyncExternalStore(subscribePersist, getPersistStatus, getPersistStatus);
}
