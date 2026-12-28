import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Wallet } from 'lucide-react';
import { SectionCard, SectionGroup, SectionSkeleton } from './SectionFrame';

describe('SectionGroup', () => {
  it('見出しと中身を出す', () => {
    render(
      <SectionGroup title='金銭・コスパ' icon={Wallet}>
        <p>中身</p>
      </SectionGroup>
    );

    expect(screen.getByRole('heading', { name: '金銭・コスパ' })).toBeInTheDocument();
    expect(screen.getByText('中身')).toBeInTheDocument();
  });

  it('見出しでセクションに名前を付ける', () => {
    render(<SectionGroup title='蔵書健全性'>{null}</SectionGroup>);

    expect(screen.getByRole('region', { name: '蔵書健全性' })).toBeInTheDocument();
  });
});

describe('SectionCard', () => {
  it('小見出しと中身を出す', () => {
    render(<SectionCard title='支出の推移'>グラフ</SectionCard>);

    expect(screen.getByRole('heading', { name: '支出の推移' })).toBeInTheDocument();
    expect(screen.getByText('グラフ')).toBeInTheDocument();
  });

  it('右肩に補足値を添えられる', () => {
    render(
      <SectionCard title='ゴミ箱' aside='¥1,000'>
        中身
      </SectionCard>
    );

    expect(screen.getByText('¥1,000')).toBeInTheDocument();
  });

  it('カードは前面サーフェスと控えめな枠で描く', () => {
    // ハードコード色を使わず、枠の濃度もトークン1値に揃える（docs/design_system.md §9）
    const { container } = render(<SectionCard title='箱'>中身</SectionCard>);

    const card = container.querySelector('section');
    expect(card?.className).toContain('bg-card');
    expect(card?.className).toContain('border-border');
    // 濃度指定を戻さないための回帰ガード（/30 /50 /60 /65 /70 の5段階に散っていた）
    expect(card?.className).not.toMatch(/border-border\/\d/);
  });
});

describe('SectionSkeleton', () => {
  /**
   * 読み込み中に見出しを出すと、非 admin が 403 を受け取るまでの間だけ
   * 「金銭・コスパ」の節が見えてしまう。プレースホルダーは無名の箱にする。
   */
  it('文字を持たず読み上げ対象から外す', () => {
    render(<SectionSkeleton />);

    const skeleton = screen.getByTestId('section-skeleton');
    expect(skeleton).toHaveAttribute('aria-hidden', 'true');
    expect(skeleton).toHaveTextContent('');
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});
