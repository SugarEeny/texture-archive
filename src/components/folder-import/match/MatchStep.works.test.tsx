import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (index: number, item: unknown) => ReactNode;
  }) => (
    <div>
      {data.map((item, index) => (
        <div key={index}>{itemContent(index, item)}</div>
      ))}
    </div>
  )
}));
vi.mock('@/services/api', () => ({
  api: {
    getFolderImportItems: vi.fn(),
    getFolderImportItem: vi.fn(),
    decideFolderImportItems: vi.fn(),
    saveFolderImportArrangement: vi.fn(),
    confirmFolderImportVariants: vi.fn(),
    selectAllFolderImportItems: vi.fn(),
    searchFolderImportTargets: vi.fn()
  }
}));

import { useImportPicks } from '@/hooks/folderImport/useImportPicks';
import { api } from '@/services/api';
import {
  makeImportItem,
  makeImportTarget,
  makeWorkMember
} from '@/test-utils/folderImportFixtures';
import type { FolderImportItemDto, FolderImportListDto } from '@/types/folderImport';
import { MatchStep } from './MatchStep';

const mocked = vi.mocked(api);
const REASON = '番号が重なるため、バリアントに分けました';

/** 本体 + バリアント + 同じ中身。まだ確定していない */
const proposal = (id: number, title: string, over: Partial<FolderImportItemDto> = {}) =>
  makeImportItem({
    id,
    matchKind: 'id',
    externalId: '98765432',
    reviewReason: REASON,
    target: makeImportTarget({ title }),
    work: [
      makeWorkMember({ id }),
      makeWorkMember({
        id: id + 1,
        sourcePath: '絵/整理済み',
        role: 'variant',
        variantLabel: '整理済み'
      }),
      makeWorkMember({
        id: id + 2,
        sourcePath: '絵/保存用',
        role: 'same',
        sameAsPath: '絵/作者A'
      })
    ],
    ...over
  });

let rows: FolderImportItemDto[];

function Host() {
  return (
    <MatchStep
      scan={null}
      onClearScan={vi.fn()}
      picks={useImportPicks()}
      revision={0}
      busy={false}
      onRematch={vi.fn()}
      onProceed={vi.fn()}
      onRegisterNew={vi.fn()}
    />
  );
}
async function setup(narrow = false) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockReturnValue({
      matches: narrow,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    })
  );
  render(
    <MemoryRouter>
      <Host />
    </MemoryRouter>
  );
  await screen.findAllByRole('option');
  return userEvent.setup();
}
const selectedRow = () => screen.getByRole('option', { selected: true });

beforeEach(() => {
  vi.resetAllMocks();
  rows = [proposal(10, '夜空の散歩'), proposal(20, '海辺のねこ')];
  mocked.getFolderImportItems.mockImplementation(
    async () =>
      ({
        items: rows,
        total: rows.length,
        selected: 0,
        byKind: { all: 2, id: 2 },
        undecided: { waiting: 0, none: 0 },
        proposals: { id: 312, title: 0 }
      }) as unknown as FolderImportListDto
  );
  mocked.getFolderImportItem.mockImplementation(async (id) => ({
    item: rows[0],
    files: Array.from({ length: 12 }, (_, page) => ({ name: `${id}_p${page}.png`, size: 1 })),
    unchanged: true,
    sampleCount: 2
  }));
  mocked.saveFolderImportArrangement.mockImplementation(async (id) => ({
    ...rows.find((row) => row.id === id)!,
    decision: 'target',
    decidedByUser: true
  }));
});
afterEach(() => vi.unstubAllGlobals());

const MEMBERS = [
  { id: 10, role: 'main' },
  { id: 11, role: 'variant', label: '整理済み' },
  { id: 12, role: 'excluded' }
];

describe('MatchStep - 1 作品にまとめた件', () => {
  it('一覧は 1 作品 1 行で、右の列に役割ごとの見本を出す', async () => {
    await setup();
    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(selectedRow()).toHaveTextContent('本体 12 ページ ＋ バリアント 1');
    expect(selectedRow()).toHaveTextContent('保存用（同じ中身 12 枚は除く）');
    expect(screen.getByText(REASON)).toBeInTheDocument();
    expect(screen.getByText('バリアント「整理済み」')).toBeInTheDocument();
    expect(await screen.findByRole('img', { name: '11_p0.png' })).toBeInTheDocument();
    expect(
      screen.getByText('取り込まない 12 枚（保存用）。作者A のファイルと中身が同じです')
    ).toBeInTheDocument();
  });

  it('Enter でこの構成のまま確定し、次の作品へ進む', async () => {
    const user = await setup();
    await user.keyboard('{Enter}');
    expect(mocked.saveFolderImportArrangement).toHaveBeenCalledWith(10, { members: MEMBERS });
    await waitFor(() => expect(selectedRow()).toHaveTextContent('海辺のねこ'));
  });

  it('対象になっている作品の Enter は、保存せずに次へ進む', async () => {
    rows = [proposal(10, '夜空の散歩', { decision: 'target' }), rows[1]];
    const user = await setup();
    expect(screen.getByRole('button', { name: /確定済み・次へ/ })).toBeInTheDocument();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(selectedRow()).toHaveTextContent('海辺のねこ'));
    expect(mocked.saveFolderImportArrangement).not.toHaveBeenCalled();
  });

  it('「新規で登録」にした作品は、Enter で相手への取り込みに変えない', async () => {
    rows = [proposal(10, '夜空の散歩', { decision: 'new', decidedByUser: true }), rows[1]];
    const user = await setup();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(selectedRow()).toHaveTextContent('海辺のねこ'));
    await user.keyboard('{ArrowUp}e');
    await user.keyboard('{Enter}');
    await waitFor(() =>
      expect(within(screen.getByRole('dialog')).getByRole('heading')).toHaveTextContent(
        '海辺のねこ'
      )
    );
    expect(mocked.saveFolderImportArrangement).not.toHaveBeenCalled();
  });

  it('取り込み済みの作品は、構成だけを見せる', async () => {
    rows = [proposal(10, '夜空の散歩', { state: 'done', decision: 'target', contentId: 7 })];
    await setup();
    expect(screen.getByText('この件は取り込み済みです')).toBeInTheDocument();
    expect(screen.getByText('バリアント「整理済み」')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /飛ばす/ })).not.toBeInTheDocument();
  });

  it('ID が一致の区分では、バリアントの案をまとめて確定できる', async () => {
    const user = await setup();
    await user.click(screen.getByRole('tab', { name: /ID が一致/ }));
    await user.click(
      await screen.findByRole('button', { name: 'バリアントの案をすべて確定（312 作品）' })
    );
    expect(mocked.confirmFolderImportVariants).toHaveBeenCalledWith({
      kind: 'id',
      expected: 312,
      q: undefined,
      scanId: undefined
    });
    // 0 件の区分には出さない
    await user.click(screen.getByRole('tab', { name: /題名が一致/ }));
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /バリアントの案/ })).not.toBeInTheDocument()
    );
  });

  it('本体の行には、作品の題名でチェックの名前を付ける', async () => {
    await setup();
    expect(
      within(selectedRow()).getByRole('checkbox', { name: '夜空の散歩を選ぶ' })
    ).toBeInTheDocument();
  });
});

describe('MatchStep - 構成を直すダイアログ', () => {
  const dialog = () => screen.getByRole('dialog');
  const roleButton = (place: string, role: string) =>
    within(within(dialog()).getByRole('radiogroup', { name: `${place}の役割` })).getByRole(
      'radio',
      { name: role }
    );
  const rowTitle = () => within(dialog()).getByRole('heading');

  it('E で開き、役割と名前を直して Enter で確定する。次のまとめた作品へ移る', async () => {
    rows = [rows[0], makeImportItem({ id: 15, name: '1 件だけ', matchKind: 'id' }), rows[1]];
    const user = await setup();
    await user.keyboard('e');
    expect(rowTitle()).toHaveTextContent('夜空の散歩');
    expect(await within(dialog()).findByText('11_p0〜p11.png')).toBeInTheDocument();
    await user.click(roleButton('保存用', 'バリアント'));
    const name = within(dialog()).getByRole('textbox', { name: '整理済みのバリアントの名前' });
    await user.clear(name);
    expect(within(dialog()).getByRole('button', { name: /この構成で確定/ })).toBeDisabled();
    await user.type(name, '縮小版');
    expect(
      within(dialog()).getByText('本体 12 ページ ＋ バリアント「縮小版」「保存用」')
    ).toBeInTheDocument();
    await user.click(roleButton('整理済み', 'バリアント'));
    await user.keyboard('{Enter}');
    expect(mocked.saveFolderImportArrangement).toHaveBeenCalledWith(10, {
      members: [
        { id: 10, role: 'main' },
        { id: 11, role: 'variant', label: '縮小版' },
        { id: 12, role: 'variant', label: '保存用' }
      ]
    });
    // 1 件だけの作品には構成が無いので、飛ばす
    await waitFor(() => expect(rowTitle()).toHaveTextContent('海辺のねこ'));
  });

  it('本体を入れ替えられる。直しかけは、前後の作品を見て戻っても残る', async () => {
    const user = await setup();
    await user.click(screen.getByRole('button', { name: /構成を直す/ }));
    await user.click(roleButton('整理済み', '本体'));
    expect(roleButton('作者A', 'バリアント')).toBeChecked();
    // 本体の行は、ほかを本体にするまで変えられない
    expect(roleButton('整理済み', '続き')).toBeDisabled();
    await user.keyboard('{ArrowDown}');
    expect(rowTitle()).toHaveTextContent('海辺のねこ');
    expect(roleButton('作者A', '本体')).toBeChecked();
    await user.keyboard('{ArrowUp}');
    expect(roleButton('整理済み', '本体')).toBeChecked();
  });

  it('本体を入れ替えて最後の作品を確定すると、閉じてその作品を選んだままにする', async () => {
    rows = [proposal(10, '夜空の散歩')];
    mocked.saveFolderImportArrangement.mockResolvedValue({
      ...proposal(10, '夜空の散歩'),
      id: 11,
      decision: 'target',
      decidedByUser: true,
      work: [
        makeWorkMember({ id: 11, sourcePath: '絵/整理済み' }),
        makeWorkMember({ id: 10, role: 'variant', variantLabel: '作者A' })
      ]
    });
    const user = await setup();
    await user.keyboard('e');
    await user.click(roleButton('整理済み', '本体'));
    await user.click(within(dialog()).getByRole('button', { name: /この構成で確定/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(selectedRow()).toHaveTextContent('確定済み');
  });

  it('保存している間に閉じたら、次の作品で開き直さない', async () => {
    let finish = () => {};
    mocked.saveFolderImportArrangement.mockImplementation(
      () => new Promise((resolve) => (finish = () => resolve(rows[0])))
    );
    const user = await setup();
    await user.keyboard('e{Enter}');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await act(async () => finish());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('保存できなければ閉じずに残る', async () => {
    mocked.saveFolderImportArrangement.mockRejectedValue(new Error('構成が変わりました'));
    const user = await setup();
    await user.keyboard('e{Enter}');
    expect(await screen.findByText('構成が変わりました')).toBeInTheDocument();
    expect(rowTitle()).toHaveTextContent('夜空の散歩');
  });

  it('別の作品を選び直すと、構成と一緒に保存する', async () => {
    mocked.searchFolderImportTargets.mockResolvedValue([
      makeImportTarget({ collectedId: 9, title: '夜の散歩道' })
    ]);
    const user = await setup();
    await user.keyboard('e');
    await user.click(within(dialog()).getByRole('button', { name: '別の作品を検索' }));
    await user.click(await within(dialog()).findByRole('radio', { name: /夜の散歩道/ }));
    expect(rowTitle()).toHaveTextContent('夜の散歩道');
    await user.click(within(dialog()).getByRole('button', { name: /この構成で確定/ }));
    expect(mocked.saveFolderImportArrangement).toHaveBeenCalledWith(10, {
      members: MEMBERS,
      target: { contentId: null, collectedId: 9 }
    });
  });

  it('SP でも詳細から開き、移った先の作品の詳細へ戻る', async () => {
    const user = await setup(true);
    await user.click(screen.getByText('夜空の散歩', { exact: false }));
    const detail = await screen.findByRole('region', { name: '照合の詳細' });
    await user.click(within(detail).getByRole('button', { name: /構成を直す/ }));
    await user.click(within(dialog()).getByRole('button', { name: /この構成で確定/ }));
    await waitFor(() => expect(rowTitle()).toHaveTextContent('海辺のねこ'));
    await user.click(within(dialog()).getByRole('button', { name: '閉じる' }));
    await waitFor(() =>
      expect(screen.getByRole('region', { name: '照合の詳細' })).toHaveTextContent('海辺のねこ')
    );
  });
});
