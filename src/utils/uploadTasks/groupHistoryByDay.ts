import type { UploadTaskDto } from '../../../server/helpers/uploadTasks/uploadTaskTypes';
import { formatDate } from './uploadTaskFormat';

export interface HistoryDayGroup {
  /** 'YYYY/MM/DD'（ローカル日付）。React の key にも使う */
  dateKey: string;
  /** 今日・昨日の呼び名。それ以前は null（日付だけを出す） */
  relative: '今日' | '昨日' | null;
  tasks: UploadTaskDto[];
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * 履歴を日付ごとにまとめる（端末のローカル日付。日本に固定しない）。
 * 日付は終わった時刻（無ければ開始）で決め、入力の並びを保つ。
 */
export function groupHistoryByDay(tasks: UploadTaskDto[], now: Date): HistoryDayGroup[] {
  const today = startOfDay(now);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const groups: HistoryDayGroup[] = [];
  for (const task of tasks) {
    const at = new Date(task.finishedAt ?? task.startedAt);
    const dateKey = formatDate(at);
    const last = groups[groups.length - 1];
    if (last && last.dateKey === dateKey) {
      last.tasks.push(task);
      continue;
    }
    const day = startOfDay(at).getTime();
    const relative = day === today.getTime() ? '今日' : day === yesterday.getTime() ? '昨日' : null;
    groups.push({ dateKey, relative, tasks: [task] });
  }
  return groups;
}
