import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExpandableText } from './ExpandableText';

// jsdom はレイアウトを計算しないため scrollHeight/clientHeight は常に0。
// prototype に固定値を差し込んで「畳んだ高さで切れているか」を作為的に再現する
// （テスト後に元の記述子へ戻す。前例: ViewerCanvas.test.tsx は要素単位で行っているが、
// ここでは mount 前に判定されるためコンポーネント側からは触れない prototype レベルで行う）
let scrollHeightDesc: PropertyDescriptor | undefined;
let clientHeightDesc: PropertyDescriptor | undefined;

beforeEach(() => {
  scrollHeightDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
  clientHeightDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
});

afterEach(() => {
  if (scrollHeightDesc)
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', scrollHeightDesc);
  if (clientHeightDesc)
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', clientHeightDesc);
});

function mockOverflow(scrollHeight: number, clientHeight: number) {
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', {
    configurable: true,
    value: scrollHeight
  });
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    value: clientHeight
  });
}

describe('ExpandableText', () => {
  it('改行を含む文字列をそのまま保持し whitespace-pre-line を付ける', () => {
    mockOverflow(100, 100);
    const { container } = render(<ExpandableText text={'1行目\n2行目'} />);
    const p = container.querySelector('p');
    expect(p?.textContent).toBe('1行目\n2行目');
    expect(p?.className).toContain('whitespace-pre-line');
  });

  it('切れていない時は「もっと見る」ボタンを出さない', () => {
    mockOverflow(100, 100);
    render(<ExpandableText text='短い説明文' />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('切れている時はボタンを出し、押すと展開して再度押すと畳む', async () => {
    mockOverflow(200, 100);
    const { container } = render(<ExpandableText text='長い説明文がここに入る' />);
    const p = container.querySelector('p');
    expect(p?.className).toContain('line-clamp-5');

    const moreButton = screen.getByRole('button', { name: 'もっと見る' });
    expect(moreButton).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(moreButton);

    const closeButton = screen.getByRole('button', { name: '閉じる' });
    expect(closeButton).toHaveAttribute('aria-expanded', 'true');
    expect(p?.className).not.toContain('line-clamp-5');

    await userEvent.click(closeButton);

    expect(screen.getByRole('button', { name: 'もっと見る' })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
    expect(p?.className).toContain('line-clamp-5');
  });
});
