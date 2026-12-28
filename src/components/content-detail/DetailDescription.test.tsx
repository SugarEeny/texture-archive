import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { DetailDescription } from './DetailDescription';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';

/** jsdom はレイアウトしないので、はみ出しは scrollHeight / clientHeight を差し替えて作る */
let scrollHeight = 0;
let clientHeight = 0;
let roCallbacks: Array<() => void> = [];

class FakeResizeObserver {
  constructor(cb: () => void) {
    roCallbacks.push(cb);
  }
  observe() {}
  disconnect() {}
}

const fireResize = () => act(() => roCallbacks.forEach((cb) => cb()));

beforeEach(() => {
  roCallbacks = [];
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => scrollHeight);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => clientHeight);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const renderIt = (description: string | null) =>
  render(<DetailDescription content={createMockContentDetail({ description })} />);

describe('DetailDescription', () => {
  it('紹介文が空（null / 空白のみ）なら節ごと出さない', () => {
    expect(renderIt(null).container.innerHTML).toBe('');
    expect(renderIt('  \n').container.innerHTML).toBe('');
  });

  it('見出し「紹介文」と本文を出す', () => {
    scrollHeight = 50;
    clientHeight = 50;
    renderIt('本文です');
    expect(screen.getByRole('heading', { name: '紹介文' })).toBeInTheDocument();
    expect(screen.getByText('本文です')).toBeInTheDocument();
  });

  it('5 行（105px）で畳む', () => {
    renderIt('本文');
    expect(screen.getByTestId('detail-description-box')).toHaveStyle({ maxHeight: '105px' });
  });

  it('はみ出さない短い紹介文には「続きを読む」を出さない', () => {
    scrollHeight = 105;
    clientHeight = 105;
    renderIt('短い');
    fireResize();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('はみ出す時だけ「続きを読む」を出し、押すと展開して「閉じる」に変わる', () => {
    scrollHeight = 300;
    clientHeight = 105;
    renderIt('長い');
    fireResize();
    fireEvent.click(screen.getByRole('button', { name: '続きを読む' }));
    expect(screen.getByTestId('detail-description-box')).not.toHaveStyle({ maxHeight: '105px' });
    const close = screen.getByRole('button', { name: '閉じる' });
    fireEvent.click(close);
    expect(screen.getByRole('button', { name: '続きを読む' })).toBeInTheDocument();
  });

  it('リサイズで再判定する（広がって収まればボタンが消える）', () => {
    scrollHeight = 300;
    clientHeight = 105;
    renderIt('長い');
    fireResize();
    expect(screen.getByRole('button', { name: '続きを読む' })).toBeInTheDocument();
    scrollHeight = 105;
    fireResize();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
