import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VariantCreatorSection } from './VariantCreatorSection';
import type { MasterData, EntitySuggestionItem } from '../../services/api';
import type { FileSlot } from '../../utils/fileUtils';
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
  contentTypes,
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [],
  creatorTypes: [
    { id: 'author', name: '原作' },
    { id: 'illustrator', name: 'イラスト' }
  ],
  platforms: [],
  creatorsWithId: []
};

/** 太郎=漫画5件, 花子=小説3件, 次郎=実績なし */
const suggestions: EntitySuggestionItem[] = [
  makeEntitySuggestion(1, '太郎', { countsByContentType: { manga: 5 } }),
  makeEntitySuggestion(2, '花子', { countsByContentType: { novel: 3 } }),
  makeEntitySuggestion(3, '次郎')
];

const makeSlot = (overrides?: Partial<FileSlot>): FileSlot => ({
  id: 'variant_1',
  type: 'variant',
  files: [],
  label: '',
  contentTypeId: '',
  ...overrides
});

function renderSection(
  slot: FileSlot,
  onUpdate: (id: string, changes: Partial<FileSlot>) => void,
  creators: EntitySuggestionItem[] = suggestions
) {
  return render(
    <EntitySuggestionsTestProvider creators={creators} contentTypes={contentTypes}>
      <VariantCreatorSection slot={slot} masterData={masterData} onUpdate={onUpdate} />
    </EntitySuggestionsTestProvider>
  );
}

/** 候補行（role='option'）の名前を並び順のまま取り出す */
function candidateNames(): string[] {
  return screen.getAllByRole('option').map((el) => el.textContent ?? '');
}

describe('VariantCreatorSection', () => {
  it('現在の variant creators を右パネルに表示する', () => {
    renderSection(makeSlot({ creators: [{ id: 1, name: '太郎', roleId: 'author' }] }), vi.fn());
    expect(screen.getByTestId('remove-creator-0')).toBeInTheDocument();
  });

  it('右パネルのアイテムクリックで onUpdate が呼ばれる', () => {
    const onUpdate = vi.fn();
    renderSection(makeSlot({ creators: [{ id: 1, name: '太郎', roleId: 'author' }] }), onUpdate);
    fireEvent.click(screen.getByTestId('remove-creator-0'));
    expect(onUpdate).toHaveBeenCalledWith('variant_1', { creators: [] });
  });

  it('候補クリックで id 付きの creators が onUpdate に渡る', () => {
    const onUpdate = vi.fn();
    renderSection(makeSlot({ creators: [] }), onUpdate);
    fireEvent.click(screen.getByText('花子'));
    expect(onUpdate).toHaveBeenCalledWith('variant_1', {
      creators: [{ id: 2, name: '花子', roleId: 'author' }]
    });
  });

  it('メインに同名クリエイターが存在してもサブに独立して追加できる', () => {
    const onUpdate = vi.fn();
    renderSection(makeSlot({ creators: [] }), onUpdate);
    fireEvent.click(screen.getByText('太郎'));
    expect(onUpdate).toHaveBeenCalledWith('variant_1', {
      creators: [{ id: 1, name: '太郎', roleId: 'author' }]
    });
  });

  it('同名別人（id 違い）は2人とも追加できる', () => {
    const onUpdate = vi.fn();
    const sameName = [
      makeEntitySuggestion(10, '太郎', { distinguishingText: 'サークルA' }),
      makeEntitySuggestion(11, '太郎', { distinguishingText: 'サークルB' })
    ];
    renderSection(
      makeSlot({ creators: [{ id: 10, name: '太郎', roleId: 'author' }] }),
      onUpdate,
      sameName
    );
    // id 10 は選択済みなので候補には id 11 だけが残る（右パネルにも同名が出るので候補行を指定する）
    fireEvent.click(screen.getAllByRole('option')[0]);
    expect(onUpdate).toHaveBeenCalledWith('variant_1', {
      creators: [
        { id: 10, name: '太郎', roleId: 'author' },
        { id: 11, name: '太郎', roleId: 'author' }
      ]
    });
  });

  it('手入力（id なし）と同名の候補は追加しない', () => {
    const onUpdate = vi.fn();
    // 手入力で入った作者（id が null）は候補から除外できないので候補に残る
    renderSection(makeSlot({ creators: [{ id: null, name: '太郎', roleId: 'author' }] }), onUpdate);
    fireEvent.click(screen.getAllByText('太郎')[0]);
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it('手入力の Enter は id なしで積まれる', () => {
    const onUpdate = vi.fn();
    renderSection(makeSlot({ creators: [] }), onUpdate);
    const input = screen.getByPlaceholderText(/名前を入力/);
    fireEvent.change(input, { target: { value: '新人' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onUpdate).toHaveBeenCalledWith('variant_1', {
      creators: [{ id: null, name: '新人', roleId: 'author' }]
    });
  });

  it('選択済みの作者（id あり）は候補から消える', () => {
    renderSection(makeSlot({ creators: [{ id: 1, name: '太郎', roleId: 'author' }] }), vi.fn());
    expect(candidateNames().some((n) => n.includes('太郎'))).toBe(false);
  });

  it('自分のスロットの作品形式の実績順に並ぶ', () => {
    renderSection(makeSlot({ contentTypeId: 'novel' }), vi.fn());
    expect(candidateNames()[0]).toContain('花子');
  });

  it('スロットの作品形式が変われば並びも変わる', () => {
    renderSection(makeSlot({ contentTypeId: 'manga' }), vi.fn());
    expect(candidateNames()[0]).toContain('太郎');
  });

  it('区切り見出しはスロットの作品形式名になる', () => {
    renderSection(makeSlot({ contentTypeId: 'novel' }), vi.fn());
    expect(screen.getByText('小説での実績なし')).toBeInTheDocument();
  });
});

describe('VariantCreatorSection - 候補モーダル', () => {
  beforeEach(() => {
    // モジュールレベルキャッシュを持つストアを使うため（.claude/rules/testing.md）
    resetEntityPickerViewStoreForTest();
  });

  it('「一覧から選ぶ」ボタンでモーダルが開く', async () => {
    const user = userEvent.setup();
    renderSection(makeSlot(), vi.fn());
    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    expect(await screen.findByText('作者を選択')).toBeInTheDocument();
  });

  it('モーダルで複数選ぶと1回の onUpdate に全員入る', async () => {
    const user = userEvent.setup();
    const onUpdate = vi.fn();
    renderSection(makeSlot({ creators: [] }), onUpdate);

    await user.click(screen.getByRole('button', { name: '一覧から選ぶ' }));
    const list = await screen.findByTestId('entity-picker-list');
    await user.click(within(list).getByText('太郎'));
    await user.click(within(list).getByText('花子'));
    await user.click(screen.getByRole('button', { name: '追加して閉じる' }));

    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith('variant_1', {
      creators: [
        { id: 1, name: '太郎', roleId: 'author' },
        { id: 2, name: '花子', roleId: 'author' }
      ]
    });
  });
});
