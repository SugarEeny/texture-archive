import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MergePreviewPanel } from './MergePreviewPanel';
import type { EntityMergePreview } from '@/services/api';

function preview(overrides: Partial<EntityMergePreview> = {}): EntityMergePreview {
  return {
    from: { id: 1, name: 'やまだ太郎', distinguishingText: null },
    to: { id: 2, name: '山田太郎', distinguishingText: null },
    finalName: '山田太郎',
    newAliases: ['やまだ太郎'],
    counts: { contents: 3, favorites: 1, links: 2, plans: 0, aliases: 0 },
    ...overrides
  };
}

describe('MergePreviewPanel', () => {
  it('preview が無ければ何も描画しない', () => {
    const { container } = render(<MergePreviewPanel kind='creator' preview={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('クリエイターは作品・お気に入り・リンク・購読プランの行を全部出す', () => {
    render(<MergePreviewPanel kind='creator' preview={preview()} />);
    expect(screen.getByText('作品 3件の付与を移します')).toBeInTheDocument();
    expect(screen.getByText('お気に入り 1件')).toBeInTheDocument();
    expect(screen.getByText('リンク 2件')).toBeInTheDocument();
    expect(screen.getByText('購読プラン 0件')).toBeInTheDocument();
  });

  it('別名になる旨の1文を出す', () => {
    render(<MergePreviewPanel kind='creator' preview={preview()} />);
    expect(screen.getByText('『やまだ太郎』は『山田太郎』の別名になります')).toBeInTheDocument();
  });

  it('newAliases が空なら別名行を出さない（同名別人の統合）', () => {
    render(<MergePreviewPanel kind='creator' preview={preview({ newAliases: [] })} />);
    expect(screen.queryByText(/の別名になります/)).not.toBeInTheDocument();
  });

  it('パブリッシャーは購読プランの行を出さない（counts.plans が undefined）', () => {
    render(
      <MergePreviewPanel
        kind='publisher'
        preview={preview({
          counts: { contents: 1, favorites: 0, links: 1, aliases: 0 }
        })}
      />
    );
    expect(screen.getByText('作品 1件のパブリッシャーが変わります')).toBeInTheDocument();
    expect(screen.getByText('リンク 1件')).toBeInTheDocument();
    expect(screen.queryByText(/購読プラン/)).not.toBeInTheDocument();
  });

  it('シリーズはリンク・購読プランどちらの行も出さない', () => {
    render(
      <MergePreviewPanel
        kind='series'
        preview={preview({
          counts: { contents: 5, favorites: 2, aliases: 0 }
        })}
      />
    );
    expect(screen.getByText('作品 5件のシリーズが変わります')).toBeInTheDocument();
    expect(screen.getByText('お気に入り 2件')).toBeInTheDocument();
    expect(screen.queryByText(/リンク/)).not.toBeInTheDocument();
    expect(screen.queryByText(/購読プラン/)).not.toBeInTheDocument();
  });

  it('お気に入りが無ければ行を出さない', () => {
    render(
      <MergePreviewPanel
        kind='creator'
        preview={preview({ counts: { contents: 1, aliases: 0 } })}
      />
    );
    expect(screen.queryByText(/お気に入り/)).not.toBeInTheDocument();
  });

  it('契約・ドメイン・受け皿の項目があれば行を出す', () => {
    render(
      <MergePreviewPanel
        kind='creator'
        preview={preview({
          counts: {
            contents: 1,
            aliases: 0,
            contracts: 2,
            domains: 3,
            inboxRows: 4,
            inboxDropped: 5
          }
        })}
      />
    );
    expect(screen.getByText('契約 2件')).toBeInTheDocument();
    expect(screen.getByText('ドメイン 3件')).toBeInTheDocument();
    expect(screen.getByText('取り込みの受け皿 4件')).toBeInTheDocument();
    expect(screen.getByText('重複して捨てる受け皿 5件')).toBeInTheDocument();
  });
});
