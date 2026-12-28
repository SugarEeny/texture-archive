import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApplyRunningPanel } from './ApplyRunningPanel';
import type { TaskSnapshot } from '../../../types/backgroundTasks';

function makeTask(over: Partial<TaskSnapshot> = {}): TaskSnapshot {
  return {
    id: 'inbox-apply',
    label: '採録の一括反映',
    status: 'running',
    done: 40,
    total: 200,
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
  };
}

describe('ApplyRunningPanel', () => {
  it('件数と進捗バーを出す', () => {
    render(<ApplyRunningPanel task={makeTask()} settingsLabel='設定: すべて' onCancel={vi.fn()} />);
    expect(screen.getByText('40')).toBeInTheDocument();
    expect(screen.getByText('/ 200 件')).toBeInTheDocument();
  });

  it('ETA があれば残り時間つき、無ければ後半だけ出す', () => {
    const { rerender } = render(
      <ApplyRunningPanel
        task={makeTask({ etaMs: 120_000 })}
        settingsLabel='設定: すべて'
        onCancel={vi.fn()}
      />
    );
    expect(screen.getByText(/残り約 2 分/)).toBeInTheDocument();
    expect(screen.getByText(/1 件ずつ保存しています/)).toBeInTheDocument();

    rerender(
      <ApplyRunningPanel
        task={makeTask({ etaMs: null })}
        settingsLabel='設定: すべて'
        onCancel={vi.fn()}
      />
    );
    expect(screen.queryByText(/残り約/)).not.toBeInTheDocument();
    expect(screen.getByText('1 件ずつ保存しています')).toBeInTheDocument();
  });

  it('適用・スキップ・失敗の件数を出し、中断ボタンで onCancel を呼ぶ', async () => {
    const onCancel = vi.fn();
    render(
      <ApplyRunningPanel
        task={makeTask({
          counters: [
            { key: 'applied', label: '適用', count: 35 },
            { key: 'skipped', label: 'スキップ', count: 4 },
            { key: 'failed', label: '失敗', count: 1 }
          ]
        })}
        settingsLabel='設定: すべて'
        onCancel={onCancel}
      />
    );
    expect(screen.getByText('適用 35')).toBeInTheDocument();
    expect(screen.getByText('スキップ 4')).toBeInTheDocument();
    expect(screen.getByText('失敗 1')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '中断' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('設定の1行と直近の処理を出す', () => {
    render(
      <ApplyRunningPanel
        task={makeTask({
          recent: [{ title: '作品A', detail: 'スキップ · 入れるものがありません' }]
        })}
        settingsLabel='設定: すべてのプラットフォーム · 全項目 · 空欄の補完のみ · バックアップ済み'
        onCancel={vi.fn()}
      />
    );
    expect(
      screen.getByText(
        '設定: すべてのプラットフォーム · 全項目 · 空欄の補完のみ · バックアップ済み'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('作品A')).toBeInTheDocument();
    expect(screen.getByText('スキップ · 入れるものがありません')).toBeInTheDocument();
  });
});
