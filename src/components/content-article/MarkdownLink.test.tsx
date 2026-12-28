import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { TaViewerLinkContext } from './taViewerLinkContext';
import { render, screen } from '@testing-library/react';
import { MarkdownLink } from './MarkdownLink';
import type { TaResolveContext } from '../../utils/markdown/resolveTaRef';

const ctx: TaResolveContext = {
  mainContentId: 42,
  members: [
    {
      id: 42,
      contentTypeId: 'manga',
      totalPages: 20,
      files: [{ fileIndex: 0, fileName: 'content.cbz' }]
    }
  ],
  pageUrl: vi.fn((id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`)
};

describe('MarkdownLink', () => {
  it('ta: 参照は解決先の URL へのリンクにする', () => {
    render(
      <MarkdownLink href='ta:page/5' ctx={ctx}>
        5ページ目
      </MarkdownLink>
    );
    expect(screen.getByRole('link', { name: '5ページ目' }).getAttribute('href')).toBe(
      '/api/contents/42/page/5?q=light'
    );
  });

  it('解決できない ta: 参照はリンクにしない（飛び先が無い）', () => {
    const { container } = render(
      <MarkdownLink href='ta:page/999' ctx={ctx}>
        存在しないページ
      </MarkdownLink>
    );
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('存在しないページ')).toBeInTheDocument();
  });

  it('外部リンクは新しいタブで開き、リファラを渡さない', () => {
    render(
      <MarkdownLink href='https://example.com' ctx={ctx}>
        公式サイト
      </MarkdownLink>
    );
    const a = screen.getByRole('link', { name: '公式サイト' });
    expect(a).toHaveAttribute('target', '_blank');
    expect(a.getAttribute('rel')).toBe('noreferrer noopener');
  });

  it('同一オリジンの相対リンクは新しいタブで開かない', () => {
    render(
      <MarkdownLink href='/contents/1' ctx={ctx}>
        作品へ
      </MarkdownLink>
    );
    expect(screen.getByRole('link', { name: '作品へ' })).not.toHaveAttribute('target');
  });

  it('href が空（urlTransform に潰された危険なスキーム）ならテキストのまま出す', () => {
    const { container } = render(
      <MarkdownLink href='' ctx={ctx}>
        危険なリンク
      </MarkdownLink>
    );
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('危険なリンク')).toBeInTheDocument();
  });

  it('採録の参照はリンクにせず文字だけを出す', () => {
    const { container } = render(
      <MarkdownLink href='ta:audio/1' ctx={ctx}>
        音声
      </MarkdownLink>
    );
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('音声')).toBeInTheDocument();
  });

  it('ダウンロードのリンクは、リンクの文字を表示名と download 属性にする', () => {
    const novel: TaResolveContext = {
      ...ctx,
      members: [
        {
          id: 42,
          contentTypeId: 'novel',
          totalPages: 0,
          files: [{ fileIndex: 0, fileName: '0001.zip' }]
        }
      ]
    };
    render(
      <MarkdownLink href='ta:file/0' ctx={novel}>
        元の名前.zip
      </MarkdownLink>
    );
    expect(screen.getByRole('link', { name: '元の名前.zip' }).getAttribute('download')).toBe(
      '元の名前.zip'
    );
  });

  it('家族の別作品の ta:content 参照はリンクにする', () => {
    render(
      <MarkdownLink
        href='ta:content/50/file/1'
        ctx={{
          ...ctx,
          members: [
            ...ctx.members,
            {
              id: 50,
              contentTypeId: 'video',
              totalPages: 0,
              files: [{ fileIndex: 1, fileName: 'v.mp4' }]
            }
          ]
        }}
      >
        動画
      </MarkdownLink>
    );
    expect(screen.getByRole('link', { name: '動画' }).getAttribute('href')).toBe(
      '/api/contents/50/video/file?fileIndex=1'
    );
  });

  it('保存前のファイルの参照はリンクにしない', () => {
    const { container } = render(
      <MarkdownLink href='ta:pending/s1/f/a.png' ctx={ctx}>
        a.png
      </MarkdownLink>
    );
    expect(container.querySelector('a')).toBeNull();
    expect(screen.getByText('a.png')).toBeInTheDocument();
  });

  it('TaViewerLinkContext 有効時は ta: 参照をビューアーへのリンクにする', () => {
    render(
      <MemoryRouter>
        <TaViewerLinkContext.Provider value={true}>
          <MarkdownLink href='ta:page/5' ctx={ctx}>
            5ページ目
          </MarkdownLink>
        </TaViewerLinkContext.Provider>
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: '5ページ目' }).getAttribute('href')).toBe(
      '/contents/42/view?page=5'
    );
  });

  it('有効でもビューアーを持たない形式（files）は今のままダウンロード', () => {
    render(
      <MemoryRouter>
        <TaViewerLinkContext.Provider value={true}>
          <MarkdownLink
            href='ta:file/0'
            ctx={{
              ...ctx,
              members: [{ id: 42, contentTypeId: 'files', totalPages: 0, files: ctx.members[0].files }]
            }}
          >
            cbz
          </MarkdownLink>
        </TaViewerLinkContext.Provider>
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: 'cbz' }).hasAttribute('download')).toBe(true);
  });
});
