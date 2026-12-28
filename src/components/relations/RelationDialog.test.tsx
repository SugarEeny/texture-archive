import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { RelationDialog } from './RelationDialog';
import { api } from '../../services/api';
import { relationsApi } from '../../services/api/relationsApi';
import { createMockPurchaseContent } from '../../test-utils/mockContent';
import type { RelationValue } from '../../types/contentRelation';

vi.mock('../../services/api', () => ({ api: { getContents: vi.fn() } }));
vi.mock('../../services/api/relationsApi', () => ({
  relationsApi: { findUrlMatches: vi.fn() }
}));

const getContents = vi.mocked(api.getContents);
const findUrlMatches = vi.mocked(relationsApi.findUrlMatches);

const content = (id: number, title: string) =>
  createMockPurchaseContent({ id, title, platformName: 'X', publisherName: '汐見' });

const external: RelationValue = {
  role: 'sequel',
  note: '月額',
  work: null,
  external: { title: '第二話', url: 'https://example.com/2', host: 'example.com' }
};

const match = {
  id: 9,
  title: '第二話（購入済み）',
  thumbnailUrl: null,
  contentTypeId: 'novel',
  platformName: 'FANBOX'
};

function renderDialog(props: Partial<React.ComponentProps<typeof RelationDialog>> = {}) {
  const onSubmit = vi.fn();
  const onOpenChange = vi.fn();
  const element = (next: Partial<React.ComponentProps<typeof RelationDialog>>) => (
    <RelationDialog
      open
      mode={{ type: 'add' }}
      selfIds={[1]}
      relatedIds={[3]}
      onSubmit={onSubmit}
      onOpenChange={onOpenChange}
      {...props}
      {...next}
    />
  );
  const view = render(element({}));
  return {
    onSubmit,
    onOpenChange,
    rerender: (next: Partial<React.ComponentProps<typeof RelationDialog>>) =>
      view.rerender(element(next))
  };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const openUrlTab = () => fireEvent.click(screen.getByRole('tab', { name: 'URL で登録（未所持）' }));

beforeEach(() => {
  getContents.mockReset().mockResolvedValue({
    items: [content(1, '自分'), content(2, '挿絵集'), content(3, '結び済み')],
    totalCount: 3,
    page: 1,
    pageSize: 20,
    totalPages: 1
  });
  findUrlMatches.mockReset().mockResolvedValue([]);
});

describe('RelationDialog 追加', () => {
  it('ライブラリから選ぶと向きの文が出て、値を返して閉じる', async () => {
    const { onSubmit, onOpenChange } = renderDialog();
    expect(screen.getByRole('button', { name: '追加' })).toBeDisabled();
    click('挿絵');
    fireEvent.click(await screen.findByRole('button', { name: /挿絵集/ }));
    expect(screen.getByText('この作品の「挿絵」は「挿絵集」')).toBeInTheDocument();
    expect(screen.getByText('相手の画面では、この作品が「本文」として出ます')).toBeInTheDocument();
    type('メモ（任意）', '第 3 章');
    click('追加');
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'add',
        input: { role: 'illustration', note: '第 3 章', partnerContentId: 2 },
        value: expect.objectContaining({ work: expect.objectContaining({ title: '挿絵集' }) })
      })
    );
  });

  it('自分自身と結び済みの相手は選べない', async () => {
    renderDialog();
    expect(await screen.findByRole('button', { name: /自分.*この作品/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /結び済み.*関連付け済み/ })).toBeDisabled();
  });

  it('URL で登録すると逆向きの文は出ない', async () => {
    const { onSubmit } = renderDialog();
    openUrlTab();
    type('題名', '第二話');
    type('URL', 'example.com/2');
    expect(screen.getByText('この作品の「続き」は「第二話」')).toBeInTheDocument();
    expect(screen.queryByText(/相手の画面では/)).not.toBeInTheDocument();
    click('追加');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].input).toEqual({
      role: 'sequel',
      note: null,
      externalTitle: '第二話',
      externalUrl: 'https://example.com/2'
    });
  });

  it('http(s) でない URL はエラーを出して確定できない', () => {
    renderDialog();
    openUrlTab();
    type('題名', 't');
    type('URL', 'javascript:alert(1)');
    expect(screen.getByText('URL は http(s) の URL で入力してください')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '追加' })).toBeDisabled();
    expect(findUrlMatches).not.toHaveBeenCalled();
  });

  it('URL が登録済みの作品と一致したら、それを選べる', async () => {
    findUrlMatches.mockResolvedValue([match]);
    renderDialog();
    openUrlTab();
    type('URL', 'https://example.com/2');
    expect(await screen.findByText('登録済みの作品があります')).toBeInTheDocument();
    click(/第二話（購入済み）/);
    expect(screen.getByRole('tab', { name: 'ライブラリから選ぶ' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByRole('button', { name: /第二話（購入済み）/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: '追加' })).toBeEnabled();
  });

  it('日本語の変換確定の Enter では送信せず、ふつうの Enter で送信する', async () => {
    const { onSubmit } = renderDialog();
    openUrlTab();
    type('題名', 't');
    type('URL', 'https://example.com/2');
    const field = screen.getByLabelText('題名');
    fireEvent.keyDown(field, { key: 'Enter', isComposing: true });
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
  });

  it('失敗したら閉じずにエラーを出す', async () => {
    const onSubmit = vi.fn().mockRejectedValue(new Error('すでに関連付けています'));
    const { onOpenChange } = renderDialog({ onSubmit });
    fireEvent.click(await screen.findByRole('button', { name: /挿絵集/ }));
    click('追加');
    expect(await screen.findByRole('alert')).toHaveTextContent('すでに関連付けています');
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '追加' })).toBeEnabled();
  });
});

describe('RelationDialog 編集と置き換え', () => {
  it('未所持の編集は、変わった題名と URL だけを patch に入れる', async () => {
    const { onSubmit } = renderDialog({ mode: { type: 'edit', relation: external } });
    expect(screen.getByLabelText('題名')).toHaveValue('第二話');
    expect(screen.getByLabelText('URL')).toHaveValue('https://example.com/2');
    type('題名', '第二話 改');
    expect(screen.getByText('この作品の「続き」は「第二話 改」')).toBeInTheDocument();
    click('保存');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].patch).toEqual({
      role: 'sequel',
      note: '月額',
      externalTitle: '第二話 改'
    });
    expect(onSubmit.mock.calls[0][0].value.external).toEqual({
      title: '第二話 改',
      url: 'https://example.com/2',
      host: 'example.com'
    });
  });

  it('未所持の編集は URL が不正なら確定できず、URL 一致も調べない', () => {
    renderDialog({ mode: { type: 'edit', relation: external } });
    type('URL', 'javascript:1');
    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled();
    expect(findUrlMatches).not.toHaveBeenCalled();
  });

  it('所持の相手の編集は表示だけで、patch は種類とメモ', async () => {
    const owned: RelationValue = {
      role: 'illustration',
      note: null,
      work: {
        ...match,
        volNumber: null,
        progressPercent: 0,
        isCompleted: false,
        uploadState: null
      },
      external: null
    };
    const { onSubmit } = renderDialog({ mode: { type: 'edit', relation: owned } });
    expect(screen.queryByLabelText('題名')).not.toBeInTheDocument();
    expect(screen.getByText('第二話（購入済み）')).toBeInTheDocument();
    click('保存');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].patch).toEqual({ role: 'illustration', note: null });
  });

  it('編集は種類とメモを変えられる', async () => {
    const { onSubmit } = renderDialog({ mode: { type: 'edit', relation: external } });
    expect(screen.getByRole('heading', { name: '関連付けを編集' })).toBeInTheDocument();
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    click('関連');
    click('保存');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      type: 'edit',
      patch: { role: 'related', note: '月額' }
    });
    expect(getContents).not.toHaveBeenCalled();
  });

  it('置き換えは URL の一致を添えて出し、選んで確定する', async () => {
    findUrlMatches.mockResolvedValue([match]);
    const { onSubmit } = renderDialog({ mode: { type: 'replace', relation: external } });
    expect(findUrlMatches).toHaveBeenCalledWith('https://example.com/2');
    const found = await screen.findByRole('button', { name: /第二話（購入済み）.*URL が一致/ });
    fireEvent.click(found);
    click('置き換える');
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      type: 'replace',
      patch: { role: 'sequel', note: '月額', partnerContentId: 9 }
    });
  });
});

describe('RelationDialog 保存中', () => {
  /** 保存を止めたまま保存中にする */
  async function startSaving() {
    let reject!: (error: Error) => void;
    const onSubmit = vi.fn(() => new Promise<void>((_, r) => (reject = r)));
    const view = renderDialog({ onSubmit, mode: { type: 'edit', relation: external } });
    // Radix は外側クリックの監視をマウントの次の tick で始める
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    click('保存');
    return { ...view, fail: () => act(async () => reject(new Error('保存に失敗'))) };
  }

  it('Esc と背景クリックでは閉じない', async () => {
    const { onOpenChange } = await startSaving();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('保存していなければ Esc で閉じる', () => {
    const { onOpenChange } = renderDialog();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('戻るでは閉じ、その後の失敗は画面上部で知らせる', async () => {
    const { onOpenChange, rerender, fail } = await startSaving();
    act(() => history.back());
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    rerender({ open: false });
    await fail();
    expect(screen.getByText('保存に失敗')).toBeInTheDocument();
  });

  it('閉じた後に開き直しても、前の保存の結果で閉じたり汚したりしない', async () => {
    const { onOpenChange, rerender, fail } = await startSaving();
    rerender({ open: false });
    rerender({ open: true });
    expect(screen.getByRole('button', { name: '保存' })).toBeEnabled();
    await fail();
    expect(onOpenChange).not.toHaveBeenCalled();
    expect(screen.queryByText('保存できませんでした')).not.toBeInTheDocument();
  });
});
