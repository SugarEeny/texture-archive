import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import { EntitySuggestionsContext } from '../../contexts/EntitySuggestionsContext';
import type { EntitySuggestionItem } from '../../services/api';
import { resetEntityPickerViewStoreForTest } from '../../utils/entityPickerViewStore';
import { SocialMediaInfoSection } from './SocialMediaInfoSection';

// 候補モーダルはサムネ用の overview を取りに行くので、その1本だけ差し替える
vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getCreatorOverview: vi.fn().mockResolvedValue([]),
      getSeriesOverview: vi.fn().mockResolvedValue([])
    }
  };
});

const defaultProps = {
  authorName: '',
  setAuthorName: vi.fn(),
  onSelectAuthor: vi.fn(),
  contentTypeId: '',
  contentTypes: [],
  seriesName: '',
  setSeriesName: vi.fn(),
  volNumber: '',
  setVolNumber: vi.fn()
};

describe('SocialMediaInfoSection', () => {
  it('作者名ラベルが表示される', () => {
    render(<SocialMediaInfoSection {...defaultProps} />);
    expect(screen.getByText('作者名')).toBeInTheDocument();
  });

  it('シリーズラベルが表示される', () => {
    render(<SocialMediaInfoSection {...defaultProps} />);
    expect(screen.getByText('シリーズ')).toBeInTheDocument();
  });

  it('authorError が表示される', () => {
    render(<SocialMediaInfoSection {...defaultProps} authorError='作者名は必須です' />);
    expect(screen.getByText('作者名は必須です')).toBeInTheDocument();
  });

  it('authorError がない場合はエラーが表示されない', () => {
    render(<SocialMediaInfoSection {...defaultProps} />);
    expect(screen.queryByText('作者名は必須です')).not.toBeInTheDocument();
  });

  it('authorName 変更で setAuthorName が呼ばれる', async () => {
    const setAuthorName = vi.fn();
    render(<SocialMediaInfoSection {...defaultProps} setAuthorName={setAuthorName} />);
    const input = screen.getByPlaceholderText(/作者名/);
    await userEvent.type(input, 'テスト');
    expect(setAuthorName).toHaveBeenCalled();
  });

  it('seriesName 変更で setSeriesName が呼ばれる', async () => {
    const setSeriesName = vi.fn();
    render(<SocialMediaInfoSection {...defaultProps} setSeriesName={setSeriesName} />);
    const input = screen.getByPlaceholderText(/シリーズ/);
    await userEvent.type(input, 'テスト');
    expect(setSeriesName).toHaveBeenCalled();
  });
});

function makeCreator(
  id: number,
  name: string,
  counts: Record<string, number>
): EntitySuggestionItem {
  const totalCount = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return {
    id,
    name,
    distinguishingText: null,
    iconPath: null,
    imageUrl: null,
    totalCount,
    countsByContentType: counts,
    aliases: []
  };
}

const CREATORS: EntitySuggestionItem[] = [
  makeCreator(1, 'あかり', { illust: 4, manga: 0 }),
  makeCreator(2, 'あおい', { illust: 1, manga: 9 }),
  makeCreator(3, 'あさひ', {})
];

const CONTENT_TYPES = [
  { id: 'illust', name: 'イラスト' },
  { id: 'manga', name: '漫画' }
];

// シリーズ候補。選択中の作品形式で順位が入れ替わる組み合わせにしてある
const SERIES: EntitySuggestionItem[] = [
  {
    id: 101,
    name: 'いろは物語',
    distinguishingText: null,
    iconPath: null,
    imageUrl: null,
    totalCount: 4,
    countsByContentType: { illust: 4 },
    aliases: []
  },
  {
    id: 102,
    name: 'ゐろは異聞',
    distinguishingText: null,
    iconPath: null,
    imageUrl: null,
    totalCount: 9,
    countsByContentType: { video: 9 },
    aliases: []
  }
];

function renderWithSuggestions(
  node: ReactNode,
  overrides: { creators?: EntitySuggestionItem[]; isLoaded?: boolean } = {}
) {
  render(
    <EntitySuggestionsContext.Provider
      value={{
        creators: overrides.creators ?? CREATORS,
        publishers: [],
        series: SERIES,
        isLoaded: overrides.isLoaded ?? true,
        seriesLoaded: true,
        refresh: vi.fn()
      }}
    >
      {node}
    </EntitySuggestionsContext.Provider>
  );
}

describe('SocialMediaInfoSection - 新規作成インジケーター', () => {
  const studioA = { ...CREATORS[0], id: 99, name: 'Studio A', aliases: ['スタジオA'] };
  const visibleBadge = () =>
    screen.getAllByText('(新規作成)').some((s) => !s.classList.contains('invisible'));

  it('authorName の大文字だけ違う場合は「新規」として扱う（別クリエイターが作られるため）', () => {
    renderWithSuggestions(<SocialMediaInfoSection {...defaultProps} authorName='STUDIO A' />, {
      creators: [studioA]
    });
    expect(visibleBadge()).toBe(true);
  });

  it('同じ表記なら既存として扱う', () => {
    renderWithSuggestions(<SocialMediaInfoSection {...defaultProps} authorName='Studio A' />, {
      creators: [studioA]
    });
    expect(visibleBadge()).toBe(false);
  });

  it('別名に一致する表記も既存として扱う', () => {
    renderWithSuggestions(<SocialMediaInfoSection {...defaultProps} authorName='スタジオA' />, {
      creators: [studioA]
    });
    expect(visibleBadge()).toBe(false);
  });

  // 読み込み前に候補だけを見ると「全件が新規」に化けるので、読み込むまでは出さない（SeriesSelectField と同じ）
  it('候補の読み込み前は (新規作成) を出さない', () => {
    renderWithSuggestions(<SocialMediaInfoSection {...defaultProps} authorName='未登録の人' />, {
      creators: [],
      isLoaded: false
    });
    expect(visibleBadge()).toBe(false);
  });
});

describe('SocialMediaInfoSection - 作者候補', () => {
  it('作品形式別の実績順に並び、件数バッジが出る', async () => {
    const user = userEvent.setup();
    renderWithSuggestions(
      <SocialMediaInfoSection
        {...defaultProps}
        contentTypeId='illust'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.click(screen.getByPlaceholderText(/作者名/));

    const texts = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(texts[0]).toContain('あかり');
    expect(texts[1]).toContain('あおい');
    expect(screen.getByText('4件')).toBeInTheDocument();
    expect(screen.getByText('イラストでの実績なし')).toBeInTheDocument();
  });

  it('候補を選ぶと onSelectAuthor に名前と id が渡る', async () => {
    const user = userEvent.setup();
    const onSelectAuthor = vi.fn();
    renderWithSuggestions(
      <SocialMediaInfoSection
        {...defaultProps}
        onSelectAuthor={onSelectAuthor}
        contentTypeId='illust'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.click(screen.getByPlaceholderText(/作者名/));
    await user.click(screen.getAllByRole('option')[0]);

    expect(onSelectAuthor).toHaveBeenCalledWith(expect.objectContaining({ id: 1, name: 'あかり' }));
  });

  it('作品形式が未選択なら総件数順で区切り見出しも汎用になる', async () => {
    const user = userEvent.setup();
    renderWithSuggestions(
      <SocialMediaInfoSection {...defaultProps} contentTypes={CONTENT_TYPES} />
    );

    await user.click(screen.getByPlaceholderText(/作者名/));

    const texts = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(texts[0]).toContain('あおい');
    expect(screen.getByText('実績なし')).toBeInTheDocument();
  });
});

describe('SocialMediaInfoSection - 選択時に id を確定させる', () => {
  it('候補を選ぶと onSelectAuthor に id 付きの人物が渡る', async () => {
    const user = userEvent.setup();
    const onSelectAuthor = vi.fn();
    const setAuthorName = vi.fn();
    renderWithSuggestions(
      <SocialMediaInfoSection
        {...defaultProps}
        setAuthorName={setAuthorName}
        onSelectAuthor={onSelectAuthor}
        contentTypeId='illust'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.click(screen.getByPlaceholderText(/作者名/));
    await user.click(screen.getAllByRole('option')[0]);

    expect(onSelectAuthor).toHaveBeenCalledWith(expect.objectContaining({ id: 1, name: 'あかり' }));
    // 名前だけの経路は使わない（id が落ちるため）
    expect(setAuthorName).not.toHaveBeenCalled();
  });

  it('手入力は setAuthorName を通る（id を捨てる経路）', async () => {
    const user = userEvent.setup();
    const onSelectAuthor = vi.fn();
    const setAuthorName = vi.fn();
    renderWithSuggestions(
      <SocialMediaInfoSection
        {...defaultProps}
        setAuthorName={setAuthorName}
        onSelectAuthor={onSelectAuthor}
        contentTypeId='illust'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.type(screen.getByPlaceholderText(/作者名/), 'あ');

    expect(setAuthorName).toHaveBeenCalledWith('あ');
    expect(onSelectAuthor).not.toHaveBeenCalled();
  });
});

describe('SocialMediaInfoSection - 候補モーダル', () => {
  beforeEach(() => {
    // モジュールレベルキャッシュを持つストアを使うため（.claude/rules/testing.md）
    resetEntityPickerViewStoreForTest();
  });

  function renderSection(over: Partial<typeof defaultProps> = {}) {
    renderWithSuggestions(
      <SocialMediaInfoSection
        {...defaultProps}
        contentTypeId='illust'
        contentTypes={CONTENT_TYPES}
        {...over}
      />
    );
    return userEvent.setup();
  }

  it('入力欄の隣に「一覧から選ぶ」ボタンがある', () => {
    renderSection();
    expect(screen.getByRole('button', { name: '一覧から選ぶ' })).toBeInTheDocument();
  });

  it('ボタンを押すと作者のモーダルが開く', async () => {
    const user = renderSection();

    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));

    expect(await screen.findByText('作者を選択')).toBeInTheDocument();
  });

  it('役割の概念が無い欄なので役割セレクトは出ない', async () => {
    const user = renderSection();

    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    await screen.findByTestId('entity-picker-list');

    expect(screen.queryByLabelText('役割')).not.toBeInTheDocument();
  });

  // 単一値の欄なので複数選択させない（selectionMode='single'）。確定ボタンを挟まずクリック1回
  it('候補を1人クリックした時点で id 付きで確定し、モーダルが閉じる', async () => {
    const onSelectAuthor = vi.fn();
    const setAuthorName = vi.fn();
    const user = renderSection({ onSelectAuthor, setAuthorName });

    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    const list = await screen.findByTestId('entity-picker-list');
    // 複数選んでから確定する導線（フッター）は出ない
    expect(screen.queryByRole('button', { name: '追加して閉じる' })).not.toBeInTheDocument();

    await user.click(within(list).getByText('あおい'));

    expect(onSelectAuthor).toHaveBeenCalledTimes(1);
    expect(onSelectAuthor).toHaveBeenCalledWith(expect.objectContaining({ id: 2, name: 'あおい' }));
    // 名前だけの経路は使わない（id が落ちるため）
    expect(setAuthorName).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByTestId('entity-picker-list')).not.toBeInTheDocument();
    });
  });
});

describe('SocialMediaInfoSection - シリーズ候補', () => {
  it('選択中の作品形式での実績順に並ぶ', async () => {
    const user = userEvent.setup();
    renderWithSuggestions(
      <SocialMediaInfoSection
        {...defaultProps}
        contentTypeId='illust'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.click(screen.getByPlaceholderText(/シリーズ名/));

    expect(screen.getAllByRole('option')[0].textContent).toContain('いろは物語');
  });

  it('作品形式を変えると並びが変わる（渡し忘れると総件数順へ静かに劣化する箇所）', async () => {
    const user = userEvent.setup();
    renderWithSuggestions(
      <SocialMediaInfoSection
        {...defaultProps}
        contentTypeId='video'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.click(screen.getByPlaceholderText(/シリーズ名/));

    expect(screen.getAllByRole('option')[0].textContent).toContain('ゐろは異聞');
  });
});
