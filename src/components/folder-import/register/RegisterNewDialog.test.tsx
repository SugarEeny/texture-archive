import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';

vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: { id: number }[];
    itemContent: (index: number, item: unknown) => ReactNode;
  }) => (
    <div>
      {data.map((item, index) => (
        <div key={item.id}>{itemContent(index, item)}</div>
      ))}
    </div>
  )
}));
vi.mock('@/services/api', () => ({
  api: {
    getPublishers: vi.fn(),
    getCreators: vi.fn(),
    getFolderImportItems: vi.fn(),
    registerFolderImportItemsAsNew: vi.fn()
  }
}));

import { api } from '@/services/api';
import { makeImportItem } from '@/test-utils/folderImportFixtures';
import type { FolderImportListDto } from '@/types/folderImport';
import { RegisterNewDialog, type RegisterNewSource } from './RegisterNewDialog';

const register = vi.mocked(api.registerFolderImportItemsAsNew);
const waiting = makeImportItem({ id: 1, name: '98765702', matchKind: 'waiting' });
const none = makeImportItem({
  id: 2,
  name: '夏の庭_2024',
  parsedTitle: '夏の庭',
  matchKind: 'none'
});
const picked: RegisterNewSource = {
  count: 2,
  items: [waiting, none],
  all: null,
  toSelection: () => ({ selection: { ids: [1, 2] }, expected: { waiting: 1, none: 1 } })
};

function setup(source = picked, canUsePublisher = true) {
  const props = { onClose: vi.fn(), onRegistered: vi.fn() };
  render(<RegisterNewDialog source={source} canUsePublisher={canUsePublisher} {...props} />);
  return { ...props, user: userEvent.setup() };
}
const submit = () => screen.getByRole('button', { name: /件を新規登録へ回す/ });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getPublishers).mockResolvedValue([
    { id: 7, name: '月灯り工房', usageCount: 42, aliases: [] }
  ] as never);
  vi.mocked(api.getCreators).mockResolvedValue([]);
  register.mockResolvedValue(2);
});

describe('RegisterNewDialog', () => {
  it('候補からサークルを選び、直した題名だけを送る', async () => {
    const { user, onRegistered } = setup();
    expect(submit()).toBeDisabled();
    await user.type(screen.getByLabelText('サークルの名前'), '月灯');
    await user.click(await screen.findByRole('button', { name: /月灯り工房/ }));
    const title = screen.getByLabelText('夏の庭_2024の題名');
    expect(title).toHaveValue('夏の庭');
    await user.type(title, ' 2024');
    await user.click(submit());
    expect(register).toHaveBeenCalledWith({
      selection: { ids: [1, 2] },
      expected: { waiting: 1, none: 1 },
      owner: { kind: 'publisher', id: 7, name: '月灯り工房' },
      titles: [{ id: 2, title: '夏の庭 2024' }]
    });
    await waitFor(() => expect(onRegistered).toHaveBeenCalled());
  });

  it('不明を選べば、名前なしで登録できる', async () => {
    const { user } = setup();
    await user.click(screen.getByRole('radio', { name: '不明' }));
    await user.click(submit());
    expect(register.mock.calls[0][0].owner).toEqual({ kind: 'unknown' });
  });

  it('購入以外が混ざっていれば、サークルは選べない', () => {
    setup(picked, false);
    expect(screen.queryByRole('radio', { name: 'サークル' })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: '作者' })).toBeChecked();
  });

  it('保存できなければ理由を出し、入力を残して閉じない', async () => {
    register.mockRejectedValue(new Error('一覧の内容が変わりました'));
    const { user, onRegistered } = setup();
    await user.click(screen.getByRole('radio', { name: '不明' }));
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('一覧の内容が変わりました');
    expect(onRegistered).not.toHaveBeenCalled();
    expect(submit()).toBeEnabled();
  });

  it('区分まるごとのときは、題名をサーバーから読む', async () => {
    vi.mocked(api.getFolderImportItems).mockResolvedValue({
      items: [waiting, { ...none, matchKind: 'waiting', decision: 'skip' }],
      total: 2150,
      selected: 0,
      byKind: {}
    } as unknown as FolderImportListDto);
    setup({
      count: 2140,
      items: [],
      all: { kind: 'waiting', q: '', scanId: null, count: 2140 },
      toSelection: () => ({ selection: { kind: 'waiting' }, expected: { waiting: 2140 } })
    });
    expect(await screen.findByLabelText('98765702の題名')).toBeInTheDocument();
    expect(screen.queryByLabelText('夏の庭_2024の題名')).not.toBeInTheDocument();
    expect(submit()).toHaveTextContent('2,140 件を新規登録へ回す');
  });
});
