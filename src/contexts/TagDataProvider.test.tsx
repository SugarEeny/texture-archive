import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import { useContext } from 'react';
import { TagDataContext } from './TagDataContext';
import { TagDataProvider } from './TagDataProvider';

const mockTagCategories = [{ id: 1, name: 'ジャンル', autoSplit: false }];
const mockAllTags = [
  {
    id: 1,
    name: 'アクション',
    categoryId: 1,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 5,
    // 別名はサーバー（GET /api/tags）が返している。候補側で落とすと
    // 「旧名で入力したのに新規タグ扱い」になるため Context まで運ぶ
    aliases: ['アクションもの']
  }
];

vi.mock('../services/api', () => ({
  api: {
    getTagCategories: vi.fn(),
    getAllTags: vi.fn()
  }
}));

import { api } from '../services/api';

const mockAllTagsV2 = [
  ...mockAllTags,
  {
    id: 2,
    name: 'SF',
    categoryId: 1,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 3,
    aliases: []
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getTagCategories).mockResolvedValue(mockTagCategories);
  vi.mocked(api.getAllTags).mockResolvedValue(mockAllTags);
});

function TestConsumer() {
  const { allTags, tagCategories, isLoaded } = useContext(TagDataContext);
  return (
    <div>
      <span data-testid='loaded'>{String(isLoaded)}</span>
      <span data-testid='tagCount'>{allTags.length}</span>
      <span data-testid='categoryCount'>{tagCategories.length}</span>
      <span data-testid='tagAliases'>{allTags.map((t) => t.aliases.join('|')).join(',')}</span>
    </div>
  );
}

describe('TagDataProvider', () => {
  it('マウント時に getTagCategories と getAllTags を各 1 回呼ぶ', async () => {
    render(
      <TagDataProvider>
        <TestConsumer />
      </TagDataProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    expect(api.getTagCategories).toHaveBeenCalledTimes(1);
    expect(api.getAllTags).toHaveBeenCalledTimes(1);
  });

  it('フェッチ完了後にタグとカテゴリが Context に反映される', async () => {
    render(
      <TagDataProvider>
        <TestConsumer />
      </TagDataProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    expect(screen.getByTestId('tagCount').textContent).toBe('1');
    expect(screen.getByTestId('categoryCount').textContent).toBe('1');
  });

  // 別名は「既存タグか新規か」の判定材料。Provider が落とすと候補側では復元できない
  it('タグ候補の別名（aliases）が Context まで運ばれる', async () => {
    render(
      <TagDataProvider>
        <TestConsumer />
      </TagDataProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    expect(screen.getByTestId('tagAliases').textContent).toBe('アクションもの');
  });

  it('addTagLocal でタグが追加される', async () => {
    function AddTagConsumer() {
      const { allTags, addTagLocal } = useContext(TagDataContext);
      return (
        <div>
          <span data-testid='tagCount'>{allTags.length}</span>
          <button
            onClick={() =>
              addTagLocal({
                id: 99,
                name: '新規タグ',
                categoryId: null,
                primaryParentTitle: null,
                parentIds: [],
                usageCount: 0,
                aliases: []
              })
            }
          >
            追加
          </button>
        </div>
      );
    }

    const { getByText } = render(
      <TagDataProvider>
        <AddTagConsumer />
      </TagDataProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('tagCount').textContent).toBe('1');
    });

    await act(async () => {
      getByText('追加').click();
    });

    expect(screen.getByTestId('tagCount').textContent).toBe('2');
  });
});

describe('TagDataProvider の refresh', () => {
  function RefreshConsumer() {
    const { allTags, isLoaded, addTagLocal, refresh } = useContext(TagDataContext);
    return (
      <div>
        <span data-testid='loaded'>{String(isLoaded)}</span>
        <span data-testid='tagCount'>{allTags.length}</span>
        <span data-testid='tagNames'>{allTags.map((t) => t.name).join(',')}</span>
        <button onClick={() => refresh()}>リフレッシュ</button>
        <button
          onClick={() =>
            addTagLocal({
              id: 99,
              name: 'ローカル追加',
              categoryId: null,
              primaryParentTitle: null,
              parentIds: [],
              usageCount: 0,
              aliases: []
            })
          }
        >
          追加
        </button>
      </div>
    );
  }

  async function renderLoaded() {
    const utils = render(
      <TagDataProvider>
        <RefreshConsumer />
      </TagDataProvider>
    );
    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });
    return utils;
  }

  it('refresh() を呼ぶと再フェッチされ新しいタグが反映される', async () => {
    const { getByText } = await renderLoaded();

    vi.mocked(api.getAllTags).mockResolvedValue(mockAllTagsV2);

    await act(async () => {
      getByText('リフレッシュ').click();
    });

    await waitFor(() => {
      expect(screen.getByTestId('tagCount').textContent).toBe('2');
    });
    expect(api.getTagCategories).toHaveBeenCalledTimes(2);
    expect(api.getAllTags).toHaveBeenCalledTimes(2);
  });

  it('refresh() はサーバーの結果で置き換えるので addTagLocal の追加分は残らない', async () => {
    // 統合・分割ではタグが「消える」。追加しか反映できない addTagLocal と違い、
    // refresh() は差分マージせず丸ごと差し替えることを担保する
    const { getByText } = await renderLoaded();

    await act(async () => {
      getByText('追加').click();
    });
    expect(screen.getByTestId('tagCount').textContent).toBe('2');

    await act(async () => {
      getByText('リフレッシュ').click();
    });

    await waitFor(() => {
      expect(screen.getByTestId('tagNames').textContent).toBe('アクション');
    });
  });

  it('refresh() が失敗しても既存のタグデータは保持される', async () => {
    const { getByText } = await renderLoaded();

    vi.mocked(api.getAllTags).mockRejectedValue(new Error('network error'));

    await act(async () => {
      await getByText('リフレッシュ').click();
    });

    expect(screen.getByTestId('tagCount').textContent).toBe('1');
    expect(screen.getByTestId('loaded').textContent).toBe('true');
  });
});
