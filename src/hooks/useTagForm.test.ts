import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../contexts/useTagData', () => ({
  useTagData: () => ({
    allTags: [
      { id: 1, name: 'アクション', categoryId: 1, ...TAG_BASE, usageCount: 5 },
      { id: 2, name: 'ドラマ', categoryId: 1, ...TAG_BASE, usageCount: 3 },
      // カテゴリ2。カテゴリタブを絞ると候補一覧からは消える
      { id: 3, name: '制服', categoryId: 2, ...TAG_BASE, usageCount: 4 },
      // 別名が1つのタグにしか付いていない → Enter で解決できる
      { id: 4, name: 'コスプレ衣装', categoryId: 2, ...TAG_BASE, aliases: ['コス'], usageCount: 4 },
      // 同じ別名を2タグで共有（分割別名）→ 1つに決まらないので Enter では受けない
      { id: 5, name: '佐藤太郎', categoryId: 1, ...TAG_BASE, aliases: ['太郎'], usageCount: 2 },
      { id: 6, name: '田中太郎', categoryId: 1, ...TAG_BASE, aliases: ['太郎'], usageCount: 1 },
      // NFC 保存。NFD で打っても既存として引きたい
      { id: 7, name: 'バラード', categoryId: 1, ...TAG_BASE, usageCount: 1 },
      // 大小の区別を確かめる用（日本語は大小を持たないため ASCII）
      { id: 8, name: 'Cosplay', categoryId: 1, ...TAG_BASE, usageCount: 1 }
    ],
    tagCategories: [
      { id: 1, name: 'ジャンル' },
      { id: 2, name: '衣装' }
    ],
    isLoaded: true,
    addTagLocal: mockAddTagLocal
  })
}));

const mockAddTagLocal = vi.fn();

/** タグ候補の既定値。個別に上書きしたいものだけ各行で指定する */
const TAG_BASE = { primaryParentTitle: null, parentIds: [], aliases: [] as string[] };

vi.mock('../services/api', () => ({
  api: {
    getAllTags: vi.fn().mockResolvedValue([]),
    getTagCategories: vi.fn().mockResolvedValue([]),
    createTag: vi.fn().mockResolvedValue({ id: 99, name: '新規タグ', categoryId: null })
  }
}));

import { useTagForm } from './useTagForm';
import { resetFilterTagDataForTest, useFilterTagData } from './useFilterTagData';
import { api } from '../services/api';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useTagForm', () => {
  it('Context から allTags と tagCategories を読み込む（API 直接呼び出しなし）', () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    expect(result.current.tagSuggestions).toHaveLength(8);
    expect(result.current.tagCategories).toHaveLength(2);
  });

  it('tagInput でサジェストが絞り込まれる', async () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    await act(async () => {
      result.current.setTagInput('アクシ');
    });

    expect(result.current.tagSuggestions).toHaveLength(1);
    expect(result.current.tagSuggestions[0].name).toBe('アクション');
  });

  it('ひらがなの入力でカタカナのタグ・別名が当たる', async () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    await act(async () => {
      result.current.setTagInput('あくし');
    });
    expect(result.current.tagSuggestions.map((t) => t.name)).toEqual(['アクション']);

    await act(async () => {
      result.current.setTagInput('こす');
    });
    expect(result.current.tagSuggestions.map((t) => t.name)).toContain('コスプレ衣装');
  });

  it('handleTagSuggestionClick でタグが追加される', async () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));
    const suggestion = result.current.tagSuggestions[0];

    await act(async () => {
      result.current.handleTagSuggestionClick(suggestion);
    });

    expect(result.current.tags).toHaveLength(1);
    expect(result.current.tags[0].name).toBe('アクション');
  });

  it('handleNewTagConfirm 成功時に createTag API と addTagLocal が呼ばれる', async () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    await act(async () => {
      await result.current.handleNewTagConfirm('新規タグ', null, []);
    });

    expect(api.createTag).toHaveBeenCalledWith({
      name: '新規タグ',
      categoryId: null,
      parentIds: [],
      primaryParentId: null
    });
    expect(mockAddTagLocal).toHaveBeenCalledWith(
      expect.objectContaining({ id: 99, name: '新規タグ' })
    );
  });

  it('handleNewTagConfirm 成功後に tags に追加される', async () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    await act(async () => {
      await result.current.handleNewTagConfirm('新規タグ', null, []);
    });

    expect(result.current.tags).toHaveLength(1);
    expect(result.current.tags[0].name).toBe('新規タグ');
  });

  it('removeTag でタグが削除される', async () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    await act(async () => {
      result.current.handleTagSuggestionClick(result.current.tagSuggestions[0]);
    });
    await act(async () => {
      result.current.removeTag(0);
    });

    expect(result.current.tags).toHaveLength(0);
  });

  // メタデータ取り込みなど、タグ入力欄を経由しない導線から新規タグ作成を開くため
  it('openNewTagDialog で外部から新規タグダイアログを開ける', async () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    await act(async () => {
      result.current.openNewTagDialog('  冒険  ');
    });

    expect(result.current.newTagDialog).toEqual({
      open: true,
      name: '冒険',
      categoryId: null,
      parentIds: []
    });
  });

  it('空文字では新規タグダイアログを開かない', async () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    await act(async () => {
      result.current.openNewTagDialog('   ');
    });

    expect(result.current.newTagDialog).toBeNull();
  });
});

/** Enter を打つ（IME 由来ではない素の Enter） */
function pressEnter(result: { current: ReturnType<typeof useTagForm> }, input: string) {
  act(() => result.current.setTagInput(input));
  act(() => {
    result.current.handleTagKeyDown({
      key: 'Enter',
      preventDefault: () => {},
      nativeEvent: { isComposing: false, keyCode: 13 }
    } as unknown as React.KeyboardEvent);
  });
}

describe('useTagForm - Enter の一致判定', () => {
  it('カテゴリタブで絞っていても、他カテゴリの既存タグへ id 付きで解決する', () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));
    act(() => result.current.setSelectedTagCategoryId(1));

    pressEnter(result, '制服');

    expect(result.current.tags).toEqual([expect.objectContaining({ id: 3, name: '制服' })]);
    expect(result.current.newTagDialog).toBeNull();
  });

  it('大文字だけ違う名前は既存に寄せず新規作成へ回す（別タグとして作られるため）', () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    pressEnter(result, 'cosplay');

    expect(result.current.tags).toEqual([]);
    expect(result.current.newTagDialog?.name).toBe('cosplay');
  });

  it('NFD で打っても NFC 保存済みのタグへ解決する', () => {
    const nfc = 'バラード';
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    const { result } = renderHook(() => useTagForm(vi.fn()));

    pressEnter(result, nfd);

    expect(result.current.tags).toEqual([expect.objectContaining({ id: 7, name: nfc })]);
    expect(result.current.newTagDialog).toBeNull();
  });

  it('別名が1タグにしか付いていなければそのタグへ解決する', () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    pressEnter(result, 'コス');

    // チップに載るのは別名ではなく正規タイトル
    expect(result.current.tags).toEqual([expect.objectContaining({ id: 4, name: 'コスプレ衣装' })]);
  });

  it('同じ別名が複数タグに割れているときは Enter で受けず、候補から選ばせる', () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));

    pressEnter(result, '太郎');

    expect(result.current.tags).toEqual([]);
    expect(result.current.newTagDialog).toBeNull();
    // 候補一覧には別名ヒットの2件が出る
    expect(result.current.tagSuggestions.map((t) => t.id)).toEqual([5, 6]);
  });

  it('選択済みタグと大文字だけ違う名前は、重複ではなく新規として扱う', () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));
    act(() => result.current.setTags([{ id: 8, name: 'Cosplay', primaryParentTitle: null }]));

    pressEnter(result, 'COSPLAY');

    expect(result.current.newTagDialog?.name).toBe('COSPLAY');
  });
});

describe('useTagForm - 新規タグの作成', () => {
  it('最初に選んだ親が主の親になり、選んだタグと候補の名前の横に出る', async () => {
    const { result } = renderHook(() => useTagForm(vi.fn()));
    await act(async () => {
      await result.current.handleNewTagConfirm('新規タグ', null, [3, 1]);
    });
    expect(api.createTag).toHaveBeenCalledWith(
      expect.objectContaining({ parentIds: [3, 1], primaryParentId: 3 })
    );
    expect(result.current.tags).toEqual([{ id: 99, name: '新規タグ', primaryParentTitle: '制服' }]);
    expect(mockAddTagLocal).toHaveBeenCalledWith(
      expect.objectContaining({ primaryParentTitle: '制服', parentIds: [3, 1] })
    );
  });

  it('作品一覧の絞り込みが持つタグの一覧も、次に開いたときに取り直す', async () => {
    resetFilterTagDataForTest();
    const first = renderHook(() => useFilterTagData());
    await act(async () => {});
    first.unmount();
    const { result } = renderHook(() => useTagForm(vi.fn()));
    await act(async () => {
      await result.current.handleNewTagConfirm('新規タグ', null, []);
    });
    renderHook(() => useFilterTagData());
    await act(async () => {});
    expect(api.getAllTags).toHaveBeenCalledTimes(2);
  });
});

describe('useTagForm - 新規タグ作成の失敗', () => {
  it('サーバーが 409 を返したら呼び出し側へ投げ直す（ダイアログが送信中のまま固まらない）', async () => {
    const setError = vi.fn();
    vi.mocked(api.createTag).mockRejectedValue(new Error('その名前は別名として登録されています'));
    const { result } = renderHook(() => useTagForm(setError));

    await expect(
      act(async () => {
        await result.current.handleNewTagConfirm('太郎', null, []);
      })
    ).rejects.toThrow('その名前は別名として登録されています');

    // ページ側のエラー表示も従来どおり残す
    expect(setError).toHaveBeenCalledWith('その名前は別名として登録されています');
    expect(result.current.tags).toEqual([]);
  });
});
