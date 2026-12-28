import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { resetInboxCountsForTest } from '../utils/inboxCountsStore';
import { createMockPublisherInboxItem as mk } from '../test-utils/mockPublisherInboxItem';

vi.mock('../services/api', () => ({
  api: {
    getInboxPublishers: vi.fn(),
    getPublishers: vi.fn(),
    rememberSitePublisher: vi.fn(),
    createPublisher: vi.fn(),
    getInboxCounts: vi.fn(),
    deletePublisherProfile: vi.fn(),
    deletePublisherProfiles: vi.fn()
  }
}));

import { api } from '../services/api';
import InboxPublishersPage from './InboxPublishersPage';

const mockList = vi.mocked(api.getInboxPublishers);
const mockOptions = vi.mocked(api.getPublishers);
const mockRemember = vi.mocked(api.rememberSitePublisher);
const mockCreate = vi.mocked(api.createPublisher);
const mockCounts = vi.mocked(api.getInboxCounts);
const mockDelete = vi.mocked(api.deletePublisherProfile);
const mockDeleteMany = vi.mocked(api.deletePublisherProfiles);

const cand = (id: number, name = `P${id}`) => ({ id, name, via: 'name' as const });
const pub = (id: number, name: string) =>
  ({ id, name, nameReading: null, iconPath: null, aliases: [] }) as never;

const A = mk({
  profileId: 1,
  externalId: 'a',
  name: 'アルファ社',
  candidate: cand(5, '本家アルファ')
});
const B = mk({ profileId: 2, externalId: 'b', name: 'ベータ社', candidate: cand(6, '本家ベータ') });
const C = mk({ profileId: 3, externalId: 'c', name: 'ガンマ社' });
const DONE = mk({
  profileId: 4,
  externalId: 'd',
  name: '済みの社',
  remembered: { id: 9, name: '本家済み' }
});

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/inbox/publishers']}>
      <InboxPublishersPage />
    </MemoryRouter>
  );
}

beforeEach(() => {
  resetInboxCountsForTest();
  vi.clearAllMocks();
  localStorage.clear();
  vi.stubGlobal(
    'matchMedia',
    vi
      .fn()
      .mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })
  );
  mockList.mockResolvedValue({ items: [A, B, C, DONE] });
  mockOptions.mockResolvedValue([pub(5, '本家アルファ'), pub(6, '本家ベータ'), pub(9, '本家済み')]);
  mockRemember.mockResolvedValue(undefined as never);
  mockDelete.mockResolvedValue(undefined as never);
  mockDeleteMany.mockResolvedValue(undefined as never);
  mockCounts.mockResolvedValue({ metadata: 0, creators: 0, publishers: 3 });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('InboxPublishersPage（PC）', () => {
  it('読み込み中はスピナーを出す', async () => {
    mockList.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(await screen.findByTestId('loading-spinner')).toBeInTheDocument();
  });

  it('取得に失敗したらエラーを出す', async () => {
    mockList.mockRejectedValue(new Error('boom'));
    renderPage();
    expect(await screen.findByText(/パブリッシャーの取得に失敗|boom/)).toBeInTheDocument();
  });

  it('1 件も無ければ none の空の状態', async () => {
    mockList.mockResolvedValue({ items: [] });
    renderPage();
    expect(await screen.findByText('取り込めるパブリッシャーはまだありません')).toBeInTheDocument();
  });

  it('既定は未確定だけを出し、見出しの件数は未確定の数', async () => {
    renderPage();
    expect(await screen.findByText('アルファ社')).toBeInTheDocument();
    expect(screen.queryByText('済みの社')).not.toBeInTheDocument();
    expect(screen.getByText('対応の無いパブリッシャー 3 件')).toBeInTheDocument();
    expect(screen.getByText('確定・削除した行は一覧から消えます。')).toBeInTheDocument();
  });

  it('確定で行が消え、一覧と件数が取り直される', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('アルファ社');
    await act(async () => {});
    mockCounts.mockClear();
    mockList.mockClear();
    mockList.mockResolvedValue({ items: [B, C] });
    await user.click(screen.getAllByRole('button', { name: '確定' })[0]);
    await waitFor(() => expect(screen.queryByText('アルファ社')).not.toBeInTheDocument());
    expect(mockRemember).toHaveBeenCalledWith({
      platformId: 1,
      publisherExternalId: 'a',
      publisherId: 5
    });
    await waitFor(() => expect(mockCounts).toHaveBeenCalled());
    await waitFor(() => expect(mockList).toHaveBeenCalled());
  });

  it('まとめて確定は候補のある行だけを対象にし、進捗を出す', async () => {
    const user = userEvent.setup();
    let release: () => void = () => {};
    mockRemember.mockImplementationOnce(
      () => new Promise((r) => (release = () => r(undefined as never)))
    );
    renderPage();
    await screen.findByText('アルファ社');
    await act(async () => {});
    await user.click(screen.getByRole('button', { name: '候補のある 2 件をまとめて確定' }));
    expect(await screen.findByText('0 / 2 件を確定')).toBeInTheDocument();
    await act(async () => release());
    await waitFor(() => expect(mockRemember).toHaveBeenCalledTimes(2));
    expect(mockRemember.mock.calls.map((c) => c[0].publisherExternalId)).toEqual(['a', 'b']);
  });

  it('候補なしの行は「で作る」→ 作成 → 確定できる', async () => {
    const user = userEvent.setup();
    mockCreate.mockResolvedValue({
      id: 20,
      name: 'ガンマ社',
      nameReading: null,
      iconPath: null,
      aliases: []
    } as never);
    renderPage();
    await screen.findByText('ガンマ社');
    await act(async () => {});
    await user.click(screen.getByRole('button', { name: '「ガンマ社」で作る' }));
    expect(await screen.findByText('新しく作成')).toBeInTheDocument();
    expect(mockCreate).toHaveBeenCalledWith({ name: 'ガンマ社' });
    const confirms = screen.getAllByRole('button', { name: '確定' });
    await user.click(confirms[confirms.length - 1]);
    await waitFor(() =>
      expect(mockRemember).toHaveBeenCalledWith({
        platformId: 1,
        publisherExternalId: 'c',
        publisherId: 20
      })
    );
  });

  it('「確定済みも表示」で確定済みの行が出る', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('アルファ社');
    await user.click(screen.getByRole('switch', { name: '確定済みも表示' }));
    expect(await screen.findByText('済みの社')).toBeInTheDocument();
  });

  it('検索で絞り込み、0 件なら filtered。検索を消すと戻る', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('アルファ社');
    const input = screen.getByPlaceholderText('名前で検索');
    await user.type(input, 'ベータ');
    await waitFor(() => expect(screen.queryByText('アルファ社')).not.toBeInTheDocument());
    expect(screen.getByText('ベータ社')).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, 'zzzz');
    expect(await screen.findByText('条件に合うパブリッシャーはいません')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '検索を消す' }));
    expect(await screen.findByText('アルファ社')).toBeInTheDocument();
  });

  it('未確定が無ければ allDone', async () => {
    mockList.mockResolvedValue({ items: [DONE] });
    renderPage();
    expect(await screen.findByText('すべて確定済みです')).toBeInTheDocument();
  });
});

describe('InboxPublishersPage（削除・PC）', () => {
  async function ready() {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('アルファ社');
    await act(async () => {});
    return user;
  }

  it('1 件削除: 確認の文面 → 確定で API を呼び、一覧を取り直す', async () => {
    const user = await ready();
    mockList.mockClear();
    mockList.mockResolvedValue({ items: [B, C] });
    await user.click(screen.getAllByRole('button', { name: '届いたプロフィールを削除' })[0]);
    expect(
      await screen.findByText(/アルファ社（.*）の届いたプロフィールを削除します。/)
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '削除' }));
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(1));
    await waitFor(() => expect(mockList).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('アルファ社')).not.toBeInTheDocument());
  });

  it('キャンセルでは API を呼ばない', async () => {
    const user = await ready();
    await user.click(screen.getAllByRole('button', { name: '届いたプロフィールを削除' })[0]);
    await user.click(await screen.findByRole('button', { name: 'キャンセル' }));
    expect(mockDelete).not.toHaveBeenCalled();
    expect(screen.getByText('アルファ社')).toBeInTheDocument();
  });

  it('確定済みも表示すると、確定済みの行にも削除が出る', async () => {
    const user = await ready();
    await user.click(screen.getByRole('switch', { name: '確定済みも表示' }));
    expect(await screen.findByText('済みの社')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '届いたプロフィールを削除' })).toHaveLength(4);
  });

  it('選択モード: 2 件選んで削除 → ids で API を呼び、モードを抜ける', async () => {
    const user = await ready();
    await user.click(screen.getByRole('button', { name: '選択' }));
    expect(screen.getByText('0件選択中')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '確定' })).toBeNull();
    expect(screen.queryByTestId('publisher-confirm-all-bar')).toBeNull();
    await user.click(screen.getByRole('checkbox', { name: 'アルファ社を選択' }));
    await user.click(screen.getByRole('checkbox', { name: 'ガンマ社を選択' }));
    expect(screen.getByText('2件選択中')).toBeInTheDocument();
    mockList.mockResolvedValue({ items: [B] });
    await user.click(screen.getByRole('button', { name: '削除' }));
    expect(await screen.findByText('選んだ 2 件のプロフィールを削除')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '2 件を削除' }));
    await waitFor(() => expect(mockDeleteMany).toHaveBeenCalledWith([1, 3]));
    await waitFor(() => expect(screen.queryByText('2件選択中')).toBeNull());
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('削除に失敗したらエラー帯に出し、行は残る', async () => {
    mockDelete.mockRejectedValue(new Error('削除できません'));
    const user = await ready();
    await user.click(screen.getAllByRole('button', { name: '届いたプロフィールを削除' })[0]);
    await user.click(await screen.findByRole('button', { name: '削除' }));
    expect(await screen.findByText('削除できません')).toBeInTheDocument();
    expect(screen.getByText('アルファ社')).toBeInTheDocument();
  });
});
