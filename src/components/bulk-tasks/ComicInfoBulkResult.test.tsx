import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComicInfoBulkResult } from './ComicInfoBulkResult';
import type { TaskSnapshot } from '@/types/backgroundTasks';

function makeTask(over: Partial<TaskSnapshot> = {}): TaskSnapshot {
  return {
    id: 'comic-info-bulk-write',
    label: 'ComicInfo の一括書き込み',
    status: 'succeeded',
    done: 15,
    total: 15,
    steps: [],
    detail: null,
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:05:00.000Z',
    etaMs: null,
    failures: [],
    failureCount: 0,
    summary: '12 件書き込み / 3 件最新のまま',
    counters: [
      { key: 'written', label: '書き込み', count: 12 },
      { key: 'skip:up-to-date', label: '最新のまま', count: 3 }
    ],
    recent: [],
    ...over
  };
}

describe('ComicInfoBulkResult', () => {
  it('summary と内訳を出す', () => {
    render(<ComicInfoBulkResult task={makeTask()} />);
    expect(screen.getByText('直近の実行')).toBeInTheDocument();
    expect(screen.getByText('12 件書き込み / 3 件最新のまま')).toBeInTheDocument();
    expect(screen.getByText('書き込み 12 / 最新のまま 3')).toBeInTheDocument();
  });

  it('failureCount > 0 なら失敗件数の行を出す', () => {
    render(<ComicInfoBulkResult task={makeTask({ failureCount: 2 })} />);
    expect(
      screen.getByText('失敗 2 件（理由はヘッダーのバックグラウンドタスクで確認できます）')
    ).toBeInTheDocument();
  });

  it('failureCount が 0 なら失敗件数の行を出さない', () => {
    render(<ComicInfoBulkResult task={makeTask()} />);
    expect(screen.queryByText(/理由はヘッダーのバックグラウンドタスク/)).not.toBeInTheDocument();
  });

  it('status: failed は summary を警告の枠で出す', () => {
    render(
      <ComicInfoBulkResult
        task={makeTask({
          status: 'failed',
          summary:
            '書き込みに5件連続で失敗したため中止しました（ディスクの空き容量や権限を確認してください）'
        })}
      />
    );
    const box = screen.getByText(/中止しました/);
    expect(box).toHaveClass('border-warning');
  });

  it('counters が空なら内訳を出さない', () => {
    render(<ComicInfoBulkResult task={makeTask({ counters: [] })} />);
    expect(screen.queryByText(/書き込み 12/)).not.toBeInTheDocument();
  });
});
