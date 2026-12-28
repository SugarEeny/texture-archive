import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MarkdownBody } from './MarkdownBody';
import { resetMarkdownModuleForTest } from '../../utils/markdown/loadMarkdown';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';

const ctx: TaResolveContext = {
  mainContentId: 42,
  members: [
    {
      id: 42,
      contentTypeId: 'manga',
      totalPages: 20,
      files: [{ fileIndex: 0, fileName: 'content.cbz' }]
    },
    { id: 51, contentTypeId: 'manga', totalPages: 5, files: [] }
  ],
  pageUrl: vi.fn((id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`)
};

// モジュールレベルの Promise キャッシュを持つのでテスト間で持ち越さない
beforeEach(() => resetMarkdownModuleForTest());

/** レンダラ chunk の読み込みが終わるまで待つ */
async function renderBody(body: string) {
  const result = render(<MarkdownBody body={body} ctx={ctx} />);
  await waitFor(() =>
    expect(result.container.querySelector('[data-testid="markdown-fallback"]')).toBeNull()
  );
  return result;
}

describe('MarkdownBody', () => {
  it('見出し・リスト・強調を Markdown として描く', async () => {
    const { container } = await renderBody('## あらすじ\n\n- 一つ目\n- 二つ目\n\n**太字**');
    expect(screen.getByRole('heading', { level: 2, name: 'あらすじ' })).toBeInTheDocument();
    expect(container.querySelectorAll('li')).toHaveLength(2);
    expect(container.querySelector('strong')?.textContent).toBe('太字');
  });

  it('remark-gfm のテーブルが描ける', async () => {
    const { container } = await renderBody('| 章 | 頁 |\n| --- | --- |\n| 1 | 10 |');
    expect(container.querySelector('table')).not.toBeNull();
    expect(container.querySelectorAll('th')).toHaveLength(2);
  });

  it('ta:page 参照が作品のページ画像として解決される', async () => {
    const { container } = await renderBody('![表紙](ta:page/1)');
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/api/contents/42/page/1?q=light'
    );
  });

  it('ta:content 参照が urlTransform に潰されず、家族の作品の画像になる', async () => {
    const { container } = await renderBody('![差分](ta:content/51/page/3)');
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/api/contents/51/page/3?q=light'
    );
  });

  it('外部ホストの画像は img を作らない', async () => {
    const { container } = await renderBody('![外部](https://cdn.example.com/a.jpg)');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('外部 · 外部の画像は表示しません')).toBeInTheDocument();
  });

  it('本文中の生 HTML は実行されずテキストとしてエスケープされる', async () => {
    // rehype-raw を入れていないので、script も img onerror も DOM にならない
    const { container } = await renderBody(
      '<script>window.__pwned = 1</script>\n\n<img src=x onerror="window.__pwned = 1">'
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it('javascript: リンクはアンカーにせずテキストのまま出す', async () => {
    const { container } = await renderBody('[危険](javascript:alert(1))');
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('危険')).toBeInTheDocument();
  });

  it('レンダラの読み込み前は本文をプレーンテキストで出す', () => {
    const { container } = render(<MarkdownBody body={'## 見出し\n\n本文'} ctx={ctx} />);
    // 空白で待たせず、書式なしでも読める形を先に出す
    expect(container.querySelector('[data-testid="markdown-fallback"]')?.textContent).toContain(
      '## 見出し'
    );
  });

  it('採録の参照の画像は「取り込まれていないファイル」になり img を作らない', async () => {
    const { container } = await renderBody('![](ta:images/3)');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('取り込まれていないファイル')).toBeInTheDocument();
  });

  it('採録の参照のリンクは文字だけになる', async () => {
    const { container } = await renderBody('[音声](ta:audio/1)');
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('音声')).toBeInTheDocument();
  });

  it('採録の参照に似た別の ta: 文字列は素通しにしない', async () => {
    const { container } = await renderBody('[x](ta:images/3?a=1) [y](ta:foo/1)');
    expect(container.querySelector('a')).toBeNull();
  });

  it('保存前のファイルの参照 ta:pending は urlTransform に潰されず注記になる', async () => {
    const { container } = await renderBody('![a.png](ta:pending/s1/f/a.png)');
    // 潰されると src が空になり「外部の画像は表示しません」へ落ちる
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('a.png · アップロードされていないファイル')).toBeInTheDocument();
  });

  it('保存前のファイルの参照のリンクは href にせず文字だけになる', async () => {
    const { container } = await renderBody('[a.png](ta:pending/s1/f/a.png)');
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('a.png')).toBeInTheDocument();
  });
});
