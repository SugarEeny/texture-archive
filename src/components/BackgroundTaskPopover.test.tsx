import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BackgroundTaskPopover } from './BackgroundTaskPopover';
import type { TaskSnapshot } from '../types/backgroundTasks';

const task = (over: Partial<TaskSnapshot> = {}): TaskSnapshot => ({
  id: 'fingerprint-backfill',
  label: '指紋の計算',
  status: 'running',
  done: 318,
  total: 812,
  steps: [],
  detail: null,
  startedAt: '2026-01-01T00:00:00.000Z',
  finishedAt: null,
  etaMs: null,
  failures: [],
  failureCount: 0,
  summary: null,
  counters: [],
  recent: [],
  ...over
});

function renderPopover(
  tasks: TaskSnapshot[],
  handlers: Partial<{ onCancel: (id: string) => void; onDismiss: (id: string) => void }> = {}
) {
  return render(
    <BackgroundTaskPopover
      tasks={tasks}
      busy={false}
      isOpen
      onOpenChange={() => {}}
      onCancel={handlers.onCancel ?? (() => {})}
      onDismiss={handlers.onDismiss ?? (() => {})}
    />
  );
}

describe('BackgroundTaskPopover', () => {
  it('走行中は進捗の件数を出す', () => {
    renderPopover([task()]);
    expect(screen.getByText('318 / 812')).toBeInTheDocument();
  });

  // 25 分級の作業なので、開かなくても進み具合が分かる必要がある
  it('トリガーに走行中の割合を出す', () => {
    renderPopover([task()]);
    expect(screen.getByText('39%')).toBeInTheDocument();
  });

  it('終わったタスクには割合を出さない', () => {
    renderPopover([task({ status: 'succeeded', summary: '809 件完了' })]);
    expect(screen.queryByText('39%')).not.toBeInTheDocument();
  });

  it('残り時間と処理中の作品名を出す', () => {
    renderPopover([task({ etaMs: 14 * 60_000, detail: 'ファンタジー全集 vol.3' })]);
    expect(screen.getByText(/残り約 14 分/)).toBeInTheDocument();
    expect(screen.getByText('ファンタジー全集 vol.3')).toBeInTheDocument();
  });

  // 種別で 1 件あたりのコストが 150 倍違うので、合計だけだと止まって見える
  it('内訳が複数あれば種別ごとに出す', () => {
    renderPopover([
      task({
        steps: [
          { key: 'image', label: '画像', done: 620, total: 620 },
          { key: 'video', label: '動画', done: 0, total: 180 }
        ]
      })
    ]);
    expect(screen.getByText('画像')).toBeInTheDocument();
    expect(screen.getByText(/620 \/ 620/)).toBeInTheDocument();
    expect(screen.getByText(/0 \/ 180/)).toBeInTheDocument();
  });

  it('走行中は中断できる', async () => {
    const onCancel = vi.fn();
    renderPopover([task()], { onCancel });

    await userEvent.click(screen.getByRole('button', { name: '中断' }));
    expect(onCancel).toHaveBeenCalledWith('fingerprint-backfill');
  });

  it('終わったら要約を出し、閉じるまで消えない', async () => {
    const onDismiss = vi.fn();
    renderPopover([task({ status: 'succeeded', summary: '809 件の指紋を計算しました' })], {
      onDismiss
    });

    expect(screen.getByText('809 件の指紋を計算しました')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '中断' })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /結果を閉じる/ }));
    expect(onDismiss).toHaveBeenCalledWith('fingerprint-backfill');
  });

  it('失敗した作品を理由つきで出す', () => {
    renderPopover([
      task({
        status: 'succeeded',
        summary: '2 件計算 / 1 件失敗',
        failures: [{ title: '壊れた動画.mp4', reason: '読み取れません' }],
        failureCount: 1
      })
    ]);
    expect(screen.getByText('失敗した作品 1 件')).toBeInTheDocument();
    expect(screen.getByText('壊れた動画.mp4')).toBeInTheDocument();
    expect(screen.getByText('読み取れません')).toBeInTheDocument();
  });

  // 上限で切った分を黙って隠すと「全部見た」という誤解を作る
  it('記録の上限で切った失敗は件数で示す', () => {
    renderPopover([
      task({
        status: 'succeeded',
        failures: [{ title: 'A', reason: 'x' }],
        failureCount: 25
      })
    ]);
    expect(screen.getByText('ほか 24 件')).toBeInTheDocument();
  });

  it('タスクが無ければその旨を出す', () => {
    renderPopover([]);
    expect(screen.getByText('実行中の作業はありません')).toBeInTheDocument();
  });
});

describe('バッジの意味', () => {
  it('走行中は進行中', () => {
    renderPopover([task()]);
    expect(screen.getByTestId('background-task-badge')).toHaveAttribute('data-tone', 'progress');
  });

  it('失敗があれば失敗', () => {
    renderPopover([task({ status: 'succeeded', failureCount: 2 })]);
    expect(screen.getByTestId('background-task-badge')).toHaveAttribute('data-tone', 'danger');
  });

  it('タスクが無ければ点を出さない', () => {
    renderPopover([]);
    expect(screen.queryByTestId('background-task-badge')).not.toBeInTheDocument();
  });
});
