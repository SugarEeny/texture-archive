import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SubscriptionPlanRow } from './SubscriptionPlanRow';
import type { SubscriptionPlanWithUsage } from '@/services/api';

function plan(overrides: Partial<SubscriptionPlanWithUsage> = {}): SubscriptionPlanWithUsage {
  return {
    id: 1,
    name: 'プレミアム',
    tier: 2,
    authorId: 10,
    archivedAt: null,
    usageCount: 0,
    platformIds: [],
    bannerPath: null,
    description: null,
    ...overrides
  };
}

function renderRow(props: Partial<React.ComponentProps<typeof SubscriptionPlanRow>> = {}) {
  const onOpen = vi.fn();
  render(<SubscriptionPlanRow plan={plan()} authorName='作者A' onOpen={onOpen} {...props} />);
  return { onOpen };
}

describe('SubscriptionPlanRow', () => {
  it('プラン名・Tier・作者名・使用件数を出す', () => {
    renderRow({ plan: plan({ usageCount: 5 }) });
    expect(screen.getByText('プレミアム')).toBeInTheDocument();
    expect(screen.getByText('Tier 2')).toBeInTheDocument();
    expect(screen.getByText('作者A')).toBeInTheDocument();
    expect(screen.getByText('5件')).toBeInTheDocument();
  });

  it('月額があれば Tier の行に「月額 500 JPY」を足す', () => {
    renderRow({ plan: plan({ fee: 500, currency: 'JPY' }) });
    expect(screen.getByText('Tier 2 · 月額 500 JPY')).toBeInTheDocument();
  });

  it('月額は通貨の桁数で出す（USD 3.5 → 3.50 USD）', () => {
    renderRow({ plan: plan({ fee: 3.5, currency: 'USD' }) });
    expect(screen.getByText('Tier 2 · 月額 3.50 USD')).toBeInTheDocument();
  });

  it('月額が無い（キー無し・null）なら Tier だけ', () => {
    renderRow({ plan: plan({ fee: null, currency: null }) });
    expect(screen.getByText('Tier 2')).toBeInTheDocument();
  });

  it('廃止していなければ「有効」バッジ、廃止済みなら「廃止済み」バッジを出す', () => {
    renderRow();
    expect(screen.getByText('有効')).toBeInTheDocument();
    expect(screen.queryByText('廃止済み')).not.toBeInTheDocument();
  });

  it('archivedAt があれば「廃止済み」バッジを出す', () => {
    renderRow({ plan: plan({ archivedAt: '2024-01-01T00:00:00Z' }) });
    expect(screen.getByText('廃止済み')).toBeInTheDocument();
    expect(screen.queryByText('有効')).not.toBeInTheDocument();
  });

  it('区切りに全角スペースを使わない（間隔は gap で作る）', () => {
    renderRow();
    expect(screen.getByRole('listitem').textContent).not.toContain('　');
  });

  it('バナーがあれば行頭に画像の枠を出し、無ければアイコンの枠を出す', () => {
    const { unmount } = render(
      <SubscriptionPlanRow
        plan={plan({ bannerPath: 'subscription-plans/1/banner-0123456789ab.png' })}
        authorName='作者A'
        onOpen={vi.fn()}
      />
    );
    const img = screen.getByRole('listitem').querySelector('img');
    expect(img).toHaveAttribute(
      'src',
      '/api/media/subscription-plans/1/banner?v=banner-0123456789ab.png'
    );
    unmount();

    renderRow();
    expect(screen.getByTestId('plan-banner-thumb')).toBeInTheDocument();
    expect(screen.getByTestId('plan-banner-placeholder')).toBeInTheDocument();
  });

  it('枠は本文より前（行頭）にある', () => {
    renderRow();
    const row = screen.getByRole('listitem');
    const thumb = screen.getByTestId('plan-banner-thumb');
    const content = row.querySelector('[data-slot="item-content"]') as Node;
    expect(thumb.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // 1 行の情報を 3 行に分けて、細い行でも作者名・バッジ・件数が押し合わないようにする
  describe('本文は 3 行（プラン名 / Tier / 作者名・バッジ・件数）', () => {
    function content() {
      const button = within(screen.getByRole('listitem')).getByRole('button');
      return button.querySelector('[data-slot="item-content"]') as HTMLElement;
    }

    it('本文の直下は 3 行で、上から プラン名 → Tier → 作者名の行 の順', () => {
      renderRow();
      const rows = Array.from(content().children) as HTMLElement[];
      expect(rows).toHaveLength(3);
      expect(rows[0]).toHaveTextContent('プレミアム');
      expect(rows[1]).toHaveTextContent('Tier 2');
      expect(rows[2]).toHaveTextContent('作者A');
      // Tier はプラン名の行へ混ぜない（以前は「プラン名 - Tier N」の 1 行だった）
      expect(rows[0]).not.toHaveTextContent('Tier');
    });

    it('1 行目はプラン名（高さ 20px・はみ出したら省略）', () => {
      renderRow();
      const name = screen.getByText('プレミアム');
      expect(name).toHaveClass('truncate');
      const row = name.closest('[data-slot="item-title"]') as HTMLElement;
      expect(row).toHaveClass('h-5', 'leading-5', 'min-w-0', 'max-w-full');
    });

    it('2 行目は「Tier N」（text-xs・行高 16px・控えめな色）', () => {
      renderRow();
      const tier = screen.getByText('Tier 2');
      expect(tier).toHaveClass('text-xs', 'leading-4', 'text-muted-foreground');
    });

    it('3 行目は作者名（省略する）・バッジ・件数（縮めない）で高さ 20px', () => {
      renderRow({ plan: plan({ usageCount: 5 }) });
      const author = screen.getByText('作者A');
      expect(author).toHaveClass('truncate');
      const row = author.parentElement as HTMLElement;
      expect(row).toHaveClass('h-5', 'min-w-0', 'items-center', 'gap-2');
      // バッジと件数は縮まない。作者名だけが省略される
      expect(screen.getByText('有効')).toHaveClass('shrink-0');
      expect(screen.getByText('5件')).toHaveClass('shrink-0');
      // Badge 既定の高さ（22px）だと 20px の行に収まらない
      expect(screen.getByText('有効')).toHaveClass('h-5', 'py-0');
      // 並びは 作者名 → バッジ → 件数
      const order = Array.from(row.children).map((el) => el.textContent);
      expect(order).toEqual(['作者A', '有効', '5件']);
    });

    it('廃止済みバッジも同じ寸法（h-5 py-0）', () => {
      renderRow({ plan: plan({ archivedAt: '2024-01-01T00:00:00Z' }) });
      expect(screen.getByText('廃止済み')).toHaveClass('h-5', 'py-0', 'shrink-0');
    });

    // 20 + 4（gap-1）+ 16 + 4 + 20 = 64。本文の高さを固定して、行の高さを画像の有無・幅に依らず一定にする
    it('本文は高さ 64px 固定（h-16）で、縦中央・min-w-0', () => {
      renderRow();
      expect(content()).toHaveClass('h-16', 'min-w-0', 'justify-center');
      expect(content()).not.toHaveClass('h-[46px]');
    });
  });

  it('行の高さを一定にする寸法クラスを持つ（行のボタン自身が @container・見込み高さは中身の 64px）', () => {
    renderRow();
    // 行のボタン（Item）に載る。wrapper の listitem には付けない（content-visibility が子の outline を切るため）
    const button = within(screen.getByRole('listitem')).getByRole('button');
    // jsdom は寸法を計算しないので、高さを決めるクラスだけを固定する。p-4（32）+ 枠線（2）+ 本文 64 = 98
    expect(button).toHaveClass('@container');
    // 見込み高さは中身（content box）の高さ。行全体の 98px を書くと未描画の行が 132px 分の場所を取る
    expect(button.className).toContain('[contain-intrinsic-size:auto_64px]');
    expect(button.className).not.toContain('[contain-intrinsic-size:auto_98px]');
    expect(button.className).not.toContain('[contain-intrinsic-size:auto_80px]');
    expect(button.className).not.toContain('[contain-intrinsic-size:auto_72px]');
  });

  // 行そのものが 1 つのボタン。編集・廃止・削除はダイアログの中にあるので、行には出さない
  it('行を押すと、そのプランを渡して onOpen が呼ばれる', async () => {
    const target = plan({ id: 7 });
    const { onOpen } = renderRow({ plan: target });
    await userEvent.click(screen.getByRole('button', { name: /プレミアム/ }));
    expect(onOpen).toHaveBeenCalledExactlyOnceWith(target);
  });

  it('行の中のボタンは 1 つだけで、「編集」「削除」ボタンは出ない', () => {
    renderRow();
    expect(within(screen.getByRole('listitem')).getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '削除' })).not.toBeInTheDocument();
  });
});
