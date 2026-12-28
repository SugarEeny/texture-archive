import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { CollectedDetailPanel } from './CollectedDetailPanel';
import { makeCollectedResolved } from '../../../test-utils/makeCollectedResolved';
import type { CollectedItem, CollectedResolved } from '../../../services/api/inboxApi';

// 記事タブは束の詳細（ファイル名入り）を取ってから描く。既定は失敗（要約で描く縮退）。
// vi.fn が返した reject 済み Promise は未処理の拒否として拾われるので、素の関数を経由して返す
const filesImpl = vi.hoisted(() => ({
  current: (_id: number): Promise<unknown> => Promise.reject(new Error('no detail'))
}));
vi.mock('../../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/api')>();
  return {
    ...actual,
    api: { ...actual.api, getCollectedFiles: (id: number) => filesImpl.current(id) }
  };
});
beforeEach(() => {
  filesImpl.current = () => Promise.reject(new Error('no detail'));
});

const NO_FILE_SETS = {
  detail: null,
  isLoading: false,
  error: null,
  groups: [],
  busy: false,
  opError: null,
  deleteComplete: vi.fn(),
  discardPending: vi.fn()
};
const CANDIDATES = { candidates: [], isLoading: false, dismissed: true, dismiss: vi.fn() };

function made(id: number, over: Partial<CollectedItem> = {}, body: string | null = null) {
  return makeCollectedResolved({
    collected: { id, payload: { title: `作品${id}`, creators: [], tagNames: [] }, ...over },
    articleBody: body
  });
}

function ui(
  item: CollectedItem,
  resolved: CollectedResolved | null,
  resolvedError: string | null = null
) {
  return (
    <MemoryRouter>
      <CollectedDetailPanel
        item={item}
        resolved={resolved}
        resolvedError={resolvedError}
        candidates={CANDIDATES}
        platformType='purchase'
        fileSets={NO_FILE_SETS}
        actions={{ onCreate: vi.fn(), onLink: vi.fn(), onDelete: vi.fn() }}
        onAdopt={vi.fn()}
      />
    </MemoryRouter>
  );
}

describe('CollectedDetailPanel の記事タブ', () => {
  it('記事本文が無い採録にはタブを出さない', () => {
    const r = made(1);
    render(ui(r.collected, r));
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
  });

  it('記事本文がある採録は 詳細 / 記事（文字数つき）を出し、詳細が選択中', () => {
    const r = made(1, { articleBodyLength: 12345 }, '本文');
    render(ui(r.collected, r));
    expect(screen.getByRole('tab', { name: '詳細' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: /記事.*12,345 文字/ })).toBeInTheDocument();
  });

  it('記事タブを開くまで本文を描かず、開いた後は隠すだけ', async () => {
    const user = userEvent.setup();
    const r = made(1, { articleBodyLength: 4 }, '本文です');
    render(ui(r.collected, r));
    expect(screen.queryByText('本文です')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /記事/ }));
    await screen.findByText('本文です');
    await user.click(screen.getByRole('tab', { name: '詳細' }));
    // Markdown のレンダラは動的 import で、読み込み中のプレーン表示から後で差し替わる。
    // 先に掴んだノードは差し替えで外れうるので、切り替えた後に探し直す
    expect(screen.getByText('本文です')).not.toBeVisible();
  });

  it('採録を切り替えたら詳細に戻る', async () => {
    const user = userEvent.setup();
    const a = made(1, { articleBodyLength: 4 }, '本文A');
    const b = made(2, { articleBodyLength: 4 }, '本文B');
    const { rerender } = render(ui(a.collected, a));
    await user.click(screen.getByRole('tab', { name: /記事/ }));
    rerender(ui(b.collected, b));
    expect(screen.getByRole('tab', { name: '詳細' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('本文B')).not.toBeInTheDocument();
  });

  it('読み込み中と失敗は 1 行', async () => {
    const user = userEvent.setup();
    const r = made(1, { articleBodyLength: 4 }, '本文');
    const { rerender } = render(ui(r.collected, null));
    await user.click(screen.getByRole('tab', { name: /記事/ }));
    expect(screen.getByText('本文を読み込んでいます…')).toBeInTheDocument();
    rerender(ui(r.collected, null, '取得に失敗しました'));
    expect(screen.getAllByText('取得に失敗しました').length).toBeGreaterThan(0);
  });

  it('画像は採録の実ファイルを引き、取り込まれない印は付けない', async () => {
    const user = userEvent.setup();
    const complete = {
      setId: 10,
      kind: 'images' as const,
      fileCount: 2,
      totalBytes: 20,
      completedAt: 'x',
      imported: null
    };
    const r = made(
      7,
      {
        articleBodyLength: 20,
        fileSetGroups: [{ kind: 'images', complete, pending: null }]
      },
      '![表紙](ta:images/1)'
    );
    render(ui(r.collected, r));
    await user.click(screen.getByRole('tab', { name: /記事/ }));
    const img = await screen.findByAltText('表紙');
    await waitFor(() =>
      expect(img.getAttribute('src')).toBe('/api/inbox/collected/7/files/0?kind=images')
    );
    expect(screen.queryByText('取り込まれません')).not.toBeInTheDocument();
  });

  it('束の詳細が届くまで本文を出さず、psd の位置は最初からチップで見せる', async () => {
    const user = userEvent.setup();
    let resolveDetail: (d: unknown) => void = () => {};
    filesImpl.current = () => new Promise((r) => (resolveDetail = r));
    const complete = {
      setId: 10,
      kind: 'images' as const,
      fileCount: 2,
      totalBytes: 20,
      completedAt: 'x',
      imported: null
    };
    const r = made(
      7,
      {
        articleBodyLength: 20,
        fileSetGroups: [{ kind: 'images', complete, pending: null }]
      },
      '![原本](ta:images/1)'
    );
    render(ui(r.collected, r));
    await user.click(screen.getByRole('tab', { name: /記事/ }));
    expect(screen.getByText('本文を読み込んでいます…')).toBeInTheDocument();
    expect(screen.queryByAltText('原本')).not.toBeInTheDocument();
    resolveDetail({
      groups: [
        {
          kind: 'images',
          complete: {
            ...complete,
            files: [
              { index: 0, name: '0001.psd', bytes: 10 },
              { index: 1, name: '0002.png', bytes: 10 }
            ],
            missing: []
          },
          pending: null
        }
      ]
    });
    expect(await screen.findByText(/原本 · PSD/)).toBeInTheDocument();
    expect(screen.queryByAltText('原本')).not.toBeInTheDocument();
  });
});
