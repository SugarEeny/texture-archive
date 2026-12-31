import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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
    getFolderImportWaitingIds: vi.fn(),
    decideFolderImportItems: vi.fn(),
    chooseFolderImportTarget: vi.fn(),
    selectAllFolderImportItems: vi.fn(),
    searchFolderImportTargets: vi.fn()
  }
}));

import { useImportPicks } from '@/hooks/folderImport/useImportPicks';
import { api } from '@/services/api';
import { makeImportItem, makeImportTarget } from '@/test-utils/folderImportFixtures';
import type { FolderImportItemDto, FolderImportListDto } from '@/types/folderImport';
import { MatchStep } from './MatchStep';

const mocked = vi.mocked(api);
const near = makeImportTarget({ collectedId: 1, title: '星降る図書館の夜' });
const extra = makeImportTarget({ collectedId: 2, title: '星降る図書館の夜 番外編' });
const similar = (id: number, name: string) =>
  makeImportItem({ id, name, matchKind: 'similar', candidates: [near, extra] });
const waiting = makeImportItem({ id: 9, name: '98765702', matchKind: 'waiting', externalId: '9' });

let rows: FolderImportItemDto[];
const onRegisterNew = vi.fn();
const onProceed = vi.fn();

function Host() {
  return (
    <MatchStep
      scan={null}
      onClearScan={vi.fn()}
      picks={useImportPicks()}
      revision={0}
      busy={false}
      onRematch={vi.fn()}
      onProceed={onProceed}
      onRegisterNew={onRegisterNew}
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
  rows = [similar(1, 'A'), similar(2, 'B'), waiting];
  mocked.getFolderImportItems.mockImplementation(
    async () =>
      ({
        items: rows,
        total: rows.length,
        selected: 12,
        byKind: { all: 3, similar: 2, waiting: 4 },
        undecided: { waiting: 1, none: 0 },
        proposals: { id: 0, title: 0 }
      }) as unknown as FolderImportListDto
  );
  mocked.getFolderImportItem.mockResolvedValue({
    item: rows[0],
    files: [{ name: '001.jpg', size: 1 }],
    unchanged: true,
    sampleCount: 1
  });
  mocked.getFolderImportWaitingIds.mockResolvedValue([{ externalId: '9', url: null }]);
  mocked.chooseFolderImportTarget.mockImplementation(async (id) => ({
    ...rows.find((row) => row.id === id)!,
    decision: 'target',
    target: extra
  }));
  mocked.decideFolderImportItems.mockResolvedValue(1);
});
afterEach(() => vi.unstubAllGlobals());

describe('MatchStep', () => {
  it('キーだけで候補を選び、確定して次へ進める', async () => {
    const user = await setup();
    expect(selectedRow()).toHaveTextContent('A');
    expect(screen.getAllByRole('radio')[0]).toBeChecked();
    await user.keyboard('2');
    expect(screen.getAllByRole('radio')[1]).toBeChecked();
    await user.keyboard('{Enter}');
    expect(mocked.chooseFolderImportTarget).toHaveBeenCalledWith(1, {
      contentId: null,
      collectedId: 2
    });
    await waitFor(() => expect(selectedRow()).toHaveTextContent('B'));
    // 次の件では、選びかけを引きずらない
    expect(screen.getAllByRole('radio')[0]).toBeChecked();
    expect(within(screen.getAllByRole('option')[0]).getByRole('checkbox')).toBeChecked();
  });

  it('S で飛ばして次へ、N で新規登録のダイアログを開く', async () => {
    const user = await setup();
    await user.keyboard('s');
    expect(mocked.decideFolderImportItems).toHaveBeenCalledWith([1], 'skip');
    await waitFor(() => expect(selectedRow()).toHaveTextContent('B'));
    await user.keyboard('n');
    expect(onRegisterNew).toHaveBeenCalledWith(rows[1]);
  });

  it('保存できなければ理由を出し、次へ進まない', async () => {
    mocked.chooseFolderImportTarget.mockRejectedValue(
      new Error('この作品には、すでにファイルがあります')
    );
    const user = await setup();
    await user.keyboard('{Enter}');
    expect(await screen.findByText('この作品には、すでにファイルがあります')).toBeInTheDocument();
    expect(selectedRow()).toHaveTextContent('A');
  });

  it('採録待ちの区分では、まるごと選んで新規登録へ回せる。ID も書き出せる', async () => {
    const user = await setup();
    await user.click(screen.getByRole('tab', { name: /採録待ち/ }));
    expect(await screen.findByRole('button', { name: /ID の一覧を書き出す/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '未決定の採録待ちをすべて選ぶ' }));
    expect(screen.getByText('新規登録へ回す 1 件を選択中')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '新規登録へ回す' }));
    expect(onRegisterNew).toHaveBeenCalledWith(null);
  });

  it('採録待ちが設定で直せるときは、詳細に理由と次にすることを出す', async () => {
    rows = [
      {
        ...waiting,
        waitingHint: { message: '「星見ストア」に同じ ID の採録があります', action: '選び直す' }
      }
    ];
    await setup();
    expect(await screen.findByText(/同じ ID の採録があります。選び直す/)).toBeInTheDocument();
    expect(screen.queryByText(/採録も、登録済みの作品もありません/)).not.toBeInTheDocument();
  });

  it('並び順を変えると、その順で読み直す。並びを選ぶキーで一覧は動かない', async () => {
    const user = await setup();
    await user.click(screen.getByRole('combobox', { name: '並び順' }));
    await user.keyboard('{ArrowDown}{Escape}');
    expect(selectedRow()).toHaveTextContent('A');
    await user.click(screen.getByRole('combobox', { name: '並び順' }));
    await user.keyboard('{ArrowDown}{Enter}');
    await waitFor(() =>
      expect(mocked.getFolderImportItems).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'target', page: 1 })
      )
    );
    expect(screen.getByRole('combobox', { name: '並び順' })).toHaveTextContent('一致した作品ごと');
    expect(mocked.chooseFolderImportTarget).not.toHaveBeenCalled();
  });

  it('対象の件数を添えて、確認へ進む', async () => {
    const user = await setup();
    await user.click(screen.getByRole('button', { name: '取り込みの確認へ（12 件）' }));
    expect(onProceed).toHaveBeenCalled();
  });

  it('SP では行を押すと 1 画面で開き、確定すると次の件に移る。一覧へ戻れる', async () => {
    const user = await setup(true);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    await user.click(screen.getByText('A'));
    const screenA = await screen.findByRole('region', { name: '照合の詳細' });
    expect(within(screenA).getByText('A')).toBeInTheDocument();
    await user.click(within(screenA).getByRole('button', { name: /この作品で確定して次へ/ }));
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: '照合の詳細' })).getByText('B')
      ).toBeInTheDocument()
    );
    await user.click(screen.getByRole('button', { name: '一覧へ戻る' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: '照合の詳細' })).not.toBeInTheDocument()
    );
  });
});
