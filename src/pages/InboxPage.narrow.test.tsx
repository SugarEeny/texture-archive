import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { resetInboxCountsForTest } from '../utils/inboxCountsStore';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { resetCollectedResolvedForTest } from '../utils/collected/collectedResolvedCache';
import type { CollectedItem } from '../services/api/inboxApi';

// list 版 Virtuoso は jsdom で高さを測れず 0 件しか描かないため、素のリストにモックする
// （CollectedList.test.tsx / InboxPage.test.tsx と同じ作法）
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

vi.mock('../services/api', () => ({
  api: {
    getCollectedList: vi.fn(),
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
    // 種類の切り替え（メタデータ / 決済 / プラン）の件数
    getInboxCounts: vi.fn().mockResolvedValue({ metadata: 3, creators: 29, publishers: 0 })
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
    platforms: [{ id: '3', name: 'サイトA', type: 'purchase' as const }],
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
const mockResolved = vi.mocked(api.getCollectedResolved);
const mockCandidates = vi.mocked(api.getCollectedCandidates);
const mockDelete = vi.mocked(api.deleteCollected);
const mockPreviewDelete = vi.mocked(api.previewCollectedDelete);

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

/** MemoryRouter の中で今の URL を読み、InboxPage の隣に出すプローブ */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid='location-probe'>{`${location.pathname}${location.search}`}</div>;
}

function mockMatchMediaNarrow() {
  const mql = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('matchMedia', vi.fn().mockReturnValue(mql));
}

async function renderPage(entry = '/inbox') {
  const utils = render(
    <MemoryRouter initialEntries={[entry]}>
      <InboxPage />
      <LocationProbe />
    </MemoryRouter>
  );
  await act(async () => {});
  return { user: userEvent.setup(), ...utils };
}

function probeText(): string {
  return screen.getByTestId('location-probe').textContent ?? '';
}

beforeEach(() => {
  resetInboxCountsForTest();
  mockMatchMediaNarrow();
  resetCollectedResolvedForTest();
  mockList.mockReset();
  mockResolved.mockReset();
  mockCandidates.mockReset();
  mockDelete.mockReset();
  mockPreviewDelete.mockReset();
  mockDelete.mockResolvedValue({ deleted: 1 });
  mockPreviewDelete.mockResolvedValue({ total: 1, linked: 0, purchased: 0 });
  mockList.mockResolvedValue({
    items: [item(1, '魔女の旅'), item(2, '海の家')],
    total: 2,
    page: 1,
    pageSize: 100,
    counts: { all: 2, unlinked: 2, linked: 0, broken: 0 }
  });
  mockResolved.mockImplementation(async (id: number) =>
    resolvedOf(item(id, id === 1 ? '魔女の旅' : '海の家'))
  );
  mockCandidates.mockResolvedValue({ candidates: [] });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('InboxPage（SP 幅）', () => {
  it('最初は一覧だけで、詳細 region が無く行も自動選択されない', async () => {
    await renderPage();
    await screen.findByText('海の家');

    expect(screen.queryByRole('region', { name: '採録の詳細' })).not.toBeInTheDocument();
    for (const opt of screen.getAllByRole('option')) {
      expect(opt).toHaveAttribute('aria-selected', 'false');
    }
  });

  it('行タップで詳細 region が出て、一覧の包みに inert が付き、削除ボタンは1つだけ', async () => {
    const { user, container } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByText('海の家'));

    expect(await screen.findByRole('region', { name: '採録の詳細' })).toBeInTheDocument();
    expect(container.querySelector('[inert]')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'この採録を削除' })).toHaveLength(1);
  });

  it('「一覧へ戻る」で region が消え、その行は選択されたまま', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByText('海の家'));
    await screen.findByRole('region', { name: '採録の詳細' });

    await user.click(screen.getByRole('button', { name: '一覧へ戻る' }));

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: '採録の詳細' })).not.toBeInTheDocument()
    );
    expect(screen.getByRole('option', { name: /海の家/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('上部バーの削除 → 確認 → 一覧へ戻り、その行が消える', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByText('海の家'));
    await screen.findByRole('region', { name: '採録の詳細' });

    await user.click(screen.getByRole('button', { name: 'この採録を削除' }));
    expect(await screen.findByRole('alertdialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '削除する' }));

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(2));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: '採録の詳細' })).not.toBeInTheDocument()
    );
    expect(screen.queryByText('海の家')).not.toBeInTheDocument();
  });

  it('詳細から削除すると確認ダイアログの履歴を巻き戻してから一覧へ戻る（二重に戻らない）', async () => {
    window.history.pushState({}, '');
    const goSpy = vi.spyOn(window.history, 'go');
    const { user } = await renderPage();
    await screen.findByText('海の家');
    await user.click(screen.getByText('海の家'));
    await screen.findByRole('region', { name: '採録の詳細' });

    await user.click(screen.getByRole('button', { name: 'この採録を削除' }));
    await screen.findByRole('alertdialog');
    // 確認ダイアログ（UnifiedModal）が開いて履歴を 1 段積んでいる
    expect(window.history.state).toEqual(expect.objectContaining({ __modalDepth: 1 }));
    await user.click(screen.getByRole('button', { name: '削除する' }));

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: '採録の詳細' })).not.toBeInTheDocument()
    );
    // ダイアログの段はここで 1 回だけ巻き戻され、残らない
    await waitFor(() => expect(goSpy).toHaveBeenCalledWith(-1));
    expect(goSpy).toHaveBeenCalledTimes(1);
    expect(
      (window.history.state as { __modalDepth?: number } | null)?.__modalDepth
    ).toBeUndefined();
    goSpy.mockRestore();
  });

  it('「作品を作る」でプローブの URL が追加ページのものになる', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByText('魔女の旅'));
    await screen.findByRole('region', { name: '採録の詳細' });

    await user.click(screen.getByRole('button', { name: '作品を作る' }));
    expect(probeText()).toBe('/contents/add/purchase?collected=1');
  });

  it('選択モードではタップしても詳細が開かない', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    // SP の選択・一括反映は見出し行の「⋯」に畳まれている
    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '選択' }));
    await user.click(screen.getByText('海の家'));

    expect(screen.queryByRole('region', { name: '採録の詳細' })).not.toBeInTheDocument();
  });

  it('「⋯」→「選択」でフォーカスが選択バーの × へ移る（メニューの閉じ際に奪われない）', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '選択' }));

    await waitFor(() => expect(screen.getByRole('button', { name: '選択解除' })).toHaveFocus());
  });

  it('「⋯」→「一括反映」で /inbox/apply へ進む', async () => {
    const { user } = await renderPage();
    await screen.findByText('海の家');

    await user.click(screen.getByRole('button', { name: 'その他の操作' }));
    await user.click(await screen.findByRole('menuitem', { name: '一括反映' }));

    expect(probeText()).toBe('/inbox/apply');
  });

  it('?id=2 で入ると読み込み後に詳細が開く', async () => {
    await renderPage('/inbox?id=2');

    expect(await screen.findByRole('region', { name: '採録の詳細' })).toBeInTheDocument();
    expect(screen.getAllByText('海の家').length).toBeGreaterThan(0);
  });
});
