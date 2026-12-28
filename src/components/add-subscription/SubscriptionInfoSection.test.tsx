import { render, screen, act, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ReactNode } from 'react';
import { EntitySuggestionsContext } from '../../contexts/EntitySuggestionsContext';
import type { EntitySuggestionItem } from '../../services/api';
import { resetEntityPickerViewStoreForTest } from '../../utils/entityPickerViewStore';

vi.mock('../../services/api', () => ({
  api: {
    getSubscriptionPlans: vi.fn().mockResolvedValue([
      { id: 1, name: 'プレミアム', tier: 1, authorId: null },
      { id: 2, name: 'スタンダード', tier: 2, authorId: null }
    ]),
    createSubscriptionPlan: vi
      .fn()
      .mockResolvedValue({ id: 3, name: '新プラン', tier: 1, authorId: null }),
    // 候補モーダルがサムネ用に取りに行く
    getCreatorOverview: vi.fn().mockResolvedValue([]),
    getSeriesOverview: vi.fn().mockResolvedValue([])
  }
}));

import { api } from '../../services/api';
import { SubscriptionInfoSection } from './SubscriptionInfoSection';

const defaultProps = {
  authorName: '',
  setAuthorName: vi.fn(),
  onSelectAuthor: vi.fn(),
  contentTypeId: '',
  contentTypes: [],
  planName: '',
  setPlanName: vi.fn(),
  setPlanId: vi.fn(),
  seriesName: '',
  setSeriesName: vi.fn(),
  onChange: vi.fn()
};

describe('SubscriptionInfoSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('作者名 input が表示される', async () => {
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} />);
    });
    expect(screen.getByPlaceholderText(/作者名/)).toBeInTheDocument();
  });

  it('作者名入力で setAuthorName が呼ばれる', async () => {
    const user = userEvent.setup();
    const setAuthorName = vi.fn();
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} setAuthorName={setAuthorName} />);
    });
    await user.type(screen.getByPlaceholderText(/作者名/), 'テスト作者');
    expect(setAuthorName).toHaveBeenCalled();
  });

  it('authorError が表示される', async () => {
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} authorError='作者名は必須です' />);
    });
    expect(screen.getByText('作者名は必須です')).toBeInTheDocument();
  });

  it('authorError がない場合エラーが表示されない', async () => {
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} />);
    });
    expect(screen.queryByText('作者名は必須です')).not.toBeInTheDocument();
  });

  it('契約日の入力で onChange が呼ばれる', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} onChange={onChange} />);
    });
    const dateInput = screen.getByLabelText('契約日');
    await user.type(dateInput, '2024-01-01');
    expect(onChange).toHaveBeenCalled();
  });

  // 契約日は価格記録の acquiredAt。API は日付だけ（時刻不明）かオフセット付きの ISO だけを受ける
  it('契約日の時刻が空なら日付だけを送る（時刻不明）', async () => {
    const onChange = vi.fn();
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} onChange={onChange} />);
    });
    fireEvent.change(screen.getByLabelText('契約日'), { target: { value: '2024-12-01' } });
    const last = onChange.mock.calls.at(-1)?.[0] as { acquiredAt?: string }[];
    expect(last[0].acquiredAt).toBe('2024-12-01');
  });

  it('契約日に時刻を入れると UTC の ISO で送る', async () => {
    const onChange = vi.fn();
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} onChange={onChange} />);
    });
    fireEvent.change(screen.getByLabelText('契約日'), { target: { value: '2024-12-01' } });
    fireEvent.change(screen.getByLabelText('契約日の時刻'), { target: { value: '23:30' } });
    const last = onChange.mock.calls.at(-1)?.[0] as { acquiredAt?: string }[];
    expect(last[0].acquiredAt).toMatch(/Z$/);
    expect(new Date(last[0].acquiredAt!).getTime()).toBe(new Date(2024, 11, 1, 23, 30).getTime());
  });

  it('契約日は時刻の細かさを選べる', async () => {
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} />);
    });
    expect(screen.getByRole('combobox', { name: '時刻の細かさ' })).toHaveTextContent('分');
  });

  it('authorName が候補に存在しない場合、(新規作成) が表示される', async () => {
    await renderWithSuggestions(
      <SubscriptionInfoSection {...defaultProps} authorName='新規作者' />,
      { creators: [makeCreator(1, '作者A', {})] }
    );
    const spans = screen.getAllByText('(新規作成)');
    expect(spans.some((s) => !s.classList.contains('invisible'))).toBe(true);
  });

  it('authorName が候補に存在する場合、(新規作成) が表示されない', async () => {
    await renderWithSuggestions(<SubscriptionInfoSection {...defaultProps} authorName='作者A' />, {
      creators: [makeCreator(1, '作者A', {})]
    });
    const spans = screen.getAllByText('(新規作成)');
    spans.forEach((s) => expect(s).toHaveClass('invisible'));
  });

  it('authorName の大文字だけ違う場合は「新規」として扱う（別クリエイターが作られるため）', async () => {
    await renderWithSuggestions(
      <SubscriptionInfoSection {...defaultProps} authorName='STUDIO A' />,
      { creators: [makeCreator(1, 'Studio A', {})] }
    );
    const spans = screen.getAllByText('(新規作成)');
    expect(spans.some((s) => !s.classList.contains('invisible'))).toBe(true);
  });

  // 読み込み前に候補だけを見ると「全件が新規」に化けるので、読み込むまでは出さない（SeriesSelectField と同じ）
  it('候補の読み込み前は (新規作成) を出さない', async () => {
    await renderWithSuggestions(
      <SubscriptionInfoSection {...defaultProps} authorName='未登録の人' />,
      { creators: [], isLoaded: false }
    );
    const spans = screen.getAllByText('(新規作成)');
    spans.forEach((s) => expect(s).toHaveClass('invisible'));
  });

  it('候補（別名込み）が読み込めていれば、別名に一致する authorName でも (新規作成) を出さない', async () => {
    // 本名には無い名前でも、候補データ側の別名で既存へ解決される
    // （保存時の resolveCreator も同じ順で解決するため嘘にならない）
    await renderWithSuggestions(
      <SubscriptionInfoSection {...defaultProps} authorName='旧あかりペンネーム' />,
      { creators: [makeCreator(1, 'あかり', {}, ['旧あかりペンネーム'])] }
    );

    const spans = screen.getAllByText('(新規作成)');
    spans.forEach((s) => expect(s).toHaveClass('invisible'));
  });

  it('planName が allPlans に存在しない場合、(新規作成) が表示され tier input が enabled', async () => {
    await act(async () => {
      render(
        <SubscriptionInfoSection
          {...defaultProps}
          planName='新しいプラン'
          planTier={1}
          setPlanTier={vi.fn()}
        />
      );
    });
    // tier input が有効
    const tierInput = screen.getByPlaceholderText('tier');
    expect(tierInput).not.toBeDisabled();
  });

  it('プラン名が大文字だけ違うときは「新規」として扱い tier も編集できる', async () => {
    // allPlans には 'プレミアム' と 'スタンダード' があるので、ASCII 名で検証する
    vi.mocked(api.getSubscriptionPlans).mockResolvedValueOnce([
      { id: 9, name: 'Premium', tier: 1, authorId: 1, archivedAt: null }
    ]);
    await act(async () => {
      render(
        <SubscriptionInfoSection
          {...defaultProps}
          planName='premium'
          planTier={''}
          setPlanTier={vi.fn()}
        />
      );
    });

    const spans = screen.getAllByText('(新規作成)');
    expect(spans.some((el) => !el.classList.contains('invisible'))).toBe(true);
    expect(screen.getByPlaceholderText('tier')).not.toBeDisabled();
  });

  it('前後の空白は落として一致させる（保存側が trim してから作るため）', async () => {
    await act(async () => {
      render(
        <SubscriptionInfoSection
          {...defaultProps}
          planName='  スタンダード  '
          planTier={''}
          setPlanTier={vi.fn()}
        />
      );
    });

    const spans = screen.getAllByText('(新規作成)');
    spans.forEach((el) => expect(el).toHaveClass('invisible'));
    expect(screen.getByPlaceholderText('tier')).toBeDisabled();
  });

  it('廃止済みプラン名でも「(新規作成)」を出さず、廃止済みだと分かる注記を添える', async () => {
    vi.mocked(api.getSubscriptionPlans).mockResolvedValueOnce([
      { id: 9, name: '旧プラン', tier: 1, authorId: 1, archivedAt: '2026-01-01T00:00:00.000Z' }
    ]);
    const setPlanId = vi.fn();
    await act(async () => {
      render(
        <SubscriptionInfoSection {...defaultProps} planName='旧プラン' setPlanId={setPlanId} />
      );
    });

    const spans = screen.getAllByText('(新規作成)');
    spans.forEach((el) => expect(el).toHaveClass('invisible'));
    expect(screen.getByText('（廃止済み）')).toBeInTheDocument();
    // 廃止済みでも id は確定する（過去の加入を後から記録できる必要がある）
    expect(setPlanId).toHaveBeenCalledWith(9);
  });

  it('有効なプランを選んだときは廃止済みの注記を出さない', async () => {
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} planName='スタンダード' />);
    });

    expect(screen.queryByText('（廃止済み）')).not.toBeInTheDocument();
  });

  it('プラン一覧を読み込めていない間は (新規作成) を出さない', async () => {
    // 解決しない Promise ＝ 取得中のまま
    vi.mocked(api.getSubscriptionPlans).mockReturnValueOnce(new Promise(() => {}));
    render(<SubscriptionInfoSection {...defaultProps} planName='スタンダード' />);

    const spans = screen.getAllByText('(新規作成)');
    spans.forEach((el) => expect(el).toHaveClass('invisible'));
  });

  it('planName が allPlans に存在する場合、tier input が disabled', async () => {
    await act(async () => {
      render(
        <SubscriptionInfoSection
          {...defaultProps}
          planName='スタンダード'
          planTier={''}
          setPlanTier={vi.fn()}
        />
      );
    });
    const tierInput = screen.getByPlaceholderText('tier');
    expect(tierInput).toBeDisabled();
  });
});

describe('SubscriptionInfoSection - 作者欄の変更マーク', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('modifiedFields に authorName が含まれるとき warning の枠とリセットボタンが表示される', async () => {
    const user = userEvent.setup();
    const onResetField = vi.fn();
    await act(async () => {
      render(
        <SubscriptionInfoSection
          {...defaultProps}
          modifiedFields={new Set(['authorName'])}
          onResetField={onResetField}
        />
      );
    });
    const authorInput = screen.getByPlaceholderText(/作者名/);
    expect(authorInput.className).toMatch(/border-warning/);

    // aria-label で特定できること自体が回帰対象（無名だと支援技術から区別できない）
    const resetBtn = screen.getByRole('button', { name: '作者名を元に戻す' });
    await user.click(resetBtn);
    expect(onResetField).toHaveBeenCalledWith('authorName');
  });

  it('modifiedFields に authorName がないとき warning の枠もリセットボタンも無い', async () => {
    await act(async () => {
      render(
        <SubscriptionInfoSection
          {...defaultProps}
          modifiedFields={new Set<string>()}
          onResetField={vi.fn()}
        />
      );
    });
    const authorInput = screen.getByPlaceholderText(/作者名/);
    expect(authorInput.className).not.toMatch(/border-warning/);
    const label = screen.getByText(/作者名/, { selector: 'label' });
    expect(label.parentElement?.querySelector('button')).toBeNull();
  });
});

function makeCreator(
  id: number,
  name: string,
  counts: Record<string, number>,
  aliases: string[] = []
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
    aliases
  };
}

const CREATORS: EntitySuggestionItem[] = [
  makeCreator(1, 'あかり', { manga: 4, video: 0 }),
  makeCreator(2, 'あおい', { manga: 1, video: 9 }),
  makeCreator(3, 'あさひ', {})
];

const CONTENT_TYPES = [
  { id: 'manga', name: '漫画' },
  { id: 'video', name: '動画' }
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

async function renderWithSuggestions(
  node: ReactNode,
  overrides: { creators?: EntitySuggestionItem[]; isLoaded?: boolean } = {}
) {
  await act(async () => {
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
  });
}

describe('SubscriptionInfoSection - 作者候補', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('作品形式別の実績順に並び、件数バッジと区切り見出しが出る', async () => {
    const user = userEvent.setup();
    await renderWithSuggestions(
      <SubscriptionInfoSection
        {...defaultProps}
        contentTypeId='manga'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.click(screen.getByPlaceholderText(/作者名/));

    const texts = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(texts[0]).toContain('あかり');
    expect(texts[1]).toContain('あおい');
    expect(screen.getByText('4件')).toBeInTheDocument();
    expect(screen.getByText('漫画での実績なし')).toBeInTheDocument();
  });

  it('候補を選ぶと onSelectAuthor に名前と id が渡る', async () => {
    const user = userEvent.setup();
    const onSelectAuthor = vi.fn();
    await renderWithSuggestions(
      <SubscriptionInfoSection
        {...defaultProps}
        onSelectAuthor={onSelectAuthor}
        contentTypeId='manga'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.click(screen.getByPlaceholderText(/作者名/));
    await user.click(screen.getAllByRole('option')[0]);

    expect(onSelectAuthor).toHaveBeenCalledWith(expect.objectContaining({ id: 1, name: 'あかり' }));
  });

  it('作者名を手入力すると setAuthorName が呼ばれる（id を捨てる契機）', async () => {
    const user = userEvent.setup();
    const setAuthorName = vi.fn();
    await renderWithSuggestions(
      <SubscriptionInfoSection
        {...defaultProps}
        setAuthorName={setAuthorName}
        contentTypeId='manga'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.type(screen.getByPlaceholderText(/作者名/), 'あ');

    expect(setAuthorName).toHaveBeenCalledWith('あ');
  });
});

describe('SubscriptionInfoSection - 選択時に id を確定させる', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('候補を選ぶと onSelectAuthor に id 付きの人物が渡る', async () => {
    const user = userEvent.setup();
    const onSelectAuthor = vi.fn();
    const setAuthorName = vi.fn();
    await renderWithSuggestions(
      <SubscriptionInfoSection
        {...defaultProps}
        setAuthorName={setAuthorName}
        onSelectAuthor={onSelectAuthor}
        contentTypeId='manga'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.click(screen.getByPlaceholderText(/作者名/));
    await user.click(screen.getAllByRole('option')[0]);

    expect(onSelectAuthor).toHaveBeenCalledWith(expect.objectContaining({ id: 1, name: 'あかり' }));
    // 名前だけの経路は使わない（id が落ちるため）
    expect(setAuthorName).not.toHaveBeenCalled();
  });
});

describe('SubscriptionInfoSection - 候補モーダル', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // モジュールレベルキャッシュを持つストアを使うため（.claude/rules/testing.md）
    resetEntityPickerViewStoreForTest();
  });

  async function renderSection(over: Partial<typeof defaultProps> = {}) {
    await renderWithSuggestions(
      <SubscriptionInfoSection
        {...defaultProps}
        contentTypeId='manga'
        contentTypes={CONTENT_TYPES}
        {...over}
      />
    );
    return userEvent.setup();
  }

  it('入力欄の隣に「一覧から選ぶ」ボタンがある', async () => {
    await renderSection();
    expect(screen.getByRole('button', { name: '一覧から選ぶ' })).toBeInTheDocument();
  });

  it('ボタンを押すと作者のモーダルが開く', async () => {
    const user = await renderSection();

    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));

    expect(await screen.findByText('作者を選択')).toBeInTheDocument();
  });

  it('役割の概念が無い欄なので役割セレクトは出ない', async () => {
    const user = await renderSection();

    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    await screen.findByTestId('entity-picker-list');

    expect(screen.queryByLabelText('役割')).not.toBeInTheDocument();
  });

  // 単一値の欄なので複数選択させない（selectionMode='single'）。確定ボタンを挟まずクリック1回
  it('候補を1人クリックした時点で id 付きで確定し、モーダルが閉じる', async () => {
    const onSelectAuthor = vi.fn();
    const setAuthorName = vi.fn();
    const user = await renderSection({ onSelectAuthor, setAuthorName });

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

describe('SubscriptionInfoSection - 作者のプラン取得', () => {
  const PLANS_OF_1 = [{ id: 10, name: '作者1のプラン', tier: 1, authorId: 1, archivedAt: null }];
  const PLANS_OF_2 = [{ id: 20, name: '作者2のプラン', tier: 1, authorId: 2, archivedAt: null }];
  const PLAN_INPUT = 'プラン名を入力または選択';

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getSubscriptionPlans).mockResolvedValue([]);
  });

  it('authorId があるときは id でプランを引く（同名別人を取り違えないため名前では引かない）', async () => {
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} authorName='同名' authorId={1} />);
    });

    expect(api.getSubscriptionPlans).toHaveBeenCalledWith({ authorId: 1, includeArchived: true });
    expect(api.getSubscriptionPlans).not.toHaveBeenCalledWith(
      expect.objectContaining({ authorName: '同名' })
    );
  });

  it('authorId が無ければ従来どおり名前で引く（後方互換）', async () => {
    await act(async () => {
      render(<SubscriptionInfoSection {...defaultProps} authorName='作者A' />);
    });

    expect(api.getSubscriptionPlans).toHaveBeenCalledWith({
      authorName: '作者A',
      includeArchived: true
    });
  });

  // 依存配列から authorId が抜けると、作者を選び直してもプランが古いままになる
  it('名前が同じでも authorId が変わるとプラン候補が入れ替わる', async () => {
    const user = userEvent.setup();
    vi.mocked(api.getSubscriptionPlans).mockResolvedValue(PLANS_OF_1);
    const view = render(
      <SubscriptionInfoSection {...defaultProps} authorName='同名' authorId={1} />
    );
    await act(async () => {});

    await user.click(screen.getByPlaceholderText(PLAN_INPUT));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['作者1のプラン']);

    vi.mocked(api.getSubscriptionPlans).mockResolvedValue(PLANS_OF_2);
    await act(async () => {
      view.rerender(<SubscriptionInfoSection {...defaultProps} authorName='同名' authorId={2} />);
    });

    expect(api.getSubscriptionPlans).toHaveBeenLastCalledWith({
      authorId: 2,
      includeArchived: true
    });
    // 作者を切り替えると一覧はいったん空になる（前の作者のプランを一瞬でも見せないため）。
    // 候補ゼロで閉じるので、取り直した後に開き直す。入力欄はフォーカス済みなので
    // クリックでは onFocus が再発火せず、focus イベントを直接投げる
    fireEvent.focus(screen.getByPlaceholderText(PLAN_INPUT));
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['作者2のプラン']);
  });
});

describe('SubscriptionInfoSection - シリーズ候補', () => {
  it('選択中の作品形式での実績順に並ぶ', async () => {
    const user = userEvent.setup();
    await renderWithSuggestions(
      <SubscriptionInfoSection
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
    await renderWithSuggestions(
      <SubscriptionInfoSection
        {...defaultProps}
        contentTypeId='video'
        contentTypes={CONTENT_TYPES}
      />
    );

    await user.click(screen.getByPlaceholderText(/シリーズ名/));

    expect(screen.getAllByRole('option')[0].textContent).toContain('ゐろは異聞');
  });
});
