import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContentFavoriteStarButton } from './ContentFavoriteStarButton';
import {
  resetContentListsStoreForTest,
  seedContentListsForTest
} from '../../utils/contentListsStore';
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
  lists: [meta({ id: 1, name: 'お気に入り', isSystem: true, itemCount: 1 })],
  items: [{ listId: 1, contentId: 10, addedAt: '2024-01-01T00:00:00.000Z' }]
};

beforeEach(() => {
  vi.clearAllMocks();
  resetContentListsStoreForTest();
  mockApi.setContentListItem.mockResolvedValue(undefined);
  seedContentListsForTest(RESPONSE);
});

describe('ContentFavoriteStarButton', () => {
  it('登録済みは aria-pressed=true になる', () => {
    render(<ContentFavoriteStarButton contentId={10} />);
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  });

  it('未登録は aria-pressed=false になる', () => {
    render(<ContentFavoriteStarButton contentId={99} />);
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'false');
  });

  it('クリックでお気に入りに追加する', () => {
    render(<ContentFavoriteStarButton contentId={99} />);

    fireEvent.click(screen.getByRole('button'));

    expect(mockApi.setContentListItem).toHaveBeenCalledWith(1, 99, true);
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  });

  it('登録済みをクリックすると解除する', () => {
    render(<ContentFavoriteStarButton contentId={10} />);

    fireEvent.click(screen.getByRole('button'));

    expect(mockApi.setContentListItem).toHaveBeenCalledWith(1, 10, false);
  });

  // 親カード（article onClick）が詳細ページへ遷移してしまうのを防ぐ
  it('クリックが親へ伝播しない', () => {
    const onParentClick = vi.fn();
    render(
      <article onClick={onParentClick}>
        <ContentFavoriteStarButton contentId={99} />
      </article>
    );

    fireEvent.click(screen.getByRole('button'));

    expect(onParentClick).not.toHaveBeenCalled();
  });

  it('Enter / Space の keydown が親へ伝播しない', () => {
    const onParentKeyDown = vi.fn();
    render(
      <article onKeyDown={onParentKeyDown}>
        <ContentFavoriteStarButton contentId={99} />
      </article>
    );

    fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('button'), { key: ' ' });

    expect(onParentKeyDown).not.toHaveBeenCalled();
  });

  // preventDefault すると button のネイティブな Enter/Space → click 変換が消える
  it('keydown で preventDefault しない', () => {
    render(<ContentFavoriteStarButton contentId={99} />);
    const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });

    screen.getByRole('button').dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
  });

  it('Enter 以外のキーは伝播を止めない（矢印キーでの一覧操作を壊さない）', () => {
    const onParentKeyDown = vi.fn();
    render(
      <article onKeyDown={onParentKeyDown}>
        <ContentFavoriteStarButton contentId={99} />
      </article>
    );

    fireEvent.keyDown(screen.getByRole('button'), { key: 'ArrowRight' });

    expect(onParentKeyDown).toHaveBeenCalled();
  });

  // 取得前に押しても落ちないこと（お気に入りリストの id が未確定）
  it('未取得なら押しても通信しない', () => {
    resetContentListsStoreForTest();
    render(<ContentFavoriteStarButton contentId={99} />);

    fireEvent.click(screen.getByRole('button'));

    expect(mockApi.setContentListItem).not.toHaveBeenCalled();
  });
});

describe("ContentFavoriteStarButton tone='surface'", () => {
  it('bg-black/60 を持たない', () => {
    render(<ContentFavoriteStarButton contentId={99} tone='surface' />);
    expect(screen.getByRole('button').className).not.toContain('bg-black/60');
  });

  it('登録済みは面用の見た目（text-primary）になる', () => {
    render(<ContentFavoriteStarButton contentId={10} tone='surface' />);
    expect(screen.getByRole('button').className).toContain('text-primary');
  });

  it('クリックで登録 / 解除できる', () => {
    render(<ContentFavoriteStarButton contentId={99} tone='surface' />);
    fireEvent.click(screen.getByRole('button'));
    expect(mockApi.setContentListItem).toHaveBeenCalledWith(1, 99, true);
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button'));
    expect(mockApi.setContentListItem).toHaveBeenLastCalledWith(1, 99, false);
  });

  it('click と Enter / Space の keydown が親へ伝播しない', () => {
    const onParentClick = vi.fn();
    const onParentKeyDown = vi.fn();
    render(
      <article onClick={onParentClick} onKeyDown={onParentKeyDown}>
        <ContentFavoriteStarButton contentId={99} tone='surface' />
      </article>
    );
    fireEvent.click(screen.getByRole('button'));
    fireEvent.keyDown(screen.getByRole('button'), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('button'), { key: ' ' });
    expect(onParentClick).not.toHaveBeenCalled();
    expect(onParentKeyDown).not.toHaveBeenCalled();
  });

  it('既定（on-art）のクラスは変わらない', () => {
    render(<ContentFavoriteStarButton contentId={99} />);
    const cls = screen.getByRole('button').className;
    expect(cls).toContain('bg-black/60');
    expect(cls).toContain('text-on-art-fg/70');
  });
});
