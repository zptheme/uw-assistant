// 工作单元：一个用户动作 = 一个事务（数据解耦 S3 写入统一）
//
// 此前跨表写入是「一条一条写」的：自动驾驶改 20 个客户就是 20 次独立 UPDATE，
// 导入 300 行就是 300 次独立 INSERT。中途任何一次抛错（字段超长、磁盘配额、约束冲突），
// 前面写进去的就都留下了 —— 库里出现「改了一半」的状态，而界面内存镜像又是另一套，
// 两边从此对不上，用户看到的数据与磁盘上的数据不一致且无从察觉。
//
// 这里给出唯一入口：`unitOfWork(fn)`。规则很简单：
//   · 事务内**只跑同步 SQL**（sql.js 没有异步 IO，天然满足），禁止 await / 网络 / 文件读写
//   · 事务内不读内存快照做判断 —— 判断在事务外做完，事务内只执行已确定的语句
//   · 失败 → 整批回滚 + 抛错；调用方**不要**在这种情况下更新内存（内存必须跟着库走）
//   · flush=true 用于「这次写完必须落定」的场景（级联删除、恢复备份、清空数据）
//
// EXPORTS: unitOfWork
import { persistNow, runInTransaction } from './database';

export interface UnitOfWorkOptions {
  /**
   * 提交后立即整库落盘，不等防抖窗口。
   * 用于「批次清单与业务行必须同生共死」的写入：级联删除、恢复、清空数据。
   */
  flush?: boolean;
}

/** 把一组写入包成一个事务；返回值即事务内最后一个表达式的值 */
export function unitOfWork<T>(fn: () => T, opts: UnitOfWorkOptions = {}): T {
  const out = runInTransaction(fn);
  if (opts.flush) {
    // 提交已成功，落盘失败不该让用户以为写进去了：交给落盘守卫去重试/提示（见 lib/persistGuard）
    void persistNow().catch((e) => console.warn('[uow] 提交后落盘失败，改动仍在内存中：', e));
  }
  return out;
}
