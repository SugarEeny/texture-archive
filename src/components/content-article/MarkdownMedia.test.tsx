import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { TaViewerLinkContext } from './taViewerLinkContext';
import { render, screen, waitFor } from '@testing-library/react';
import { MarkdownMedia } from './MarkdownMedia';
import { PendingRefPreviewContext, type PendingRefSource } from './pendingRefPreviewContext';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';

const pageUrl = vi.fn((id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`);

type Member = TaResolveContext['members'][number];

/** 本体（id 42）の形を overrides で変える。others は家族のバリアント */
const ctx = (
  overrides: Partial<Omit<Member, 'id'>> & { others?: Member[] } = {}
): TaResolveContext => {
  const { others = [], ...main } = overrides;
  return {
    mainContentId: 42,
    members: [
      {
        id: 42,
        contentTypeId: 'manga',
        totalPages: 20,
        files: [{ fileIndex: 0, fileName: 'content.cbz' }],
        ...main
      },
      ...others
    ],
    pageUrl
  };
};

describe('MarkdownMedia', () => {
  it('ta:page/N を作品のページ画像として描く', () => {
    render(<MarkdownMedia src='ta:page/3' alt='3ページ目' ctx={ctx()} />);
    const img = screen.getByAltText('3ページ目');
    expect(img.getAttribute('src')).toBe('/api/contents/42/page/3?q=light');
    expect(img.getAttribute('loading')).toBe('lazy');
  });

  it('外部ホストの画像は取りに行かず alt にフォールバックする', () => {
    const { container } = render(
      <MarkdownMedia src='https://cdn.example.com/a.jpg' alt='外部画像' ctx={ctx()} />
    );
    // img を一切出さない = 閲覧しただけで外部へリクエストが飛ばない
    expect(container.querySelector('img')).toBeNull();
    // alt と注記の両方を見える形で出す（注記だけを title に隠さない）
    expect(screen.getByText('外部画像 · 外部の画像は表示しません')).toBeInTheDocument();
  });

  it('作り直しで消えたページ（ta:removed）は画像を出さず「削除されたページ」と注記する', () => {
    const { container } = render(<MarkdownMedia src='ta:removed/page/3' alt='図' ctx={ctx()} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('図 · 削除されたページ')).toBeInTheDocument();
  });

  it('消えたファイル（ta:removed/file）は「削除されたファイル」と注記する', () => {
    render(<MarkdownMedia src='ta:removed/file/2' alt='動画' ctx={ctx()} />);
    expect(screen.getByText('動画 · 削除されたファイル')).toBeInTheDocument();
  });

  it('範囲外のページは壊れた画像でなくプレースホルダを出す', () => {
    const { container } = render(<MarkdownMedia src='ta:page/999' alt='' ctx={ctx()} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText(/未解決の参照/)).toBeInTheDocument();
  });

  it('動画作品の ta:file/N は video 要素で描く', () => {
    const { container } = render(
      <MarkdownMedia
        src='ta:file/1'
        alt='本編'
        ctx={ctx({
          contentTypeId: 'video',
          files: [
            { fileIndex: 0, fileName: 'ep01.mp4' },
            { fileIndex: 1, fileName: 'ep02.mp4' }
          ]
        })}
      />
    );
    const video = container.querySelector('video');
    expect(video?.getAttribute('src')).toBe('/api/contents/42/video/file?fileIndex=1');
    expect(video).toHaveAttribute('controls');
  });

  it('音声作品の ta:file/N は audio 要素で描く', () => {
    const { container } = render(
      <MarkdownMedia
        src='ta:file/0'
        alt='トラック'
        ctx={ctx({ contentTypeId: 'audio', files: [{ fileIndex: 0, fileName: 't01.mp3' }] })}
      />
    );
    expect(container.querySelector('audio')?.getAttribute('src')).toBe(
      '/api/contents/42/audio/file?fileIndex=0'
    );
  });

  it('文書作品の ta:file/N はダウンロードリンクにする', () => {
    render(
      <MarkdownMedia
        src='ta:file/0'
        alt=''
        ctx={ctx({ contentTypeId: 'novel', files: [{ fileIndex: 0, fileName: '本文.txt' }] })}
      />
    );
    const link = screen.getByRole('link', { name: /本文\.txt/ });
    expect(link.getAttribute('href')).toBe('/api/contents/42/document/file?fileIndex=0');
  });

  it('ダウンロードの表示名と download 属性は alt を優先し、無ければ fileName', () => {
    const novel = ctx({ contentTypeId: 'novel', files: [{ fileIndex: 0, fileName: '0001.zip' }] });
    const { rerender } = render(<MarkdownMedia src='ta:file/0' alt='元の名前.zip' ctx={novel} />);
    let link = screen.getByRole('link', { name: '元の名前.zip' });
    expect(link.getAttribute('download')).toBe('元の名前.zip');
    rerender(<MarkdownMedia src='ta:file/0' alt='' ctx={novel} />);
    link = screen.getByRole('link', { name: '0001.zip' });
    expect(link.getAttribute('download')).toBe('0001.zip');
  });

  it('alt が無くても、元の名前があればそれでダウンロードする（保存名の 0001.zip ではなく）', () => {
    const files = ctx({
      contentTypeId: 'files',
      files: [{ fileIndex: 0, fileName: '0001.zip', originalName: '壁紙.zip' }]
    });
    render(<MarkdownMedia src='ta:file/0' alt='' ctx={files} />);
    const link = screen.getByRole('link', { name: '壁紙.zip' });
    expect(link.getAttribute('download')).toBe('壁紙.zip');
    expect(link.getAttribute('href')).toBe('/api/contents/42/document/file?fileIndex=0');
  });

  it('家族の別作品の ta:content 参照を解決する', () => {
    const { container } = render(
      <MarkdownMedia
        src='ta:content/51/page/2'
        alt='差分'
        ctx={ctx({ others: [{ id: 51, contentTypeId: 'manga', totalPages: 5, files: [] }] })}
      />
    );
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/api/contents/51/page/2?q=light'
    );
  });

  it('家族に居ない ta:content 参照は未解決の表示になる', () => {
    const { container } = render(<MarkdownMedia src='ta:content/51/page/2' alt='' ctx={ctx()} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('未解決の参照: ta:content/51/page/2')).toBeInTheDocument();
  });

  it('画像作品で ta:file/N を書いても解決しない（ページ番号で指すため）', () => {
    const { container } = render(<MarkdownMedia src='ta:file/0' alt='x' ctx={ctx()} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('video')).toBeNull();
  });

  it('ラッパは phrasing content の span で、p の中に入れても DOM が壊れない', () => {
    const { container } = render(
      <p>
        <MarkdownMedia src='ta:page/1' alt='表紙' ctx={ctx()} />
      </p>
    );
    // div を返していると React が p > div を検知して警告を出す
    expect(container.querySelector('p > div')).toBeNull();
    expect(container.querySelector('p > span > img')).not.toBeNull();
  });

  it('採録の参照は「取り込まれていないファイル」と描き、img を作らない', () => {
    const { container } = render(<MarkdownMedia src='ta:images/3' alt='' ctx={ctx()} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('取り込まれていないファイル')).toBeInTheDocument();
  });

  it('採録の参照に alt があれば alt と「取り込まれていないファイル」の両方を見せる', () => {
    render(<MarkdownMedia src='ta:video/1' alt='動画' ctx={ctx()} />);
    expect(screen.getByText('動画 · 取り込まれていないファイル')).toBeInTheDocument();
  });

  it('解決できない ta:page に alt があれば alt と未解決の注記の両方を見せる', () => {
    render(<MarkdownMedia src='ta:page/999' alt='範囲外' ctx={ctx()} />);
    expect(screen.getByText('範囲外 · 未解決の参照: ta:page/999')).toBeInTheDocument();
  });

  describe('保存前のファイルの参照（ta:pending）', () => {
    const REF = 'ta:pending/s1/f/a.png';
    const source = (over: Partial<PendingRefSource> = {}): PendingRefSource => ({
      kind: 'image',
      file: new File(['x'], 'a.png', { type: 'image/png' }),
      displayName: 'a.png',
      ...over
    });

    beforeEach(() => {
      vi.stubGlobal(
        'URL',
        Object.assign(URL, { createObjectURL: () => 'blob:local-a', revokeObjectURL: vi.fn() })
      );
    });
    afterEach(() => vi.unstubAllGlobals());

    it('Context が無い（記事の画面）ときは注記だけで img を作らない', () => {
      const { container } = render(<MarkdownMedia src={REF} alt='a.png' ctx={ctx()} />);
      expect(container.querySelector('img')).toBeNull();
      expect(screen.getByText('a.png · アップロードされていないファイル')).toBeInTheDocument();
    });

    it('lookup が返せば画像を出し「保存後に確定」を添える', async () => {
      const { container } = render(
        <PendingRefPreviewContext.Provider value={{ lookup: () => source() }}>
          <MarkdownMedia src={REF} alt='a.png' ctx={ctx()} />
        </PendingRefPreviewContext.Provider>
      );
      await waitFor(() => expect(container.querySelector('img')).not.toBeNull());
      expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:local-a');
      expect(screen.getByText('保存後に確定')).toBeInTheDocument();
    });

    it('画像以外（other）はファイル名のチップ + 「保存後に確定」', () => {
      const { container } = render(
        <PendingRefPreviewContext.Provider
          value={{ lookup: () => source({ kind: 'other', displayName: 'b.zip' }) }}
        >
          <MarkdownMedia src={REF} alt='' ctx={ctx()} />
        </PendingRefPreviewContext.Provider>
      );
      expect(container.querySelector('img')).toBeNull();
      expect(screen.getByText('b.zip · 保存後に確定')).toBeInTheDocument();
    });

    it('lookup が null（スロットから消えた）なら警告を出す', () => {
      const { container } = render(
        <PendingRefPreviewContext.Provider value={{ lookup: () => null }}>
          <MarkdownMedia src={REF} alt='a.png' ctx={ctx()} />
        </PendingRefPreviewContext.Provider>
      );
      expect(container.querySelector('img')).toBeNull();
      expect(screen.getByText(/ファイルが見つかりません/)).toBeInTheDocument();
    });
  });

  describe('ビューアーリンク（TaViewerLinkContext 有効時）', () => {
    const others: Member[] = [
      { id: 7, contentTypeId: 'video', totalPages: 0, files: [{ fileIndex: 1, fileName: 'a.mp4' }] },
      { id: 8, contentTypeId: 'novel', totalPages: 0, files: [{ fileIndex: 0, fileName: 'a.epub' }] },
      { id: 9, contentTypeId: 'files', totalPages: 0, files: [{ fileIndex: 0, fileName: 'a.zip' }] }
    ];
    const renderOn = (src: string, on = true) =>
      render(
        <MemoryRouter>
          <TaViewerLinkContext.Provider value={on}>
            <MarkdownMedia src={src} alt='x' ctx={ctx({ others })} />
          </TaViewerLinkContext.Provider>
        </MemoryRouter>
      );

    it('画像は ?page=N のリンクで包む', () => {
      renderOn('ta:page/3');
      const link = screen.getByRole('link', { name: 'ビューアーで開く' });
      expect(link.getAttribute('href')).toBe('/contents/42/view?page=3');
      expect(link.querySelector('img')).not.toBeNull();
    });

    it('動画はプレーヤーの下に文字リンクを足す', () => {
      const { container } = renderOn('ta:content/7/file/1');
      expect(container.querySelector('video')).not.toBeNull();
      expect(screen.getByRole('link', { name: 'ビューアーで開く' }).getAttribute('href')).toBe(
        '/contents/7/view?file=1'
      );
    });

    it('novel はダウンロードの代わりにビューアーへのチップ（download 属性なし）', () => {
      renderOn('ta:content/8/file/0');
      const link = screen.getByRole('link');
      expect(link.getAttribute('href')).toBe('/contents/8/view');
      expect(link.hasAttribute('download')).toBe(false);
    });

    it('files 形式は今のままダウンロード', () => {
      renderOn('ta:content/9/file/0');
      expect(screen.getByRole('link').hasAttribute('download')).toBe(true);
    });

    it('無効なら画像にリンクを付けない', () => {
      renderOn('ta:page/3', false);
      expect(screen.queryByRole('link')).toBeNull();
    });
  });
});
