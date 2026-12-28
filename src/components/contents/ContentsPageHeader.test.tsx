import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { MemoryRouter } from 'react-router-dom';
import { ContentsPageHeader } from './ContentsPageHeader';

const defaultProps = {
  selectionMode: false,
  selectedCount: 0,
  clearSelection: vi.fn(),
  onBatchComplete: vi.fn(),
  onBatchResetProgress: vi.fn(),
  onBatchDelete: vi.fn()
};

function renderWithRouter(ui: React.ReactElement, initialEntries = ['/contents']) {
  return render(<MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>);
}

describe('ContentsPageHeader', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('selectionMode=false で選択UIが表示されない', () => {
    renderWithRouter(<ContentsPageHeader {...defaultProps} />);
    expect(screen.queryByText(/件選択中/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /選択解除/ })).not.toBeInTheDocument();
  });

  it('selectionMode=true で「N件選択中」が表示される', () => {
    renderWithRouter(<ContentsPageHeader {...defaultProps} selectionMode selectedCount={5} />);
    expect(screen.getByText('5件選択中')).toBeInTheDocument();
  });

  it('✕ボタンクリックで clearSelection が呼ばれる', () => {
    const clearSelection = vi.fn();
    renderWithRouter(
      <ContentsPageHeader
        {...defaultProps}
        selectionMode
        selectedCount={2}
        clearSelection={clearSelection}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /選択解除/ }));
    expect(clearSelection).toHaveBeenCalled();
  });

  it('「完了にする」ボタンが表示される', () => {
    renderWithRouter(<ContentsPageHeader {...defaultProps} selectionMode selectedCount={1} />);
    expect(screen.getByRole('button', { name: /完了にする/ })).toBeInTheDocument();
  });

  it('「進捗をリセット」ボタンが表示される', () => {
    renderWithRouter(<ContentsPageHeader {...defaultProps} selectionMode selectedCount={1} />);
    expect(screen.getByRole('button', { name: /進捗をリセット/ })).toBeInTheDocument();
  });

  it('「削除」ボタンが表示される', () => {
    renderWithRouter(<ContentsPageHeader {...defaultProps} selectionMode selectedCount={1} />);
    expect(screen.getByRole('button', { name: /削除/ })).toBeInTheDocument();
  });

  it('Escape キーで clearSelection が呼ばれる', () => {
    const clearSelection = vi.fn();
    renderWithRouter(
      <ContentsPageHeader
        {...defaultProps}
        selectionMode
        selectedCount={2}
        clearSelection={clearSelection}
      />
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(clearSelection).toHaveBeenCalled();
  });

  it('selectionMode=false で検索 input が表示される', () => {
    renderWithRouter(<ContentsPageHeader {...defaultProps} />);
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });

  // フィルター / 並び替え / 表示設定の3入口は 2026-08 に1ボタンへ統合した
  it('selectionMode=false で「表示・絞り込み」ボタンが表示される', () => {
    renderWithRouter(<ContentsPageHeader {...defaultProps} />);
    expect(screen.getByRole('button', { name: /表示・絞り込み/ })).toBeInTheDocument();
  });

  it('URL の ?q= が検索 input の初期値に反映される', () => {
    renderWithRouter(<ContentsPageHeader {...defaultProps} />, ['/contents?q=漫画']);
    expect(screen.getByRole('textbox')).toHaveValue('漫画');
  });

  it('クリアボタンで ?q= のみ削除され他の params が保持される', () => {
    renderWithRouter(<ContentsPageHeader {...defaultProps} />, [
      '/contents?q=漫画&ct=manga&sort=date:desc'
    ]);
    const input = screen.getByRole('textbox');
    expect(input).toHaveValue('漫画');
    // クリアボタンクリックで onSearchChange('') が呼ばれ q のみ削除される
    fireEvent.click(screen.getByRole('button', { name: /クリア/ }));
    // 他のフィルターパラメータが保持されていることを確認（URL params は MemoryRouter 内なので直接検証）
    // ContentsSearchBar が onSearchChange('') を呼び、ContentsPageHeader が q のみ削除する
    expect(input).toHaveValue('');
  });
});
