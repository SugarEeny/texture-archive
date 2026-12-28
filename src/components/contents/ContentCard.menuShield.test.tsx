// @vitest-environment jsdom
/**
 * 回帰テスト: メニュー項目から開いたモーダル（削除確認 / バリアント一覧）を閉じた後、
 * body の pointer-events が復元されず全クリック不能になる問題。
 *
 * 実際の Radix ContextMenu / UnifiedModal を通す（ui/context-menu をモックしない）。
 * 原因: useMenuOutsideShield が body を 'none' にしている間にモーダルの
 * DismissableLayer がマウントされると、Radix が 'none' を「元の値」として記憶し、
 * モーダルを閉じた時に 'none' へ「復元」してしまう（メニュー側の onOpenChange(false)
 * による同期復元はモーダルの mount effect より後に走り得る）。
 */
import { useState } from 'react';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import ContentCard from './ContentCard';

// UploadQueueProvider 依存を切る（処理中状態は本テストの関心外）
vi.mock('../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: () => null
}));
import { DeleteConfirmDialog } from './DeleteConfirmDialog';
import { ViewerVariantModal } from '../viewer/ViewerVariantModal';
import { useCardVariantModal } from '../../hooks/useCardVariantModal';
import {
  createMockPurchaseContent,
  createMockCardVariantMember
} from '../../test-utils/mockContent';
import { resetCardVariantStoreForTest } from '../../utils/cardVariantStore';

// カード（CardThumbnail）はバリアント表示位置をモジュールストアから読むため、毎テスト初期化する
beforeEach(() => {
  resetCardVariantStoreForTest();
});

const product = createMockPurchaseContent({
  id: 1,
  title: 'テスト作品',
  fileCount: 1,
  maturity: 'all'
});

const productWithVariants = createMockPurchaseContent({
  ...product,
  variantGroup: [
    createMockCardVariantMember({ id: 1, title: 'テスト作品', isMain: true }),
    createMockCardVariantMember({ id: 10, title: 'サブ作品' })
  ]
});

// ContentsPage と同じ構造: カード + ページレベルの削除確認ダイアログ
function PageHarness({ onConfirmed }: { onConfirmed: () => void }) {
  const [dialog, setDialog] = useState<{ open: boolean; title: string }>({
    open: false,
    title: ''
  });
  return (
    <MemoryRouter>
      <ContentCard product={product} onDelete={(_id, title) => setDialog({ open: true, title })} />
      <DeleteConfirmDialog
        open={dialog.open}
        title={dialog.title}
        onConfirm={() => {
          setDialog({ open: false, title: '' });
          onConfirmed();
        }}
        onCancel={() => setDialog({ open: false, title: '' })}
      />
    </MemoryRouter>
  );
}

// ContentsPage と同じ構造: カード + ページレベルのバリアント一覧モーダル
function VariantPageHarness() {
  const variantModal = useCardVariantModal();
  return (
    <>
      <ContentCard product={productWithVariants} onShowVariants={variantModal.openVariantModal} />
      <ViewerVariantModal
        open={variantModal.open}
        onOpenChange={(v) => !v && variantModal.closeModal()}
        members={variantModal.members}
        onSelect={variantModal.handleSelect}
      />
    </>
  );
}

describe('ContentCard 削除フローの pointer-events 復元', () => {
  it('メニュー → 削除 → ゴミ箱へ移動 の後に body が操作可能に戻る', () => {
    const onConfirmed = vi.fn();
    render(<PageHarness onConfirmed={onConfirmed} />);

    // 右クリックでコンテキストメニューを開く（shield が body を pointer-events:none に）
    fireEvent.contextMenu(screen.getAllByText('テスト作品')[0]);
    expect(document.body.style.pointerEvents).toBe('none');

    // 「削除」→ 確認ダイアログ
    fireEvent.click(screen.getByText('削除'));
    expect(screen.getByText('ゴミ箱へ移動しますか？')).toBeInTheDocument();

    // 「ゴミ箱へ移動」で確定 → ダイアログが閉じる
    fireEvent.click(screen.getByText('ゴミ箱へ移動'));
    expect(onConfirmed).toHaveBeenCalledTimes(1);

    // body の pointer-events が復元されている（'none' 残留 = 全クリック不能）
    expect(document.body.style.pointerEvents).toBe('');
  });

  it('キャンセルで閉じた場合も body が操作可能に戻る', () => {
    render(<PageHarness onConfirmed={vi.fn()} />);

    fireEvent.contextMenu(screen.getAllByText('テスト作品')[0]);
    fireEvent.click(screen.getByText('削除'));
    fireEvent.click(screen.getByText('キャンセル'));

    expect(document.body.style.pointerEvents).toBe('');
  });
});

describe('ContentCard バリアント一覧モーダルの pointer-events 復元', () => {
  it('メニュー → バリアント一覧 → 閉じる の後に body が操作可能に戻る', () => {
    render(
      <MemoryRouter>
        <VariantPageHarness />
      </MemoryRouter>
    );

    fireEvent.contextMenu(screen.getAllByText('テスト作品')[0]);
    expect(document.body.style.pointerEvents).toBe('none');

    fireEvent.click(screen.getByText('バリアント一覧'));
    // カード側のカルーセルも同じラベルを描画するためモーダル内に限定して確認する
    const grid = screen.getByTestId('variant-grid');
    expect(within(grid).getByText('main')).toBeInTheDocument();
    expect(within(grid).getByText('variant1')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('閉じる'));
    expect(document.body.style.pointerEvents).toBe('');
  });

  it('バリアントを選んで閉じた場合も body が操作可能に戻る', () => {
    render(
      <MemoryRouter>
        <VariantPageHarness />
      </MemoryRouter>
    );

    fireEvent.contextMenu(screen.getAllByText('テスト作品')[0]);
    fireEvent.click(screen.getByText('バリアント一覧'));
    fireEvent.click(screen.getByTestId('variant-item-10'));

    expect(screen.queryByTestId('variant-grid')).not.toBeInTheDocument();
    expect(document.body.style.pointerEvents).toBe('');
  });

  it('バリアントを持たない作品ではメニュー項目が出ない', () => {
    render(
      <MemoryRouter>
        <ContentCard product={product} onShowVariants={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.contextMenu(screen.getAllByText('テスト作品')[0]);
    expect(screen.queryByText('バリアント一覧')).not.toBeInTheDocument();
  });
});
