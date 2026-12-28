import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerPageActionButtons } from './ViewerPageActionButtons';
import type { BookmarkMarkState } from './bookmarkMark';

const defaultProps = {
  bookmarkMark: { kind: 'none' } as BookmarkMarkState,
  onOpenPageInfo: vi.fn(),
  onOpenPageAttributes: vi.fn()
};

const spreadSelectBase = {
  displayPages: [4, 5] as readonly number[],
  bookmarkedPages: new Set<number>(),
  onSelect: vi.fn(),
  onCancel: vi.fn()
};

describe('ViewerPageActionButtons', () => {
  it('spreadSelect 無しでも「ページ属性を編集」「ブックマークを追加」ボタンが表示される', () => {
    render(<ViewerPageActionButtons {...defaultProps} />);
    expect(screen.getByTitle('ページ属性を編集')).toBeInTheDocument();
    expect(screen.getByTitle('ブックマークを追加（評価・タグ）')).toBeInTheDocument();
  });

  it('「ページ属性を編集」ボタンクリックで onOpenPageAttributes が呼ばれる', () => {
    const onOpenPageAttributes = vi.fn();
    render(
      <ViewerPageActionButtons {...defaultProps} onOpenPageAttributes={onOpenPageAttributes} />
    );
    fireEvent.click(screen.getByTitle('ページ属性を編集'));
    expect(onOpenPageAttributes).toHaveBeenCalled();
  });

  it('しおりボタンクリックで onOpenPageInfo が呼ばれる', () => {
    const onOpenPageInfo = vi.fn();
    render(<ViewerPageActionButtons {...defaultProps} onOpenPageInfo={onOpenPageInfo} />);
    fireEvent.click(screen.getByTitle('ブックマークを追加（評価・タグ）'));
    expect(onOpenPageInfo).toHaveBeenCalled();
  });

  it('spreadSelect.target=null では左右選択メニューもバックドロップも出ない', () => {
    render(
      <ViewerPageActionButtons
        {...defaultProps}
        spreadSelect={{ ...spreadSelectBase, target: null }}
      />
    );
    expect(screen.queryByRole('button', { name: '左のページ 4' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('vs-backdrop')).not.toBeInTheDocument();
  });

  it("target='bookmark' でしおり側に左右選択メニューが1組だけ出る", () => {
    render(
      <ViewerPageActionButtons
        {...defaultProps}
        spreadSelect={{ ...spreadSelectBase, target: 'bookmark' }}
      />
    );
    expect(screen.getByRole('button', { name: '左のページ 4' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '右のページ 5' })).toBeInTheDocument();
  });

  it("target='attribute' でも左右選択メニューが1組だけ出る（属性側）", () => {
    render(
      <ViewerPageActionButtons
        {...defaultProps}
        spreadSelect={{ ...spreadSelectBase, target: 'attribute' }}
      />
    );
    const items = screen.getAllByRole('button', { name: /左のページ|右のページ/ });
    expect(items).toHaveLength(2);
  });

  it('項目クリックで onSelect(page) が呼ばれる', () => {
    const onSelect = vi.fn();
    render(
      <ViewerPageActionButtons
        {...defaultProps}
        spreadSelect={{ ...spreadSelectBase, target: 'bookmark', onSelect }}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '左のページ 4' }));
    expect(onSelect).toHaveBeenCalledWith(4);
  });

  it('バックドロップクリックで onCancel が呼ばれる', () => {
    const onCancel = vi.fn();
    render(
      <ViewerPageActionButtons
        {...defaultProps}
        spreadSelect={{ ...spreadSelectBase, target: 'bookmark', onCancel }}
      />
    );
    fireEvent.click(screen.getByTestId('vs-backdrop'));
    expect(onCancel).toHaveBeenCalled();
  });
});
