import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import type { EntitySuggestionItem, EntitySuggestions } from '../services/api';
import { EntitySuggestionsProvider } from './EntitySuggestionsProvider';
import { useEntitySuggestions } from './useEntitySuggestions';

function createItem(id: number, name: string): EntitySuggestionItem {
  return {
    id,
    name,
    distinguishingText: null,
    iconPath: null,
    imageUrl: null,
    totalCount: id,
    countsByContentType: {},
    aliases: []
  };
}

const suggestionsV1: EntitySuggestions = {
  creators: [createItem(1, '作者A')],
  publishers: [createItem(10, '出版社A')]
};

const suggestionsV2: EntitySuggestions = {
  creators: [createItem(1, '作者A'), createItem(2, '作者B')],
  publishers: [createItem(10, '出版社A'), createItem(20, '出版社B')]
};

const seriesV1: EntitySuggestionItem[] = [createItem(100, 'シリーズA')];

const seriesV2: EntitySuggestionItem[] = [
  createItem(100, 'シリーズA'),
  createItem(200, 'シリーズB')
];

vi.mock('../services/api', () => ({
  api: {
    getPeopleSuggestions: vi.fn(),
    getSeriesSuggestions: vi.fn()
  }
}));

import { api } from '../services/api';

// 参照安定性の検証用。react-hooks/globals を避けるため外側変数ではなくスパイで記録する
const recordRefresh = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getPeopleSuggestions).mockResolvedValue(suggestionsV1);
  vi.mocked(api.getSeriesSuggestions).mockResolvedValue(seriesV1);
});

function TestConsumer() {
  const { creators, publishers, series, isLoaded, seriesLoaded, refresh } = useEntitySuggestions();
  recordRefresh(refresh);
  return (
    <div>
      <span data-testid='loaded'>{String(isLoaded)}</span>
      <span data-testid='series-loaded'>{String(seriesLoaded)}</span>
      <span data-testid='creators'>{creators.map((c) => c.name).join(',')}</span>
      <span data-testid='publishers'>{publishers.map((p) => p.name).join(',')}</span>
      <span data-testid='series'>{series.map((s) => s.name).join(',')}</span>
      <button onClick={() => refresh()}>リフレッシュ</button>
    </div>
  );
}

describe('EntitySuggestionsProvider', () => {
  it('マウント時に getPeopleSuggestions を 1 回だけ呼ぶ（再レンダーで増えない）', async () => {
    const { rerender } = render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    rerender(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    expect(api.getPeopleSuggestions).toHaveBeenCalledTimes(1);
  });

  it('取得完了後に creators / publishers が Context から読める', async () => {
    render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    expect(screen.getByTestId('creators').textContent).toBe('作者A');
    expect(screen.getByTestId('publishers').textContent).toBe('出版社A');
  });

  it('取得が失敗しても throw せず空配列で isLoaded が立つ', async () => {
    vi.mocked(api.getPeopleSuggestions).mockRejectedValue(
      new Error('候補一覧の取得に失敗しました')
    );

    render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    // フォームが開けなくなるのを防ぐため、失敗時も読み込み完了として扱う
    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    expect(screen.getByTestId('creators').textContent).toBe('');
    expect(screen.getByTestId('publishers').textContent).toBe('');
  });

  it('refresh() で再取得され値が入れ替わる', async () => {
    render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    vi.mocked(api.getPeopleSuggestions).mockResolvedValue(suggestionsV2);

    await act(async () => {
      screen.getByText('リフレッシュ').click();
    });

    await waitFor(() => {
      expect(screen.getByTestId('creators').textContent).toBe('作者A,作者B');
      expect(screen.getByTestId('publishers').textContent).toBe('出版社A,出版社B');
    });

    expect(api.getPeopleSuggestions).toHaveBeenCalledTimes(2);
  });

  it('refresh は再レンダーをまたいで参照が安定している', async () => {
    const { rerender } = render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    rerender(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    const calls = recordRefresh.mock.calls;
    expect(calls.length).toBeGreaterThan(1);
    for (const [refresh] of calls) {
      expect(refresh).toBe(calls[0][0]);
    }
  });

  it('マウント時に series の候補も取得して Context から配る', async () => {
    render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    expect(api.getSeriesSuggestions).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('series').textContent).toBe('シリーズA');
  });

  it('people の取得が失敗しても series は配られる', async () => {
    vi.mocked(api.getPeopleSuggestions).mockRejectedValue(
      new Error('候補一覧の取得に失敗しました')
    );

    render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    // 片方の失敗でもう片方まで空にしない（縮退は取得ごとに閉じ込める契約）
    expect(screen.getByTestId('creators').textContent).toBe('');
    expect(screen.getByTestId('publishers').textContent).toBe('');
    expect(screen.getByTestId('series').textContent).toBe('シリーズA');
  });

  it('series の取得が失敗しても people は配られる', async () => {
    vi.mocked(api.getSeriesSuggestions).mockRejectedValue(
      new Error('シリーズ候補の取得に失敗しました')
    );

    render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    expect(screen.getByTestId('creators').textContent).toBe('作者A');
    expect(screen.getByTestId('publishers').textContent).toBe('出版社A');
    expect(screen.getByTestId('series').textContent).toBe('');
  });

  it('refresh() で people / series の両方を取り直す', async () => {
    render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loaded').textContent).toBe('true');
    });

    vi.mocked(api.getPeopleSuggestions).mockResolvedValue(suggestionsV2);
    vi.mocked(api.getSeriesSuggestions).mockResolvedValue(seriesV2);

    await act(async () => {
      screen.getByText('リフレッシュ').click();
    });

    await waitFor(() => {
      expect(screen.getByTestId('creators').textContent).toBe('作者A,作者B');
      expect(screen.getByTestId('series').textContent).toBe('シリーズA,シリーズB');
    });

    expect(api.getPeopleSuggestions).toHaveBeenCalledTimes(2);
    expect(api.getSeriesSuggestions).toHaveBeenCalledTimes(2);
  });

  it('Provider の外で呼ばれても throw せず既定値を返す', () => {
    render(<TestConsumer />);

    expect(screen.getByTestId('loaded').textContent).toBe('false');
    expect(screen.getByTestId('creators').textContent).toBe('');
    expect(screen.getByTestId('publishers').textContent).toBe('');
    expect(screen.getByTestId('series').textContent).toBe('');
    expect(api.getPeopleSuggestions).not.toHaveBeenCalled();
    expect(api.getSeriesSuggestions).not.toHaveBeenCalled();
  });

  it('series の取得に成功したときだけ seriesLoaded が立つ', async () => {
    render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => expect(screen.getByTestId('series-loaded').textContent).toBe('true'));
  });

  it('series の取得に失敗したら seriesLoaded は false のまま（空配列を正と誤認させない）', async () => {
    vi.mocked(api.getSeriesSuggestions).mockRejectedValue(new Error('失敗'));

    render(
      <EntitySuggestionsProvider>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => expect(screen.getByTestId('loaded').textContent).toBe('true'));
    expect(screen.getByTestId('series-loaded').textContent).toBe('false');
    expect(screen.getByTestId('series').textContent).toBe('');
  });
  // 作品の保存後は Shell が残ったままフォームだけ空に戻る。そこで作られた作者 / サークルを
  // 既存として扱えるよう、refreshKey の変化で取り直す
  it('refreshKey が変わると候補を取り直す', async () => {
    const { rerender } = render(
      <EntitySuggestionsProvider refreshKey={0}>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );
    await waitFor(() => expect(screen.getByTestId('creators').textContent).toBe('作者A'));

    vi.mocked(api.getPeopleSuggestions).mockResolvedValue(suggestionsV2);
    rerender(
      <EntitySuggestionsProvider refreshKey={1}>
        <TestConsumer />
      </EntitySuggestionsProvider>
    );

    await waitFor(() => expect(screen.getByTestId('creators').textContent).toBe('作者A,作者B'));
    expect(screen.getByTestId('publishers').textContent).toBe('出版社A,出版社B');
    expect(api.getPeopleSuggestions).toHaveBeenCalledTimes(2);
  });
});
