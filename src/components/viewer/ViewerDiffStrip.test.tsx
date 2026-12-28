import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerDiffStrip } from './ViewerDiffStrip';
import { diffPageKey } from '../../utils/diffGroups';

const pages = [
  { contentId: 1, page: 3 },
  { contentId: 1, page: 4 },
  { contentId: 2, page: 1 }
];

function noVariantLabel(): undefined {
  return undefined;
}

describe('ViewerDiffStrip', () => {
  // overflow-x-auto のトラックは要素の外側に描かれる ring（2px）を切る。描画域を内側余白で確保する
  it('サムネ列は ring の描画域ぶん内側余白を持つ', () => {
    render(
      <ViewerDiffStrip
        pages={pages}
        currentKey={diffPageKey(pages[0])}
        variantLabelFor={noVariantLabel}
        onJump={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const track = screen.getByRole('button', { name: '3 ページ' }).parentElement;
    expect(track?.className).toContain('p-1');
    expect(track?.className).toContain('-m-1');
  });

  it('pages と同じ枚数のサムネイルを描画する', () => {
    render(
      <ViewerDiffStrip
        pages={pages}
        currentKey={diffPageKey(pages[0])}
        variantLabelFor={noVariantLabel}
        onJump={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getAllByRole('button', { name: /ページ$/ })).toHaveLength(3);
  });

  it('現在ページのサムネイルに ring-2 ring-primary が付く', () => {
    render(
      <ViewerDiffStrip
        pages={pages}
        currentKey={diffPageKey(pages[1])}
        variantLabelFor={noVariantLabel}
        onJump={vi.fn()}
        onClose={vi.fn()}
      />
    );
    const current = screen.getByRole('button', { name: '4 ページ' });
    expect(current).toHaveClass('ring-2', 'ring-primary');
    const other = screen.getByRole('button', { name: '3 ページ' });
    expect(other).not.toHaveClass('ring-2');
  });

  it('サムネイルをタップすると onJump がそのページで呼ばれる', () => {
    const onJump = vi.fn();
    render(
      <ViewerDiffStrip
        pages={pages}
        currentKey={diffPageKey(pages[0])}
        variantLabelFor={noVariantLabel}
        onJump={onJump}
        onClose={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '1 ページ' }));
    expect(onJump).toHaveBeenCalledWith({ contentId: 2, page: 1 });
  });

  it('閉じるボタンで onClose が呼ばれる', () => {
    const onClose = vi.fn();
    render(
      <ViewerDiffStrip
        pages={pages}
        currentKey={diffPageKey(pages[0])}
        variantLabelFor={noVariantLabel}
        onJump={vi.fn()}
        onClose={onClose}
      />
    );
    fireEvent.click(screen.getByLabelText('差分の帯を閉じる'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('バリアントラベルがあればサムネイルに micro ラベルを出す', () => {
    render(
      <ViewerDiffStrip
        pages={pages}
        currentKey={diffPageKey(pages[0])}
        variantLabelFor={(contentId) => (contentId === 2 ? 'variant1' : undefined)}
        onJump={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByText('variant1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'variant1 の 1 ページ' })).toBeInTheDocument();
  });
});
