import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PlanBannerThumb } from './PlanBannerThumb';

const WITH_BANNER = { id: 3, bannerPath: 'subscription-plans/3/banner-0123456789ab.png' };
const NO_BANNER = { id: 4, bannerPath: null };

function getImage(container: HTMLElement) {
  return container.querySelector('img');
}

describe('PlanBannerThumb', () => {
  it('バナーがあれば ?v= 付きの URL で画像を出す（遅延読み込み・装飾扱い）', () => {
    const { container } = render(<PlanBannerThumb plan={WITH_BANNER} />);
    const img = getImage(container);
    expect(img).not.toBeNull();
    expect(img).toHaveAttribute(
      'src',
      '/api/media/subscription-plans/3/banner?v=banner-0123456789ab.png'
    );
    // 名前は隣の文字が伝えるので、画像は読み上げない
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(img).toHaveAttribute('decoding', 'async');
    expect(screen.queryByTestId('plan-banner-placeholder')).not.toBeInTheDocument();
  });

  it('未設定なら画像を出さずアイコンの枠を出す', () => {
    const { container } = render(<PlanBannerThumb plan={NO_BANNER} />);
    expect(getImage(container)).toBeNull();
    expect(screen.getByTestId('plan-banner-placeholder')).toBeInTheDocument();
  });

  it('未設定でも枠そのものは出す（行の頭の位置を揃えるため）', () => {
    render(<PlanBannerThumb plan={NO_BANNER} />);
    expect(screen.getByTestId('plan-banner-thumb')).toBeInTheDocument();
  });

  it('画像の読み込みに失敗したら未設定の表示に戻る', () => {
    const { container } = render(<PlanBannerThumb plan={WITH_BANNER} />);
    fireEvent.error(getImage(container) as HTMLImageElement);
    expect(getImage(container)).toBeNull();
    expect(screen.getByTestId('plan-banner-placeholder')).toBeInTheDocument();
  });

  it('失敗した後でバナーが差し替わったら（URL が変わったら）画像を出し直す', () => {
    const { container, rerender } = render(<PlanBannerThumb plan={WITH_BANNER} />);
    fireEvent.error(getImage(container) as HTMLImageElement);
    expect(getImage(container)).toBeNull();

    rerender(
      <PlanBannerThumb
        plan={{ id: 3, bannerPath: 'subscription-plans/3/banner-ffffffffffff.webp' }}
      />
    );
    expect(getImage(container)).toHaveAttribute(
      'src',
      '/api/media/subscription-plans/3/banner?v=banner-ffffffffffff.webp'
    );
  });

  it('バナーを外したら未設定の表示になる', () => {
    const { container, rerender } = render(<PlanBannerThumb plan={WITH_BANNER} />);
    rerender(<PlanBannerThumb plan={{ id: 3, bannerPath: null }} />);
    expect(getImage(container)).toBeNull();
    expect(screen.getByTestId('plan-banner-placeholder')).toBeInTheDocument();
  });

  it('枠は 2:1 の固定寸法（96×48 → 128×64）で、行の幅（コンテナクエリ）で大きさを切り替える', () => {
    render(<PlanBannerThumb plan={NO_BANNER} />);
    // jsdom はコンテナクエリを評価しないので、寸法のクラスだけを固定する
    const thumb = screen.getByTestId('plan-banner-thumb');
    expect(thumb).toHaveClass(
      'w-24',
      'h-12',
      '@sm:w-32',
      '@sm:h-16',
      'shrink-0',
      'overflow-hidden'
    );
    // 切り替える幅は @sm のまま。以前の寸法（64×32 / 92×46）は残さない
    expect(thumb.className).not.toMatch(/w-16|h-8|92px|46px/);
  });
});
