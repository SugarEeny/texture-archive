import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

// Radix のサブメニューは開くまで中身を描画しないため、既存メニューテスト
// （ContentCardMenu.test.tsx）と同じくプリミティブをスタブして中身を直接検証する
vi.mock('../ui/context-menu', () => ({
  ContextMenuSub: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', null, children),
  ContextMenuSubTrigger: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { role: 'menuitem' }, children),
  ContextMenuSubContent: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { role: 'menu' }, children),
  ContextMenuCheckboxItem: ({
    children,
    checked,
    onCheckedChange
  }: {
    children: React.ReactNode;
    checked: boolean | 'indeterminate';
    onCheckedChange?: (v: boolean) => void;
  }) =>
    React.createElement(
      'div',
      {
        role: 'menuitemcheckbox',
        'aria-checked': checked === 'indeterminate' ? 'mixed' : String(checked),
        onClick: () => onCheckedChange?.(checked !== true)
      },
      children
    ),
  ContextMenuItem: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) =>
    React.createElement('div', { role: 'menuitem', onClick }, children),
  ContextMenuSeparator: () => React.createElement('hr')
}));

import { ContentListSubMenu } from './ContentListSubMenu';
import {
  resetContentListsStoreForTest,
  seedContentListsForTest
} from '../../utils/contentListsStore';
import {
  resetContentListDialogForTest,
  getContentListDialogState
} from '../../utils/contentListDialogStore';
import { api } from '../../services/api';
import type { ContentListMeta, ContentListsResponse } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: {
    getContentLists: vi.fn(),
    setContentListItem: vi.fn(),
    setContentListItems: vi.fn()
  }
}));

const mockApi = vi.mocked(api);

function meta(over: Partial<ContentListMeta> & { id: number }): ContentListMeta {
  return {
    name: `リスト${over.id}`,
    icon: 'list-filter',
    isShared: false,
    isSystem: false,
    isOwner: true,
    ownerName: 'me',
    itemCount: 0,
    ...over
  };
}

const RESPONSE: ContentListsResponse = {
  lists: [
    meta({ id: 1, name: 'お気に入り', isSystem: true }),
    meta({ id: 2, name: '積読' }),
    // 他ユーザーの共有リスト（閲覧のみ）
    meta({ id: 3, name: '他人の共有', isOwner: false, isShared: true, ownerName: 'other' })
  ],
  items: [{ listId: 1, contentId: 10, addedAt: '2024-01-01T00:00:00.000Z' }]
};

beforeEach(() => {
  vi.clearAllMocks();
  resetContentListsStoreForTest();
  resetContentListDialogForTest();
  mockApi.setContentListItem.mockResolvedValue(undefined);
  mockApi.setContentListItems.mockResolvedValue({ itemCount: 0 });
  seedContentListsForTest(RESPONSE);
});

describe('ContentListSubMenu', () => {
  it('自分のリストを並べる', () => {
    render(<ContentListSubMenu contentIds={[10]} />);

    expect(screen.getByText('お気に入り')).toBeInTheDocument();
    expect(screen.getByText('積読')).toBeInTheDocument();
  });

  // 他人の共有リストは項目を足せない（サーバーも 403 で弾く）
  it('他ユーザーの共有リストは出さない', () => {
    render(<ContentListSubMenu contentIds={[10]} />);
    expect(screen.queryByText('他人の共有')).not.toBeInTheDocument();
  });

  it('入っているリストはチェック済みで表示する', () => {
    render(<ContentListSubMenu contentIds={[10]} />);

    expect(screen.getByRole('menuitemcheckbox', { name: 'お気に入り' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
    expect(screen.getByRole('menuitemcheckbox', { name: '積読' })).toHaveAttribute(
      'aria-checked',
      'false'
    );
  });

  it('クリックで即時トグルする（モーダルを挟まない）', () => {
    render(<ContentListSubMenu contentIds={[10]} />);

    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: '積読' }));

    expect(mockApi.setContentListItem).toHaveBeenCalledWith(2, 10, true);
  });

  it('一括で一部だけ入っていれば indeterminate になる', () => {
    render(<ContentListSubMenu contentIds={[10, 11]} />);

    expect(screen.getByRole('menuitemcheckbox', { name: 'お気に入り' })).toHaveAttribute(
      'aria-checked',
      'mixed'
    );
  });

  it('indeterminate から押すと全件入れる', () => {
    render(<ContentListSubMenu contentIds={[10, 11]} />);

    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'お気に入り' }));

    expect(mockApi.setContentListItems).toHaveBeenCalledWith(1, [10, 11], true);
  });

  it('全件入っている状態から押すと全件外す', () => {
    render(<ContentListSubMenu contentIds={[10]} />);

    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'お気に入り' }));

    expect(mockApi.setContentListItem).toHaveBeenCalledWith(1, 10, false);
  });

  // shield を解放しないとダイアログを閉じた後に画面全体がクリック不能になる
  it('「新しいリストを作成…」で shield を解放してからダイアログを開く', () => {
    const release = vi.fn();
    render(<ContentListSubMenu contentIds={[10, 11]} onBeforeOpenDialog={release} />);

    fireEvent.click(screen.getByText('新しいリストを作成…'));

    expect(release).toHaveBeenCalled();
    expect(getContentListDialogState()).toEqual({ mode: 'create', contentIds: [10, 11] });
  });
});
