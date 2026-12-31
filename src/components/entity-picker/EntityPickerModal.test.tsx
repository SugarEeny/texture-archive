import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EntityPickerModal, type EntityPickerModalProps } from './EntityPickerModal';
import { resetEntityPickerViewStoreForTest } from '@/utils/entityPickerViewStore';
import { resetEntityPickerOverviewCacheForTest } from '@/utils/entityPickerOverviewCache';
import { api } from '@/services/api';
import { useEntitySuggestions } from '@/contexts/useEntitySuggestions';
import type { CreatorOverviewItem, EntitySuggestionItem } from '@/services/api';

vi.mock('@/services/api', () => ({
  api: {
    getCreatorOverview: vi.fn(),
    getPublisherOverview: vi.fn(),
    getSeriesOverview: vi.fn(),
    createSeries: vi.fn(),
    createCreator: vi.fn(),
    createPublisher: vi.fn(),
    uploadCreatorIcon: vi.fn(),
    uploadPublisherIcon: vi.fn()
  }
}));

vi.mock('@/contexts/useEntitySuggestions', () => ({
  useEntitySuggestions: vi.fn()
}));

// 年齢区分バッジの名前解決に使う（PeopleCollection.test.tsx と同じ形）
vi.mock('@/contexts/useMasterData', () => ({
  useMasterData: () => ({ refresh: async () => {}, maturityRatings: [{ id: 'r18', name: 'R18' }] })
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

const AKARI = suggestion({
  id: 1,
  name: 'あかり',
  totalCount: 5,
  countsByContentType: { manga: 5 }
});
const IORI = suggestion({
  id: 2,
  name: 'いおり',
  totalCount: 3,
  countsByContentType: { manga: 3 }
});
/** manga の実績0。区切り見出しの下へ落ちる */
const UMINO = suggestion({ id: 3, name: 'うみの' });
const PUBLISHER = suggestion({
  id: 10,
  name: 'すたじお',
  totalCount: 2,
  countsByContentType: { manga: 2 }
});

const SERIES_A = suggestion({
  id: 20,
  name: 'シリーズA',
  imageUrl: '/api/media/401/thumbnail',
  totalCount: 4,
  countsByContentType: { manga: 4 }
});

const CONTENT_TYPES = [
  { id: 'manga', name: '漫画' },
  { id: 'video', name: '動画' }
];
const CREATOR_TYPES = [
  { id: 'author', name: '作者' },
  { id: 'illustrator', name: 'イラスト' }
];

/** カード表示のサムネ供給源。2枚目は maturityRatings に無い id（バッジ名は出ない） */
const CREATOR_OVERVIEW: CreatorOverviewItem[] = [
  {
    id: 1,
    name: 'あかり',
    distinguishingText: null,
    iconPath: null,
    aliases: [],
    contentCount: 5,
    thumbnails: [
      { contentId: 100, contentTypeId: 'manga', thumbnailUrl: null, maturityRatingId: 'r18' },
      { contentId: 101, contentTypeId: 'manga', thumbnailUrl: null, maturityRatingId: 'unknown' }
    ]
  }
];

const CREATED_CREATOR = {
  id: 7,
  name: 'ろすと',
  distinguishingText: null,
  iconPath: null,
  coverPath: null,
  usageCount: 0,
  links: [],
  aliases: [],
  adult: null,
  roleIds: []
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  // モジュールレベルキャッシュを持つストアを使うため（.claude/rules/testing.md）
  resetEntityPickerViewStoreForTest();
  resetEntityPickerOverviewCacheForTest();
  refresh.mockResolvedValue(undefined);
  mockUseEntitySuggestions.mockReturnValue({
    creators: [AKARI, IORI, UMINO],
    publishers: [PUBLISHER],
    series: [SERIES_A],
    isLoaded: true,
    seriesLoaded: true,
    refresh
  });
  mockApi.getCreatorOverview.mockResolvedValue([]);
  mockApi.getPublisherOverview.mockResolvedValue([]);
  mockApi.getSeriesOverview.mockResolvedValue([]);
  mockApi.createCreator.mockResolvedValue(CREATED_CREATOR);
});

/** 人物枝だけに絞った props。判別ユニオンのまま Partial にすると series 枝も混ざる */
type PersonPickerProps = Extract<EntityPickerModalProps, { kind: 'creator' | 'publisher' }>;

async function renderModal(over: Partial<PersonPickerProps> = {}) {
  const onOpenChange = vi.fn();
  const onCommit = vi.fn();
  const props: PersonPickerProps = {
    open: true,
    onOpenChange,
    kind: 'creator',
    title: '作者を選択',
    contentTypeId: 'manga',
    contentTypes: CONTENT_TYPES,
    creatorTypes: CREATOR_TYPES,
    role: 'author',
    onRoleChange: vi.fn(),
    onCommit,
    ...over
  };
  const view = render(<EntityPickerModal {...props} />);
  // サムネ取得（overview）の解決を act 内で流し切る
  await act(async () => {});
  const rerender = (next: Partial<PersonPickerProps>) =>
    view.rerender(<EntityPickerModal {...props} {...next} />);
  return { onOpenChange, onCommit, rerender, user: userEvent.setup() };
}

/**
 * シリーズ選択モーダルを描く。kind='series' は判別ユニオンの別枝で、
 * 役割セレクトを持たず onUseQueryAsNew が必須になる。
 */
async function renderSeriesModal() {
  const onOpenChange = vi.fn();
  const onCommit = vi.fn();
  const onUseQueryAsNew = vi.fn();
  render(
    <EntityPickerModal
      open
      onOpenChange={onOpenChange}
      kind='series'
      title='シリーズを選択'
      contentTypeId='manga'
      contentTypes={CONTENT_TYPES}
      selectionMode='single'
      onCommit={onCommit}
      onUseQueryAsNew={onUseQueryAsNew}
    />
  );
  await act(async () => {});
  return { onOpenChange, onCommit, onUseQueryAsNew, user: userEvent.setup() };
}

/** 候補一覧（カード / コンパクトのどちらでも）の中だけを見る */
function listRegion(): HTMLElement {
  return screen.getByTestId('entity-picker-list');
}

const searchBox = () => screen.getByPlaceholderText('名前で検索...');

describe('EntityPickerModal', () => {
  it('open が false のときは何も描画しない', async () => {
    await renderModal({ open: false });

    expect(screen.queryByTestId('unified-modal-content')).not.toBeInTheDocument();
    expect(screen.queryByText('作者を選択')).not.toBeInTheDocument();
  });

  it("layer 省略時は base、'stacked' ならダイアログの上に重なる z 層で開く", async () => {
    const first = await renderModal();
    expect(screen.getByTestId('unified-modal-backdrop')).toHaveClass('z-[60]');
    first.rerender({ layer: 'stacked' });
    expect(screen.getByTestId('unified-modal-backdrop')).toHaveClass('z-[72]');
    expect(screen.getByTestId('unified-modal-viewport')).toHaveClass('z-[74]');
  });

  it('カード表示とコンパクト表示をトグルで切り替える', async () => {
    const { user } = await renderModal();

    expect(screen.getByTestId('entity-picker-grid')).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'リスト表示' }));

    expect(screen.queryByTestId('entity-picker-grid')).not.toBeInTheDocument();
    // 既定（multiple）は複数選択可能な listbox のまま
    expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'true');

    await user.click(screen.getByRole('button', { name: 'カード表示' }));

    expect(screen.getByTestId('entity-picker-grid')).toBeInTheDocument();
  });

  it('人物をクリックすると選択され、フッターのチップに出る', async () => {
    const { user } = await renderModal();

    await user.click(within(listRegion()).getByText('あかり'));

    expect(screen.getByRole('button', { name: 'あかり を選択から外す' })).toBeInTheDocument();
  });

  it('「追加して閉じる」で onCommit（選んだ人物と役割）と onOpenChange(false) が呼ばれる', async () => {
    const { user, onCommit, onOpenChange } = await renderModal();

    await user.click(within(listRegion()).getByText('いおり'));
    await user.click(within(listRegion()).getByText('あかり'));
    await user.click(screen.getByRole('button', { name: '追加して閉じる' }));

    expect(onCommit).toHaveBeenCalledTimes(1);
    // 選んだ順で渡る
    expect(onCommit.mock.calls[0][0].map((p: EntitySuggestionItem) => p.id)).toEqual([2, 1]);
    expect(onCommit.mock.calls[0][1]).toBe('author');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('「追加して続ける」では onCommit だけ呼ばれ、モーダルは開いたまま選択が消える', async () => {
    const { user, onCommit, onOpenChange } = await renderModal();

    await user.click(within(listRegion()).getByText('あかり'));
    await user.click(screen.getByRole('button', { name: '追加して続ける' }));

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0].map((p: EntitySuggestionItem) => p.id)).toEqual([1]);
    expect(onOpenChange).not.toHaveBeenCalled();
    // 開いたまま・選択だけクリア
    expect(screen.getByText('作者を選択')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'あかり を選択から外す' })).not.toBeInTheDocument();
  });

  it('候補が0件で検索文字列があるときだけ作成導線を出す', async () => {
    const { user } = await renderModal();

    // 候補があるうちは出さない
    expect(screen.queryByRole('button', { name: /を作成$/ })).not.toBeInTheDocument();

    // 検索文字列があっても、候補が残っているうちは出さない
    await user.type(searchBox(), 'あ');
    expect(within(listRegion()).getByText('あかり')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /を作成$/ })).not.toBeInTheDocument();

    await user.clear(searchBox());
    await user.type(searchBox(), 'ろすと');

    expect(screen.getByRole('button', { name: '「ろすと」を作成' })).toBeInTheDocument();

    await user.clear(searchBox());

    // 検索文字列が無ければ（＝全員が候補）出さない
    expect(screen.queryByRole('button', { name: /を作成$/ })).not.toBeInTheDocument();
  });

  it('作成導線を押すと同じモーダルの中で作成画面へ切り替わる（モーダルは1つのまま）', async () => {
    const { user } = await renderModal();

    await user.type(searchBox(), 'ろすと');
    await user.click(screen.getByRole('button', { name: '「ろすと」を作成' }));

    expect(screen.getByText('クリエイターを作成')).toBeInTheDocument();
    // 検索文字列が名前の初期値として引き継がれる
    expect(screen.getByLabelText('名前')).toHaveValue('ろすと');
    // 一覧は差し替わっている（重ねていない）
    expect(screen.queryByTestId('entity-picker-list')).not.toBeInTheDocument();
    expect(screen.getAllByTestId('unified-modal-content')).toHaveLength(1);
  });

  it('作成が完了すると一覧へ戻り、その人物が選択済みに入る', async () => {
    const { user } = await renderModal();

    await user.type(searchBox(), 'ろすと');
    await user.click(screen.getByRole('button', { name: '「ろすと」を作成' }));
    await user.click(screen.getByRole('button', { name: '作成して選択' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'ろすと を選択から外す' })).toBeInTheDocument();
    });
    expect(mockApi.createCreator).toHaveBeenCalledWith({
      name: 'ろすと',
      distinguishingText: null
    });
    expect(screen.getByTestId('entity-picker-list')).toBeInTheDocument();
  });

  it('閉じて開き直すと選択と検索がリセットされている', async () => {
    const { user, rerender } = await renderModal();

    await user.click(within(listRegion()).getByText('あかり'));
    await user.type(searchBox(), 'あ');
    expect(screen.getByRole('button', { name: 'あかり を選択から外す' })).toBeInTheDocument();

    await act(async () => rerender({ open: false }));
    await act(async () => rerender({ open: true }));

    expect(searchBox()).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'あかり を選択から外す' })).not.toBeInTheDocument();
  });

  it('作成画面のまま閉じると、次に開いたときは一覧に戻っている', async () => {
    const { user, rerender } = await renderModal();

    await user.type(searchBox(), 'ろすと');
    await user.click(screen.getByRole('button', { name: '「ろすと」を作成' }));

    await act(async () => rerender({ open: false }));
    await act(async () => rerender({ open: true }));

    expect(screen.getByTestId('entity-picker-list')).toBeInTheDocument();
    expect(screen.queryByText('クリエイターを作成')).not.toBeInTheDocument();
  });

  it('区切り見出しに作品形式名が入る', async () => {
    await renderModal({ contentTypeId: 'manga' });

    expect(screen.getByText('漫画での実績なし')).toBeInTheDocument();
  });

  it('開くと履歴は 1 段だけ積まれる（外側のフックと UnifiedModal の二重登録をしない）', async () => {
    history.pushState({}, '');
    const lengthBefore = history.length;
    await renderModal();
    expect(history.length).toBe(lengthBefore + 1);
    expect((history.state as { __modalDepth?: number } | null)?.__modalDepth).toBe(1);
  });

  it('ブラウザの戻るボタンで閉じる', async () => {
    const { onOpenChange } = await renderModal();

    act(() => history.back());

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  it('カード表示のサムネに年齢区分名のバッジを出す（Map に無い id は種別のみ）', async () => {
    mockApi.getCreatorOverview.mockResolvedValue(CREATOR_OVERVIEW);

    await renderModal();

    const grid = screen.getByTestId('entity-picker-grid');
    expect(within(grid).getByText('R18')).toBeInTheDocument();
    // maturityRatings に無い id はバッジ名を出さず、種別バッジだけが残る
    expect(within(grid).queryByText('unknown')).not.toBeInTheDocument();
    expect(within(grid).getAllByText('manga')).toHaveLength(2);
  });

  // 選択リング（ring-2）はカードの外側に描かれるため、padding 無しの overflow コンテナだと
  // 端の行・列で切れる。余白は負マージンで打ち消し、ヘッダー / フッターとの間隔と左右の
  // 揃え（コンパクト表示も同じコンテナに入る）は据え置く
  it('一覧コンテナは選択リングぶんの余白を確保しつつ、周囲との間隔を変えない', async () => {
    await renderModal();

    const list = screen.getByTestId('entity-picker-list');
    expect(list).toHaveClass('p-1');
    expect(list).toHaveClass('-m-1');
  });

  it('publisher では役割セレクトを出さない', async () => {
    await renderModal({
      kind: 'publisher',
      title: 'パブリッシャーを選択',
      creatorTypes: undefined
    });

    expect(screen.getByText('パブリッシャーを選択')).toBeInTheDocument();
    expect(screen.queryByLabelText('役割')).not.toBeInTheDocument();
    expect(within(listRegion()).getByText('すたじお')).toBeInTheDocument();
  });
});

// フッターを出さない single モードでは、閉じる手段が Escape / backdrop / ブラウザ戻るだけに
// なる。ヘッダーに明示的な閉じる導線を置き、モードに関わらず常に出す
describe('EntityPickerModal - ヘッダーの閉じるボタン', () => {
  it('閉じるボタンで onOpenChange(false) が呼ばれる（確定はしない）', async () => {
    const { user, onOpenChange, onCommit } = await renderModal();

    await user.click(screen.getByRole('button', { name: '閉じる' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('単一選択モードでも閉じるボタンは出る', async () => {
    await renderModal({ selectionMode: 'single' });

    expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();
  });
});

// サークル / パブリッシャー・SNS 作者名・サブスク作者名のような単一値の欄向け。
// 複数選んでから先頭1人だけ採用するのではなく、クリック1回で確定させる
describe('EntityPickerModal - 単一選択モード', () => {
  const SINGLE: Partial<PersonPickerProps> = { selectionMode: 'single' };

  it('人物をクリックした瞬間にその1人で確定して閉じる', async () => {
    const { user, onCommit, onOpenChange } = await renderModal(SINGLE);

    await user.click(within(listRegion()).getByText('いおり'));

    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit.mock.calls[0][0].map((p: EntitySuggestionItem) => p.id)).toEqual([2]);
    expect(onCommit.mock.calls[0][1]).toBe('author');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('コンパクト表示でもクリック1回で確定して閉じる', async () => {
    const { user, onCommit, onOpenChange } = await renderModal(SINGLE);

    await user.click(screen.getByRole('button', { name: 'リスト表示' }));
    await user.click(within(listRegion()).getByText('あかり'));

    expect(onCommit.mock.calls[0][0].map((p: EntitySuggestionItem) => p.id)).toEqual([1]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  // 1人しか選べないので、コンパクト表示の listbox も複数選択可能とは名乗らない
  it('コンパクト表示の listbox が複数選択可能とは名乗らない', async () => {
    const { user } = await renderModal(SINGLE);

    await user.click(screen.getByRole('button', { name: 'リスト表示' }));

    expect(screen.getByRole('listbox')).toHaveAttribute('aria-multiselectable', 'false');
  });

  it('選択済みチップと確定ボタン（フッター）を出さない', async () => {
    await renderModal(SINGLE);

    expect(screen.queryByRole('button', { name: '追加して閉じる' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '追加して続ける' })).not.toBeInTheDocument();
  });

  it('クリックしても選択状態は残らない（チェックが付かない）', async () => {
    const { user } = await renderModal(SINGLE);

    await user.click(within(listRegion()).getByText('あかり'));

    expect(screen.queryByLabelText('あかり を選択中')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'あかり を選択から外す' })).not.toBeInTheDocument();
  });

  it('新規作成した人物でもその場で確定して閉じる', async () => {
    const { user, onCommit, onOpenChange } = await renderModal(SINGLE);

    await user.type(searchBox(), 'ろすと');
    await user.click(screen.getByRole('button', { name: '「ろすと」を作成' }));
    await user.click(screen.getByRole('button', { name: '作成して選択' }));

    await waitFor(() => expect(onCommit).toHaveBeenCalledTimes(1));
    expect(onCommit.mock.calls[0][0]).toEqual([
      expect.objectContaining({ id: 7, name: 'ろすと', distinguishingText: null })
    ]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('既定（multiple）はクリックで選択されるだけで確定しない', async () => {
    const { user, onCommit, onOpenChange } = await renderModal();

    await user.click(within(listRegion()).getByText('あかり'));

    expect(onCommit).not.toHaveBeenCalled();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'あかり を選択から外す' })).toBeInTheDocument();
  });

  describe("kind='series'", () => {
    it('役割セレクトもフッターも出さない', async () => {
      await renderSeriesModal();

      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '追加して閉じる' })).not.toBeInTheDocument();
    });

    it('候補を1回クリックしただけで確定して閉じる', async () => {
      const { onCommit, onOpenChange, user } = await renderSeriesModal();

      await user.click(within(listRegion()).getByText('シリーズA'));

      expect(onCommit).toHaveBeenCalledWith([SERIES_A], undefined);
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it('候補0件のときは「作成」ではなく「新規シリーズとして使う」を出す', async () => {
      const { user } = await renderSeriesModal();

      await user.type(screen.getByRole('textbox'), 'ぜんぜん無い名前');

      expect(
        screen.getByRole('button', { name: '「ぜんぜん無い名前」を新規シリーズとして使う' })
      ).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /を作成$/ })).not.toBeInTheDocument();
    });

    it('「新規シリーズとして使う」は名前を返して閉じるだけで、DB へは作らない', async () => {
      const { onUseQueryAsNew, onOpenChange, user } = await renderSeriesModal();

      await user.type(screen.getByRole('textbox'), '  新シリーズ  ');
      await user.click(
        screen.getByRole('button', { name: '「新シリーズ」を新規シリーズとして使う' })
      );

      // 前後の空白は落として渡す（保存時の find-or-create が別シリーズを作らないため）
      expect(onUseQueryAsNew).toHaveBeenCalledWith('新シリーズ');
      expect(onOpenChange).toHaveBeenCalledWith(false);
      expect(mockApi.createSeries).not.toHaveBeenCalled();
      // 作成画面へは遷移しない（一覧の枠がそのまま残る）
      expect(screen.getByTestId('entity-picker-list')).toBeInTheDocument();
    });
  });
});
