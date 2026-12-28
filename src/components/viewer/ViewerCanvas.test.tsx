import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, fireEvent, act } from '@testing-library/react';
import { createRef } from 'react';
import { ViewerCanvas } from './ViewerCanvas';
import { viewerCursor } from './viewerCursor';
import type { ViewerZoomMode } from '../../types/viewer';

const DEFAULT_PROPS = {
  contentId: 1,
  group: { kind: 'single' as const, page: 1 },
  totalPages: 10,
  zoomLevel: 1,
  panOffset: { x: 0, y: 0 },
  zoomSource: 'none' as const,
  isDragging: false,
  zoomMode: 'fit' as ViewerZoomMode,
  imageGap: 0,
  naturalSizes: new Map([[1, { width: 400, height: 600 }]]),
  resolveScale: () => 1,
  containerOverflow: 'hidden' as const,
  direction: 'ltr' as const,
  imgRef: vi.fn()
};

describe('viewerCursor', () => {
  it('longpress 中は grabbing', () => {
    expect(
      viewerCursor({
        zoomSource: 'longpress',
        isDragging: false,
        zoomLevel: 2,
        hoverZone: 'left',
        isIdle: false,
        zoomMode: 'fit'
      })
    ).toBe('grabbing');
  });

  it('wheel ズーム + ドラッグ中は grabbing', () => {
    expect(
      viewerCursor({
        zoomSource: 'wheel',
        isDragging: true,
        zoomLevel: 2,
        hoverZone: 'center',
        isIdle: false,
        zoomMode: 'fit'
      })
    ).toBe('grabbing');
  });

  it('wheel ズーム + ドラッグなしは grab', () => {
    expect(
      viewerCursor({
        zoomSource: 'wheel',
        isDragging: false,
        zoomLevel: 2,
        hoverZone: 'left',
        isIdle: false,
        zoomMode: 'fit'
      })
    ).toBe('grab');
  });

  it('zoomLevel > 1 で none でもドラッグなしは grab', () => {
    expect(
      viewerCursor({
        zoomSource: 'none',
        isDragging: false,
        zoomLevel: 1.5,
        hoverZone: 'center',
        isIdle: false,
        zoomMode: 'fit'
      })
    ).toBe('grab');
  });

  it('zoom=1 で左ゾーンは chevron-left の url cursor', () => {
    const cursor = viewerCursor({
      zoomSource: 'none',
      isDragging: false,
      zoomLevel: 1,
      hoverZone: 'left',
      isIdle: false,
      zoomMode: 'fit'
    });
    expect(cursor).toMatch(/^url\(/);
    expect(cursor).toContain('polyline');
    expect(cursor).toContain('15 18 9 12 15 6');
  });

  it('zoom=1 で右ゾーンは chevron-right の url cursor', () => {
    const cursor = viewerCursor({
      zoomSource: 'none',
      isDragging: false,
      zoomLevel: 1,
      hoverZone: 'right',
      isIdle: false,
      zoomMode: 'fit'
    });
    expect(cursor).toMatch(/^url\(/);
    expect(cursor).toContain('polyline');
    expect(cursor).toContain('9 18 15 12 9 6');
  });

  it('zoom=1 で上ゾーンは chevron-up の url cursor', () => {
    const cursor = viewerCursor({
      zoomSource: 'none',
      isDragging: false,
      zoomLevel: 1,
      hoverZone: 'top',
      isIdle: false,
      zoomMode: 'fit'
    });
    expect(cursor).toMatch(/^url\(/);
    expect(cursor).toContain('polyline');
    expect(cursor).toContain('18 15 12 9 6 15');
  });

  it('zoom=1 で下ゾーンは chevron-down の url cursor', () => {
    const cursor = viewerCursor({
      zoomSource: 'none',
      isDragging: false,
      zoomLevel: 1,
      hoverZone: 'bottom',
      isIdle: false,
      zoomMode: 'fit'
    });
    expect(cursor).toMatch(/^url\(/);
    expect(cursor).toContain('polyline');
    expect(cursor).toContain('6 9 12 15 18 9');
  });

  it('zoom=1 で中央ゾーンは default', () => {
    expect(
      viewerCursor({
        zoomSource: 'none',
        isDragging: false,
        zoomLevel: 1,
        hoverZone: 'center',
        isIdle: false,
        zoomMode: 'fit'
      })
    ).toBe('default');
  });

  it('zoom=1 で hoverZone null は default', () => {
    expect(
      viewerCursor({
        zoomSource: 'none',
        isDragging: false,
        zoomLevel: 1,
        hoverZone: null,
        isIdle: false,
        zoomMode: 'fit'
      })
    ).toBe('default');
  });

  describe('isIdle=true の時は他の状態に関わらず none', () => {
    it('longpress 中でも none', () => {
      expect(
        viewerCursor({
          zoomSource: 'longpress',
          isDragging: false,
          zoomLevel: 2,
          hoverZone: 'left',
          isIdle: true,
          zoomMode: 'fit'
        })
      ).toBe('none');
    });

    it('zoomLevel > 1 でも none', () => {
      expect(
        viewerCursor({
          zoomSource: 'wheel',
          isDragging: false,
          zoomLevel: 2,
          hoverZone: 'center',
          isIdle: true,
          zoomMode: 'fit'
        })
      ).toBe('none');
    });

    it('hoverZone=left でも none', () => {
      expect(
        viewerCursor({
          zoomSource: 'none',
          isDragging: false,
          zoomLevel: 1,
          hoverZone: 'left',
          isIdle: true,
          zoomMode: 'fit'
        })
      ).toBe('none');
    });
  });

  describe('非fit モード', () => {
    it('fit-width + 中央ホバー + ドラッグなし → grab', () => {
      expect(
        viewerCursor({
          zoomSource: 'none',
          isDragging: false,
          zoomLevel: 1,
          hoverZone: 'center',
          isIdle: false,
          zoomMode: 'fit-width'
        })
      ).toBe('grab');
    });

    it('fit-width + hoverZone null + ドラッグなし → grab', () => {
      expect(
        viewerCursor({
          zoomSource: 'none',
          isDragging: false,
          zoomLevel: 1,
          hoverZone: null,
          isIdle: false,
          zoomMode: 'fit-width'
        })
      ).toBe('grab');
    });

    it('fit-width + 左ホバー → chevron-left', () => {
      const cursor = viewerCursor({
        zoomSource: 'none',
        isDragging: false,
        zoomLevel: 1,
        hoverZone: 'left',
        isIdle: false,
        zoomMode: 'fit-width'
      });
      expect(cursor).toMatch(/^url\(/);
      expect(cursor).toContain('15 18 9 12 15 6');
    });

    it('fit-width + 右ホバー → chevron-right', () => {
      const cursor = viewerCursor({
        zoomSource: 'none',
        isDragging: false,
        zoomLevel: 1,
        hoverZone: 'right',
        isIdle: false,
        zoomMode: 'fit-width'
      });
      expect(cursor).toMatch(/^url\(/);
      expect(cursor).toContain('9 18 15 12 9 6');
    });

    it('fit-width + ドラッグ中 → grabbing（ゾーン問わず）', () => {
      expect(
        viewerCursor({
          zoomSource: 'none',
          isDragging: true,
          zoomLevel: 1,
          hoverZone: null,
          isIdle: false,
          zoomMode: 'fit-width'
        })
      ).toBe('grabbing');
    });

    it('dot + 左ホバー + ドラッグ中 → grabbing（ドラッグ優先）', () => {
      expect(
        viewerCursor({
          zoomSource: 'none',
          isDragging: true,
          zoomLevel: 1,
          hoverZone: 'left',
          isIdle: false,
          zoomMode: 'dot'
        })
      ).toBe('grabbing');
    });

    it('dot + 右ホバー → chevron-right', () => {
      const cursor = viewerCursor({
        zoomSource: 'none',
        isDragging: false,
        zoomLevel: 1,
        hoverZone: 'right',
        isIdle: false,
        zoomMode: 'dot'
      });
      expect(cursor).toMatch(/^url\(/);
      expect(cursor).toContain('9 18 15 12 9 6');
    });

    it('fit-width + 上ホバー → chevron-up', () => {
      const cursor = viewerCursor({
        zoomSource: 'none',
        isDragging: false,
        zoomLevel: 1,
        hoverZone: 'top',
        isIdle: false,
        zoomMode: 'fit-width'
      });
      expect(cursor).toMatch(/^url\(/);
      expect(cursor).toContain('18 15 12 9 6 15');
    });

    it('fit-width + 下ホバー → chevron-down', () => {
      const cursor = viewerCursor({
        zoomSource: 'none',
        isDragging: false,
        zoomLevel: 1,
        hoverZone: 'bottom',
        isIdle: false,
        zoomMode: 'fit-width'
      });
      expect(cursor).toMatch(/^url\(/);
      expect(cursor).toContain('6 9 12 15 18 9');
    });

    it('custom + 中央ホバー + ドラッグなし → grab', () => {
      expect(
        viewerCursor({
          zoomSource: 'none',
          isDragging: false,
          zoomLevel: 1,
          hoverZone: 'center',
          isIdle: false,
          zoomMode: 'custom'
        })
      ).toBe('grab');
    });

    it('非fit + isIdle=true → none（アイドル優先）', () => {
      expect(
        viewerCursor({
          zoomSource: 'none',
          isDragging: false,
          zoomLevel: 1,
          hoverZone: null,
          isIdle: true,
          zoomMode: 'fit-width'
        })
      ).toBe('none');
    });
  });
});

describe('ViewerCanvas - zoomMode によるクラス分岐', () => {
  function renderCanvas(overrides: Partial<typeof DEFAULT_PROPS> = {}) {
    const props = { ...DEFAULT_PROPS, ...overrides };
    const { container } = render(<ViewerCanvas {...props} />);
    return container;
  }

  it('fit モード: img に object-contain クラスが付く', () => {
    const container = renderCanvas({ zoomMode: 'fit' });
    const img = container.querySelector('img');
    expect(img?.className).toContain('object-contain');
  });

  it('fit モード: 表示するグループの倍率で寸法が決まる', () => {
    const sizes = new Map([[1, { width: 400, height: 600 }]]);
    const container = renderCanvas({
      zoomMode: 'fit',
      naturalSizes: sizes,
      resolveScale: () => 0.5
    });
    const img = container.querySelector('img');
    expect(img?.style.width).toBe('200px');
    expect(img?.style.height).toBe('300px');
  });

  it('fit-width モード: 幅基準の倍率で寸法が決まり、高さは制限しない', () => {
    const sizes = new Map([[1, { width: 400, height: 600 }]]);
    const container = renderCanvas({
      zoomMode: 'fit-width',
      naturalSizes: sizes,
      resolveScale: () => 2
    });
    const img = container.querySelector('img');
    expect(img?.style.width).toBe('800px');
    expect(img?.style.height).toBe('1200px');
    expect(img?.className).not.toContain('max-h-full');
  });

  it('dot モード: img にインラインスタイルで naturalWidth が設定される', () => {
    const sizes = new Map([[1, { width: 400, height: 600 }]]);
    const container = renderCanvas({ zoomMode: 'dot', naturalSizes: sizes });
    const img = container.querySelector('img');
    expect(img?.style.width).toBe('400px');
    expect(img?.style.height).toBe('600px');
  });

  it('custom モード: img に modeScale × naturalWidth が設定される', () => {
    const sizes = new Map([[1, { width: 400, height: 600 }]]);
    const container = renderCanvas({
      zoomMode: 'custom',
      naturalSizes: sizes,
      resolveScale: () => 1.5
    });
    const img = container.querySelector('img');
    expect(img?.style.width).toBe('600px');
    expect(img?.style.height).toBe('900px');
  });
});

describe('ViewerCanvas - imageGap', () => {
  it('imageGap が gap スタイルに反映される', () => {
    const { container } = render(<ViewerCanvas {...DEFAULT_PROPS} imageGap={8} />);
    const inner = container.querySelector('[class*="flex"][class*="items-center"]');
    expect(inner).toBeTruthy();
    // gap は style.gap に設定される（Tailwind gap-1 を置き換え）
    const allDivs = container.querySelectorAll('div');
    const gapDiv = Array.from(allDivs).find((d) => d.style.gap === '8px');
    expect(gapDiv).toBeTruthy();
  });
});

describe('ViewerCanvas - containerOverflow による items/justify 切替', () => {
  it('fit モード (overflow=hidden) → 外側・内側ともに items-center justify-center', () => {
    const { container } = render(
      <ViewerCanvas {...DEFAULT_PROPS} zoomMode='fit' containerOverflow='hidden' />
    );
    const outer = container.firstChild as HTMLElement;
    expect(outer.className).toContain('items-center');
    expect(outer.className).toContain('justify-center');
    expect(outer.className).not.toContain('items-start');
    expect(outer.className).not.toContain('justify-start');
    const inner = outer.querySelector('[class*="flex"][class*="items-center"]');
    expect(inner).toBeTruthy();
  });

  it('fit-width モード (overflow=auto) → 外側・内側ともに items-start justify-start', () => {
    const { container } = render(
      <ViewerCanvas {...DEFAULT_PROPS} zoomMode='fit-width' containerOverflow='auto' />
    );
    const outer = container.firstChild as HTMLElement;
    expect(outer.className).toContain('items-start');
    expect(outer.className).toContain('justify-start');
    expect(outer.className).not.toContain('items-center');
    expect(outer.className).not.toContain('justify-center');
    const inner = outer.querySelector('[class*="flex"][class*="items-start"]');
    expect(inner).toBeTruthy();
  });
});

describe('ViewerCanvas - direction による justify 切替', () => {
  it('LTR + overflow=auto → 外側 justify-start、内側 ml-auto なし', () => {
    const { container } = render(
      <ViewerCanvas {...DEFAULT_PROPS} direction='ltr' containerOverflow='auto' zoomMode='dot' />
    );
    const outer = container.firstChild as HTMLElement;
    expect(outer.className).toContain('justify-start');
    expect(outer.className).not.toContain('justify-end');
    const inner = outer.querySelector('[class*="relative"]') as HTMLElement;
    expect(inner?.className).not.toContain('ml-auto');
  });

  it('RTL + overflow=auto → 外側 justify-start、内側 ml-auto あり', () => {
    const { container } = render(
      <ViewerCanvas {...DEFAULT_PROPS} direction='rtl' containerOverflow='auto' zoomMode='dot' />
    );
    const outer = container.firstChild as HTMLElement;
    expect(outer.className).toContain('justify-start');
    expect(outer.className).not.toContain('justify-end');
    const inner = outer.querySelector('[class*="relative"]') as HTMLElement;
    expect(inner?.className).toContain('ml-auto');
  });

  it('RTL + overflow=hidden (fit) → justify-center、内側 ml-auto なし', () => {
    const { container } = render(
      <ViewerCanvas {...DEFAULT_PROPS} direction='rtl' containerOverflow='hidden' zoomMode='fit' />
    );
    const outer = container.firstChild as HTMLElement;
    expect(outer.className).toContain('justify-center');
    expect(outer.className).not.toContain('justify-end');
    const inner = outer.querySelector('[class*="relative"]') as HTMLElement;
    expect(inner?.className).not.toContain('ml-auto');
  });
});

describe('ViewerCanvas - アイドルカーソル非表示', () => {
  it('マウス静止 2 秒後にカーソルが none になる', () => {
    vi.useFakeTimers();
    const { container } = render(<ViewerCanvas {...DEFAULT_PROPS} />);
    const outer = container.firstChild as HTMLElement;
    Object.defineProperty(outer, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 900 })
    });
    fireEvent.mouseMove(outer, { clientX: 450 });
    expect(outer.style.cursor).not.toBe('none');
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(outer.style.cursor).toBe('none');
    vi.useRealTimers();
  });

  it('アイドル中にマウスを動かすとカーソルが復帰する', () => {
    vi.useFakeTimers();
    const { container } = render(<ViewerCanvas {...DEFAULT_PROPS} />);
    const outer = container.firstChild as HTMLElement;
    Object.defineProperty(outer, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 900 })
    });
    fireEvent.mouseMove(outer, { clientX: 450 });
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(outer.style.cursor).toBe('none');
    act(() => {
      fireEvent.mouseMove(outer, { clientX: 460 });
    });
    expect(outer.style.cursor).not.toBe('none');
    vi.useRealTimers();
  });
});

describe('ViewerCanvas - enterEdge によるスクロールリセット位置', () => {
  let pendingImages: Array<{ onload: (() => void) | null; onerror: (() => void) | null }>;
  // jsdom は HTMLElement.prototype.scrollTo を未実装のため prototype に注入
  let scrollToSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    pendingImages = [];
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = '';
      constructor() {
        pendingImages.push(this);
      }
    }
    vi.stubGlobal('Image', MockImage);
    scrollToSpy = vi.fn();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (HTMLElement.prototype as any).scrollTo = scrollToSpy;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (HTMLElement.prototype as any).scrollTo;
  });

  it('enterEdge=top のとき scrollTo(0, 0) で最上部にリセット', async () => {
    const contentRef = createRef<HTMLDivElement>();
    const { rerender } = render(
      <ViewerCanvas
        {...DEFAULT_PROPS}
        zoomMode='fit-width'
        containerOverflow='auto'
        direction='ltr'
        contentRef={contentRef}
        enterEdge='top'
      />
    );
    // 初期レンダー分のスパイ呼び出しをリセット
    scrollToSpy.mockClear();

    rerender(
      <ViewerCanvas
        {...DEFAULT_PROPS}
        zoomMode='fit-width'
        containerOverflow='auto'
        direction='ltr'
        contentRef={contentRef}
        enterEdge='top'
        group={{ kind: 'single' as const, page: 2 }}
      />
    );

    // debounce タイマー発火 → onload でコミット
    act(() => {
      vi.advanceTimersByTime(1);
    });
    await act(async () => {
      pendingImages.forEach((img) => img.onload?.());
      await Promise.resolve();
    });

    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
  });

  it('enterEdge=bottom のとき scrollTo(0, scrollHeight) で最下部にリセット', async () => {
    const contentRef = createRef<HTMLDivElement>();
    const { container, rerender } = render(
      <ViewerCanvas
        {...DEFAULT_PROPS}
        zoomMode='fit-width'
        containerOverflow='auto'
        direction='ltr'
        contentRef={contentRef}
        enterEdge='bottom'
      />
    );

    const scrollContainer = container.firstChild as HTMLElement;
    Object.defineProperty(scrollContainer, 'scrollHeight', { value: 1200, configurable: true });
    // 初期レンダー分のスパイ呼び出しをリセット
    scrollToSpy.mockClear();

    rerender(
      <ViewerCanvas
        {...DEFAULT_PROPS}
        zoomMode='fit-width'
        containerOverflow='auto'
        direction='ltr'
        contentRef={contentRef}
        enterEdge='bottom'
        group={{ kind: 'single' as const, page: 2 }}
      />
    );

    // debounce タイマー発火 → onload でコミット
    act(() => {
      vi.advanceTimersByTime(1);
    });
    await act(async () => {
      pendingImages.forEach((img) => img.onload?.());
      await Promise.resolve();
    });

    expect(scrollToSpy).toHaveBeenCalledWith(0, 1200);
  });
});

describe('ViewerCanvas - ダブルクリック', () => {
  it('中央ゾーンでダブルクリック → onDoubleTap が呼ばれる', () => {
    const onDoubleTap = vi.fn();
    const { container } = render(<ViewerCanvas {...DEFAULT_PROPS} onDoubleTap={onDoubleTap} />);
    const outer = container.firstChild as HTMLElement;
    Object.defineProperty(outer, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 900, height: 600 })
    });
    // 中央クリック (x=450 = 50%)
    fireEvent.doubleClick(outer, { clientX: 450 });
    expect(onDoubleTap).toHaveBeenCalledTimes(1);
  });

  it('左ゾーンでダブルクリック → onDoubleTap は呼ばれない', () => {
    const onDoubleTap = vi.fn();
    const { container } = render(<ViewerCanvas {...DEFAULT_PROPS} onDoubleTap={onDoubleTap} />);
    const outer = container.firstChild as HTMLElement;
    Object.defineProperty(outer, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 900, height: 600 })
    });
    // 左クリック (x=50 < 900/6=150)
    fireEvent.doubleClick(outer, { clientX: 50 });
    expect(onDoubleTap).not.toHaveBeenCalled();
  });

  it('ttb: 中央ゾーン(縦)でダブルクリック → onDoubleTap が呼ばれる', () => {
    const onDoubleTap = vi.fn();
    const { container } = render(
      <ViewerCanvas {...DEFAULT_PROPS} direction='ttb' onDoubleTap={onDoubleTap} />
    );
    const outer = container.firstChild as HTMLElement;
    Object.defineProperty(outer, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 900, height: 600 })
    });
    // 縦中央クリック (y=300 = 50%)
    fireEvent.doubleClick(outer, { clientX: 450, clientY: 300 });
    expect(onDoubleTap).toHaveBeenCalledTimes(1);
  });

  it('ttb: 上端ゾーン(縦)でダブルクリック → onDoubleTap は呼ばれない', () => {
    const onDoubleTap = vi.fn();
    const { container } = render(
      <ViewerCanvas {...DEFAULT_PROPS} direction='ttb' onDoubleTap={onDoubleTap} />
    );
    const outer = container.firstChild as HTMLElement;
    Object.defineProperty(outer, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 900, height: 600 })
    });
    // 上端クリック (y=50 < 600/6=100)
    fireEvent.doubleClick(outer, { clientX: 450, clientY: 50 });
    expect(onDoubleTap).not.toHaveBeenCalled();
  });
});

describe('ViewerCanvas - 縦読み(ttb)カーソル', () => {
  it('ttb: 上端ホバー → chevron-up カーソル', () => {
    const { container } = render(<ViewerCanvas {...DEFAULT_PROPS} direction='ttb' />);
    const outer = container.firstChild as HTMLElement;
    Object.defineProperty(outer, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 900, height: 600 })
    });
    // 上端 (y=50 < 600/6=100)
    fireEvent.mouseMove(outer, { clientX: 450, clientY: 50 });
    expect(outer.style.cursor).toMatch(/^url\(/);
    expect(outer.style.cursor).toContain('18 15 12 9 6 15');
  });

  it('ttb: 下端ホバー → chevron-down カーソル', () => {
    const { container } = render(<ViewerCanvas {...DEFAULT_PROPS} direction='ttb' />);
    const outer = container.firstChild as HTMLElement;
    Object.defineProperty(outer, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 900, height: 600 })
    });
    // 下端 (y=550 >= 600*(5/6)=500)
    fireEvent.mouseMove(outer, { clientX: 450, clientY: 550 });
    expect(outer.style.cursor).toMatch(/^url\(/);
    expect(outer.style.cursor).toContain('6 9 12 15 18 9');
  });

  it('ttb: 中央ホバー → default カーソル', () => {
    const { container } = render(<ViewerCanvas {...DEFAULT_PROPS} direction='ttb' />);
    const outer = container.firstChild as HTMLElement;
    Object.defineProperty(outer, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 900, height: 600 })
    });
    // 縦中央 (y=300)
    fireEvent.mouseMove(outer, { clientX: 450, clientY: 300 });
    expect(outer.style.cursor).toBe('default');
  });

  it('ttb: 左端ホバーでも横シェブロンは出ない', () => {
    const { container } = render(<ViewerCanvas {...DEFAULT_PROPS} direction='ttb' />);
    const outer = container.firstChild as HTMLElement;
    Object.defineProperty(outer, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 900, height: 600 })
    });
    // 縦中央 (y=300) で横端 (x=50)
    fireEvent.mouseMove(outer, { clientX: 50, clientY: 300 });
    // left/right シェブロンではなく default であること
    expect(outer.style.cursor).toBe('default');
    expect(outer.style.cursor).not.toContain('15 18 9 12 15 6');
    expect(outer.style.cursor).not.toContain('9 18 15 12 9 6');
  });
});

describe('ViewerCanvas - スピナー遅延表示', () => {
  let pendingImages: Array<{ onload: (() => void) | null; onerror: (() => void) | null }>;

  beforeEach(() => {
    vi.useFakeTimers();
    pendingImages = [];
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = '';
      constructor() {
        pendingImages.push(this);
      }
    }
    vi.stubGlobal('Image', MockImage);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('ロードが SPINNER_DELAY(150ms) 以内に完了した場合はスピナーが表示されない', async () => {
    const { container, rerender } = render(<ViewerCanvas {...DEFAULT_PROPS} />);

    rerender(<ViewerCanvas {...DEFAULT_PROPS} group={{ kind: 'single' as const, page: 2 }} />);

    // debounce delay = 0 (elapsed >> 200ms) → デバウンスタイマーを発火
    act(() => {
      vi.advanceTimersByTime(1);
    });

    // spinnerTimer (150ms) はまだ発火していない時点でスピナーが出ていないことを確認
    // 旧実装では setIsLoading(true) が即座に呼ばれ、ここでスピナーが見える
    expect(container.querySelector('[data-slot="brand-spinner"]')).toBeNull();

    // キャッシュヒット相当: 即座に onload を発火
    await act(async () => {
      pendingImages.forEach((img) => img.onload?.());
      await Promise.resolve();
    });

    // spinnerTimer は clearTimeout でキャンセル済み → 150ms 後もスピナーなし
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(container.querySelector('[data-slot="brand-spinner"]')).toBeNull();
  });

  it('ロードが SPINNER_DELAY(150ms) を超えた場合はスピナーが表示され完了後に消える', async () => {
    const { container, rerender } = render(<ViewerCanvas {...DEFAULT_PROPS} />);

    rerender(<ViewerCanvas {...DEFAULT_PROPS} group={{ kind: 'single' as const, page: 2 }} />);

    // debounce タイマー (delay=0) を発火
    act(() => {
      vi.advanceTimersByTime(1);
    });

    // onload を発火しない（未キャッシュ = ロード中）

    // 150ms 経過 → spinnerTimer 発火
    act(() => {
      vi.advanceTimersByTime(149); // 合計 150ms
    });

    expect(container.querySelector('[data-slot="brand-spinner"]')).not.toBeNull();

    // ロード完了を模倣
    await act(async () => {
      pendingImages.forEach((img) => img.onload?.());
      await Promise.resolve();
    });

    expect(container.querySelector('[data-slot="brand-spinner"]')).toBeNull();
  });

  it('初回マウント単独で 150ms 経過後にスピナーが表示される（rerender なし）', () => {
    const { container } = render(<ViewerCanvas {...DEFAULT_PROPS} />);

    // debounce タイマー発火
    act(() => {
      vi.advanceTimersByTime(1);
    });

    // spinnerTimer (150ms) を発火 — 初回マウントでも effect が走る
    act(() => {
      vi.advanceTimersByTime(149); // 合計 150ms
    });

    // onload は発火しない（ロード中のまま）→ スピナーが見える
    expect(container.querySelector('[data-slot="brand-spinner"]')).not.toBeNull();
  });

  it('初回マウント時にロード完了で onReady が呼ばれる', async () => {
    const onReady = vi.fn();
    render(<ViewerCanvas {...DEFAULT_PROPS} onReady={onReady} />);

    // debounce タイマー発火
    act(() => {
      vi.advanceTimersByTime(1);
    });

    // ロード完了
    await act(async () => {
      pendingImages.forEach((img) => img.onload?.());
      await Promise.resolve();
    });

    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it('onReady は初回コミット時のみ呼ばれ、ページ遷移では呼ばれない', async () => {
    const onReady = vi.fn();
    const { rerender } = render(<ViewerCanvas {...DEFAULT_PROPS} onReady={onReady} />);

    // 初回ロード完了
    act(() => {
      vi.advanceTimersByTime(1);
    });
    await act(async () => {
      pendingImages.forEach((img) => img.onload?.());
      await Promise.resolve();
    });
    expect(onReady).toHaveBeenCalledTimes(1);
    onReady.mockClear();

    // ページ 2 へ遷移
    rerender(
      <ViewerCanvas
        {...DEFAULT_PROPS}
        onReady={onReady}
        group={{ kind: 'single' as const, page: 2 }}
      />
    );
    act(() => {
      vi.advanceTimersByTime(1);
    });
    await act(async () => {
      pendingImages.forEach((img) => img.onload?.());
      await Promise.resolve();
    });

    // 2回目以降は onReady を呼ばない
    expect(onReady).not.toHaveBeenCalled();
  });
});
