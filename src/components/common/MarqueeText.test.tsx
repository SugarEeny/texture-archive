import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarqueeText } from './MarqueeText';

const TEXT = '長い長い題名のトラック';

function mockWidths(scrollWidth: number, clientWidth: number) {
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(scrollWidth);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(clientWidth);
}

const layer = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-marquee-layer]');

describe('MarqueeText', () => {
  afterEach(() => vi.restoreAllMocks());

  it('収まっている時は truncate の本文だけで写しは無い', () => {
    mockWidths(100, 100);
    const { container } = render(<MarqueeText text={TEXT} />);
    expect(screen.getByText(TEXT).className).toContain('truncate');
    expect(layer(container)).toBeNull();
  });

  it('title 属性は付けない', () => {
    mockWidths(300, 100);
    const { container } = render(<MarqueeText text={TEXT} />);
    expect(container.querySelector('[title]')).toBeNull();
  });

  it('はみ出すと aria-hidden の流す層が出て、本文 + 間隔 + 写しを持つ', () => {
    mockWidths(300, 100);
    const { container } = render(<MarqueeText text={TEXT} className='text-sm' />);
    const l = layer(container)!;
    expect(l.getAttribute('aria-hidden')).toBe('true');
    expect(l.textContent).toBe(TEXT + TEXT);
    expect(l.querySelectorAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(2);
    // 本文はスクリーンリーダー向けに読める（層の外）
    expect(screen.getAllByText(TEXT, { ignore: '[aria-hidden="true"] *' })).toHaveLength(1);
  });

  it('距離は 本文幅 + 間隔、時間と停止の割合は CSS 変数で渡す', () => {
    mockWidths(300, 100);
    const { container } = render(<MarqueeText text={TEXT} />);
    const l = layer(container)!;
    expect(l.style.getPropertyValue('--marquee-shift')).toBe('-332px');
    expect(l.style.getPropertyValue('--marquee-duration')).toMatch(/^\d+\.\d{2}s$/);
    const pause = Number(l.style.getPropertyValue('--marquee-pause'));
    expect(pause).toBeGreaterThan(0);
    expect(pause).toBeLessThan(1);
  });

  it('loop は常にアニメーションし、本文は見えなくする（reduced-motion では本文）', () => {
    mockWidths(300, 100);
    const { container } = render(<MarqueeText text={TEXT} />);
    // アニメーションは層に付け、文字の列は親から引き継いだ進み具合で動く（左端のフェードも層が読む）
    const l = layer(container)!;
    expect(l.className).toContain('[animation:marquee_');
    expect(l.className).not.toContain('hover/marquee');
    expect(l.className).toContain('marquee-layer');
    const base = screen.getAllByText(TEXT)[0];
    expect(base.className).toContain('opacity-0');
    expect(base.className).toContain('motion-reduce:opacity-100');
    expect(layer(container)!.className).toContain('motion-reduce:hidden');
    // 設定で OFF（html.no-marquee）のとき index.css が本文を見せ直すための目印
    expect(base).toHaveAttribute('data-marquee-base');
  });

  it('hover は自分の hover / focus-within と祖先の data-marquee-hover で始まる', () => {
    mockWidths(300, 100);
    const { container } = render(<MarqueeText text={TEXT} mode='hover' />);
    const l = layer(container)!;
    expect(l.className).toContain('group-hover/marquee:opacity-100');
    expect(l.className).toContain('group-focus-within/marquee:opacity-100');
    expect(l.className).toContain('[data-marquee-hover]:hover_&');
    expect(l.className).toContain('group-hover/marquee:[animation:marquee_');
    expect(l.className).not.toMatch(/(^| )\[animation:marquee_/);
    expect(screen.getAllByText(TEXT)[0].className).not.toMatch(/(^| )opacity-0/);
  });

  it('as で要素を変え、外枠は min-w-0', () => {
    mockWidths(100, 100);
    const { container } = render(<MarqueeText text={TEXT} as='h1' />);
    const root = container.firstElementChild!;
    expect(root.tagName).toBe('H1');
    expect(root.className).toContain('min-w-0');
  });
});
