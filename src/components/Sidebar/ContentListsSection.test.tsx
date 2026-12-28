import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import { ContentListsSection } from './ContentListsSection';
import {
  resetContentListsStoreForTest,
  seedContentListsForTest
} from '../../utils/contentListsStore';
import {
  resetContentListDialogForTest,
  getContentListDialogState
} from '../../utils/contentListDialogStore';
import { api } from '../../services/api';
import {
  DEFAULT_SHARED_VISIBILITY,
  resetSharedVisibilitySettingForTest
} from '../../utils/sharedVisibilitySettingStore';
import type { ContentListMeta, ContentListsResponse } from '../../services/api';

vi.mock('../../services/api', () => ({
  api: {
    getContentLists: vi.fn(),
    updateContentList: vi.fn(),
    deleteContentList: vi.fn(),
    getSharedVisibilitySetting: vi.fn()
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
    meta({ id: 3, name: '共有棚', isOwner: false, isShared: true, ownerName: 'other' })
  ],
  items: []
};

// Radix の DropdownMenu は pointerdown で開くため userEvent を使う
// （jsdom では body の pointer-events 判定を無効化する必要がある）
const setupUser = () => userEvent.setup({ pointerEventsCheck: 0 });

function renderSection(search = '', navigate = vi.fn()) {
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(MemoryRouter, { initialEntries: [`/contents${search}`] }, children);
  render(<ContentListsSection pathname='/contents' navigate={navigate} />, { wrapper });
  return navigate;
}

/** 作品詳細を開いている状態。Sidebar から子アイテムを預かる */
function renderSectionWithSubItem(search: string) {
  const wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(MemoryRouter, { initialEntries: [`/contents/12${search}`] }, children);
  render(
    <ContentListsSection
      pathname='/contents/12'
      navigate={vi.fn()}
      subItem={<span data-testid='sub-item'>テスト作品</span>}
    />,
    { wrapper }
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  resetContentListsStoreForTest();
  resetContentListDialogForTest();
  resetSharedVisibilitySettingForTest();
  mockApi.getSharedVisibilitySetting.mockResolvedValue(DEFAULT_SHARED_VISIBILITY);
  mockApi.getContentLists.mockResolvedValue(RESPONSE);
  mockApi.updateContentList.mockResolvedValue(meta({ id: 2 }));
  mockApi.deleteContentList.mockResolvedValue(undefined);
  seedContentListsForTest(RESPONSE);
});

describe('ContentListsSection', () => {
  it('リストを並べ、他ユーザーの共有リストには作成者名を添える', async () => {
    renderSection();

    expect(screen.getByText('お気に入り')).toBeInTheDocument();
    expect(screen.getByText('積読')).toBeInTheDocument();
    expect(await screen.findByText('共有棚')).toBeInTheDocument();
    expect(screen.getByText('other')).toBeInTheDocument();
  });

  it('設定がオフなら他人の共有リストを出さない（お気に入りと自分の分は残る）', async () => {
    mockApi.getSharedVisibilitySetting.mockResolvedValue({
      ...DEFAULT_SHARED_VISIBILITY,
      contentLists: false
    });
    renderSection();

    await waitFor(() => expect(screen.queryByText('共有棚')).not.toBeInTheDocument());
    expect(screen.getByText('お気に入り')).toBeInTheDocument();
    expect(screen.getByText('積読')).toBeInTheDocument();
  });

  it('設定が未取得の間は他人の共有リストを出さない', () => {
    mockApi.getSharedVisibilitySetting.mockReturnValue(new Promise(() => {}));
    renderSection();

    expect(screen.queryByText('共有棚')).not.toBeInTheDocument();
    expect(screen.getByText('お気に入り')).toBeInTheDocument();
  });

  // ★の受け皿がどこにあるか分からなくなるため、CustomViewsSection と違い常に出す
  it('お気に入りは項目0件でも常に出す', () => {
    resetContentListsStoreForTest();
    seedContentListsForTest({
      lists: [meta({ id: 1, name: 'お気に入り', isSystem: true })],
      items: []
    });
    renderSection();

    expect(screen.getByText('お気に入り')).toBeInTheDocument();
  });

  it('行を押すと ?list= とマーカー付きで開く', () => {
    const navigate = renderSection();

    fireEvent.click(screen.getByText('積読'));

    expect(navigate).toHaveBeenCalledWith('/contents?list=2&from=list');
  });

  it('現在開いているリストに aria-current が付く', () => {
    renderSection('?list=2&from=list');

    expect(screen.getByText('積読').closest('button')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('お気に入り').closest('button')).not.toHaveAttribute('aria-current');
  });

  // 一覧ではなく作品詳細を見ていても、子アイテムを預かっている間は現在地
  it('子アイテムを預かったリストの行の下に出し、その行を現在地にする', () => {
    renderSectionWithSubItem('?list=2&from=list');

    const subItem = screen.getByTestId('sub-item');
    expect(subItem.closest('[data-testid="content-list-group"]')).toHaveTextContent('積読');
    expect(screen.getByText('積読').closest('button')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('お気に入り').closest('button')).not.toHaveAttribute('aria-current');
  });

  // 絞り込みドロワーの「マイリスト」も同じ `?list=` を書く。行から開いたときと
  // 区別できないと、一覧を絞り込んだだけでリスト行が現在地として光ってしまう
  it('マーカーの無い `?list=` は絞り込みなので aria-current を付けない', () => {
    renderSection('?list=2');

    expect(screen.getByText('積読').closest('button')).not.toHaveAttribute('aria-current');
  });

  // サーバーも 403 で弾くが、そもそも導線を出さない
  it('お気に入りには操作メニューを出さない', () => {
    renderSection();
    expect(screen.queryByLabelText('お気に入り の操作')).not.toBeInTheDocument();
  });

  it('他ユーザーの共有リストにも操作メニューを出さない（閲覧専用）', () => {
    renderSection();
    expect(screen.queryByLabelText('共有棚 の操作')).not.toBeInTheDocument();
  });

  it('自分の通常リストには操作メニューを出す', () => {
    renderSection();
    expect(screen.getByLabelText('積読 の操作')).toBeInTheDocument();
  });

  it('「新しいリスト」で作成ダイアログを開く', () => {
    renderSection();

    fireEvent.click(screen.getByText('新しいリスト'));

    expect(getContentListDialogState()).toEqual({ mode: 'create', contentIds: [] });
  });

  it('編集を選ぶと編集ダイアログを開く', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '積読 の操作' }));
    await user.click(await screen.findByText('名前とアイコンを編集'));

    expect(getContentListDialogState()).toEqual({ mode: 'edit', listId: 2 });
  });

  it('共有を切り替える', async () => {
    const user = setupUser();
    renderSection();

    await user.click(await screen.findByRole('button', { name: '積読 の操作' }));
    await user.click(await screen.findByText('共有する'));

    expect(mockApi.updateContentList).toHaveBeenCalledWith(2, { isShared: true });
  });

  // 絞り込みだけ残ると空表示になるため
  it('開いているリストを削除したら一覧へ戻す', async () => {
    const user = setupUser();
    const navigate = renderSection('?list=2&from=list');

    await user.click(await screen.findByRole('button', { name: '積読 の操作' }));
    await user.click(await screen.findByText('削除'));

    expect(mockApi.deleteContentList).toHaveBeenCalledWith(2);
    expect(navigate).toHaveBeenCalledWith('/contents');
  });

  it('開いていないリストの削除では遷移しない', async () => {
    const user = setupUser();
    const navigate = renderSection('?list=1&from=list');

    await user.click(await screen.findByRole('button', { name: '積読 の操作' }));
    await user.click(await screen.findByText('削除'));

    expect(navigate).not.toHaveBeenCalled();
  });
});
