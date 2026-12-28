import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CollectedDetailPanel } from './CollectedDetailPanel';
import { makeCollectedResolved } from '../../../test-utils/makeCollectedResolved';
import type { CollectedItem, CollectedResolved } from '../../../services/api/inboxApi';

function item(over: Partial<CollectedItem> = {}): CollectedItem {
  return makeCollectedResolved({
    collected: {
      platform: 'DLsite',
      externalId: 'RJ403038',
      payload: {
        title: '魔女の旅',
        creators: [{ name: '作者A', sourceRole: 'イラスト' }],
        tagNames: ['ファンタジー'],
        releaseDate: '2026-03-01'
      },
      ...over
    }
  }).collected;
}

const NO_CANDIDATES = { candidates: [], isLoading: false, dismissed: false, dismiss: vi.fn() };

/** 作品ファイルが無い採録のフックの返り値（節は出ない）。作品ファイル節そのものは CollectedFilesSection.test で見る */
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

function renderPanel(
  over: {
    item?: CollectedItem | null;
    resolved?: CollectedResolved | null;
    resolvedError?: string | null;
    candidates?: typeof NO_CANDIDATES;
    platformType?: string | null;
    onDelete?: ((item: CollectedItem) => void) | null;
  } = {}
) {
  const onCreate = vi.fn();
  const onLink = vi.fn();
  const onAdopt = vi.fn();
  // 却下の呼び出しを数えるので、テストごとに新しいモックを持たせる
  const candidates = { ...(over.candidates ?? NO_CANDIDATES), dismiss: vi.fn() };
  const { container } = render(
    <MemoryRouter>
      <CollectedDetailPanel
        item={over.item !== undefined ? over.item : item()}
        resolved={over.resolved ?? null}
        resolvedError={over.resolvedError ?? null}
        candidates={candidates}
        platformType={over.platformType !== undefined ? over.platformType : 'purchase'}
        fileSets={NO_FILE_SETS}
        actions={{
          onCreate,
          onLink,
          onDelete: over.onDelete !== undefined ? over.onDelete : vi.fn()
        }}
        onAdopt={onAdopt}
      />
    </MemoryRouter>
  );
  return { onCreate, onLink, onAdopt, onDismiss: candidates.dismiss, container };
}

describe('CollectedDetailPanel', () => {
  it('見出しと操作（Head）を描く', () => {
    renderPanel();
    expect(screen.getByText('魔女の旅')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '作品を作る' })).toBeInTheDocument();
  });

  it('紐付け済みでは「作品を作る」を出さない', () => {
    renderPanel({ item: item({ linkedContent: { id: 9, title: '既存の作品', deletedAt: null } }) });
    expect(screen.queryByRole('button', { name: '作品を作る' })).not.toBeInTheDocument();
  });

  it('基本の dl を出す', () => {
    renderPanel();
    expect(screen.getByText('基本')).toBeInTheDocument();
    expect(screen.getByText('発売日')).toBeInTheDocument();
    expect(screen.getByText('2026/03/01')).toBeInTheDocument();
  });

  // 種別を引くのは呼び出し側（InboxPage）。ここでは受け取った種別で基本欄の呼び名が
  // 決まることだけを確認する（固定文言に戻っていないことのガード）
  it('受け取った種別で日付行の呼び名が決まる', () => {
    renderPanel({ platformType: 'social_media' });
    expect(screen.getByText('投稿日')).toBeInTheDocument();
    expect(screen.queryByText('発売日')).not.toBeInTheDocument();
    expect(screen.queryByText('公開日')).not.toBeInTheDocument();
  });

  it('購入は3状態（resolved 読み込み中は null / purchase 無しは none / あれば日付と金額）', () => {
    const { rerender } = render(
      <MemoryRouter>
        <CollectedDetailPanel
          item={item()}
          resolved={null}
          resolvedError={null}
          candidates={NO_CANDIDATES}
          platformType='purchase'
          fileSets={NO_FILE_SETS}
          actions={{ onCreate: vi.fn(), onLink: vi.fn(), onDelete: vi.fn() }}
          onAdopt={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.queryByText('買った事実はまだ届いていません')).not.toBeInTheDocument();

    const resolvedNoPurchase = makeCollectedResolved({ collected: item(), purchase: null });
    rerender(
      <MemoryRouter>
        <CollectedDetailPanel
          item={item()}
          resolved={resolvedNoPurchase}
          resolvedError={null}
          candidates={NO_CANDIDATES}
          platformType='purchase'
          fileSets={NO_FILE_SETS}
          actions={{ onCreate: vi.fn(), onLink: vi.fn(), onDelete: vi.fn() }}
          onAdopt={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('買った事実はまだ届いていません')).toBeInTheDocument();

    const resolvedWithPurchase = makeCollectedResolved({
      collected: item(),
      purchase: {
        purchasedAt: '2021-09-26T00:00:00.000Z',
        price: 1320,
        currency: 'JPY',
        linked: true
      }
    });
    rerender(
      <MemoryRouter>
        <CollectedDetailPanel
          item={item()}
          resolved={resolvedWithPurchase}
          resolvedError={null}
          candidates={NO_CANDIDATES}
          platformType='purchase'
          fileSets={NO_FILE_SETS}
          actions={{ onCreate: vi.fn(), onLink: vi.fn(), onDelete: vi.fn() }}
          onAdopt={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByText(/1,320 JPY/)).toBeInTheDocument();
    expect(screen.getByText('取り込み済み')).toBeInTheDocument();
  });

  it('クレジット・タグを出す', () => {
    renderPanel();
    expect(screen.getByText('クレジット')).toBeInTheDocument();
    expect(screen.getByText('作者A')).toBeInTheDocument();
    expect(screen.getByText('イラスト')).toBeInTheDocument();
    expect(screen.getByText('ファンタジー')).toBeInTheDocument();
  });

  it('説明文があれば改行を保持したまま表示する（ExpandableText 経由）', () => {
    const { container } = renderPanel({
      item: item({
        payload: { creators: [], tagNames: [], description: '1行目\n2行目' }
      })
    });
    expect(screen.getByText('説明文')).toBeInTheDocument();
    const paragraph = container.querySelector('p.whitespace-pre-line');
    expect(paragraph?.textContent).toBe('1行目\n2行目');
  });

  it('説明文が無ければセクションごと出さない', () => {
    renderPanel();
    expect(screen.queryByText('説明文')).not.toBeInTheDocument();
  });

  it('選択なしは空状態（アイコン + 案内、ボタン無し）', () => {
    renderPanel({ item: null });
    expect(screen.getByText('採録を選ぶと詳細が出ます')).toBeInTheDocument();
    expect(screen.getByText('↑↓ でも移れます')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('resolved の取得に失敗したら購入の位置にエラー文言を出す', () => {
    renderPanel({ resolvedError: '採録の解決に失敗しました' });
    expect(screen.getByText('採録の解決に失敗しました')).toBeInTheDocument();
    expect(screen.queryByText('買った事実はまだ届いていません')).not.toBeInTheDocument();
  });

  it('onDelete=null では削除ボタンを出さない（Head への受け渡し）', () => {
    renderPanel({ onDelete: null });
    expect(screen.queryByRole('button', { name: 'この採録を削除' })).not.toBeInTheDocument();
  });
});
