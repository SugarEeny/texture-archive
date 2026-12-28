import { describe, expect, it } from 'vitest';
import { followTabDrag, isTabSwipeExcludedTarget, resolveTabSwipe } from './tabSwipe';

describe('resolveTabSwipe', () => {
  it('左へ幅の25%以上で next / 右で prev', () => {
    expect(resolveTabSwipe(-100, 1000, 400)).toBe('next');
    expect(resolveTabSwipe(100, 1000, 400)).toBe('prev');
  });
  it('距離が足りず遅ければ null', () => {
    expect(resolveTabSwipe(-60, 1000, 400)).toBeNull();
  });
  it('幅が小さくても最低 40px が要る', () => {
    expect(resolveTabSwipe(-30, 1000, 100)).toBeNull();
    expect(resolveTabSwipe(-40, 1000, 100)).toBe('next');
  });
  it('速いフリックは短距離でも移る', () => {
    expect(resolveTabSwipe(-20, 20, 400)).toBe('next');
  });
  it('dx が 0 なら null', () => {
    expect(resolveTabSwipe(0, 0, 400)).toBeNull();
  });
});

describe('followTabDrag', () => {
  it('端以外はそのまま', () => {
    expect(followTabDrag(-50, 1, 3)).toBe(-50);
    expect(followTabDrag(50, 1, 3)).toBe(50);
  });
  it('先頭で右 / 末尾で左は 0.3 倍', () => {
    expect(followTabDrag(100, 0, 3)).toBeCloseTo(30);
    expect(followTabDrag(-100, 2, 3)).toBeCloseTo(-30);
  });
  it('先頭で左 / 末尾で右は圧縮しない', () => {
    expect(followTabDrag(-100, 0, 3)).toBe(-100);
    expect(followTabDrag(100, 2, 3)).toBe(100);
  });
});

describe('isTabSwipeExcludedTarget', () => {
  const setup = (html: string) => {
    const root = document.createElement('div');
    root.innerHTML = html;
    document.body.appendChild(root);
    return root;
  };
  const scrollable = (el: Element) => {
    (el as HTMLElement).style.overflowX = 'auto';
    Object.defineProperty(el, 'scrollWidth', { value: 500, configurable: true });
    Object.defineProperty(el, 'clientWidth', { value: 100, configurable: true });
  };

  it('通常の要素は対象（除外しない）', () => {
    const root = setup('<div><p id="t">a</p></div>');
    expect(isTabSwipeExcludedTarget(root.querySelector('#t'), root, 100, 400)).toBe(false);
  });
  it('ボタンの上は除外しない', () => {
    const root = setup('<button id="t">x</button>');
    expect(isTabSwipeExcludedTarget(root.querySelector('#t'), root, 100, 400)).toBe(false);
  });
  it.each([
    ['input', '<input id="t" />'],
    ['textarea', '<textarea id="t"></textarea>'],
    ['select', '<select id="t"></select>'],
    ['contenteditable', '<div contenteditable="true"><span id="t">a</span></div>'],
    ['slider', '<div role="slider"><span id="t">a</span></div>'],
    ['data-no-tab-swipe', '<div data-no-tab-swipe><span id="t">a</span></div>']
  ])('%s の内側は除外', (_n, html) => {
    const root = setup(html);
    expect(isTabSwipeExcludedTarget(root.querySelector('#t'), root, 100, 400)).toBe(true);
  });
  it('横スクロールできる祖先があれば除外', () => {
    const root = setup('<div id="s"><span id="t">a</span></div>');
    scrollable(root.querySelector('#s')!);
    expect(isTabSwipeExcludedTarget(root.querySelector('#t'), root, 100, 400)).toBe(true);
  });
  it('overflow-x が auto でも溢れていなければ除外しない', () => {
    const root = setup('<div id="s"><span id="t">a</span></div>');
    (root.querySelector('#s') as HTMLElement).style.overflowX = 'auto';
    expect(isTabSwipeExcludedTarget(root.querySelector('#t'), root, 100, 400)).toBe(false);
  });
  it('root より外の横スクロール祖先は見ない', () => {
    const outer = setup('<div id="s"><div id="r"><span id="t">a</span></div></div>');
    scrollable(outer.querySelector('#s')!);
    expect(
      isTabSwipeExcludedTarget(outer.querySelector('#t'), outer.querySelector('#r')!, 100, 400)
    ).toBe(false);
  });
  it('画面の左右 16px 以内は除外', () => {
    const root = setup('<span id="t">a</span>');
    const t = root.querySelector('#t');
    expect(isTabSwipeExcludedTarget(t, root, 15, 400)).toBe(true);
    expect(isTabSwipeExcludedTarget(t, root, 385, 400)).toBe(true);
    expect(isTabSwipeExcludedTarget(t, root, 16, 400)).toBe(false);
  });
});

describe('isTabSwipeExcludedTarget（inputOnlyWhenFocused）', () => {
  const opts = { inputOnlyWhenFocused: true };
  function mount(html: string) {
    const root = document.createElement('div');
    root.innerHTML = html;
    document.body.appendChild(root);
    return root;
  }

  it('フォーカスの無い入力欄の上からは除外しない（既定では除外する）', () => {
    const root = mount('<input id="t" />');
    const t = root.querySelector('#t');
    expect(isTabSwipeExcludedTarget(t, root, 100, 400, opts)).toBe(false);
    expect(isTabSwipeExcludedTarget(t, root, 100, 400)).toBe(true);
    root.remove();
  });

  it('フォーカス中の入力欄は除外する', () => {
    const root = mount('<input id="t" />');
    const t = root.querySelector<HTMLInputElement>('#t')!;
    t.focus();
    expect(isTabSwipeExcludedTarget(t, root, 100, 400, opts)).toBe(true);
    root.remove();
  });

  it('スライダー / data-no-tab-swipe / 画面端は常に除外する', () => {
    const root = mount('<div role="slider" id="s"></div><div data-no-tab-swipe id="n"></div>');
    expect(isTabSwipeExcludedTarget(root.querySelector('#s'), root, 100, 400, opts)).toBe(true);
    expect(isTabSwipeExcludedTarget(root.querySelector('#n'), root, 100, 400, opts)).toBe(true);
    expect(isTabSwipeExcludedTarget(root, root, 5, 400, opts)).toBe(true);
    root.remove();
  });
});
