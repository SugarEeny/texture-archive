import { useState } from 'react';
import { BackgroundTaskPopover } from './BackgroundTaskPopover';
import { useBackgroundTasks } from '../contexts/BackgroundTaskContext';

/**
 * ヘッダーのバックグラウンドタスク表示。
 *
 * **走っているものも終わったものも無ければ何も描かない。** 常設のアイコンにすると
 * ほとんどの時間ただ場所を取る。終了後は人が閉じるまで残るので、25 分級の作業を
 * 放置しても結果に気づける。
 */
export default function BackgroundTaskIcon() {
  const { tasks, cancel, dismiss } = useBackgroundTasks();
  const [isOpen, setIsOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (tasks.length === 0) return null;

  const run = (fn: (id: string) => Promise<void>) => (id: string) => {
    setBusy(true);
    // 失敗しても握り潰す。中断・破棄が通らなかった場合は次の取得で実際の状態に戻る
    void fn(id)
      .catch(() => {})
      .finally(() => setBusy(false));
  };

  return (
    <BackgroundTaskPopover
      tasks={tasks}
      busy={busy}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      onCancel={run(cancel)}
      onDismiss={run(dismiss)}
    />
  );
}
