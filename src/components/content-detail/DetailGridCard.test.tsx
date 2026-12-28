import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DetailGridCard, DetailCardGrid } from './DetailGridCard';

describe('DetailGridCard', () => {
  it('キャプションの2行を出す', () => {
    render(<DetailGridCard alt='表紙' title='第2話のはじまり' subtitle='2024/08/15' />);
    expect(screen.getByText('第2話のはじまり')).toBeInTheDocument();
    expect(screen.getByText('2024/08/15')).toBeInTheDocument();
  });

  it('subtitle が無ければ1行だけ', () => {
    render(<DetailGridCard alt='表紙' title='本体' />);
    expect(screen.getByText('本体')).toBeInTheDocument();
  });

  // 折り返すとカードごとに高さが変わり、グリッドの行が揃わなくなる
  it('キャプションは truncate する', () => {
    render(<DetailGridCard alt='表紙' title='とても長い名前' subtitle='とても長い補足' />);
    expect(screen.getByText('とても長い名前').className).toContain('truncate');
    expect(screen.getByText('とても長い補足').className).toContain('truncate');
  });

  it('onClick が無ければ押せる要素にしない', () => {
    render(<DetailGridCard alt='表紙' title='本体' />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('onClick があればボタンになり、押すと呼ばれる', async () => {
    const onClick = vi.fn();
    render(<DetailGridCard alt='表紙' title='第2巻' onClick={onClick} />);
    await userEvent.click(screen.getByRole('button', { name: '第2巻' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('ariaLabel を渡せる（名前だけでは何をするか分からない場合）', () => {
    render(<DetailGridCard alt='表紙' title='第2巻' onClick={() => {}} ariaLabel='第2巻を開く' />);
    expect(screen.getByRole('button', { name: '第2巻を開く' })).toBeInTheDocument();
  });

  // バッジと進捗は「絵」ではなく「箱」の縁に置く（SquareThumb の作法）
  it('チップ・チェック・進捗のスロットを箱へ渡す', () => {
    render(
      <DetailGridCard
        alt='表紙'
        title='本体'
        topLeft={<span>p.24</span>}
        topRight={<span>✓</span>}
        bottom={<span>バー</span>}
      />
    );
    const box = screen.getByTestId('square-thumb');
    expect(box).toHaveTextContent('p.24');
    expect(box).toHaveTextContent('✓');
    expect(box).toHaveTextContent('バー');
  });

  // しおりのサムネはページやフレームをその場で切り出す URL なので、実体が無い作品では 404 になる
  it('画像が取れなければプレースホルダへ落とす', () => {
    const { container } = render(<DetailGridCard src='/api/nope' alt='表紙' title='本体' />);
    fireEvent.error(container.querySelector('img') as HTMLImageElement);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
  });

  it('選択中はキャプションもアクセント色になる', () => {
    render(<DetailGridCard alt='表紙' title='本体' selected />);
    expect(screen.getByText('本体').className).toContain('text-primary');
  });
});

describe('DetailCardGrid', () => {
  // 右カラムにも全幅にも置かれるので、ビューポートで決めると同じ幅で列数が変わる
  it('列数はビューポートではなく置かれた箱の幅で決める', () => {
    const { container } = render(
      <DetailCardGrid>
        <DetailGridCard alt='表紙' title='本体' />
      </DetailCardGrid>
    );
    expect(container.querySelector('.\\@container')).not.toBeNull();
    const grid = container.querySelector('.grid');
    const breakpoints = (grid?.className ?? '')
      .split(/\s+/)
      .filter((c) => c.includes(':') && c.includes('grid-cols'));
    expect(breakpoints.length).toBeGreaterThan(0);
    // 断点は全てコンテナクエリ（`@`）。ビューポート断点（`md:` 等）が混ざっていない
    expect(breakpoints.every((c) => c.startsWith('@'))).toBe(true);
  });
});

describe('DetailGridCard の footer', () => {
  it('カードの button の外（兄弟）に置く。押してもカードの onClick は呼ばれない', async () => {
    const onClick = vi.fn();
    const onFooter = vi.fn();
    render(
      <DetailGridCard
        alt='表紙'
        title='差分'
        onClick={onClick}
        footer={
          <button type='button' onClick={onFooter}>
            本体にする
          </button>
        }
      />
    );
    const footerButton = screen.getByRole('button', { name: '本体にする' });
    const card = screen.getByRole('button', { name: '差分' });
    expect(card).not.toContainElement(footerButton);
    expect(card.querySelector('button')).toBeNull();
    await userEvent.click(footerButton);
    expect(onFooter).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('onClick が無いカードにも footer を出せる', () => {
    render(<DetailGridCard alt='表紙' title='x' footer={<span>下の行</span>} />);
    expect(screen.getByText('下の行')).toBeInTheDocument();
  });
});
