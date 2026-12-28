import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ContextMenu, ContextMenuTrigger } from '../ui/context-menu';
import { ContentCardContextMenuContent } from './ContentCardContextMenuContent';
import { createMockPurchaseContent } from '../../test-utils/mockContent';

// 実際の Radix ContextMenu を通す回帰テスト（他テストのように ui/context-menu をモックしない）。
// 画面下半分でメニューを開くと Popper のシフト配置でカーソル直下に項目が来ることがあり、
// 右クリックを開いたそのボタンの pointerup(button=2) だけで @radix-ui/react-menu が
// 項目を合成クリックしてしまう不具合の再現・回帰防止。

const mockProduct = createMockPurchaseContent({
  id: 1,
  title: 'テスト',
  fileCount: 1,
  maturity: 'all'
});

function renderMenu(onNavigate: () => void) {
  render(
    <ContextMenu>
      <ContextMenuTrigger>
        <div>trigger</div>
      </ContextMenuTrigger>
      <ContentCardContextMenuContent product={mockProduct} onNavigate={onNavigate} />
    </ContextMenu>
  );
  fireEvent.contextMenu(screen.getByText('trigger'));
  return screen.getByText('詳細を見る').closest('[role="menuitem"]') as HTMLElement;
}

describe('ContentCardContextMenuContent 右クリックメニューの誤選択防止', () => {
  it('メニューを開いた右クリックの pointerup(button=2) だけでは項目が選択されない', () => {
    const onNavigate = vi.fn();
    const item = renderMenu(onNavigate);
    // 開いた直後、pointerdown なしに pointerup(右ボタン) が項目に来るケースを再現
    fireEvent.pointerUp(item, { button: 2 });
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('通常のクリックでは項目の onClick が発火する（回帰防止）', () => {
    const onNavigate = vi.fn();
    const item = renderMenu(onNavigate);
    fireEvent.click(item);
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });
});
