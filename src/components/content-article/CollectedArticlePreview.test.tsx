import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { ArticleRefRow } from '../../utils/collected/articleRefFate';
import type { CollectedDialogFileSet } from '../../utils/collected/collectedTypes';
import { resetMarkdownModuleForTest } from '../../utils/markdown/loadMarkdown';
import { CollectedArticlePreview } from './CollectedArticlePreview';
import { MarkdownMedia } from './MarkdownMedia';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';

const build = vi.hoisted(() => ({ calls: 0 }));
vi.mock('./markdownComponents', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./markdownComponents')>();
  return {
    ...actual,
    buildMarkdownComponents: (...args: Parameters<typeof actual.buildMarkdownComponents>) => {
      build.calls += 1;
      return actual.buildMarkdownComponents(...args);
    }
  };
});

function set(kind: CollectedDialogFileSet['kind'], over: Partial<CollectedDialogFileSet> = {}) {
  return {
    collectedId: 7,
    setId: 1,
    kind,
    fileCount: 3,
    totalBytes: 1,
    status: 'ready',
    ...over
  } as CollectedDialogFileSet;
}
function row(over: Partial<ArticleRefRow> = {}): ArticleRefRow {
  return {
    kind: 'images',
    fileCount: 3,
    checked: true,
    isMain: true,
    status: 'ready',
    setId: 1,
    variantNumber: null,
    ...over
  };
}

afterEach(() => {
  resetMarkdownModuleForTest();
  build.calls = 0;
});

describe('MarkdownMedia（Context なし）', () => {
  it('採録の参照は従来どおり「取り込まれていないファイル」', () => {
    const ctx = {
      mainContentId: 1,
      members: [],
      pageUrl: () => ''
    } as TaResolveContext;
    render(<MarkdownMedia src='ta:images/1' alt='a' ctx={ctx} />);
    expect(screen.getByText('a · 取り込まれていないファイル')).toBeInTheDocument();
  });
});

describe('CollectedArticlePreview', () => {
  it('images / audio / video を採録の実ファイルで描く', async () => {
    const { container } = render(
      <CollectedArticlePreview
        body={'![表紙](ta:images/2)\n\n![曲](ta:audio/1)\n\n![動画](ta:video/3)'}
        sets={[set('images'), set('audio'), set('video')]}
      />
    );
    const img = await screen.findByAltText('表紙');
    expect(img.getAttribute('src')).toBe('/api/inbox/collected/7/files/1?kind=images');
    expect(img.getAttribute('loading')).toBe('lazy');
    expect(container.querySelector('audio')?.getAttribute('src')).toBe(
      '/api/inbox/collected/7/files/0?kind=audio'
    );
    expect(container.querySelector('audio')?.hasAttribute('controls')).toBe(true);
    expect(container.querySelector('video')?.getAttribute('src')).toBe(
      '/api/inbox/collected/7/files/2?kind=video'
    );
  });

  it('dropped は印と枠を出し、rows が無ければ出さない', async () => {
    const off = [row({ checked: false, isMain: false })];
    const { container, rerender } = render(
      <CollectedArticlePreview body='![a](ta:images/1)' sets={[set('images')]} rows={off} />
    );
    await screen.findByAltText('a');
    expect(screen.getByText('取り込まれません')).toBeInTheDocument();
    expect(container.querySelector('.border-warning')).not.toBeNull();
    rerender(<CollectedArticlePreview body='![a](ta:images/1)' sets={[set('images')]} />);
    expect(screen.queryByText('取り込まれません')).toBeNull();
    expect(container.querySelector('.border-warning')).toBeNull();
  });

  it('src が無い参照のプレースホルダ', async () => {
    render(
      <CollectedArticlePreview
        body={'![](ta:video/1)\n\n![](ta:audio/1)\n\n![x.zip](ta:other/1)\n\n![](ta:images/9)'}
        sets={[
          set('video', { status: 'receiving' }),
          set('audio', { status: 'imported' }),
          set('other'),
          set('images')
        ]}
      />
    );
    expect(await screen.findByText('受信中のファイル')).toBeInTheDocument();
    expect(screen.getByText('取り込み済みのファイル')).toBeInTheDocument();
    expect(screen.getByText('x.zip')).toBeInTheDocument();
    expect(screen.getByText('採録に無いファイル')).toBeInTheDocument();
  });

  it('編集ページ（sets 無し + neutralMissing）は中立の文言', async () => {
    render(<CollectedArticlePreview body='![](ta:images/1)' neutralMissing />);
    expect(await screen.findByText('採録のファイル')).toBeInTheDocument();
    expect(screen.queryByText('採録に無いファイル')).toBeNull();
  });

  it('rows が変わっても Markdown を作り直さない（DOM も components も据え置き）', async () => {
    const sets = [set('images')];
    const { rerender } = render(
      <CollectedArticlePreview body='![a](ta:images/1)' sets={sets} rows={[row()]} />
    );
    const img = await screen.findByAltText('a');
    const calls = build.calls;
    rerender(
      <CollectedArticlePreview
        body='![a](ta:images/1)'
        sets={sets}
        rows={[row({ checked: false, isMain: false })]}
      />
    );
    expect(screen.getByText('取り込まれません')).toBeInTheDocument();
    expect(screen.getByAltText('a')).toBe(img);
    expect(build.calls).toBe(calls);
  });
});

describe('CollectedArticlePreview（psd / clip）', () => {
  it('fileNames でその位置が psd なら img を出さずチップにする', async () => {
    const sets = [set('images', { fileNames: ['0001.png', '0002.psd', '0003.png'] })];
    const { container } = render(
      <CollectedArticlePreview body='![表紙](ta:images/2)' sets={sets} />
    );
    expect(await screen.findByText('表紙 · PSD（取り込むと表示されます）')).toBeInTheDocument();
    expect(container.querySelector('img')).not.toBeInTheDocument();
  });

  it('fileNames が無い束は img を出し、読み込み失敗でチップに切り替わる', async () => {
    const { container } = render(
      <CollectedArticlePreview body='![表紙](ta:images/1)' sets={[set('images')]} />
    );
    const img = await screen.findByAltText('表紙');
    fireEvent.error(img);
    expect(
      screen.getByText('表紙 · 表示できない画像（取り込むと表示されます）')
    ).toBeInTheDocument();
    expect(container.querySelector('img')).not.toBeInTheDocument();
  });
});
