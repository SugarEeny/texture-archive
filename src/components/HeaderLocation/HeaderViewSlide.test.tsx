import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { HeaderViewSlide } from './HeaderViewSlide';

const slide = () => screen.getByTestId('slide-child').parentElement!;

/**
 * アニメの終了を起こす。jsdom には AnimationEvent が無いので、React は onAnimationEnd を
 * `webkitAnimationEnd` で購読する（実ブラウザでは animationend）。fireEvent.animationEnd では届かない
 */
const endAnimation = (el: Element) =>
  fireEvent(el, new Event('webkitAnimationEnd', { bubbles: true }));

describe('HeaderViewSlide', () => {
  it('slideKey=0（最初の描画・自動の切り替え）ではアニメのクラスを付けない', () => {
    render(
      <HeaderViewSlide slideKey={0} direction='next'>
        <span data-testid='slide-child' />
      </HeaderViewSlide>
    );
    expect(slide().className).not.toContain('animate-in');
    // 枠（検索欄のフォーカスリング）を欠けさせないよう、動いていない間は何も切らない
    expect(slide().className).not.toContain('clip');
    expect(slide()).toHaveAttribute('data-header-slide');
  });

  it('はみ出しは滑り込みの間だけ切り、自分のアニメが終わったら外す（子のアニメ終了では外さない）', () => {
    render(
      <HeaderViewSlide slideKey={1} direction='next'>
        <span data-testid='slide-child' />
      </HeaderViewSlide>
    );
    expect(slide().className).toContain('overflow-x-clip');
    endAnimation(screen.getByTestId('slide-child'));
    expect(slide().className).toContain('overflow-x-clip');
    endAnimation(slide());
    expect(slide().className).not.toContain('clip');
    expect(slide().className).not.toContain('animate-in');
  });

  it('next は右から、prev は左から入り、reduced-motion では止める', () => {
    const { rerender } = render(
      <HeaderViewSlide slideKey={1} direction='next'>
        <span data-testid='slide-child' />
      </HeaderViewSlide>
    );
    expect(slide().className).toContain('animate-in');
    expect(slide().className).toContain('slide-in-from-right-');
    expect(slide().className).toContain('motion-reduce:animate-none');
    rerender(
      <HeaderViewSlide slideKey={2} direction='prev'>
        <span data-testid='slide-child' />
      </HeaderViewSlide>
    );
    expect(slide().className).toContain('slide-in-from-left-');
  });

  it("axis='y' では next は下から・prev は上から入り、滑り込みの間は縦のはみ出しを切る", () => {
    const { rerender } = render(
      <HeaderViewSlide slideKey={1} direction='next' axis='y'>
        <span data-testid='slide-child' />
      </HeaderViewSlide>
    );
    expect(slide().className).toContain('slide-in-from-bottom-');
    expect(slide().className).toContain('overflow-y-clip');
    expect(slide().className).not.toContain('slide-in-from-right-');
    rerender(
      <HeaderViewSlide slideKey={2} direction='prev' axis='y'>
        <span data-testid='slide-child' />
      </HeaderViewSlide>
    );
    expect(slide().className).toContain('slide-in-from-top-');
  });

  it('slideKey が変わると作り直し、変わらなければ中身を保つ', () => {
    const { rerender } = render(
      <HeaderViewSlide slideKey={1} direction='next'>
        <span data-testid='slide-child' />
      </HeaderViewSlide>
    );
    const before = slide();
    rerender(
      <HeaderViewSlide slideKey={1} direction='next'>
        <span data-testid='slide-child' />
      </HeaderViewSlide>
    );
    expect(slide()).toBe(before);
    rerender(
      <HeaderViewSlide slideKey={2} direction='next'>
        <span data-testid='slide-child' />
      </HeaderViewSlide>
    );
    expect(slide()).not.toBe(before);
  });
});
