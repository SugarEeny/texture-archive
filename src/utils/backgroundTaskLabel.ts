import type { TaskSnapshot, TaskStatus } from '../types/backgroundTasks';

/**
 * バックグラウンドタスクの表示文言。
 *
 * 描画中に呼ばれるので、**未知の値でも落ちないこと**を最優先にする
 * （1 枚のカードの例外で一覧全体がエラー画面になった前例がある → docs/lessons.md）。
 */

const STATUS_LABEL: Record<TaskStatus, string> = {
  running: '実行中',
  succeeded: '完了',
  failed: '失敗',
  canceled: '中断'
};

export function taskStatusLabel(status: TaskStatus): string {
  // サーバが先に新しい状態を返しても落とさない
  return STATUS_LABEL[status] ?? '不明';
}

/** 進捗の割合。総数が分からないうちは null（0% と区別する） */
export function taskProgressPercent(done: number, total: number): number | null {
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

/**
 * 残り時間。秒単位まで細かく出しても当たらないので粗く丸める。
 * 推定できないとき（null）は何も出さない。
 */
export function formatEtaLabel(ms: number | null): string | null {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return null;
  if (ms < 5_000) return 'まもなく完了';

  const totalMinutes = Math.round(ms / 60_000);
  if (ms < 60_000) return `残り約 ${Math.round(ms / 1000)} 秒`;
  if (totalMinutes < 60) return `残り約 ${Math.max(1, totalMinutes)} 分`;

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `残り約 ${hours} 時間` : `残り約 ${hours} 時間 ${minutes} 分`;
}

/** 経過時間。「約」を付けない（開始・終了の実測差そのものなので、ETA の推定とは違う） */
export function formatElapsed(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)} 秒`;
  const totalMinutes = Math.round(ms / 60_000);
  if (totalMinutes < 60) return `${totalMinutes} 分`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0 ? `${hours} 時間` : `${hours} 時間 ${minutes} 分`;
}

/**
 * ヘッダーのアイコンに付ける点の意味。null なら点を出さない。
 *
 * 色名で持たない。実際に塗る色はテーマトークン側の都合で変わる
 * （進行中は琥珀の --primary であって青ではない）ので、
 * 色名の型は嘘になる（docs/design_system.md §1.4）。
 */
export type TaskBadgeTone = 'progress' | 'success' | 'warning' | 'danger';

/**
 * 一覧全体を 1 色にまとめる。**悪い知らせを優先する** — 失敗が 1 件でもあれば、
 * 他が全部成功していても赤にする（成功の緑に紛れて見落とすのを防ぐ）。
 */
export function backgroundTaskBadgeTone(tasks: readonly TaskSnapshot[]): TaskBadgeTone | null {
  if (tasks.length === 0) return null;
  if (tasks.some((t) => t.status === 'failed' || t.failureCount > 0)) return 'danger';
  if (tasks.some((t) => t.status === 'running')) return 'progress';
  if (tasks.some((t) => t.status === 'canceled')) return 'warning';
  return 'success';
}
