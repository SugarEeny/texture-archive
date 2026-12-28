import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApplyDonePanel } from './ApplyDonePanel';
import type { TaskSnapshot } from '../../../types/backgroundTasks';

function makeTask(over: Partial<TaskSnapshot> = {}): TaskSnapshot {
  return {
    id: 'inbox-apply',
    label: '採録の一括反映',
    status: 'succeeded',
    done: 200,
    total: 200,
    steps: [],
    detail: null,
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:01:00.000Z',
    etaMs: null,
    failures: [],
    failureCount: 0,
    summary: '適用 190 件 / スキップ 10 件',
    counters: [
      { key: 'applied', label: '適用', count: 190 },
      { key: 'skipped', label: 'スキップ', count: 10 },
      { key: 'failed', label: '失敗', count: 0 }
    ],
    recent: [],
    ...over
  };
}

describe('ApplyDonePanel', () => {
  it('完了なら「N 件を反映しました」を出し、経過とバックアップ済みを添える', () => {
    render(<ApplyDonePanel task={makeTask()} backup onReset={vi.fn()} />);
    expect(screen.getByText('完了')).toBeInTheDocument();
    expect(screen.getByText('200 件を反映しました')).toBeInTheDocument();
    expect(screen.getByText(/1 分 · バックアップ済み/)).toBeInTheDocument();
  });

  it('失敗なら「N 件目で失敗しました」+ 失敗理由の先頭を出す', () => {
    render(
      <ApplyDonePanel
        task={makeTask({
          status: 'failed',
          done: 42,
          finishedAt: '2026-01-01T00:00:30.000Z',
          failures: [{ title: '#3 サンプル', reason: 'ファイルが見つかりません' }],
          failureCount: 1
        })}
        backup={false}
        onReset={vi.fn()}
      />
    );
    expect(screen.getByText('失敗')).toBeInTheDocument();
    expect(screen.getByText('43 件目で失敗しました')).toBeInTheDocument();
    expect(screen.getByText('ファイルが見つかりません')).toBeInTheDocument();
    expect(screen.getByText(/バックアップなし/)).toBeInTheDocument();
  });

  it('中断なら「N 件で中断しました」を出す', () => {
    render(
      <ApplyDonePanel task={makeTask({ status: 'canceled', done: 88 })} backup onReset={vi.fn()} />
    );
    expect(screen.getByText('中断')).toBeInTheDocument();
    expect(screen.getByText('88 件で中断しました')).toBeInTheDocument();
  });

  it('スキップの理由（counters の skip:）を行で出し、「もう一度設定する」で onReset を呼ぶ', async () => {
    const onReset = vi.fn();
    render(
      <ApplyDonePanel
        task={makeTask({
          counters: [
            { key: 'applied', label: '適用', count: 190 },
            { key: 'skipped', label: 'スキップ', count: 10 },
            { key: 'skip:入れるものがありません', label: '入れるものがありません', count: 10 }
          ]
        })}
        backup
        onReset={onReset}
      />
    );
    expect(screen.getByText('入れるものがありません')).toBeInTheDocument();
    expect(screen.getByText('10 件')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'もう一度設定する' }));
    expect(onReset).toHaveBeenCalled();
  });
});
