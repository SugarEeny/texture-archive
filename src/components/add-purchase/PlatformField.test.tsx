import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MasterDataContext } from '../../contexts/MasterContext';
import { ApiError } from '../../services/apiFetch';
import type { MasterData, PlatformType } from '../../services/api';
import { PlatformField } from './PlatformField';

const createPlatform = vi.hoisted(() => vi.fn());
vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api')>();
  return { ...actual, api: { ...actual.api, createPlatform } };
});

type Platforms = MasterData['platforms'];
const platform = (id: string, name: string, type: PlatformType) =>
  ({ id, name, type }) as Platforms[number];

const baseMaster: MasterData = {
  contentTypes: [],
  archiveTypes: [],
  archiveTypeAssignments: [],
  maturityRatings: [],
  creatorTypes: [],
  platforms: [],
  creatorsWithId: []
};

/** 登録すると一覧に増えるマスタと、選んだ値を持つ親 */
function Harness({ kind, initial }: { kind?: PlatformType; initial: Platforms }) {
  const [platforms, setPlatforms] = useState(initial);
  const [value, setValue] = useState<number | ''>('');
  const refresh = async () => {
    const created = createPlatform.mock.calls.at(-1)?.[0];
    if (created) setPlatforms((prev) => [...prev, platform('9', created.name, created.type)]);
  };
  return (
    <MasterDataContext.Provider value={{ ...baseMaster, platforms, isLoaded: true, refresh }}>
      <PlatformField
        value={value}
        onChange={setValue}
        platforms={platforms}
        platformTypeFilter={kind}
      />
      <output>{String(value)}</output>
    </MasterDataContext.Provider>
  );
}

const combobox = () => screen.getByRole('combobox', { name: 'プラットフォーム' });

async function openDialog() {
  await userEvent.click(combobox());
  await userEvent.click(screen.getByRole('option', { name: '新規登録' }));
  return screen.findByLabelText('名前');
}

describe('PlatformField', () => {
  beforeEach(() => {
    createPlatform.mockReset();
    createPlatform.mockResolvedValue({ id: 9 });
  });

  it('その場で登録すると、その画面の種類で作られて欄で選ばれる', async () => {
    render(<Harness kind='subscription' initial={[]} />);
    expect(screen.getByText('まだ登録がありません。欄を開くと登録できます')).toBeInTheDocument();
    const input = await openDialog();
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'サブスクリプションのプラットフォームとして登録します'
    );
    await userEvent.type(input, '  サイトA ');
    await userEvent.click(screen.getByRole('button', { name: '登録して選ぶ' }));

    await waitFor(() => expect(screen.queryByLabelText('名前')).not.toBeInTheDocument());
    expect(createPlatform).toHaveBeenCalledWith({ name: 'サイトA', type: 'subscription' });
    expect(screen.getByRole('status')).toHaveTextContent('9');
    expect(combobox()).toHaveTextContent('サイトA');
    expect(screen.queryByText(/まだ登録がありません/)).not.toBeInTheDocument();
  });

  // 選択欄は閉じるときに自分へフォーカスを戻すので、先にダイアログを開くと奪い返される
  it('ダイアログを開くと名前の欄にフォーカスがあり、閉じると選択欄へ戻る', async () => {
    render(<Harness kind='purchase' initial={[]} />);
    const input = await openDialog();
    await waitFor(() => expect(input).toHaveFocus());
    await new Promise((r) => setTimeout(r, 20));
    expect(input).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    await waitFor(() => expect(combobox()).toHaveFocus());
  });

  it('Enter でも登録できる', async () => {
    render(<Harness kind='purchase' initial={[]} />);
    await userEvent.type(await openDialog(), 'サイトA{Enter}');
    await waitFor(() =>
      expect(createPlatform).toHaveBeenCalledWith({ name: 'サイトA', type: 'purchase' })
    );
  });

  it('欄で選べる名前と同じなら、送らずに一覧から選ぶよう案内する', async () => {
    render(<Harness kind='purchase' initial={[platform('1', 'サイトA', 'subscription')]} />);
    await userEvent.type(await openDialog(), 'サイトA{Enter}');
    expect(
      screen.getByText('同じ名前がすでにあります。一覧から選んでください')
    ).toBeInTheDocument();
    expect(createPlatform).not.toHaveBeenCalled();
  });

  it('別の種類に同じ名前があるときは、その種類を伝える', async () => {
    render(<Harness kind='subscription' initial={[platform('1', 'サイトA', 'purchase')]} />);
    await userEvent.type(await openDialog(), 'サイトA{Enter}');
    expect(screen.getByText(/「買い切り」に登録済みの名前です/)).toBeInTheDocument();
    expect(createPlatform).not.toHaveBeenCalled();
  });

  it('サーバーが断ったときは理由を出し、入力を残す', async () => {
    createPlatform.mockRejectedValue(new ApiError(409, '別名として使われています'));
    render(<Harness kind='purchase' initial={[]} />);
    const input = await openDialog();
    await userEvent.type(input, 'サイトA{Enter}');
    expect(await screen.findByText('別名として使われています')).toBeInTheDocument();
    expect(input).toHaveValue('サイトA');
    expect(screen.getByRole('button', { name: '登録して選ぶ' })).toBeEnabled();
  });

  it('取り消すと何も登録せず、選んでいた値も変わらない', async () => {
    render(<Harness kind='purchase' initial={[platform('1', 'サイトA', 'purchase')]} />);
    await userEvent.click(combobox());
    await userEvent.click(screen.getByRole('option', { name: 'サイトA' }));
    await userEvent.type(await openDialog(), 'サイトB');
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(createPlatform).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('1');
  });

  it('種類が決まらない画面では登録の項目を出さない', async () => {
    render(<Harness initial={[platform('1', 'サイトA', 'purchase')]} />);
    await userEvent.click(combobox());
    expect(screen.queryByRole('option', { name: '新規登録' })).not.toBeInTheDocument();
  });
});
