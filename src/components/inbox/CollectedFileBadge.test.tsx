import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { CollectedFileBadges } from './CollectedFileBadge';
import type { CollectedRowFileBadgeEntry } from '../../utils/collected/collectedFileSetGroupView';

const ready = (
  fileKind: CollectedRowFileBadgeEntry['fileKind'],
  text: string
): CollectedRowFileBadgeEntry => ({ fileKind, badge: { kind: 'ready', text, fileKind } });

describe('CollectedFileBadges', () => {
  it('空なら何も出さない', () => {
    const { container } = render(<CollectedFileBadges badges={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('4 種そろえば pill が 4 つ・数付き・渡した順', () => {
    render(
      <CollectedFileBadges
        badges={[
          ready('images', '画像12'),
          ready('video', '動画1'),
          ready('audio', '音声2'),
          ready('other', 'その他1')
        ]}
      />
    );
    const pills = screen.getAllByTestId('file-badge');
    expect(pills.map((p) => p.getAttribute('aria-label'))).toEqual([
      '画像12',
      '動画1',
      '音声2',
      'その他1'
    ]);
    // 数は常に見える（SP で文字を畳んでも残る）。文字は @max-md で畳む
    expect(pills[0].querySelector('[data-part="count"]')?.textContent).toBe('12');
    expect(pills[0].querySelector('[data-part="label"]')).toHaveClass('@max-md:hidden');
    expect(pills[0].querySelector('[data-part="count"]')).not.toHaveClass('@max-md:hidden');
    expect(pills[0].querySelector('svg')).not.toBeNull();
  });

  it('receiving は種類のアイコン + 回転スピナー + 「受信中」', () => {
    render(<CollectedFileBadges badges={[{ fileKind: 'audio', badge: { kind: 'receiving' } }]} />);
    const el = screen.getByTestId('file-badge');
    expect(el).toHaveAttribute('aria-label', '音声 受信中');
    expect(screen.getByText('受信中')).toBeInTheDocument();
    expect(el.querySelector('[data-slot="brand-spinner"]')).not.toBeNull();
    // 種類のアイコン + スピナーで svg は 2 つ
    expect(el.querySelectorAll('svg')).toHaveLength(2);
  });

  it('waiting は「受信待ち」でスピナーなし', () => {
    render(<CollectedFileBadges badges={[{ fileKind: 'video', badge: { kind: 'waiting' } }]} />);
    expect(screen.getByText('受信待ち')).toBeInTheDocument();
    expect(document.querySelector('[data-slot="brand-spinner"]')).toBeNull();
  });

  it('stale は警告色の「放置」', () => {
    render(<CollectedFileBadges badges={[{ fileKind: 'other', badge: { kind: 'stale' } }]} />);
    expect(screen.getByTestId('file-badge')).toHaveClass('text-warning');
    expect(screen.getByText('放置')).toBeInTheDocument();
  });

  // 畳んだ（行コンテナ 448px 未満）ときも、ready の pill と同じ高さ・角丸・余白を残す。
  // 受信中・受信待ちは面（bg-muted）、放置は警告の枠（border-warning。警告は面でなく枠）
  it('受信系は畳んだときも pill と同じ形（高さ・角丸・余白）を残す', () => {
    render(
      <CollectedFileBadges
        badges={[
          { fileKind: 'audio', badge: { kind: 'receiving' } },
          { fileKind: 'video', badge: { kind: 'waiting' } },
          { fileKind: 'other', badge: { kind: 'stale' } }
        ]}
      />
    );
    for (const el of screen.getAllByTestId('file-badge')) {
      expect(el).toHaveClass('@max-md:h-5.5', '@max-md:rounded-full', '@max-md:px-2');
    }
    const [receiving, waiting, stale] = screen.getAllByTestId('file-badge');
    expect(receiving).toHaveClass('@max-md:bg-muted');
    expect(waiting).toHaveClass('@max-md:bg-muted');
    expect(stale).toHaveClass('@max-md:border', '@max-md:border-warning');
  });
});
