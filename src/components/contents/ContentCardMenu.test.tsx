import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';

// ContextMenuContent をそのまま描画するスタブ
vi.mock('../ui/context-menu', () => ({
  ContextMenuContent: ({
    children,
    className
  }: {
    children: React.ReactNode;
    className?: string;
  }) => React.createElement('div', { role: 'menu', className }, children),
  ContextMenuItem: ({
    children,
    className,
    onClick
  }: {
    children: React.ReactNode;
    className?: string;
    onClick?: () => void;
  }) => React.createElement('div', { role: 'menuitem', className, onClick }, children),
  ContextMenuSeparator: () => React.createElement('hr'),
  ContextMenuLabel: ({ children }: { children: React.ReactNode }) =>
    React.createElement('div', { role: 'label' }, children)
}));

// マイリストのサブメニューは ContentListSubMenu.test.tsx が担当する。
// ここはカードメニュー自身の項目が関心事なのでスタブに置き換える
vi.mock('./ContentListSubMenu', () => ({
  ContentListSubMenu: () => React.createElement('div', { role: 'menuitem' }, 'マイリスト')
}));

// 同じ理由で PlaylistSubMenu も潰す。上の context-menu スタブは ContextMenuSub 系を
// 持たないので、実体を描くと undefined コンポーネントで例外になる
vi.mock('./PlaylistSubMenu', () => ({
  PlaylistSubMenu: () => React.createElement('div', { role: 'menuitem' }, 'プレイリスト')
}));

vi.mock('../../contexts/ContentSelectionContext', () => ({
  useContentSelectionCtx: vi.fn(() => ({
    selectionMode: false,
    selectedCount: 0,
    selectedIds: new Set<string>(),
    removeFromSelection: vi.fn()
  }))
}));

import {
  ContentCardBatchContextMenuContent,
  ContentCardContextMenuContent,
  ContentCardMenuContent
} from './ContentCardMenu';
import { useContentSelectionCtx } from '../../contexts/ContentSelectionContext';

import { createMockPurchaseContent } from '../../test-utils/mockContent';
import { MockAudioProviders, createMockAudioQueueValue } from '../../test-utils/mockAudioQueue';

const mockProduct = createMockPurchaseContent({
  id: 1,
  title: 'テスト',
  fileCount: 1,
  maturity: 'all'
});

describe('ContentCardContextMenuContent', () => {
  it('onSelect を渡すと「選択」が表示される', () => {
    render(
      <ContentCardContextMenuContent
        product={mockProduct}
        onNavigate={vi.fn()}
        onSelect={vi.fn()}
      />
    );
    expect(screen.getByText('選択')).toBeInTheDocument();
  });

  it('onSelect を渡さないと「選択」が表示されない', () => {
    render(<ContentCardContextMenuContent product={mockProduct} onNavigate={vi.fn()} />);
    expect(screen.queryByText('選択')).not.toBeInTheDocument();
  });

  // body pointer-events 遮断（useMenuOutsideShield）中もメニュー自身は押せる必要がある
  it('メニュー内容に pointer-events-auto が付与される', () => {
    render(<ContentCardContextMenuContent product={mockProduct} onNavigate={vi.fn()} />);
    expect(screen.getByRole('menu').className).toContain('pointer-events-auto');
  });

  it('「選択」クリックで onSelect が呼ばれる', () => {
    const onSelect = vi.fn();
    render(
      <ContentCardContextMenuContent
        product={mockProduct}
        onNavigate={vi.fn()}
        onSelect={onSelect}
      />
    );
    screen.getByText('選択').click();
    expect(onSelect).toHaveBeenCalled();
  });
});

describe('ContentCardContextMenuContent - キューに追加（再生装置のある種別）', () => {
  const audioProduct = createMockPurchaseContent({
    id: 3,
    title: 'アルバム',
    type: 'audio',
    fileCount: 1,
    files: [{ fileIndex: 0, fileName: 't.mp3', length: 90000 }]
  });

  const videoProduct = createMockPurchaseContent({
    id: 4,
    title: '動画',
    type: 'video',
    fileCount: 1,
    files: [{ fileIndex: 0, fileName: 'v.mp4', length: 19000 }]
  });

  it('audio コンテンツでは「キューに追加」が表示され、クリックで enqueueContent が呼ばれる', () => {
    const queue = createMockAudioQueueValue();
    render(
      <MockAudioProviders queue={queue}>
        <ContentCardContextMenuContent product={audioProduct} onNavigate={vi.fn()} />
      </MockAudioProviders>
    );
    screen.getByText('キューに追加').click();
    expect(queue.enqueueContent).toHaveBeenCalledWith([
      expect.objectContaining({ contentId: 3, fileIndex: 0 })
    ]);
  });

  // 装置の振り分けは playQueueDispatch が kind で決めるので、動画も同じ1本のキューへ入る
  it('video コンテンツでも表示される', () => {
    const queue = createMockAudioQueueValue();
    render(
      <MockAudioProviders queue={queue}>
        <ContentCardContextMenuContent product={videoProduct} onNavigate={vi.fn()} />
      </MockAudioProviders>
    );
    expect(screen.getByText('キューに追加')).toBeInTheDocument();
  });

  it('再生装置の無い種別（漫画）では表示されない', () => {
    render(
      <MockAudioProviders>
        <ContentCardContextMenuContent product={mockProduct} onNavigate={vi.fn()} />
      </MockAudioProviders>
    );
    expect(screen.queryByText('キューに追加')).not.toBeInTheDocument();
  });

  it('Provider 外では表示されずクラッシュもしない', () => {
    render(<ContentCardContextMenuContent product={audioProduct} onNavigate={vi.fn()} />);
    expect(screen.queryByText('キューに追加')).not.toBeInTheDocument();
  });
});

/**
 * プレイリストの入口はキューと**同じ述語**（isPlayableContentType）で判定する。
 * ここだけ音声限定で書いていたため、動画がキューで鳴るようになった後も
 * 動画をプレイリストへ入れられない状態が残っていた。
 */
describe('ContentCardContextMenuContent - プレイリストへ追加', () => {
  const withFiles = (id: number, type: string) =>
    createMockPurchaseContent({
      id,
      title: `作品${id}`,
      type,
      fileCount: 1,
      files: [{ fileIndex: 0, fileName: `f${id}`, length: 1000 }]
    });

  it.each(['audio', 'voice', 'video'])('%s では出る', (type) => {
    render(<ContentCardContextMenuContent product={withFiles(5, type)} onNavigate={vi.fn()} />);
    expect(screen.getByText('プレイリスト')).toBeInTheDocument();
  });

  it.each(['manga', 'novel'])('再生装置の無い %s では出ない', (type) => {
    render(<ContentCardContextMenuContent product={withFiles(6, type)} onNavigate={vi.fn()} />);
    expect(screen.queryByText('プレイリスト')).not.toBeInTheDocument();
  });

  // トラックが無い作品を入れても、開いた時に全部欠番になるだけ
  it('ファイルが無ければ出ない', () => {
    const noFiles = createMockPurchaseContent({ id: 7, title: '未アップ', type: 'video' });
    render(<ContentCardContextMenuContent product={noFiles} onNavigate={vi.fn()} />);
    expect(screen.queryByText('プレイリスト')).not.toBeInTheDocument();
  });
});

describe('ContentCardMenuContent', () => {
  it('selectionMode=false のとき単一メニューを表示する', () => {
    vi.mocked(useContentSelectionCtx).mockReturnValue({
      selectionMode: false,
      selectedCount: 0,
      selectedIds: new Set<string>(),
      removeFromSelection: vi.fn()
    } as unknown as ReturnType<typeof useContentSelectionCtx>);
    render(
      <ContentCardMenuContent
        product={mockProduct}
        onNavigate={vi.fn()}
        onAddToSelection={vi.fn()}
      />
    );
    expect(screen.getByText('選択')).toBeInTheDocument();
    expect(screen.queryByText(/件選択中/)).not.toBeInTheDocument();
  });

  it('selectionMode=true のときバッチメニュー（選択を解除付き）を表示する', () => {
    vi.mocked(useContentSelectionCtx).mockReturnValue({
      selectionMode: true,
      selectedCount: 2,
      selectedIds: new Set(['1', '2']),
      removeFromSelection: vi.fn()
    } as unknown as ReturnType<typeof useContentSelectionCtx>);
    render(
      <ContentCardMenuContent
        product={mockProduct}
        onNavigate={vi.fn()}
        onAddToSelection={vi.fn()}
      />
    );
    expect(screen.getByText('2件選択中')).toBeInTheDocument();
    expect(screen.getByText('選択を解除')).toBeInTheDocument();
    expect(screen.queryByText('選択')).not.toBeInTheDocument();
  });

  it('selectionMode=true で「選択を解除」クリックが対象 id で removeFromSelection を呼ぶ', () => {
    const removeFromSelection = vi.fn();
    vi.mocked(useContentSelectionCtx).mockReturnValue({
      selectionMode: true,
      selectedCount: 2,
      selectedIds: new Set(['1', '2']),
      removeFromSelection
    } as unknown as ReturnType<typeof useContentSelectionCtx>);
    render(
      <ContentCardMenuContent
        product={mockProduct}
        onNavigate={vi.fn()}
        onAddToSelection={vi.fn()}
      />
    );
    screen.getByText('選択を解除').click();
    expect(removeFromSelection).toHaveBeenCalledWith('1');
  });
});

// ゴミ箱の作品に対しては「読む」「編集」「マイリストへ追加」がどれも成立しない。
// 出せる操作は復元と完全削除だけなので、メニューごと差し替える
describe('ContentCardMenuContent - ゴミ箱', () => {
  it('単一メニューは復元 / 完全削除だけになる', () => {
    vi.mocked(useContentSelectionCtx).mockReturnValue({
      selectionMode: false,
      selectedCount: 0,
      selectedIds: new Set<string>(),
      removeFromSelection: vi.fn()
    } as unknown as ReturnType<typeof useContentSelectionCtx>);
    render(
      <ContentCardMenuContent
        scope='trash'
        product={mockProduct}
        onNavigate={vi.fn()}
        onAddToSelection={vi.fn()}
        onRestore={vi.fn()}
        onPermanentDelete={vi.fn()}
      />
    );
    expect(screen.getByText('復元')).toBeInTheDocument();
    expect(screen.getByText('完全削除')).toBeInTheDocument();
    expect(screen.queryByText('詳細を見る')).not.toBeInTheDocument();
    expect(screen.queryByText('編集')).not.toBeInTheDocument();
    expect(screen.queryByText('削除')).not.toBeInTheDocument();
    expect(screen.queryByText('マイリスト')).not.toBeInTheDocument();
  });

  it('「復元」「完全削除」クリックで対象 id / タイトル付きで呼ばれる', () => {
    const onRestore = vi.fn();
    const onPermanentDelete = vi.fn();
    vi.mocked(useContentSelectionCtx).mockReturnValue({
      selectionMode: false,
      selectedCount: 0,
      selectedIds: new Set<string>(),
      removeFromSelection: vi.fn()
    } as unknown as ReturnType<typeof useContentSelectionCtx>);
    render(
      <ContentCardMenuContent
        scope='trash'
        product={mockProduct}
        onNavigate={vi.fn()}
        onAddToSelection={vi.fn()}
        onRestore={onRestore}
        onPermanentDelete={onPermanentDelete}
      />
    );
    screen.getByText('復元').click();
    expect(onRestore).toHaveBeenCalledWith(1);
    screen.getByText('完全削除').click();
    expect(onPermanentDelete).toHaveBeenCalledWith(1, 'テスト');
  });

  it('選択モードでは一括の復元 / 完全削除になり、完了・進捗リセット・マイリストは出ない', () => {
    vi.mocked(useContentSelectionCtx).mockReturnValue({
      selectionMode: true,
      selectedCount: 2,
      selectedIds: new Set(['1', '2']),
      removeFromSelection: vi.fn()
    } as unknown as ReturnType<typeof useContentSelectionCtx>);
    render(
      <ContentCardMenuContent
        scope='trash'
        product={mockProduct}
        onNavigate={vi.fn()}
        onAddToSelection={vi.fn()}
      />
    );
    expect(screen.getByText('2件選択中')).toBeInTheDocument();
    expect(screen.getByText('選択を解除')).toBeInTheDocument();
    expect(screen.getByText('復元')).toBeInTheDocument();
    expect(screen.getByText('完全削除')).toBeInTheDocument();
    expect(screen.queryByText('完了にする')).not.toBeInTheDocument();
    expect(screen.queryByText('進捗をリセット')).not.toBeInTheDocument();
    expect(screen.queryByText('マイリスト')).not.toBeInTheDocument();
  });
});

describe('ContentCardBatchContextMenuContent', () => {
  it('選択件数ヘッダーが表示される', () => {
    render(<ContentCardBatchContextMenuContent selectedCount={3} />);
    expect(screen.getByText('3件選択中')).toBeInTheDocument();
  });

  it('バッチメニュー内容に pointer-events-auto が付与される', () => {
    render(<ContentCardBatchContextMenuContent selectedCount={2} />);
    expect(screen.getByRole('menu').className).toContain('pointer-events-auto');
  });

  it('「完了にする」が表示される', () => {
    render(<ContentCardBatchContextMenuContent selectedCount={2} />);
    expect(screen.getByText('完了にする')).toBeInTheDocument();
  });

  it('「進捗をリセット」が表示される', () => {
    render(<ContentCardBatchContextMenuContent selectedCount={2} />);
    expect(screen.getByText('進捗をリセット')).toBeInTheDocument();
  });

  it('「削除」が destructive スタイルで表示される', () => {
    render(<ContentCardBatchContextMenuContent selectedCount={2} />);
    const deleteItem = screen.getByText('削除').closest('[role="menuitem"]');
    expect(deleteItem?.className).toContain('destructive');
  });

  it('「削除」クリックで onBatchDelete が呼ばれる', () => {
    const onBatchDelete = vi.fn();
    render(<ContentCardBatchContextMenuContent selectedCount={2} onBatchDelete={onBatchDelete} />);
    screen.getByText('削除').click();
    expect(onBatchDelete).toHaveBeenCalledTimes(1);
  });

  it('onDeselect 未指定では「選択を解除」が表示されない', () => {
    render(<ContentCardBatchContextMenuContent selectedCount={2} />);
    expect(screen.queryByText('選択を解除')).not.toBeInTheDocument();
  });

  it('onDeselect 指定時に「選択を解除」が表示されクリックで呼ばれる', () => {
    const onDeselect = vi.fn();
    render(<ContentCardBatchContextMenuContent selectedCount={2} onDeselect={onDeselect} />);
    screen.getByText('選択を解除').click();
    expect(onDeselect).toHaveBeenCalledTimes(1);
  });
});

describe('ContentCardContextMenuContent - 削除', () => {
  it('「削除」クリックで onDelete が id と title で呼ばれる', () => {
    const onDelete = vi.fn();
    render(
      <ContentCardContextMenuContent
        product={mockProduct}
        onNavigate={vi.fn()}
        onDelete={onDelete}
      />
    );
    screen.getByText('削除').click();
    expect(onDelete).toHaveBeenCalledWith(1, 'テスト');
  });
});
