import { describe, expect, it, vi, beforeEach } from 'vitest';
import { resetInboxCountsForTest } from '../utils/inboxCountsStore';
import { getClientId, resetClientIdForTest } from '../utils/clientId';
import {
  enableServerEvents,
  resetServerEventsForTest,
  setEventSourceFactoryForTest,
  type ServerEventSourceLike
} from '../utils/serverEventsStore';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { createMockPurchaseContent } from '../test-utils/mockContent';
import { resetCollectedResolvedForTest } from '../utils/collected/collectedResolvedCache';
import type { CollectedItem } from '../services/api/inboxApi';

// list 版 Virtuoso は jsdom で高さを測れず 0 件しか描かないため、素のリストにモックする
// （CollectedList.test.tsx と同じ作法）
vi.mock('react-virtuoso', () => ({
  Virtuoso: ({
    data,
    itemContent
  }: {
    data: unknown[];
    itemContent: (i: number, item: unknown) => React.ReactNode;
  }) => (
    <div data-testid='virtuoso'>
      {data.map((item, i) => (
        <div key={i}>{itemContent(i, item)}</div>
      ))}
    </div>
  )
}));

const mockNavigate = vi.fn();
const mockInboxCounts = vi.fn().mockResolvedValue({ metadata: 3, creators: 29, publishers: 0 });
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return { ...actual, useNavigate: () => mockNavigate };
});

vi.mock('../services/api', () => ({
  api: {
    getCollectedList: vi.fn(),
    getCollectedTotal: vi.fn(),
    getCollectedResolved: vi.fn(),
    getCollectedCandidates: vi.fn(),
    attachCollected: vi.fn(),
    getCollected: vi.fn(),
    getContents: vi.fn(),
    deleteCollected: vi.fn(),
    deleteCollectedBatch: vi.fn(),
    previewCollectedDelete: vi.fn(),
    getCollectedFiles: vi.fn(),
    buildCollectedFileUrl: (id: number, index: number) =>
      `/api/inbox/collected/${id}/files/${index}`,
    deleteCollectedFiles: vi.fn(),
    discardCollectedPendingFiles: vi.fn(),
    // サイドバー・パンくずの件数（メタデータ / 決済 / プラン）
    getInboxCounts: () => mockInboxCounts()
  }
}));

vi.mock('../contexts/useMasterData', () => ({
  useMasterData: () => ({
    isLoaded: true,
    contentTypes: [],
    archiveTypes: [],
    archiveTypeAssignments: [],
    maturityRatings: [],
    creatorTypes: [],
    platforms: [
      { id: '3', name: 'サイトA', type: 'purchase' as const },
      { id: '4', name: 'サイトB', type: 'social_media' as const },
      { id: '5', name: 'サイトC', type: 'subscription' as const }
    ],
    publishers: [],
    creators: [],
    creatorsWithId: [],
    refresh: vi.fn()
  })
}));

// 作品ピッカーのサムネはアップロードキュー Context を読む（ContentPickerDialog.test と同じ扱い）
vi.mock('../hooks/useProcessingStatus', () => ({ useProcessingStatus: () => null }));

import { api } from '../services/api';
import InboxPage from './InboxPage';

const mockList = vi.mocked(api.getCollectedList);
const mockTotal = vi.mocked(api.getCollectedTotal);
const mockResolved = vi.mocked(api.getCollectedResolved);
const mockCandidates = vi.mocked(api.getCollectedCandidates);
const mockAttach = vi.mocked(api.attachCollected);
const mockGetCollected = vi.mocked(api.getCollected);
const mockContents = vi.mocked(api.getContents);
const mockDelete = vi.mocked(api.deleteCollected);
const mockDeleteBatch = vi.mocked(api.deleteCollectedBatch);
const mockPreviewDelete = vi.mocked(api.previewCollectedDelete);
const mockGetFiles = vi.mocked(api.getCollectedFiles);
const mockDeleteFiles = vi.mocked(api.deleteCollectedFiles);

function item(id: number, title: string, over: Partial<CollectedItem> = {}): CollectedItem {
  return {
    id,
    platformId: 3,
    platform: 'サイトA',
    platformProvisional: false,
    externalId: `RJ0${id}`,
    url: 'https://example.test',
    payload: { title, creators: [], tagNames: [] },
    missing: [],
    articleBodyLength: null,
    hasThumbnail: true,
    thumbnailUrl: `/api/inbox/collected/${id}/thumbnail`,
    linkedContent: null,
    moduleVersion: 1,
    collectedAt: '2026-09-01T00:00:00.000Z',
    receivedAt: '2026-09-01T00:00:00.000Z',
    purchased: false,
    fileSetGroups: [],
    ...over
  };
}

function resolvedOf(collected: CollectedItem) {
  return {
    collected,
    articleBody: null,
    resolved: {
      creators: [],
      primaryCreator: null,
      tags: [],
      publisher: null,
      series: null,
      workFormat: null,
      ageRating: null
    },
    linkedContent: null,
    purchase: null,
    planSuggestion: null,
    hasDescription: null,
    hasListPrice: null,
    hasPaidPrice: null,
    hasCollectedArticle: null
  };
}

class FakeEventSource implements ServerEventSourceLike {
  readyState = 0;
  close = vi.fn();
  private listeners = new Map<string, Array<(ev: Event) => void>>();
  addEventListener(type: string, l: (ev: Event) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
  }
  fire(type: string, ev: Event): void {
    for (const l of this.listeners.get(type) ?? []) l(ev);
  }
}
let source: FakeEventSource;
const fireInbox = (origins: Array<string | null>) =>
  act(() => {
    source.fire('inbox', new MessageEvent('inbox', { data: JSON.stringify({ origins }) }));
  });

async function renderPage() {
  await act(async () => {
    render(
      <MemoryRouter>
        <InboxPage />
      </MemoryRouter>
    );
  });
  return { user: userEvent.setup() };
}

beforeEach(() => {
  resetServerEventsForTest();
  resetClientIdForTest();
  source = new FakeEventSource();
  setEventSourceFactoryForTest(() => source);
  enableServerEvents();
  resetInboxCountsForTest();
  resetCollectedResolvedForTest();
  mockNavigate.mockReset();
  mockInboxCounts.mockClear();
  mockList.mockReset();
  mockTotal.mockReset();
  mockTotal.mockResolvedValue(2);
  mockResolved.mockReset();
  mockCandidates.mockReset();
  mockAttach.mockReset();
  mockGetCollected.mockReset();
  mockContents.mockReset();
  mockDelete.mockReset();
  mockDeleteBatch.mockReset();
  mockPreviewDelete.mockReset();
  mockDelete.mockResolvedValue({ deleted: 1 });
  mockDeleteBatch.mockResolvedValue({ deleted: 2 });
  mockPreviewDelete.mockResolvedValue({ total: 2, linked: 0, purchased: 0 });
  mockList.mockResolvedValue({
    items: [item(1, '魔女の旅'), item(2, '海の家', { platformId: 4, platform: 'サイトB' })],
    total: 2,
    page: 1,
    pageSize: 100,
    counts: { all: 2, unlinked: 2, linked: 0, broken: 0 }
  });
  mockResolved.mockImplementation(async (id: number) =>
    resolvedOf(item(id, id === 1 ? '魔女の旅' : '海の家'))
  );
  mockCandidates.mockResolvedValue({ candidates: [] });
  mockContents.mockResolvedValue({
    items: [createMockPurchaseContent({ id: 5, title: '作品ベータ' })],
    page: 1,
    pageSize: 60,
    totalCount: 1,
    totalPages: 1
  });
});

describe('InboxPage', () => {
  it('件数付きの切り替えは置かず、見出し「作品の取り込み」を出す（SP は sr-only）', async () => {
    await renderPage();
    expect(screen.queryByRole('navigation', { name: '取り込みの種類' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '作品の取り込み' })).toHaveClass(
      'max-lg:sr-only'
    );
    expect(screen.queryByRole('link', { name: /決済の取り込み/ })).not.toBeInTheDocument();
  });

  it('一覧と右パネルが出る', async () => {
    await renderPage();
    expect(await screen.findByText('海の家')).toBeInTheDocument();
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /商品ページを開く/ })).toBeInTheDocument();
  });

  it('先頭が自動選択され、右パネルに題名が出る', async () => {
    await renderPage();
    await screen.findByText('海の家');
    // 右パネルの見出し（h1 の「作品の取り込み」とは別要素）にも題名が出る
    expect(screen.getAllByText('魔女の旅')).toHaveLength(2);
  });

  it('行を押すとパネルが切り替わる', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByText('海の家'));
    await waitFor(() => expect(screen.getAllByText('海の家')).toHaveLength(2));
  });

  it('「作品を作る」でプラットフォームの種別に応じた追加ページへ採録 id 付きで飛ぶ', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByRole('button', { name: '作品を作る' }));
    expect(mockNavigate).toHaveBeenCalledWith('/contents/add/purchase?collected=1');
  });

  it('受信中の採録は「作品を作る」が押せず、遷移もしない', async () => {
    mockList.mockResolvedValue({
      items: [
        item(1, '受信中の作品', {
          fileSetGroups: [
            {
              kind: 'images',
              complete: null,
              pending: {
                setId: 1,
                kind: 'images',
                fileCount: 1,
                totalBytes: 10,
                createdAt: '2026-09-24T10:45:00.000Z',
                active: true,
                stale: false
              }
            }
          ]
        })
      ],
      total: 1,
      page: 1,
      pageSize: 100,
      counts: { all: 1, unlinked: 1, linked: 0, broken: 0 }
    });
    mockGetFiles.mockResolvedValue({ groups: [] });
    const { user } = await renderPage();
    await waitFor(() => expect(screen.getAllByText('受信中の作品')).toHaveLength(2));
    const button = screen.getByRole('button', { name: '作品を作る' });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('「既存作品へ」→ ピッカーで選ぶと編集ページへ採録 id 付きで飛ぶ', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByRole('button', { name: '既存作品へ' }));
    await user.click(await screen.findByRole('button', { name: /作品ベータ/ }));

    expect(mockNavigate).toHaveBeenCalledWith('/contents/5/edit/purchase?collected=1');
  });

  it('ピッカーの履歴を巻き戻した後で編集ページへ遷移する（開いたまま先に遷移しない）', async () => {
    // 先に遷移すると、後から来る巻き戻しの go が遷移先を打ち消す
    window.history.pushState({}, '');
    const depthAtNavigate: number[] = [];
    mockNavigate.mockImplementation(() => {
      depthAtNavigate.push(
        (window.history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0
      );
    });
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByRole('button', { name: '既存作品へ' }));
    // ピッカーは UnifiedModal なので開いた時点で履歴スタックに 1 段積まれている
    await user.click(await screen.findByRole('button', { name: /作品ベータ/ }));

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(1));
    expect(depthAtNavigate).toEqual([0]);
  });

  it('「採用」で attach → getCollected の順に呼び、行が差し替わる', async () => {
    mockCandidates.mockResolvedValue({
      candidates: [{ contentId: 9, title: '候補の作品', thumbnailUrl: null, score: 0.9 }]
    });
    mockAttach.mockResolvedValue({ outcome: 'linked' } as never);
    const refreshed = item(1, '魔女の旅（改）', {
      linkedContent: { id: 9, title: '候補の作品', deletedAt: null }
    });
    mockGetCollected.mockResolvedValue(refreshed);

    const { user } = await renderPage();
    await screen.findByText('候補の作品');

    await user.click(screen.getByRole('button', { name: '採用' }));

    await waitFor(() =>
      expect(mockAttach).toHaveBeenCalledWith({
        platform: 'サイトA',
        externalId: 'RJ01',
        contentId: 9,
        recordPurchase: false
      })
    );
    await waitFor(() => expect(mockGetCollected).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.getAllByText('魔女の旅（改）')).toHaveLength(2));
  });

  it('空状態（絞り込みあり）で「絞り込みを外す」を押すと既定の絞り込みへ戻る', async () => {
    mockList.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      pageSize: 100,
      counts: { all: 0, unlinked: 0, linked: 0, broken: 0 }
    });
    const { user } = await renderPage();
    // 既定の絞り込み（status='unlinked'）のままなら「まだありません」（能動的な絞り込みではない）
    await screen.findByText('採録はまだありません');

    // 状態の絞り込みは「絞り込み」ドロワーの中。選んだら即反映なので閉じて一覧へ戻る
    await user.click(screen.getByRole('button', { name: '絞り込み' }));
    await user.click(await screen.findByRole('radio', { name: /すべて/ }));
    await user.keyboard('{Escape}');
    await screen.findByText('条件に合う採録がありません');
    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ linked: expect.anything() })
      )
    );

    await user.click(screen.getByRole('button', { name: '絞り込みを外す' }));
    await waitFor(() =>
      expect(mockList).toHaveBeenLastCalledWith(expect.objectContaining({ linked: false }))
    );
  });

  it('プラットフォームの種別が分からなければエラー帯を出す', async () => {
    mockList.mockResolvedValue({
      items: [item(1, '謎の採録', { platformId: 999, platform: '不明サイト' })],
      total: 1,
      page: 1,
      pageSize: 100,
      counts: { all: 1, unlinked: 1, linked: 0, broken: 0 }
    });
    const { user } = await renderPage();
    // 題名は行と右パネルの両方に出る（先頭自動選択のため）
    await waitFor(() => expect(screen.getAllByText('謎の採録')).toHaveLength(2));

    await user.click(screen.getByRole('button', { name: '作品を作る' }));
    expect(
      await screen.findByText(/プラットフォーム「不明サイト」の種別が分かりません/)
    ).toBeInTheDocument();
  });

  describe('作品ファイル節', () => {
    const completeSet = {
      setId: 7,
      kind: 'images' as const,
      fileCount: 3,
      totalBytes: 3000,
      completedAt: '2026-09-20T00:00:00.000Z',
      imported: null
    };

    it('作品ファイルのある採録を選ぶと、右パネルに節が出て詳細を取りに行く', async () => {
      mockList.mockResolvedValue({
        items: [
          item(1, '魔女の旅', {
            fileSetGroups: [{ kind: 'images', complete: completeSet, pending: null }]
          })
        ],
        total: 1,
        page: 1,
        pageSize: 100,
        counts: { all: 1, unlinked: 1, linked: 0, broken: 0 }
      });
      mockGetFiles.mockResolvedValue({
        groups: [
          { kind: 'images', complete: { ...completeSet, files: [], missing: [] }, pending: null }
        ]
      });

      await renderPage();

      expect(await screen.findByText('作品ファイル')).toBeInTheDocument();
      expect(mockGetFiles).toHaveBeenCalledWith(1);
    });

    // 削除の後は一覧の行も最新にする（右パネルと左の一覧を食い違わせない）
    it('削除を確定すると採録を取り直して一覧の行を差し替える', async () => {
      const before = item(1, '魔女の旅', {
        fileSetGroups: [{ kind: 'images', complete: completeSet, pending: null }]
      });
      mockList.mockResolvedValue({
        items: [before],
        total: 1,
        page: 1,
        pageSize: 100,
        counts: { all: 1, unlinked: 1, linked: 0, broken: 0 }
      });
      mockGetFiles.mockResolvedValue({
        groups: [
          { kind: 'images', complete: { ...completeSet, files: [], missing: [] }, pending: null }
        ]
      });
      mockDeleteFiles.mockResolvedValue(undefined);
      mockGetCollected.mockResolvedValue({
        ...before,
        fileSetGroups: []
      });

      const { user } = await renderPage();
      await screen.findByText('作品ファイル');
      await user.click(screen.getByRole('button', { name: '削除' }));
      await user.click(await screen.findByRole('button', { name: '削除する' }));

      await waitFor(() => expect(mockDeleteFiles).toHaveBeenCalledWith(1, 7));
      await waitFor(() => expect(mockGetCollected).toHaveBeenCalledWith(1));
      await waitFor(() => expect(screen.queryByText('作品ファイル')).not.toBeInTheDocument());
    });
  });

  describe('基本欄の日付ラベル', () => {
    // collectedDestinationKind → releaseDateLabelOf の配線。選択を切り替えたときにも追従することを見る
    it('種別に応じて呼び名が変わる（購入=発売日 / SNS=投稿日）', async () => {
      mockList.mockResolvedValue({
        items: [
          item(1, '魔女の旅', {
            payload: { title: '魔女の旅', creators: [], tagNames: [], releaseDate: '2026-03-01' }
          }),
          item(2, '海の家', {
            platformId: 4,
            platform: 'サイトB',
            platformProvisional: false,
            payload: { title: '海の家', creators: [], tagNames: [], releaseDate: '2026-04-01' }
          })
        ],
        total: 2,
        page: 1,
        pageSize: 100,
        counts: { all: 2, unlinked: 2, linked: 0, broken: 0 }
      });
      const { user } = await renderPage();
      await screen.findByText('海の家');
      // 先頭（魔女の旅 = purchase, platformId 3）が自動選択される
      expect(screen.getByText('発売日')).toBeInTheDocument();

      await user.click(screen.getByText('海の家'));
      await waitFor(() => expect(screen.getByText('投稿日')).toBeInTheDocument());
      expect(screen.queryByText('発売日')).not.toBeInTheDocument();
    });

    it('定額支援サイトの採録は、購入付きなら「発売日」・購入なしなら「公開日」（行き先の種別にそろえる）', async () => {
      // 購入付きは「作品を作る」で購入の追加ページへ行くので、呼び名もサイトの種別でなく購入側にする
      mockList.mockResolvedValue({
        items: [
          item(1, '単品の画集', {
            platformId: 5,
            platform: 'サイトC',
            purchased: true,
            payload: { title: '単品の画集', creators: [], tagNames: [], releaseDate: '2026-03-01' }
          }),
          item(2, '月例の投稿', {
            platformId: 5,
            platform: 'サイトC',
            payload: { title: '月例の投稿', creators: [], tagNames: [], releaseDate: '2026-04-01' }
          })
        ],
        total: 2,
        page: 1,
        pageSize: 100,
        counts: { all: 2, unlinked: 2, linked: 0, broken: 0 }
      });
      const { user } = await renderPage();
      await screen.findByText('月例の投稿');
      expect(screen.getByText('発売日')).toBeInTheDocument();

      await user.click(screen.getByText('月例の投稿'));
      await waitFor(() => expect(screen.getByText('公開日')).toBeInTheDocument());
      expect(screen.queryByText('発売日')).not.toBeInTheDocument();
    });

    it('プラットフォームの種別が分からなければ中立語「リリース日」になる', async () => {
      mockList.mockResolvedValue({
        items: [
          item(1, '謎の採録', {
            platformId: 999,
            platform: '不明サイト',
            platformProvisional: false,
            payload: { title: '謎の採録', creators: [], tagNames: [], releaseDate: '2026-03-01' }
          })
        ],
        total: 1,
        page: 1,
        pageSize: 100,
        counts: { all: 1, unlinked: 1, linked: 0, broken: 0 }
      });
      await renderPage();
      expect(await screen.findByText('リリース日')).toBeInTheDocument();
    });
  });

  it('右パネルの削除 → 確認 → 行が一覧から消える', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByRole('button', { name: 'この採録を削除' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '削除する' }));
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(1));
    // 一覧から消え、右パネルは次の行へ移る（全件の取り直しはしない）
    await waitFor(() => expect(screen.queryByText('魔女の旅')).not.toBeInTheDocument());
    expect(mockList).toHaveBeenCalledTimes(1);
  });

  it('削除で未反映の件数が減ったら、件数を取り直す（最初の読み込みでは取り直さない）', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');
    expect(mockInboxCounts).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'この採録を削除' }));
    await user.click(await screen.findByRole('button', { name: '削除する' }));
    await waitFor(() => expect(mockInboxCounts).toHaveBeenCalledTimes(2));
  });

  it('キャンセルでは何も消さない', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByRole('button', { name: 'この採録を削除' }));
    await user.click(await screen.findByRole('button', { name: 'キャンセル' }));

    expect(mockDelete).not.toHaveBeenCalled();
    expect(screen.getAllByText('魔女の旅').length).toBeGreaterThan(0);
  });

  it('「選択」で見出し行が選択バーに差し替わり、一括削除できる', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByRole('button', { name: '選択' }));
    // 「一括反映」が引っ込み、選択バーが出る（h1 は残る）
    expect(screen.queryByRole('navigation', { name: '取り込みの種類' })).not.toBeInTheDocument();
    expect(screen.getByText('0件選択中')).toBeInTheDocument();
    // 押した「選択」自体が消えるので、フォーカスは選択バーの × へ移す（body に落とさない）
    await waitFor(() => expect(screen.getByRole('button', { name: '選択解除' })).toHaveFocus());

    await user.click(screen.getByRole('button', { name: 'すべて選択' }));
    expect(screen.getByText('2件選択中')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '削除' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await waitFor(() => expect(mockPreviewDelete).toHaveBeenCalledWith([1, 2]));

    await user.click(screen.getByRole('button', { name: '2 件を削除する' }));
    await waitFor(() => expect(mockDeleteBatch).toHaveBeenCalledWith([1, 2]));
    // 削除後は選択が解けて見出し行へ戻る
    expect(await screen.findByRole('heading', { name: '作品の取り込み' })).toBeInTheDocument();
  });

  it('削除に失敗したら帯で知らせ、一覧はそのまま残る', async () => {
    mockDelete.mockRejectedValue(new Error('消せませんでした'));
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByRole('button', { name: 'この採録を削除' }));
    await user.click(screen.getByRole('button', { name: '削除する' }));

    expect(await screen.findByText('消せませんでした')).toBeInTheDocument();
    expect(screen.getAllByText('魔女の旅').length).toBeGreaterThan(0);
  });

  describe('他人の変更の帯', () => {
    it('他人の合図で帯が出て、自分だけの合図では出ない', async () => {
      await renderPage();
      await screen.findByText('海の家');
      fireInbox([getClientId()]);
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
      fireInbox([null]);
      expect(screen.getByRole('status')).toHaveTextContent('一覧が更新されています');
    });

    it('絞り込み中、その絞り込みに入る採録が届けば「新しく 1 件」と出す', async () => {
      mockTotal.mockResolvedValue(3);
      await renderPage();
      await screen.findByText('海の家');
      fireInbox([null]);
      await act(async () => {});
      expect(mockTotal).toHaveBeenCalledWith({ linked: false });
      expect(screen.getByRole('status')).toHaveTextContent('新しく 1 件届きました');
    });

    it('絞り込みに入らない採録なら件数は出さず汎用の文言', async () => {
      mockTotal.mockResolvedValue(2);
      await renderPage();
      await screen.findByText('海の家');
      fireInbox([null]);
      await act(async () => {});
      expect(screen.getByRole('status')).toHaveTextContent('一覧が更新されています');
    });

    it('「更新」で一覧を取り直し、選んだ行と右パネルが残る', async () => {
      const { user } = await renderPage();
      await screen.findByText('海の家');
      await user.click(screen.getByText('海の家'));
      await waitFor(() => expect(screen.getAllByText('海の家')).toHaveLength(2));
      mockList.mockClear();

      fireInbox([null]);
      await user.click(screen.getByRole('button', { name: '更新' }));

      await waitFor(() => expect(mockList).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
      expect(screen.getAllByText('海の家')).toHaveLength(2);
      expect(screen.queryByTestId('loading-spinner')).not.toBeInTheDocument();
    });

    it('「更新」で選択中の採録の照合結果も取り直し、タブの選択とスピナー無しは保つ', async () => {
      mockList.mockResolvedValue({
        items: [item(1, '魔女の旅', { articleBodyLength: 4 })],
        total: 1,
        page: 1,
        pageSize: 100,
        counts: { all: 1, unlinked: 1, linked: 0, broken: 0 }
      });
      const { user } = await renderPage();
      await user.click(await screen.findByRole('tab', { name: /記事/ }));
      expect(screen.getByRole('tab', { name: /記事/ })).toHaveAttribute('aria-selected', 'true');
      await waitFor(() => expect(mockResolved).toHaveBeenCalledTimes(1));

      fireInbox([null]);
      await user.click(screen.getByRole('button', { name: '更新' }));

      await waitFor(() => expect(mockResolved).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
      expect(screen.getByRole('tab', { name: /記事/ })).toHaveAttribute('aria-selected', 'true');
      expect(screen.queryByTestId('loading-spinner')).not.toBeInTheDocument();
    });

    it('更新に失敗したらエラー帯を出し、帯は戻る', async () => {
      const { user } = await renderPage();
      await screen.findByText('海の家');
      fireInbox([null]);
      mockList.mockRejectedValueOnce(new Error('x'));
      await user.click(screen.getByRole('button', { name: '更新' }));
      expect(await screen.findByText('一覧を更新できませんでした')).toBeInTheDocument();
      expect(screen.getByRole('status')).toBeInTheDocument();
    });

    it('絞り込みを変えると帯が消える', async () => {
      const { user } = await renderPage();
      await screen.findByText('海の家');
      fireInbox([null]);
      expect(screen.getByRole('status')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: '絞り込み' }));
      await user.click(await screen.findByRole('radio', { name: /すべて/ }));
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
    });
  });
});
