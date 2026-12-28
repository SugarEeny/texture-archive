import { render } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it } from 'vitest';
import { DocumentSpread } from './DocumentSpread';

function renderSpread(overrides: Partial<ComponentProps<typeof DocumentSpread>> = {}) {
  const props: ComponentProps<typeof DocumentSpread> = {
    writingMode: 'horizontal',
    flowWidth: 200,
    gutter: 48,
    divider: false,
    primary: <div data-testid='primary'>現在ページ</div>,
    secondary: <div data-testid='secondary'>次ページ</div>,
    ...overrides
  };
  return render(<DocumentSpread {...props} />);
}

const spreadOf = (c: HTMLElement) => c.querySelector<HTMLElement>('[data-document-spread]')!;

describe('DocumentSpread', () => {
  it('ノドの幅ぶんを空けて2ページを並べる', () => {
    const el = spreadOf(renderSpread().container);
    expect(el.style.gap).toBe('48px');
  });

  // DOM 順は [primary, secondary] 固定で、物理配置は flex-direction で決める
  // （DocumentPageTrack のスロット左右反転と同じ規約）
  it('横書き(LTR): 現在ページが左', () => {
    expect(spreadOf(renderSpread().container).style.flexDirection).toBe('row');
  });

  it('縦書き(RTL): 現在ページが右（右→左に読み進むため）', () => {
    const el = spreadOf(renderSpread({ writingMode: 'vertical' }).container);
    expect(el.style.flexDirection).toBe('row-reverse');
  });

  it('区切り線は divider=true のときだけ描く', () => {
    expect(
      renderSpread({ divider: false }).container.querySelector('[data-spread-divider]')
    ).toBeNull();
    expect(
      renderSpread({ divider: true }).container.querySelector('[data-spread-divider]')
    ).not.toBeNull();
  });

  // 情報帯の境界線（DocumentViewerBody）と同じトーン。bg-current でテーマ文字色を継承するため
  // light / dark / sepia に自動追従する（border-primary のような白く硬い線を使わない）
  it('区切り線はテーマ文字色を継承した控えめな細線', () => {
    const line = renderSpread({ divider: true }).container.querySelector('[data-spread-divider]')!;
    expect(line.className).toContain('bg-current');
    expect(line.className).toContain('opacity-[0.12]');
    expect(line.className).toContain('w-px');
  });

  it('区切り線は本文のタップ・選択を邪魔しない', () => {
    const line = renderSpread({ divider: true }).container.querySelector('[data-spread-divider]')!;
    expect(line.className).toContain('pointer-events-none');
    expect(line.getAttribute('aria-hidden')).toBe('true');
  });

  // 文書末尾では2ページ目が無いが、幅が縮むと最終見開きだけページ位置が動いてしまう
  it('2ページ目が無くても見開きの幅を保つ（文書末尾）', () => {
    const { container } = renderSpread({ secondary: null });
    expect(container.querySelector('[data-testid=secondary]')).toBeNull();
    const blank = container.querySelector<HTMLElement>('[data-spread-blank]')!;
    expect(blank.style.width).toBe('200px');
  });
});
