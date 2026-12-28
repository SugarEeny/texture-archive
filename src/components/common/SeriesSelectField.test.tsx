import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SeriesSelectField } from './SeriesSelectField';
import {
  EntitySuggestionsTestProvider,
  makeEntitySuggestion
} from '../../test-utils/entitySuggestions';
import { resetEntityPickerViewStoreForTest } from '@/utils/entityPickerViewStore';
import { resetEntityPickerOverviewCacheForTest } from '@/utils/entityPickerOverviewCache';
import { api } from '@/services/api';

vi.mock('@/services/api', () => ({
  api: { getSeriesOverview: vi.fn(), createSeries: vi.fn() }
}));

vi.mock('@/contexts/useMasterData', () => ({
  useMasterData: () => ({ maturityRatings: [] })
}));

const mockApi = vi.mocked(api);

const CONTENT_TYPES = [
  { id: 'manga', name: '漫画' },
  { id: 'video', name: '動画' }
];

// 漫画3件 / 動画0件。作品形式を切り替えると順位が入れ替わる組み合わせにしてある
const MANGA_SERIES = makeEntitySuggestion(1, 'まんがシリーズ', {
  countsByContentType: { manga: 3 },
  imageUrl: '/api/media/11/thumbnail'
});
const VIDEO_SERIES = makeEntitySuggestion(2, 'どうがシリーズ', {
  countsByContentType: { video: 9 }
});
const ASCII_SERIES = makeEntitySuggestion(3, 'ABC Series', {
  countsByContentType: { manga: 1 }
});

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetEntityPickerViewStoreForTest();
  resetEntityPickerOverviewCacheForTest();
  mockApi.getSeriesOverview.mockResolvedValue([]);
});

interface RenderOptions {
  value?: string;
  contentTypeId?: string;
  modifiedFields?: Set<string>;
  series?: (typeof MANGA_SERIES)[];
  seriesLoaded?: boolean;
}

async function renderField(options: RenderOptions = {}) {
  const onChange = vi.fn();
  const onResetField = vi.fn();
  render(
    <EntitySuggestionsTestProvider
      series={options.series ?? [MANGA_SERIES, VIDEO_SERIES, ASCII_SERIES]}
      seriesLoaded={options.seriesLoaded ?? true}
      contentTypes={CONTENT_TYPES}
    >
      <SeriesSelectField
        id='seriesName'
        value={options.value ?? ''}
        onChange={onChange}
        contentTypeId={options.contentTypeId ?? 'manga'}
        contentTypes={CONTENT_TYPES}
        modifiedFields={options.modifiedFields}
        onResetField={onResetField}
      />
    </EntitySuggestionsTestProvider>
  );
  await act(async () => {});
  return { onChange, onResetField, user: userEvent.setup() };
}

function suggestionNames(): string[] {
  return screen.getAllByRole('option').map((el) => el.textContent ?? '');
}

describe('SeriesSelectField', () => {
  it('候補は選択中の作品形式での実績順に並ぶ', async () => {
    const { user } = await renderField({ contentTypeId: 'manga' });

    await user.click(screen.getByRole('textbox'));

    expect(suggestionNames()[0]).toContain('まんがシリーズ');
  });

  it('作品形式を変えると並びが変わる', async () => {
    const { user } = await renderField({ contentTypeId: 'video' });

    await user.click(screen.getByRole('textbox'));

    expect(suggestionNames()[0]).toContain('どうがシリーズ');
  });

  it('候補を選ぶと名前だけを onChange へ渡す（id は運ばない）', async () => {
    const { onChange, user } = await renderField();

    await user.click(screen.getByRole('textbox'));
    await user.click(screen.getByText('まんがシリーズ'));

    expect(onChange).toHaveBeenCalledWith('まんがシリーズ');
  });

  it('手入力も同じ onChange を通る', async () => {
    const { onChange, user } = await renderField();

    await user.type(screen.getByRole('textbox'), 'あ');

    expect(onChange).toHaveBeenCalledWith('あ');
  });

  it('候補に無い名前なら (新規作成) を出す', async () => {
    await renderField({ value: 'まだ無いシリーズ' });

    expect(screen.getByText('(新規作成)')).not.toHaveClass('invisible');
  });

  it('候補にある名前なら (新規作成) を出さない（判定は候補一覧が唯一のソース）', async () => {
    await renderField({ value: 'まんがシリーズ' });

    expect(screen.getByText('(新規作成)')).toHaveClass('invisible');
  });

  it('値が既存シリーズの別名と一致するなら (新規作成) を出さない（保存時は別名側で既存へ解決されるため）', async () => {
    const withAlias = makeEntitySuggestion(4, '別名を持つシリーズ', {
      aliases: ['旧シリーズ名']
    });
    await renderField({ value: '旧シリーズ名', series: [MANGA_SERIES, withAlias] });

    expect(screen.getByText('(新規作成)')).toHaveClass('invisible');
  });

  it('大文字だけ違う名前は「新規」として扱う（保存すると別シリーズが作られるため）', async () => {
    // Series.title は SQLite の UNIQUE（COLLATE NOCASE なし）で、resolveSeries も
    // findUnique({ title }) の完全一致。大小を畳んで「既存」と出すと表示が嘘になる
    await renderField({ value: 'abc series' });

    expect(screen.getByText('(新規作成)')).not.toHaveClass('invisible');
  });

  it('候補がまだ読み込めていない間は (新規作成) を出さない', async () => {
    await renderField({ value: 'まんがシリーズ', series: [], seriesLoaded: false });

    expect(screen.getByText('(新規作成)')).toHaveClass('invisible');
  });

  it('候補の取得に失敗したままでも (新規作成) を出さない（全件が新規に見えるのを防ぐ）', async () => {
    await renderField({ value: 'なんでもよい名前', series: [], seriesLoaded: false });

    expect(screen.getByText('(新規作成)')).toHaveClass('invisible');
  });

  it('「シリーズを一覧から選ぶ」でモーダルが開き、1クリックで確定して閉じる', async () => {
    const { onChange, user } = await renderField();

    await user.click(screen.getByRole('button', { name: 'シリーズを一覧から選ぶ' }));
    const list = await screen.findByTestId('entity-picker-list');
    await user.click(within(list).getByText('まんがシリーズ'));

    expect(onChange).toHaveBeenCalledWith('まんがシリーズ');
    expect(screen.queryByTestId('entity-picker-list')).not.toBeInTheDocument();
  });

  it('モーダルで候補0件なら「新規シリーズとして使う」を出し、DB へは作らない', async () => {
    const { onChange, user } = await renderField();

    await user.click(screen.getByRole('button', { name: 'シリーズを一覧から選ぶ' }));
    await user.type(await screen.findByPlaceholderText('名前で検索...'), 'まだ無いシリーズ');
    await user.click(
      screen.getByRole('button', { name: '「まだ無いシリーズ」を新規シリーズとして使う' })
    );

    expect(onChange).toHaveBeenCalledWith('まだ無いシリーズ');
    expect(mockApi.createSeries).not.toHaveBeenCalled();
  });

  it('変更マークを出し、押すと seriesName のリセットを呼ぶ', async () => {
    const { onResetField, user } = await renderField({
      modifiedFields: new Set(['seriesName']),
      value: 'なにか'
    });

    await user.click(screen.getByRole('button', { name: 'シリーズを元に戻す' }));

    expect(onResetField).toHaveBeenCalledWith('seriesName');
  });
});
