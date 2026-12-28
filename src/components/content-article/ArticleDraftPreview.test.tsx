import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { resetMarkdownModuleForTest } from '../../utils/markdown/loadMarkdown';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';
import { ArticleDraftPreview, PREVIEW_IDLE_LENGTH, PREVIEW_IDLE_MS } from './ArticleDraftPreview';

const ctx: TaResolveContext = {
  mainContentId: 1,
  members: [{ id: 1, contentTypeId: 'manga', totalPages: 0, files: [] }],
  pageUrl: () => ''
};

beforeEach(() => {
  resetMarkdownModuleForTest();
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:local', revokeObjectURL: vi.fn() })
  );
});
afterEach(() => vi.unstubAllGlobals());

const REF = '![a.png](ta:pending/s/f/a.png)';
const source = { kind: 'image' as const, file: new File(['x'], 'a.png'), displayName: 'a.png' };

describe('ArticleDraftPreview', () => {
  it('lookup があれば保存前の参照を手元のファイルで描き、未確定の件数を出す', async () => {
    const lookup = () => source;
    const { container } = render(
      <ArticleDraftPreview body={`${REF}\n\n${REF}`} ctx={ctx} lookup={lookup} />
    );
    await waitFor(() =>
      expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:local')
    );
    expect(screen.getAllByText('保存後に確定').length).toBeGreaterThan(0);
    expect(screen.getByText('未確定の参照 2 件')).toBeInTheDocument();
  });

  it('lookup が無ければ「アップロードされていないファイル」の注記', async () => {
    render(<ArticleDraftPreview body={REF} ctx={ctx} />);
    expect(await screen.findByText('a.png · アップロードされていないファイル')).toBeInTheDocument();
  });

  it('参照が無ければ件数は出さない。本文が空なら案内を出す', () => {
    const { rerender } = render(<ArticleDraftPreview body='' ctx={ctx} />);
    expect(screen.getByText('本文を入力するとここにプレビューが出ます')).toBeInTheDocument();
    expect(screen.queryByText(/未確定の参照/)).toBeNull();
    rerender(<ArticleDraftPreview body='ただの本文' ctx={ctx} />);
    expect(screen.queryByText(/未確定の参照/)).toBeNull();
  });

  it('長い本文は入力が止まるまで解析しない（件数の更新で観測する）', () => {
    vi.useFakeTimers();
    try {
      const base = 'あ'.repeat(PREVIEW_IDLE_LENGTH + 1);
      const { rerender } = render(<ArticleDraftPreview body={base} ctx={ctx} />);
      rerender(<ArticleDraftPreview body={`${base}${REF}`} ctx={ctx} />);
      act(() => {
        vi.advanceTimersByTime(PREVIEW_IDLE_MS - 1);
      });
      expect(screen.queryByText(/未確定の参照/)).toBeNull();
      // 打ち続けるとタイマーが延びる
      rerender(<ArticleDraftPreview body={`${base}${REF}${REF}`} ctx={ctx} />);
      act(() => {
        vi.advanceTimersByTime(PREVIEW_IDLE_MS - 1);
      });
      expect(screen.queryByText(/未確定の参照/)).toBeNull();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByText('未確定の参照 2 件')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('採録の参照（collectedView）', () => {
    const sets = [
      {
        collectedId: 4,
        setId: 1,
        kind: 'images' as const,
        fileCount: 3,
        totalBytes: 1,
        status: 'ready' as const
      }
    ];
    const rowOf = (checked: boolean) => ({
      kind: 'images' as const,
      fileCount: 3,
      checked,
      isMain: true,
      status: 'ready' as const,
      setId: 1,
      variantNumber: null
    });

    it('束があれば採録の画像で描く', async () => {
      const { container } = render(
        <ArticleDraftPreview
          body='![](ta:images/2)'
          ctx={ctx}
          collectedView={{ sets, rows: [rowOf(true)] }}
        />
      );
      await waitFor(() =>
        expect(container.querySelector('img')?.getAttribute('src')).toContain(
          '/inbox/collected/4/files/1?kind=images'
        )
      );
      expect(screen.queryByText('取り込まれません')).toBeNull();
    });

    it('束を外している（checked: false）と「取り込まれません」を出す', async () => {
      render(
        <ArticleDraftPreview
          body='![](ta:images/2)'
          ctx={ctx}
          collectedView={{ sets, rows: [rowOf(false)] }}
        />
      );
      expect(await screen.findByText('取り込まれません')).toBeInTheDocument();
    });

    it('編集ページ（束なし・neutralMissing）は「採録に無い」と断定せず中立に言う', async () => {
      const { rerender } = render(
        <ArticleDraftPreview body='![](ta:images/2)' ctx={ctx} collectedView={null} />
      );
      expect(await screen.findByText('取り込まれていないファイル')).toBeInTheDocument();
      rerender(
        <ArticleDraftPreview
          body='![](ta:images/2)'
          ctx={ctx}
          collectedView={{ neutralMissing: true }}
        />
      );
      expect(await screen.findByText('採録のファイル')).toBeInTheDocument();
    });
  });
});
