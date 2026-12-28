import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ComponentProps, ReactNode } from 'react';
import { EntitySuggestionsContext } from '../../contexts/EntitySuggestionsContext';
import type { EntitySuggestionItem } from '../../services/api';
import { resetEntityPickerViewStoreForTest } from '../../utils/entityPickerViewStore';
import { PublisherSeriesSection } from './PublisherSeriesSection';

// 候補モーダルはサムネ用の overview を取りに行くので、その1本だけ差し替える
vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      getPublisherOverview: vi.fn().mockResolvedValue([]),
      getSeriesOverview: vi.fn().mockResolvedValue([])
    }
  };
});

type SectionProps = ComponentProps<typeof PublisherSeriesSection>;

// MasterData の部分集合 mock のため一箇所で cast する。
// publishers / creators は「(新規作成)」バッジの判定に使わなくなった（候補一覧に一本化した。
// 下記 renderWithSuggestions 参照）ので空のままでよい
const masterData = {
  contentTypes: [{ id: 'manga', name: '漫画' }],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  publishers: [],
  creators: []
} as unknown as SectionProps['masterData'];

function makeForm(overrides: Record<string, unknown> = {}): SectionProps['form'] {
  // 持ち主は publisherName（サークル側）か purchaseOwner を直接渡して組む
  const publisherName = (overrides.publisherName as string | undefined) ?? '';
  return {
    contentTypeId: 'manga',
    purchaseOwner: {
      kind: 'publisher',
      publisher: { name: publisherName, id: null },
      author: { name: '', id: null }
    },
    setPurchaseOwnerKind: vi.fn(),
    setPublisherName: vi.fn(),
    selectPublisher: vi.fn(),
    setPurchaseAuthorName: vi.fn(),
    selectPurchaseAuthor: vi.fn(),
    seriesName: '',
    setSeriesName: vi.fn(),
    formErrors: {},
    setFormErrors: vi.fn(),
    ...overrides
  } as unknown as SectionProps['form'];
}

const seriesHints = () =>
  screen.getAllByText('(新規作成)').filter((s) => !s.classList.contains('invisible'));

describe('PublisherSeriesSection - 新規作成インジケーター', () => {
  it('サークル名が候補（本名）に存在しない場合、「新しいパブリッシャーとして作ります」が出る', () => {
    const form = makeForm({ publisherName: '新しい出版社' });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />);
    expect(screen.getByTestId('owner-new-hint')).toHaveTextContent(
      '新しいパブリッシャーとして作ります'
    );
  });

  it('サークル名が候補の本名と一致する場合、注記は出ない', () => {
    const form = makeForm({ publisherName: 'あかつき社' });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />);
    expect(screen.queryByTestId('owner-new-hint')).not.toBeInTheDocument();
  });

  it('サークル名が既存出版社の別名と一致する場合、注記は出ない（保存時は別名側で既存へ解決される）', () => {
    const form = makeForm({ publisherName: '旧あかつき社名' });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />, {
      publishers: [
        ...PUBLISHERS,
        makePublisher(4, 'あかつき社（新体制）', {}, null, ['旧あかつき社名'])
      ]
    });
    expect(screen.queryByTestId('owner-new-hint')).not.toBeInTheDocument();
  });

  it('候補（publishers）がまだ読み込めていない間は注記を出さない', () => {
    const form = makeForm({ publisherName: '新しい出版社' });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />, {
      isLoaded: false
    });
    expect(screen.queryByTestId('owner-new-hint')).not.toBeInTheDocument();
  });

  it('seriesName が候補一覧に無い場合、(新規作成) が表示される', () => {
    const form = makeForm({ seriesName: '新シリーズ' });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />);
    expect(seriesHints()).toHaveLength(1);
  });

  it('サークルとシリーズが両方新規なら、それぞれの注記が出る', () => {
    const form = makeForm({ publisherName: '新しい出版社', seriesName: '新シリーズ' });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />);
    expect(screen.getByTestId('owner-new-hint')).toBeInTheDocument();
    expect(seriesHints()).toHaveLength(1);
  });

  it('大文字だけ違う名前は「新規」として扱う（保存すると別パブリッシャーが作られるため）', () => {
    // Publisher.name は SQLite の UNIQUE（COLLATE NOCASE なし）で、resolvePublisher も
    // findUnique の完全一致。大小を畳んで「既存」と出すと表示が嘘になる
    const formEn = makeForm({ publisherName: 'existingpublisher' });
    renderWithSuggestions(<PublisherSeriesSection form={formEn} masterData={masterData} />, {
      publishers: [makePublisher(9, 'ExistingPublisher', {})]
    });
    expect(screen.getByTestId('owner-new-hint')).toBeInTheDocument();
  });

  it('同じ表記なら既存として扱う', () => {
    const formSame = makeForm({ publisherName: 'あかつき社' });
    renderWithSuggestions(<PublisherSeriesSection form={formSame} masterData={masterData} />);
    expect(screen.queryByTestId('owner-new-hint')).not.toBeInTheDocument();
  });
});

function makePublisher(
  id: number,
  name: string,
  counts: Record<string, number>,
  iconPath: string | null = null,
  aliases: string[] = []
): EntitySuggestionItem {
  const totalCount = Object.values(counts).reduce((sum, n) => sum + n, 0);
  return {
    id,
    name,
    distinguishingText: null,
    iconPath,
    imageUrl: null,
    totalCount,
    countsByContentType: counts,
    aliases
  };
}

const PUBLISHERS: EntitySuggestionItem[] = [
  makePublisher(1, 'あかつき社', { manga: 4, novel: 0 }),
  makePublisher(2, 'あおぞら社', { manga: 1, novel: 9 }),
  makePublisher(3, 'あすなろ社', {})
];

// シリーズ候補。manga での実績順と総件数順が入れ替わる組み合わせにしてある
const SERIES: EntitySuggestionItem[] = [
  makePublisher(11, '既存シリーズ', { manga: 4 }),
  makePublisher(12, '別シリーズ', { manga: 1, novel: 9 })
];

function renderWithSuggestions(
  node: ReactNode,
  overrides: { publishers?: EntitySuggestionItem[]; isLoaded?: boolean } = {}
) {
  render(
    <EntitySuggestionsContext.Provider
      value={{
        creators: [],
        publishers: overrides.publishers ?? PUBLISHERS,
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

describe('PublisherSeriesSection - パブリッシャー候補', () => {
  it('作品形式別の実績順に並び、件数バッジが出る', async () => {
    const user = userEvent.setup();
    renderWithSuggestions(<PublisherSeriesSection form={makeForm()} masterData={masterData} />);

    await user.click(screen.getByPlaceholderText(/パブリッシャー名/));

    const texts = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(texts[0]).toContain('あかつき社');
    expect(texts[1]).toContain('あおぞら社');
    expect(screen.getByText('4件')).toBeInTheDocument();
  });

  it('区切り見出しが作品形式名になる', async () => {
    const user = userEvent.setup();
    renderWithSuggestions(<PublisherSeriesSection form={makeForm()} masterData={masterData} />);

    await user.click(screen.getByPlaceholderText(/パブリッシャー名/));

    expect(screen.getByText('漫画での実績なし')).toBeInTheDocument();
  });

  it('候補を選ぶと selectPublisher に名前と id が渡る', async () => {
    const user = userEvent.setup();
    const selectPublisher = vi.fn();
    const form = makeForm({ selectPublisher });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />);

    await user.click(screen.getByPlaceholderText(/パブリッシャー名/));
    await user.click(screen.getAllByRole('option')[0]);

    expect(selectPublisher).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, name: 'あかつき社' })
    );
  });

  it('候補を選ぶと出版社のエラーが消える', async () => {
    const user = userEvent.setup();
    const setFormErrors = vi.fn();
    const form = makeForm({ formErrors: { publisher: '必須です' }, setFormErrors });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />);

    await user.click(screen.getByPlaceholderText(/パブリッシャー名/));
    await user.click(screen.getAllByRole('option')[0]);

    expect(setFormErrors).toHaveBeenCalled();
  });

  it('シリーズ欄も作品形式別の実績順で候補を出す（件数バッジ付き）', async () => {
    const user = userEvent.setup();
    renderWithSuggestions(<PublisherSeriesSection form={makeForm()} masterData={masterData} />);

    await user.click(screen.getByPlaceholderText(/シリーズ名/));

    // manga の実績は 既存シリーズ4 > 別シリーズ1。総件数順（10 > 4）とは逆になる
    const texts = screen.getAllByRole('option').map((o) => o.textContent ?? '');
    expect(texts[0]).toContain('既存シリーズ');
    expect(texts[0]).toContain('4件');
    expect(texts[1]).toContain('別シリーズ');
  });

  it('シリーズ欄からも一覧モーダルを開ける（パブリッシャー側のボタンと取り違えない）', async () => {
    const user = userEvent.setup();
    renderWithSuggestions(<PublisherSeriesSection form={makeForm()} masterData={masterData} />);

    await user.click(screen.getByRole('button', { name: 'シリーズを一覧から選ぶ' }));

    expect(await screen.findByText('シリーズを選択')).toBeInTheDocument();
  });
});

describe('PublisherSeriesSection - 選択時に id を確定させる', () => {
  it('候補を選ぶと selectPublisher に id 付きの人物が渡る', async () => {
    const user = userEvent.setup();
    const selectPublisher = vi.fn();
    const setPublisherName = vi.fn();
    const form = makeForm({ selectPublisher, setPublisherName });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />);

    await user.click(screen.getByPlaceholderText(/パブリッシャー名/));
    await user.click(screen.getAllByRole('option')[0]);

    expect(selectPublisher).toHaveBeenCalledWith(
      expect.objectContaining({ id: 1, name: 'あかつき社' })
    );
    // 名前だけの経路は使わない（id が落ちるため）
    expect(setPublisherName).not.toHaveBeenCalled();
  });

  it('手入力は setPublisherName を通る（id を捨てる経路）', async () => {
    const user = userEvent.setup();
    const selectPublisher = vi.fn();
    const setPublisherName = vi.fn();
    const form = makeForm({ selectPublisher, setPublisherName });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />);

    await user.type(screen.getByPlaceholderText(/パブリッシャー名/), 'あ');

    expect(setPublisherName).toHaveBeenCalledWith('あ');
    expect(selectPublisher).not.toHaveBeenCalled();
  });
});

describe('PublisherSeriesSection - 候補モーダル', () => {
  beforeEach(() => {
    // モジュールレベルキャッシュを持つストアを使うため（.claude/rules/testing.md）
    resetEntityPickerViewStoreForTest();
  });

  it('入力欄の隣に「一覧から選ぶ」ボタンがある', () => {
    renderWithSuggestions(<PublisherSeriesSection form={makeForm()} masterData={masterData} />);
    expect(screen.getByRole('button', { name: '一覧から選ぶ' })).toBeInTheDocument();
  });

  it('ボタンを押すとパブリッシャーのモーダルが開く', async () => {
    const user = userEvent.setup();
    renderWithSuggestions(<PublisherSeriesSection form={makeForm()} masterData={masterData} />);

    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));

    expect(await screen.findByText('パブリッシャーを選択')).toBeInTheDocument();
  });

  it('役割の概念が無い欄なので役割セレクトは出ない', async () => {
    const user = userEvent.setup();
    renderWithSuggestions(<PublisherSeriesSection form={makeForm()} masterData={masterData} />);

    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    await screen.findByTestId('entity-picker-list');

    expect(screen.queryByLabelText('役割')).not.toBeInTheDocument();
  });

  // 単一値の欄なので複数選択させない（selectionMode='single'）。確定ボタンを挟まずクリック1回
  it('候補を1人クリックした時点で id 付きで確定し、モーダルが閉じる', async () => {
    const user = userEvent.setup();
    const selectPublisher = vi.fn();
    const setPublisherName = vi.fn();
    const form = makeForm({ selectPublisher, setPublisherName });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />);

    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    const list = await screen.findByTestId('entity-picker-list');
    // 複数選んでから確定する導線（フッター）は出ない
    expect(screen.queryByRole('button', { name: '追加して閉じる' })).not.toBeInTheDocument();

    await user.click(within(list).getByText('あおぞら社'));

    expect(selectPublisher).toHaveBeenCalledTimes(1);
    expect(selectPublisher).toHaveBeenCalledWith(
      expect.objectContaining({ id: 2, name: 'あおぞら社' })
    );
    // 名前だけの経路は使わない（id が落ちるため）
    expect(setPublisherName).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByTestId('entity-picker-list')).not.toBeInTheDocument();
    });
  });
});

describe('PublisherSeriesSection - 持ち主の変更あり', () => {
  it("modifiedFields に 'purchaseOwner' があると元に戻すボタンが出て、押すと同じキーで通知する", async () => {
    const user = userEvent.setup();
    const onResetField = vi.fn();
    renderWithSuggestions(
      <PublisherSeriesSection
        form={makeForm()}
        masterData={masterData}
        modifiedFields={new Set(['purchaseOwner'])}
        onResetField={onResetField}
      />
    );
    await user.click(screen.getByRole('button', { name: /元に戻す/ }));
    expect(onResetField).toHaveBeenCalledWith('purchaseOwner');
  });

  it('変更ありなら ownerInitial から「元: …」が出る', () => {
    renderWithSuggestions(
      <PublisherSeriesSection
        form={makeForm()}
        masterData={masterData}
        modifiedFields={new Set(['purchaseOwner'])}
        ownerInitial={{ kind: 'publisher', name: 'ねこみみ工房', id: 3 }}
      />
    );
    expect(screen.getByText('元: パブリッシャー「ねこみみ工房」')).toBeInTheDocument();
  });

  it('種類を切り替えると setPurchaseOwnerKind が呼ばれ、必須エラーが消える', async () => {
    const user = userEvent.setup();
    const setPurchaseOwnerKind = vi.fn();
    const setFormErrors = vi.fn();
    const form = makeForm({
      setPurchaseOwnerKind,
      setFormErrors,
      formErrors: { publisher: 'パブリッシャーか作者のどちらかを入れてください' }
    });
    renderWithSuggestions(<PublisherSeriesSection form={form} masterData={masterData} />);
    await user.click(screen.getByRole('radio', { name: '作者' }));
    expect(setPurchaseOwnerKind).toHaveBeenCalledWith('author');
    expect(setFormErrors).toHaveBeenCalled();
  });
});
