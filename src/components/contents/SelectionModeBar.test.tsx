import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MockAudioProviders, createMockAudioQueueValue } from '../../test-utils/mockAudioQueue';

// マイリストへの一括追加は SelectionListMenu.test.tsx が担当する。
// ここはバー自身がスコープごとにどの操作を出すかが関心事なのでスタブに置き換える
vi.mock('./SelectionListMenu', () => ({
  SelectionListMenu: () => <div data-testid='selection-list-menu' />
}));

import { SelectionModeBar } from './SelectionModeBar';

const handlers = () => ({
  onClear: vi.fn(),
  onBatchComplete: vi.fn(),
  onBatchResetProgress: vi.fn(),
  onBatchDelete: vi.fn(),
  onBatchRestore: vi.fn(),
  onBatchPermanentDelete: vi.fn()
});

/**
 * 「キューに追加」ボタン（SelectionQueueButton）が AudioQueueContext を使うので
 * 音声キューの Provider（canPlay を true にする）が要る
 */
function renderBar(ui: ReactElement) {
  return render(<MockAudioProviders queue={createMockAudioQueueValue()}>{ui}</MockAudioProviders>);
}

describe('SelectionModeBar', () => {
  it('選択件数を出す', () => {
    renderBar(<SelectionModeBar selectedCount={3} {...handlers()} />);
    expect(screen.getByText('3件選択中')).toBeInTheDocument();
  });

  it('作品一覧（既定）では 完了にする / 進捗をリセット / 削除 とマイリスト・キューに追加を出す', () => {
    renderBar(<SelectionModeBar selectedCount={2} {...handlers()} />);
    expect(screen.getByRole('button', { name: '完了にする' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '進捗をリセット' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '削除' })).toBeInTheDocument();
    expect(screen.getByTestId('selection-list-menu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'キューに追加' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '復元' })).not.toBeInTheDocument();
  });

  // ゴミ箱では進捗も未読管理もマイリストもキューも意味を持たない。出せるのは復元と完全削除だけ
  it('ゴミ箱では 復元 / 完全削除 の2つだけになる', () => {
    renderBar(<SelectionModeBar scope='trash' selectedCount={2} {...handlers()} />);
    expect(screen.getByRole('button', { name: '復元' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '完全削除' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '完了にする' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '進捗をリセット' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('selection-list-menu')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'キューに追加' })).not.toBeInTheDocument();
  });

  it('ゴミ箱の「復元」「完全削除」クリックでそれぞれのハンドラが呼ばれる', () => {
    const h = handlers();
    renderBar(<SelectionModeBar scope='trash' selectedCount={2} {...h} />);
    fireEvent.click(screen.getByRole('button', { name: '復元' }));
    expect(h.onBatchRestore).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '完全削除' }));
    expect(h.onBatchPermanentDelete).toHaveBeenCalled();
  });

  it('選択解除はどちらのスコープでも出る', () => {
    const h = handlers();
    renderBar(<SelectionModeBar scope='trash' selectedCount={2} {...h} />);
    fireEvent.click(screen.getByRole('button', { name: '選択解除' }));
    expect(h.onClear).toHaveBeenCalled();
  });
});
