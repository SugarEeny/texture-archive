import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ConfirmFieldTable } from './ConfirmFieldTable';
import { ConfirmArticleRows } from './ConfirmArticleRows';
import type { ConfirmRow } from './buildEditConfirmView';
import type { ConfirmEntitySources } from './confirmEntityVisual';

const sources: ConfirmEntitySources = { publishers: [], creators: [], series: [], platforms: [] };
const text = (t: string) => ({ type: 'text' as const, text: t });
const row = (
  key: ConfirmRow['key'],
  layout: ConfirmRow['layout'],
  o = '旧',
  n = '新'
): ConfirmRow => ({
  key,
  label: `L-${key}`,
  layout,
  old: text(o),
  new: text(n)
});

describe('ConfirmFieldTable', () => {
  it('short は 1 行（旧は取り消し線の muted、新は太字）', () => {
    const { container } = render(
      <ConfirmFieldTable rows={[row('volNumber', 'short', '3', '4')]} sources={sources} />
    );
    expect(container.querySelector('[data-layout="short"]')).not.toBeNull();
    expect(container.querySelector('[data-layout="long"]')).toBeNull();
    expect(screen.getByText('3')).toHaveClass('line-through', 'text-muted-foreground');
    expect(screen.getByText('4')).toHaveClass('font-semibold');
    expect(screen.getByText('L-volNumber')).toBeInTheDocument();
  });

  it('long は 4 列で、狭い時（480px 未満）は 2 列へ縦積みになるクラスが付く', () => {
    const { container } = render(
      <ConfirmFieldTable rows={[row('title', 'long', '旧題', '新題')]} sources={sources} />
    );
    const long = container.querySelector('[data-layout="long"]');
    expect(long).toHaveClass(
      'grid-cols-[104px_1fr_16px_1fr]',
      '@max-[480px]:grid-cols-[104px_1fr]'
    );
    expect(container.firstElementChild).toHaveClass('@container');
  });

  it('URL は文字の途中でも折り返す', () => {
    render(
      <ConfirmFieldTable rows={[row('url', 'long', 'https://a', 'https://b')]} sources={sources} />
    );
    expect(screen.getByText('https://a')).toHaveClass('break-all');
  });

  it('サムネ行は thumb と note を出す', () => {
    render(
      <ConfirmFieldTable
        rows={[
          {
            key: 'thumbnail',
            label: 'サムネイル',
            layout: 'short',
            old: { type: 'thumb', url: '/a.webp' },
            new: { type: 'thumb', url: '/b.webp' },
            note: '画像を差し替え'
          }
        ]}
        sources={sources}
      />
    );
    expect(screen.getAllByRole('img').map((i) => i.getAttribute('src'))).toEqual([
      '/a.webp',
      '/b.webp'
    ]);
    expect(screen.getByText('画像を差し替え')).toBeInTheDocument();
  });
});

describe('ConfirmArticleRows', () => {
  it('追加 / 更新 / 削除を件数つきの見出しと名前で出し、0 件は出さない', () => {
    render(
      <ConfirmArticleRows
        changes={{ added: ['あとがき'], updated: [], removed: ['告知', '旧稿'], mainBody: false }}
      />
    );
    expect(screen.getByText('追加（1）')).toBeInTheDocument();
    expect(screen.getByText('あとがき')).toBeInTheDocument();
    expect(screen.getByText('削除（2）')).toBeInTheDocument();
    expect(screen.getByText('告知、旧稿')).toBeInTheDocument();
    expect(screen.queryByText(/更新/)).toBeNull();
    expect(screen.queryByText('記事の本文を保存')).toBeNull();
  });

  it('本体の本文保存の行', () => {
    render(
      <ConfirmArticleRows changes={{ added: [], updated: [], removed: [], mainBody: true }} />
    );
    expect(screen.getByText('本体')).toBeInTheDocument();
    expect(screen.getByText('記事の本文を保存')).toBeInTheDocument();
  });
});
