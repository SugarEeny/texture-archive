import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useEntityPicker } from './useEntityPicker';
import { resetEntityPickerViewStoreForTest } from '../utils/entityPickerViewStore';
import {
  resetEntityPickerOverviewCacheForTest,
  type EntityPickerKind
} from '../utils/entityPickerOverviewCache';
import { api } from '../services/api';
import { useEntitySuggestions } from '../contexts/useEntitySuggestions';
import type {
  CreatorOverviewItem,
  EntitySuggestionItem,
  PeopleThumbnail,
  PublisherOverviewItem,
  SeriesOverviewItem
} from '../services/api';

vi.mock('../services/api', () => ({
  api: {
    getCreatorOverview: vi.fn(),
    getPublisherOverview: vi.fn(),
    getSeriesOverview: vi.fn()
  }
}));

vi.mock('../contexts/useEntitySuggestions', () => ({
  useEntitySuggestions: vi.fn()
}));

const mockApi = vi.mocked(api);
const mockUseEntitySuggestions = vi.mocked(useEntitySuggestions);
const refresh = vi.fn<() => Promise<void>>();

function suggestion(
  over: Partial<EntitySuggestionItem> & { id: number; name: string }
): EntitySuggestionItem {
  return {
    distinguishingText: null,
    iconPath: null,
    imageUrl: null,
    totalCount: 0,
    countsByContentType: {},
    aliases: [],
    ...over
  };
}

function thumb(contentId: number): PeopleThumbnail {
  return { contentId, contentTypeId: 'manga', thumbnailUrl: null, maturityRatingId: null };
}

const CREATOR_A = suggestion({
  id: 1,
  name: '作者A',
  totalCount: 5,
  countsByContentType: { manga: 5 }
});
const CREATOR_B = suggestion({
  id: 2,
  name: '作者B',
  totalCount: 3,
  countsByContentType: { video: 3 }
});
// 作品0件。overview は flatMap で落とすので、ここが「人を落とさない」の回帰対象
const CREATOR_C = suggestion({ id: 3, name: '作者C' });
const PUBLISHER_A = suggestion({
  id: 10,
  name: '出版社A',
  totalCount: 2,
  countsByContentType: { manga: 2 }
});

const CREATOR_OVERVIEW: CreatorOverviewItem[] = [
  {
    id: 1,
    name: '作者A',
    distinguishingText: null,
    iconPath: null,
    aliases: [],
    contentCount: 5,
    thumbnails: [thumb(101), thumb(102)]
  },
  {
    id: 2,
    name: '作者B',
    distinguishingText: null,
    iconPath: null,
    aliases: [],
    contentCount: 3,
    thumbnails: [thumb(201)]
  }
];

const PUBLISHER_OVERVIEW: PublisherOverviewItem[] = [
  {
    id: 10,
    name: '出版社A',
    iconPath: null,
    nameReading: null,
    aliases: [],
    contentCount: 2,
    thumbnails: [thumb(301)]
  }
];

// シリーズはアイコンを持たない代わりに代表作品のサムネ URL を imageUrl で受け取る
const SERIES_A = suggestion({
  id: 20,
  name: 'シリーズA',
  imageUrl: '/api/media/401/thumbnail',
  totalCount: 4,
  countsByContentType: { manga: 4 }
});
// 作品0件（マスタで作った直後）。overview は落とすが候補では落とさない
const SERIES_B = suggestion({ id: 21, name: 'シリーズB' });

const SERIES_OVERVIEW: SeriesOverviewItem[] = [
  {
    id: 20,
    name: 'シリーズA',
    aliases: [],
    contentCount: 4,
    thumbnails: [thumb(401)],
    imageUrl: null
  }
];

beforeEach(() => {
  vi.clearAllMocks();
  // モジュールレベルキャッシュを持つストア / overview キャッシュを使うため（.claude/rules/testing.md）
  resetEntityPickerViewStoreForTest();
  resetEntityPickerOverviewCacheForTest();
  refresh.mockResolvedValue(undefined);
  mockUseEntitySuggestions.mockReturnValue({
    creators: [CREATOR_A, CREATOR_B, CREATOR_C],
    publishers: [PUBLISHER_A],
    series: [SERIES_A, SERIES_B],
    isLoaded: true,
    seriesLoaded: true,
    refresh
  });
  mockApi.getCreatorOverview.mockResolvedValue(CREATOR_OVERVIEW);
  mockApi.getPublisherOverview.mockResolvedValue(PUBLISHER_OVERVIEW);
  mockApi.getSeriesOverview.mockResolvedValue(SERIES_OVERVIEW);
});

interface RenderOptions {
  kind?: EntityPickerKind;
  open?: boolean;
  contentTypeId?: string;
  excludeIds?: ReadonlySet<number>;
}

function renderPicker(options: RenderOptions = {}) {
  return renderHook(
    (props: RenderOptions) =>
      useEntityPicker({
        kind: props.kind ?? 'creator',
        open: props.open ?? true,
        contentTypeId: props.contentTypeId ?? '',
        excludeIds: props.excludeIds
      }),
    { initialProps: options }
  );
}

describe('useEntityPicker', () => {
  describe('overview（サムネ）の取得タイミング', () => {
    it('open が false の間は overview を取りに行かない', () => {
      renderPicker({ open: false });

      expect(mockApi.getCreatorOverview).not.toHaveBeenCalled();
    });

    it('overview の取得前でもランキングだけで一覧は組める', () => {
      // 解決しない Promise ＝ 取得中のまま
      mockApi.getCreatorOverview.mockReturnValue(new Promise(() => {}));
      const { result } = renderPicker({ open: true });

      expect(result.current.items.map((i) => i.person.id)).toEqual([1, 2, 3]);
    });

    it('open が true になった瞬間に overview を取りに行く', async () => {
      const { rerender } = renderPicker({ open: false });
      expect(mockApi.getCreatorOverview).not.toHaveBeenCalled();

      rerender({ open: true });

      await waitFor(() => {
        expect(mockApi.getCreatorOverview).toHaveBeenCalledTimes(1);
      });
    });

    it('kind が publisher なら publisher の overview を取る', async () => {
      renderPicker({ kind: 'publisher' });

      await waitFor(() => {
        expect(mockApi.getPublisherOverview).toHaveBeenCalledTimes(1);
      });
      expect(mockApi.getCreatorOverview).not.toHaveBeenCalled();
    });

    it('閉じて開き直しても overview を取り直さない（サムネは重いので1回だけ）', async () => {
      const { rerender } = renderPicker({ open: true });
      await waitFor(() => {
        expect(mockApi.getCreatorOverview).toHaveBeenCalledTimes(1);
      });

      rerender({ open: false });
      rerender({ open: true });

      await waitFor(() => {
        expect(mockApi.getCreatorOverview).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('items / cards', () => {
    it('overview のサムネが items と同じ順序でカードにマージされる', async () => {
      const { result } = renderPicker();

      await waitFor(() => {
        expect(result.current.cards[0].thumbnails).toHaveLength(2);
      });
      expect(result.current.cards.map((c) => c.id)).toEqual([1, 2, 3]);
      expect(result.current.cards[0].thumbnails.map((t) => t.contentId)).toEqual([101, 102]);
      expect(result.current.cards[1].thumbnails.map((t) => t.contentId)).toEqual([201]);
    });

    it('overview に居ない人（作品0件）もカードに出る（thumbnails は空配列）', async () => {
      const { result } = renderPicker();

      await waitFor(() => {
        expect(mockApi.getCreatorOverview).toHaveBeenCalledTimes(1);
      });

      const cardC = result.current.cards.find((c) => c.id === 3);
      expect(cardC).toBeDefined();
      expect(cardC?.name).toBe('作者C');
      expect(cardC?.thumbnails).toEqual([]);
    });

    it('overview の取得に失敗してもカードは出る（サムネが空になるだけ）', async () => {
      mockApi.getCreatorOverview.mockRejectedValue(
        new Error('クリエイター一覧の取得に失敗しました')
      );

      const { result } = renderPicker();

      await waitFor(() => {
        expect(mockApi.getCreatorOverview).toHaveBeenCalledTimes(1);
      });

      expect(result.current.cards.map((c) => c.id)).toEqual([1, 2, 3]);
      for (const card of result.current.cards) {
        expect(card.thumbnails).toEqual([]);
      }
    });

    it('作品形式を変えると items の並びが変わる', () => {
      const { result, rerender } = renderPicker({ contentTypeId: '' });
      expect(result.current.items.map((i) => i.person.id)).toEqual([1, 2, 3]);

      rerender({ contentTypeId: 'video' });

      // video の実績があるのは作者B だけ。残りは0件で名前順に落ちる
      expect(result.current.items.map((i) => i.person.id)).toEqual([2, 1, 3]);
      expect(result.current.items[0].count).toBe(3);
    });

    it('query で絞り込める', () => {
      const { result } = renderPicker();

      act(() => {
        result.current.setQuery('作者B');
      });

      expect(result.current.query).toBe('作者B');
      expect(result.current.items.map((i) => i.person.id)).toEqual([2]);
    });

    it('excludeIds の人物は候補から外れる', () => {
      const { result } = renderPicker({ excludeIds: new Set([1]) });

      expect(result.current.items.map((i) => i.person.id)).toEqual([2, 3]);
    });
  });

  describe('選択', () => {
    it('toggle で選択・解除でき、selected は選んだ順を保つ', () => {
      const { result } = renderPicker();

      act(() => {
        result.current.toggle(2);
      });
      act(() => {
        result.current.toggle(1);
      });

      // Set の反復順ではなく「選んだ順」が出ること
      expect(result.current.selected.map((p) => p.name)).toEqual(['作者B', '作者A']);
      expect([...result.current.selectedIds]).toEqual([2, 1]);

      act(() => {
        result.current.toggle(2);
      });

      expect(result.current.selected.map((p) => p.name)).toEqual(['作者A']);
      expect(result.current.selectedIds.has(2)).toBe(false);
    });

    it('clearSelection は選択だけ消す（screen / query は変わらない）', () => {
      const { result } = renderPicker();

      act(() => {
        result.current.toggle(1);
        result.current.setQuery('作者');
      });
      act(() => {
        result.current.clearSelection();
      });

      expect(result.current.selected).toEqual([]);
      expect(result.current.selectedIds.size).toBe(0);
      expect(result.current.query).toBe('作者');
      expect(result.current.screen).toBe('list');
    });
  });

  describe('画面遷移', () => {
    it('openCreate / backToList で screen が切り替わる', () => {
      const { result } = renderPicker();
      expect(result.current.screen).toBe('list');

      act(() => {
        result.current.openCreate();
      });
      expect(result.current.screen).toBe('create');

      act(() => {
        result.current.backToList();
      });
      expect(result.current.screen).toBe('list');
    });

    it('acceptCreated で選択済みに入り、一覧へ戻り、refresh が呼ばれる', async () => {
      const { result } = renderPicker();

      act(() => {
        result.current.toggle(1);
        result.current.openCreate();
      });

      await act(async () => {
        result.current.acceptCreated({ id: 99, name: '新人作者', distinguishingText: '別名義' });
      });

      expect(result.current.screen).toBe('list');
      expect(result.current.selected.map((p) => p.id)).toEqual([1, 99]);
      expect(result.current.selected[1].distinguishingText).toBe('別名義');
      expect(refresh).toHaveBeenCalledTimes(1);
    });
  });

  describe('boundaryAfterId', () => {
    it('実績あり→なしの境目の直前の id を返す', () => {
      const { result } = renderPicker();

      // 並びは 作者A(5) / 作者B(3) / 作者C(0) なので境目の直前は作者B
      expect(result.current.boundaryAfterId).toBe(2);
    });

    it('境目が無ければ null', () => {
      const { result } = renderPicker();

      act(() => {
        result.current.setQuery('作者A');
      });

      expect(result.current.items.map((i) => i.person.id)).toEqual([1]);
      expect(result.current.boundaryAfterId).toBeNull();
    });
  });

  describe('表示形式', () => {
    it('setViewMode で viewMode が切り替わる', () => {
      const { result } = renderPicker();
      expect(result.current.viewMode).toBe('card');

      act(() => {
        result.current.setViewMode('compact');
      });

      expect(result.current.viewMode).toBe('compact');
    });
  });

  it('再レンダーしてもコールバックの参照が変わらない', () => {
    const { result, rerender } = renderPicker();
    const first = result.current;

    rerender({});

    expect(result.current.toggle).toBe(first.toggle);
    expect(result.current.clearSelection).toBe(first.clearSelection);
    expect(result.current.openCreate).toBe(first.openCreate);
    expect(result.current.backToList).toBe(first.backToList);
    expect(result.current.acceptCreated).toBe(first.acceptCreated);
    expect(result.current.setQuery).toBe(first.setQuery);
    expect(result.current.setViewMode).toBe(first.setViewMode);
  });

  describe("kind='series'", () => {
    it('シリーズの母集団を使い、人物の候補は混ざらない', () => {
      const { result } = renderPicker({ kind: 'series' });

      expect(result.current.items.map((i) => i.person.id)).toEqual([20, 21]);
    });

    it('カードに代表作品のサムネ URL（imageUrl）が載る', () => {
      const { result } = renderPicker({ kind: 'series' });

      const [first, second] = result.current.cards;
      expect(first.imageUrl).toBe('/api/media/401/thumbnail');
      expect(second.imageUrl).toBeNull();
    });

    it('overview は series のものを取りに行く', async () => {
      renderPicker({ kind: 'series' });

      await waitFor(() => expect(mockApi.getSeriesOverview).toHaveBeenCalledTimes(1));
      expect(mockApi.getCreatorOverview).not.toHaveBeenCalled();
    });

    it('overview に居ない（作品0件の）シリーズもカードに残る', async () => {
      const { result } = renderPicker({ kind: 'series' });

      await waitFor(() => expect(mockApi.getSeriesOverview).toHaveBeenCalledTimes(1));
      expect(result.current.cards.map((c) => c.id)).toEqual([20, 21]);
      expect(result.current.cards[1].thumbnails).toEqual([]);
    });
  });

  describe('閉じている間の計算', () => {
    it('open が false なら items / cards を組み立てない', () => {
      const { result } = renderPicker({ open: false });

      expect(result.current.items).toEqual([]);
      expect(result.current.cards).toEqual([]);
      expect(result.current.boundaryAfterId).toBeNull();
    });

    it('open にすると組み立てる（閉→開でちゃんと戻る）', () => {
      const { result, rerender } = renderPicker({ open: false });
      expect(result.current.items).toEqual([]);

      rerender({ open: true });

      expect(result.current.items.map((i) => i.person.id)).toEqual([1, 2, 3]);
    });

    it('閉じている間は items の参照が変わらない（作品形式を切り替えても再計算しない）', () => {
      const { result, rerender } = renderPicker({ open: false, contentTypeId: '' });
      const first = result.current.items;

      rerender({ open: false, contentTypeId: 'manga' });

      expect(result.current.items).toBe(first);
    });
  });
});
