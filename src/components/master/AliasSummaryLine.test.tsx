import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AliasSummaryLine } from './AliasSummaryLine';

describe('AliasSummaryLine', () => {
  it('別名が0件なら何も描画しない', () => {
    const { container } = render(<AliasSummaryLine aliases={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('別名1件は「別名: 」に続けて表示される', () => {
    render(<AliasSummaryLine aliases={['やまだ太郎']} />);
    expect(screen.getByText('別名: やまだ太郎')).toBeInTheDocument();
  });

  it('別名複数件は " / " で区切って表示される', () => {
    render(<AliasSummaryLine aliases={['やまだ太郎', 'Taro Yamada']} />);
    expect(screen.getByText('別名: やまだ太郎 / Taro Yamada')).toBeInTheDocument();
  });

  it('全文が title 属性に入り、長くても1行で省略できる（truncate）', () => {
    render(<AliasSummaryLine aliases={['やまだ太郎', 'Taro Yamada']} />);
    const el = screen.getByTitle('別名: やまだ太郎 / Taro Yamada');
    expect(el).toBeInTheDocument();
    expect(el.querySelector('.truncate')).toBeInTheDocument();
  });
});
