import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CreatorSection } from './CreatorSection';
import type { MasterData, EntitySuggestionItem } from '../../services/api';
import { resetEntityPickerViewStoreForTest } from '../../utils/entityPickerViewStore';
import {
  makeEntitySuggestion,
  EntitySuggestionsTestProvider
} from '../../test-utils/entitySuggestions';

// 候補モーダルはサムネ用の overview を取りに行くので、その1本だけ差し替える
vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api')>();
  return {
    ...actual,
    api: { ...actual.api, getCreatorOverview: vi.fn().mockResolvedValue([]) }
  };
});

const contentTypes = [
  { id: 'manga', name: '漫画' },
  { id: 'novel', name: '小説' }
];

const masterData: MasterData = {
  creatorTypes: [
    { id: 'author', name: '原作' },
    { id: 'illust', name: 'イラスト' }
  ],
  creatorsWithId: [],
  platforms: [],
  maturityRatings: [],
  contentTypes,
  archiveTypes: [],
  archiveTypeAssignments: []
};

/** 太郎=漫画5件, 花子=小説3件, 次郎=実績なし */
const suggestions: EntitySuggestionItem[] = [
  makeEntitySuggestion(1, '太郎', { countsByContentType: { manga: 5 } }),
  makeEntitySuggestion(2, '花子', { countsByContentType: { novel: 3 } }),
  makeEntitySuggestion(3, '次郎')
];

function makeForm(overrides: Record<string, unknown> = {}) {
  return {
    creators: [],
    contentTypeId: '',
    newCreatorName: '',
    newCreatorRole: 'author',
    setNewCreatorName: vi.fn(),
    setNewCreatorRole: vi.fn(),
    addCreator: vi.fn(),
    addCreatorByName: vi.fn(),
    addCreatorPerson: vi.fn(),
    removeCreator: vi.fn(),
    resetCreators: vi.fn(),
    ...overrides
  } as unknown as ReturnType<typeof import('../../hooks/useCreatorForm').useCreatorForm> & {
    addCreatorByName: (name: string) => void;
    contentTypeId: string;
  };
}

function renderSection(
  formOverrides: Record<string, unknown> = {},
  creators: EntitySuggestionItem[] = suggestions
) {
  return render(
    <EntitySuggestionsTestProvider creators={creators} contentTypes={contentTypes}>
      <CreatorSection form={makeForm(formOverrides) as never} masterData={masterData} />
    </EntitySuggestionsTestProvider>
  );
}

/** 候補行（role='option'）の名前を並び順のまま取り出す */
function candidateNames(): string[] {
  return screen.getAllByRole('option').map((el) => el.textContent ?? '');
}

describe('CreatorSection', () => {
  it('Context の候補が初期状態で全件表示される', () => {
    renderSection();
    expect(screen.getByText('太郎')).toBeInTheDocument();
    expect(screen.getByText('花子')).toBeInTheDocument();
    expect(screen.getByText('次郎')).toBeInTheDocument();
  });

  it('選択中の作品形式の実績順に並ぶ', () => {
    renderSection({ contentTypeId: 'manga' });
    expect(candidateNames()[0]).toContain('太郎');
  });

  it('作品形式を変えると並びが変わる', () => {
    renderSection({ contentTypeId: 'novel' });
    expect(candidateNames()[0]).toContain('花子');
  });

  it('件数バッジが表示される', () => {
    renderSection({ contentTypeId: 'manga' });
    expect(screen.getByText('5件')).toBeInTheDocument();
  });

  it('アイコンのある候補はアバター画像が表示される', () => {
    renderSection({}, [
      makeEntitySuggestion(1, '太郎', {
        countsByContentType: { manga: 5 },
        iconPath: 'creators/1.png'
      })
    ]);
    expect(screen.getByAltText('太郎')).toHaveAttribute(
      'src',
      '/api/media/creators/1/icon?v=1.png'
    );
  });

  it('実績なしの区切り見出しが「〇〇での実績なし」になる', () => {
    renderSection({ contentTypeId: 'manga' });
    expect(screen.getByText('漫画での実績なし')).toBeInTheDocument();
  });

  it('作品形式が未選択なら区切り見出しは「実績なし」になる', () => {
    renderSection({ contentTypeId: '' });
    expect(screen.getByText('実績なし')).toBeInTheDocument();
  });

  it('選択済みの作者（id あり）は候補から消える', () => {
    renderSection({ creators: [{ id: 1, name: '太郎', roleId: 'author' }] });
    expect(candidateNames().some((n) => n.includes('太郎'))).toBe(false);
    expect(candidateNames().some((n) => n.includes('花子'))).toBe(true);
  });

  it('手入力で追加された作者（id が null）は候補から消せない', () => {
    renderSection({ creators: [{ id: null, name: '太郎', roleId: 'author' }] });
    expect(candidateNames().some((n) => n.includes('太郎'))).toBe(true);
  });

  it('入力値で候補がフィルタリングされる', () => {
    renderSection({ newCreatorName: '太郎' });
    expect(screen.getByText('太郎')).toBeInTheDocument();
    expect(screen.queryByText('花子')).not.toBeInTheDocument();
  });

  it('候補クリックで addCreatorPerson が id 付きで呼ばれる', () => {
    const addCreatorPerson = vi.fn();
    const addCreatorByName = vi.fn();
    renderSection({ addCreatorPerson, addCreatorByName });
    fireEvent.click(screen.getByText('太郎'));
    expect(addCreatorPerson).toHaveBeenCalledWith(expect.objectContaining({ id: 1, name: '太郎' }));
    // 名前だけのフォールバックには落ちない（同名別人を選び分けられなくなるため）
    expect(addCreatorByName).not.toHaveBeenCalled();
  });

  it('同名別人の候補はそれぞれの id で addCreatorPerson が呼ばれる', () => {
    const addCreatorPerson = vi.fn();
    renderSection({ addCreatorPerson }, [
      makeEntitySuggestion(10, '太郎', { distinguishingText: 'サークルA' }),
      makeEntitySuggestion(11, '太郎', { distinguishingText: 'サークルB' })
    ]);
    fireEvent.click(screen.getAllByText('太郎')[1]);
    expect(addCreatorPerson).toHaveBeenCalledWith(expect.objectContaining({ id: 11 }));
  });

  it('候補から選んだ人の識別テキストが選択済みパネルに表示される', () => {
    renderSection({
      creators: [{ id: 1, name: '太郎', roleId: 'author', distinguishingText: 'サークルA' }]
    });
    expect(screen.getByText('サークルA')).toBeInTheDocument();
  });

  it('フィルタにない名前を入力すると「追加」行が表示される', () => {
    renderSection({ newCreatorName: '新人クリエイター' });
    expect(screen.getByText(/新人クリエイター.*を追加|追加.*新人クリエイター/)).toBeInTheDocument();
  });

  it('候補があっても完全一致が無ければ「追加」行が表示される', () => {
    renderSection({ newCreatorName: '太' });
    expect(screen.getByText('太郎')).toBeInTheDocument();
    expect(screen.getByText(/「太」を追加/)).toBeInTheDocument();
  });

  it('入力が候補と完全一致するときは「追加」行が出ない', () => {
    renderSection({ newCreatorName: '太郎' });
    expect(screen.queryByText(/を追加/)).not.toBeInTheDocument();
  });

  it('大文字だけ違うときは「追加」行を出す（別クリエイターが作られるため）', () => {
    renderSection({ newCreatorName: 'TARO' }, [makeEntitySuggestion(9, 'Taro')]);
    expect(screen.getByText(/「TARO」を追加/)).toBeInTheDocument();
  });

  it('新規追加行クリックで addCreatorByName が呼ばれる', () => {
    const addCreatorByName = vi.fn();
    renderSection({ newCreatorName: '新人クリエイター', addCreatorByName });
    fireEvent.click(screen.getByText(/新人クリエイター.*を追加|追加.*新人クリエイター/));
    expect(addCreatorByName).toHaveBeenCalledWith('新人クリエイター');
  });

  it('Input で Enter を押すと addCreatorByName が呼ばれる', () => {
    const addCreatorByName = vi.fn();
    renderSection({ newCreatorName: '太郎', addCreatorByName });
    const input = screen.getByPlaceholderText(/名前を入力/);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(addCreatorByName).toHaveBeenCalledWith('太郎');
  });

  it('creators に値があると右パネルに表示される', () => {
    renderSection({ creators: [{ id: null, name: '太郎', roleId: 'author' }] });
    const items = screen.getAllByText('太郎');
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('原作').length).toBeGreaterThanOrEqual(1);
  });

  it('右パネルのアイテムクリックで removeCreator が呼ばれる', () => {
    const removeCreator = vi.fn();
    renderSection({ creators: [{ id: null, name: '花子', roleId: 'illust' }], removeCreator });
    fireEvent.click(screen.getByTestId('remove-creator-0'));
    expect(removeCreator).toHaveBeenCalledWith(0);
  });

  it('creators=[] のとき空状態プレースホルダーが表示される', () => {
    renderSection();
    expect(screen.getByText(/クレジットなし/)).toBeInTheDocument();
  });

  it('中央に矢印アイコンが存在する', () => {
    renderSection();
    expect(screen.getByTestId('panel-slider-arrow')).toBeInTheDocument();
  });
});

describe('CreatorSection - 候補モーダル', () => {
  beforeEach(() => {
    // モジュールレベルキャッシュを持つストアを使うため（.claude/rules/testing.md）
    resetEntityPickerViewStoreForTest();
  });

  /** モーダルを開き、候補一覧の領域を返す */
  async function openPicker(formOverrides: Record<string, unknown> = {}) {
    const user = userEvent.setup();
    renderSection(formOverrides);
    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    const list = await screen.findByTestId('entity-picker-list');
    return { user, list };
  }

  it('名前入力の隣に「一覧から選ぶ」ボタンがある', () => {
    renderSection();
    expect(screen.getByRole('button', { name: '一覧から選ぶ' })).toBeInTheDocument();
  });

  it('ボタンを押すと候補モーダルが開く', async () => {
    await openPicker();
    expect(screen.getByText('作者を選択')).toBeInTheDocument();
  });

  it('creatorTypes を渡しているので役割セレクトが出る', async () => {
    await openPicker();
    expect(screen.getByLabelText('役割')).toBeInTheDocument();
  });

  it('複数選んで確定すると全員がその役割で追加される', async () => {
    const addCreatorPerson = vi.fn<(person: EntitySuggestionItem) => void>();
    const addCreatorByName = vi.fn<(name: string) => void>();
    const { user, list } = await openPicker({ addCreatorPerson, addCreatorByName });

    await user.click(within(list).getByText('太郎'));
    await user.click(within(list).getByText('花子'));
    await user.click(screen.getByRole('button', { name: '追加して閉じる' }));

    expect(addCreatorPerson.mock.calls.map(([person]) => person.id)).toEqual([1, 2]);
    // 名前だけのフォールバックには落ちない（id が落ちるため）
    expect(addCreatorByName).not.toHaveBeenCalled();
  });

  it('選択済みの作者はモーダルの候補にも出ない（excludeIds が届いている）', async () => {
    const { list } = await openPicker({ creators: [{ id: 1, name: '太郎', roleId: 'author' }] });
    expect(within(list).queryByText('太郎')).not.toBeInTheDocument();
    expect(within(list).getByText('花子')).toBeInTheDocument();
  });
});
