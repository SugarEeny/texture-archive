import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useLocation, useNavigationType } from 'react-router-dom';
import {
  useArticleScrollRestore,
  resetArticleScrollRestoreForTest,
  rememberArticleScroll
} from './useArticleScrollRestore';

vi.mock('react-router-dom', () => ({
  useLocation: vi.fn(),
  useNavigationType: vi.fn()
}));

/** コンテナ(上端 0)と、文書上の位置 linkYs に居るリンク群。見かけの位置は linkY - scrollTop */
function setup(linkYs: number[], { scrollHeight = 5000, clientHeight = 500 } = {}) {
  const el = document.createElement('div');
  let top = 0;
  Object.defineProperty(el, 'scrollTop', {
    get: () => top,
    set: (v: number) => {
      top = Math.min(Math.max(v, 0), el.scrollHeight - el.clientHeight);
    },
    configurable: true
  });
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true });
  el.getBoundingClientRect = () => ({ top: 0 }) as DOMRect;
  const links = linkYs.map((y, i) => {
    const a = document.createElement('a');
    a.setAttribute('data-ta-viewer-link', '');
    (a as unknown as { y: number }).y = y;
    a.getBoundingClientRect = () => ({ top: (a as unknown as { y: number }).y - top }) as DOMRect;
    a.id = `l${i}`;
    el.appendChild(a);
    return a as unknown as HTMLElement & { y: number };
  });
  return { el, links };
}

const frames = (n: number) => act(() => void vi.advanceTimersByTime(17 * n));

function mountHook(el: HTMLElement, ready = true, key = 'k1', type: 'POP' | 'PUSH' = 'POP') {
  vi.mocked(useLocation).mockReturnValue({ key } as ReturnType<typeof useLocation>);
  vi.mocked(useNavigationType).mockReturnValue(type as ReturnType<typeof useNavigationType>);
  const restoring = { current: false };
  const hook = renderHook(
    (p: { ready: boolean }) => useArticleScrollRestore({ current: el }, p.ready, restoring),
    { initialProps: { ready } }
  );
  return { ...hook, restoring };
}

/** 記録を作る: リンクを押した時点の scrollTop を与えて click を撃つ */
function clickAt(el: HTMLElement, link: HTMLElement, scrollTop: number) {
  el.scrollTop = scrollTop;
  act(() => void link.dispatchEvent(new MouseEvent('click', { bubbles: true })));
}

describe('useArticleScrollRestore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    resetArticleScrollRestoreForTest();
  });
  afterEach(() => vi.useRealTimers());

  /** 1 回目のマウントで押して記録 → アンマウント → 戻りで再マウントするまでを再現 */
  function pressThenReturn(env: ReturnType<typeof setup>, idx: number, pressedScrollTop: number) {
    const first = mountHook(env.el, true, 'k1', 'PUSH');
    clickAt(env.el, env.links[idx], pressedScrollTop);
    first.unmount();
    env.el.scrollTop = 0;
    return mountHook(env.el, true, 'k1', 'POP');
  }

  it('POP で記録があれば、押したリンクの見かけの位置へ合わせる', () => {
    const env = setup([300, 1200, 2400]);
    pressThenReturn(env, 1, 900); // 見かけの位置 300
    frames(1);
    expect(env.el.scrollTop).toBe(900);
  });

  it('リンクを押さずに離れても、控えた scrollTop へ戻す', () => {
    const env = setup([300, 1200]);
    rememberArticleScroll('k1', 700);
    mountHook(env.el, true, 'k1', 'POP');
    frames(1);
    expect(env.el.scrollTop).toBe(700);
  });

  it('PUSH では何もしない', () => {
    const env = setup([300, 1200]);
    const first = mountHook(env.el, true, 'k1', 'PUSH');
    clickAt(env.el, env.links[1], 900);
    first.unmount();
    env.el.scrollTop = 0;
    mountHook(env.el, true, 'k1', 'PUSH');
    frames(3);
    expect(env.el.scrollTop).toBe(0);
  });

  it('記録が無ければ何もしない', () => {
    const env = setup([300, 1200]);
    mountHook(env.el, true, 'other', 'POP');
    frames(3);
    expect(env.el.scrollTop).toBe(0);
  });

  it('ready になるまで待つ', () => {
    const env = setup([300, 1200]);
    const first = mountHook(env.el, true, 'k1', 'PUSH');
    clickAt(env.el, env.links[1], 900);
    first.unmount();
    env.el.scrollTop = 0;
    const second = mountHook(env.el, false, 'k1', 'POP');
    frames(2);
    expect(env.el.scrollTop).toBe(0);
    second.rerender({ ready: true });
    frames(1);
    expect(env.el.scrollTop).toBe(900);
  });

  it('要素が無ければ click 時の scrollTop を書く（最大値にクランプ）', () => {
    const env = setup([300, 1200]);
    const first = mountHook(env.el, true, 'k1', 'PUSH');
    clickAt(env.el, env.links[1], 900);
    first.unmount();
    env.links[1].remove();
    env.el.scrollTop = 0;
    mountHook(env.el, true, 'k1', 'POP');
    frames(1);
    expect(env.el.scrollTop).toBe(900);
  });

  it('レイアウトが後から伸びても追従する', () => {
    const env = setup([300, 1200]);
    pressThenReturn(env, 1, 900);
    frames(2);
    expect(env.el.scrollTop).toBe(900);
    env.links[1].y = 1500; // 上の画像が読み込まれて 300px 伸びた
    frames(1);
    expect(env.el.scrollTop).toBe(1200);
  });

  it('届かない書き込み(iOS で落ちた)は次フレームで再試行する', () => {
    const env = setup([300, 1200]);
    pressThenReturn(env, 1, 900);
    // 戻り直後の 1 回目の書き込みを落とされたことにする
    env.el.scrollTop = 0;
    frames(1);
    expect(env.el.scrollTop).toBe(900);
  });

  it('ユーザー操作で合わせ直しをやめる', () => {
    const env = setup([300, 1200]);
    const { restoring } = pressThenReturn(env, 1, 900);
    frames(1);
    act(() => void env.el.dispatchEvent(new Event('touchstart')));
    expect(restoring.current).toBe(false);
    env.links[1].y = 1500;
    frames(3);
    expect(env.el.scrollTop).toBe(900);
  });

  it('安定したら終了し、復元中フラグを下ろす', () => {
    const env = setup([300, 1200]);
    const { restoring } = pressThenReturn(env, 1, 900);
    expect(restoring.current).toBe(true);
    frames(30);
    expect(restoring.current).toBe(false);
    env.links[1].y = 2000; // 終了後の変化には追従しない
    frames(3);
    expect(env.el.scrollTop).toBe(900);
  });
});
