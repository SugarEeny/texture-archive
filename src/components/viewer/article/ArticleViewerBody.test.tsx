import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { ArticleViewerBody } from './ArticleViewerBody';
import {
  createMockContentDetail,
  createMockContentDetailFile
} from '../../../test-utils/mockContentDetail';
import type { ContentDetail } from '../../../types/ui';

const apiFetchMock = vi.hoisted(() => vi.fn());
vi.mock('../../../services/apiFetch', () => ({ apiFetch: apiFetchMock }));
vi.mock('../../../services/api', () => ({
  api: { getContentPageUrl: (id: number, n: number) => `/api/contents/${id}/page/${n}` }
}));

const ok = (text: string) => ({ ok: true, status: 200, text: () => Promise.resolve(text) });
const mdFile = createMockContentDetailFile({ fileName: 'article.md' });
const member = (id: number, label: string | null, isMain: boolean) => ({
  id,
  title: `t${id}`,
  label,
  contentTypeId: 'article',
  thumbnailUrl: null,
  isMain
});

const renderBody = (over: Partial<ContentDetail> = {}) =>
  render(
    <MemoryRouter>
      <ArticleViewerBody
        content={createMockContentDetail({
          id: 10,
          title: '記事の題',
          contentTypeId: 'article',
          platformType: 'purchase',
          files: [mdFile],
          ...over
        })}
      />
    </MemoryRouter>
  );

describe('ArticleViewerBody', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiFetchMock.mockResolvedValue(ok('本文テキスト'));
  });

  it('本体の題名は label を優先し、無ければ title', () => {
    renderBody({ label: 'ラベル' });
    expect(screen.getByText('ラベル')).toBeInTheDocument();
  });

  it('バリアント無しなら題名はボタンにならない', () => {
    renderBody();
    expect(screen.getByText('記事の題')).toBeInTheDocument();
    expect(screen.queryByTitle('バリアント切り替え')).toBeNull();
  });

  it('バリアントがあれば題名がボタンになる', () => {
    renderBody({ variantGroup: [member(10, null, true), member(11, null, false)] });
    expect(screen.getByTitle('バリアント切り替え')).toBeInTheDocument();
  });

  it('子の題名は displayLabel（名前が無ければ variantN）', () => {
    renderBody({
      id: 11,
      parentContent: { id: 10, title: '親', platformType: 'purchase' },
      variantGroup: [member(10, null, true), member(11, null, false)]
    });
    expect(screen.getByText('variant1')).toBeInTheDocument();
  });

  it('URL も公開日時も無ければ 2 行目を出さない', () => {
    renderBody();
    expect(screen.queryByTestId('article-meta-row')).toBeNull();
  });

  it('URL と公開日（暦の日付）があれば 2 行目に出し、URL は新しいタブで開く', () => {
    renderBody({ url: 'https://example.com/a', releaseDate: '2024-03-05T00:00:00.000Z' });
    const link = screen.getByRole('link', { name: 'https://example.com/a' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(screen.getByText('2024/03/05')).toBeInTheDocument();
  });

  it('md は本文を描く', async () => {
    renderBody();
    await waitFor(() => expect(screen.getByText('本文テキスト')).toBeInTheDocument());
    expect(apiFetchMock).toHaveBeenCalledWith('/api/contents/10/document/file?fileIndex=0');
  });

  it('html は未対応の案内で、本文を取りに行かず DOM に HTML を入れない', () => {
    renderBody({ files: [createMockContentDetailFile({ fileName: 'article.html' })] });
    expect(screen.getByText('未対応の形式です')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '閉じる' })).toHaveLength(2);
    expect(apiFetchMock).not.toHaveBeenCalled();
    expect(document.querySelector('article-html, iframe, script')).toBeNull();
  });

  it('本文ファイルが無ければ「本文がありません」と編集への導線', () => {
    renderBody({ files: [] });
    expect(screen.getByText('本文がありません')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '編集画面を開く' })).toHaveAttribute(
      'href',
      '/contents/10/edit/purchase'
    );
  });

  it('404 も同じ案内', async () => {
    apiFetchMock.mockResolvedValue({ ok: false, status: 404, text: () => Promise.resolve('') });
    renderBody();
    expect(await screen.findByText('本文がありません')).toBeInTheDocument();
  });

  it('本体の編集リンクは ?article= を付けない', () => {
    renderBody();
    expect(screen.getByRole('link', { name: '編集' })).toHaveAttribute(
      'href',
      '/contents/10/edit/purchase'
    );
  });

  it('子の編集リンクは本体の編集で ?article=<自分の id>', async () => {
    renderBody({ id: 11, parentContent: { id: 10, title: '親', platformType: 'purchase' } });
    await waitFor(() =>
      expect(screen.getByRole('link', { name: '編集' })).toHaveAttribute(
        'href',
        '/contents/10/edit/purchase?article=11'
      )
    );
  });

  it('子の編集リンクは子自身ではなく本体の platformType で選ぶ', () => {
    renderBody({
      id: 11,
      platformType: 'other',
      parentContent: { id: 10, title: '親', platformType: 'subscription' }
    });
    expect(screen.getByRole('link', { name: '編集' })).toHaveAttribute(
      'href',
      '/contents/10/edit/subscription?article=11'
    );
  });

  it('編集できない platformType では編集リンクを出さない', () => {
    renderBody({ platformType: 'other' });
    expect(screen.queryByRole('link', { name: '編集' })).toBeNull();
  });

  it('下へスクロールで浮遊バーが隠れ、上へスクロールで戻る', () => {
    renderBody();
    const scroller = screen.getByTestId('article-viewer');
    Object.defineProperty(scroller, 'scrollHeight', { value: 3000, configurable: true });
    Object.defineProperty(scroller, 'clientHeight', { value: 500, configurable: true });
    const scrollTo = (top: number) =>
      act(() => {
        Object.defineProperty(scroller, 'scrollTop', { value: top, configurable: true });
        scroller.dispatchEvent(new Event('scroll'));
      });
    const bar = screen.getByTestId('viewer-top-bar');
    expect(bar).not.toHaveAttribute('data-hidden');
    scrollTo(400);
    expect(bar).toHaveAttribute('data-hidden', 'true');
    expect(bar).toHaveAttribute('inert');
    scrollTo(300);
    expect(bar).not.toHaveAttribute('data-hidden');
    expect(bar).not.toHaveAttribute('inert');
  });

  it('本文の画像は作品のビューアー（?page=N）へのリンクになる', async () => {
    apiFetchMock.mockResolvedValue(ok('![挿絵](ta:content/20/page/2)'));
    renderBody({
      variantGroup: [
        member(10, null, true),
        { ...member(20, null, false), contentTypeId: 'manga', totalPages: 5, files: [] }
      ]
    });
    const link = await screen.findByRole('link', { name: 'ビューアーで開く' });
    expect(link.getAttribute('href')).toBe('/contents/20/view?page=2');
    expect(link.querySelector('img')).not.toBeNull();
    expect(link).toHaveAttribute('data-ta-viewer-link');
  });

  describe('Esc で閉じる', () => {
    function Path() {
      return <span data-testid='path'>{useLocation().pathname}</span>;
    }
    const renderAt = () =>
      render(
        <MemoryRouter initialEntries={['/contents/10/view']}>
          <ArticleViewerBody
            content={createMockContentDetail({
              id: 10,
              contentTypeId: 'article',
              platformType: 'purchase',
              files: [mdFile]
            })}
          />
          <Path />
        </MemoryRouter>
      );

    it('ダイアログが無ければ Esc で詳細へ戻る', async () => {
      renderAt();
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/contents/10'));
      expect(screen.getByTestId('path')).not.toHaveTextContent('/view');
    });

    it('ダイアログの中で押した Esc ではビューアーを閉じない', () => {
      renderAt();
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'dialog');
      const button = document.createElement('button');
      dialog.appendChild(button);
      document.body.appendChild(dialog);
      act(() => {
        button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      });
      dialog.remove();
      expect(screen.getByTestId('path')).toHaveTextContent('/contents/10/view');
    });
  });
});
