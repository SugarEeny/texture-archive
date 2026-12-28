import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act } from '@testing-library/react';
import { ViewerSlideTrack } from './ViewerSlideTrack';
import type { PageGroup } from '../../hooks/viewer/pageGrouping';

const GROUP1: PageGroup = { kind: 'single', page: 1 };
const GROUP2: PageGroup = { kind: 'single', page: 2 };
const GROUP3: PageGroup = { kind: 'single', page: 3 };

const COMMON_PROPS = {
  contentId: 1,
  zoomMode: 'fit' as const,
  imageGap: 0,
  naturalSizes: new Map<number, { width: number; height: number }>(),
  resolveScale: () => 1,
  direction: 'ltr' as const,
  containerWidth: 390,
  containerHeight: 844,
  onPageChange: vi.fn(),
  onTap: vi.fn(),
  imgRef: vi.fn()
};

describe('ViewerSlideTrack', () => {
  beforeEach(() => {
    COMMON_PROPS.onPageChange = vi.fn();
    COMMON_PROPS.onTap = vi.fn();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('current / prev / next の 3 スライドをレンダリングする', () => {
    const { container } = render(
      <ViewerSlideTrack
        {...COMMON_PROPS}
        currentGroup={GROUP2}
        prevGroup={GROUP1}
        nextGroup={GROUP3}
      />
    );
    // ページ 1, 2, 3 の img がある
    const imgs = container.querySelectorAll('img');
    const alts = Array.from(imgs).map((i) => i.alt);
    expect(alts).toContain('ページ 1');
    expect(alts).toContain('ページ 2');
    expect(alts).toContain('ページ 3');
  });

  it('prevGroup が null のとき prev スライドはレンダリングされない（GROUP1 は表示されない）', () => {
    // current=GROUP2, prev=null, next=GROUP3 → ページ1は表示されないはず
    const { container } = render(
      <ViewerSlideTrack
        {...COMMON_PROPS}
        currentGroup={GROUP2}
        prevGroup={null}
        nextGroup={GROUP3}
      />
    );
    const imgs = container.querySelectorAll('img');
    const alts = Array.from(imgs).map((i) => i.alt);
    expect(alts).not.toContain('ページ 1');
    expect(alts).toContain('ページ 2'); // current
    expect(alts).toContain('ページ 3'); // next
  });

  it('nextGroup が null のとき next スライドはレンダリングされない', () => {
    const { container } = render(
      <ViewerSlideTrack
        {...COMMON_PROPS}
        currentGroup={GROUP2}
        prevGroup={GROUP1}
        nextGroup={null}
      />
    );
    const imgs = container.querySelectorAll('img');
    const alts = Array.from(imgs).map((i) => i.alt);
    expect(alts).toContain('ページ 1'); // prev
    expect(alts).toContain('ページ 2'); // current
    expect(alts).not.toContain('ページ 3'); // next は null
  });

  it('ポインタイベントで onTap が呼ばれる（中央タップ）', () => {
    const { container } = render(
      <ViewerSlideTrack
        {...COMMON_PROPS}
        currentGroup={GROUP2}
        prevGroup={GROUP1}
        nextGroup={GROUP3}
      />
    );
    const track = container.firstChild as HTMLElement;
    Object.defineProperty(track, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 }),
      configurable: true
    });
    act(() => {
      track.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          button: 0,
          pointerId: 1,
          clientX: 195,
          clientY: 400
        })
      );
      track.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: 196, clientY: 400 })
      );
    });
    expect(COMMON_PROPS.onTap).toHaveBeenCalledWith('center');
  });

  function swipe(track: HTMLElement, fromX: number, toX: number) {
    Object.defineProperty(track, 'getBoundingClientRect', {
      value: () => ({ left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 }),
      configurable: true
    });
    act(() => {
      track.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          button: 0,
          pointerId: 1,
          clientX: fromX,
          clientY: 400
        })
      );
      track.dispatchEvent(
        new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: toX, clientY: 400 })
      );
      track.dispatchEvent(
        new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: toX, clientY: 400 })
      );
    });
    act(() => {
      vi.runAllTimers();
    }); // flush snap animation setTimeout
  }

  it('十分な右スワイプで onPageChange("prev") が呼ばれる', () => {
    const { container } = render(
      <ViewerSlideTrack
        {...COMMON_PROPS}
        currentGroup={GROUP2}
        prevGroup={GROUP1}
        nextGroup={GROUP3}
      />
    );
    swipe(container.firstChild as HTMLElement, 100, 250);
    expect(COMMON_PROPS.onPageChange).toHaveBeenCalledWith('prev');
  });

  it('十分な左スワイプで onPageChange("next") が呼ばれる', () => {
    const { container } = render(
      <ViewerSlideTrack
        {...COMMON_PROPS}
        currentGroup={GROUP2}
        prevGroup={GROUP1}
        nextGroup={GROUP3}
      />
    );
    swipe(container.firstChild as HTMLElement, 300, 150);
    expect(COMMON_PROPS.onPageChange).toHaveBeenCalledWith('next');
  });

  it('nextGroup=null の左スワイプは onPageChange("next") を呼ぶ（LTR 最終ページから先送り）', () => {
    const { container } = render(
      <ViewerSlideTrack
        {...COMMON_PROPS}
        currentGroup={GROUP3}
        prevGroup={GROUP2}
        nextGroup={null}
      />
    );
    swipe(container.firstChild as HTMLElement, 300, 150);
    expect(COMMON_PROPS.onPageChange).toHaveBeenCalledWith('next');
  });

  it('prevGroup=null の右スワイプは onPageChange を呼ばない（先頭ページ）', () => {
    const { container } = render(
      <ViewerSlideTrack
        {...COMMON_PROPS}
        currentGroup={GROUP1}
        prevGroup={null}
        nextGroup={GROUP2}
      />
    );
    swipe(container.firstChild as HTMLElement, 100, 250);
    expect(COMMON_PROPS.onPageChange).not.toHaveBeenCalled();
  });

  describe('RTL（右綴じ）モード', () => {
    it('十分な右スワイプで onPageChange("next") が呼ばれる', () => {
      const onPageChange = vi.fn();
      const { container } = render(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          direction='rtl'
          onPageChange={onPageChange}
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
        />
      );
      swipe(container.firstChild as HTMLElement, 100, 250);
      expect(onPageChange).toHaveBeenCalledWith('next');
    });

    it('十分な左スワイプで onPageChange("prev") が呼ばれる', () => {
      const onPageChange = vi.fn();
      const { container } = render(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          direction='rtl'
          onPageChange={onPageChange}
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
        />
      );
      swipe(container.firstChild as HTMLElement, 300, 150);
      expect(onPageChange).toHaveBeenCalledWith('prev');
    });

    it('nextGroup=null の右スワイプは onPageChange("next") を呼ぶ（RTL の最終ページから先送り）', () => {
      const onPageChange = vi.fn();
      const { container } = render(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          direction='rtl'
          onPageChange={onPageChange}
          currentGroup={GROUP3}
          prevGroup={GROUP2}
          nextGroup={null}
        />
      );
      swipe(container.firstChild as HTMLElement, 100, 250);
      expect(onPageChange).toHaveBeenCalledWith('next');
    });

    it('prevGroup=null の左スワイプは onPageChange を呼ばない（RTL の先頭ページ = 戻れない）', () => {
      const onPageChange = vi.fn();
      const { container } = render(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          direction='rtl'
          onPageChange={onPageChange}
          currentGroup={GROUP1}
          prevGroup={null}
          nextGroup={GROUP2}
        />
      );
      swipe(container.firstChild as HTMLElement, 300, 150);
      expect(onPageChange).not.toHaveBeenCalled();
    });
  });

  describe('TTB（縦読みページ送り）モード', () => {
    const TTB_PROPS = { ...COMMON_PROPS, direction: 'ttb' as const, containerHeight: 844 };

    function swipeVertical(track: HTMLElement, fromY: number, toY: number) {
      Object.defineProperty(track, 'getBoundingClientRect', {
        value: () => ({ left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 }),
        configurable: true
      });
      act(() => {
        track.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            button: 0,
            pointerId: 1,
            clientX: 195,
            clientY: fromY
          })
        );
        track.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            pointerId: 1,
            clientX: 195,
            clientY: toY
          })
        );
        track.dispatchEvent(
          new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: 195, clientY: toY })
        );
      });
      act(() => {
        vi.runAllTimers();
      });
    }

    it('上スワイプで onPageChange("next") が呼ばれる', () => {
      const onPageChange = vi.fn();
      const { container } = render(
        <ViewerSlideTrack
          {...TTB_PROPS}
          onPageChange={onPageChange}
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
        />
      );
      swipeVertical(container.firstChild as HTMLElement, 600, 350);
      expect(onPageChange).toHaveBeenCalledWith('next');
    });

    it('下スワイプで onPageChange("prev") が呼ばれる', () => {
      const onPageChange = vi.fn();
      const { container } = render(
        <ViewerSlideTrack
          {...TTB_PROPS}
          onPageChange={onPageChange}
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
        />
      );
      swipeVertical(container.firstChild as HTMLElement, 200, 450);
      expect(onPageChange).toHaveBeenCalledWith('prev');
    });

    it('prevGroup=null の下スワイプは onPageChange を呼ばない（先頭ページ）', () => {
      const onPageChange = vi.fn();
      const { container } = render(
        <ViewerSlideTrack
          {...TTB_PROPS}
          onPageChange={onPageChange}
          currentGroup={GROUP1}
          prevGroup={null}
          nextGroup={GROUP2}
        />
      );
      swipeVertical(container.firstChild as HTMLElement, 200, 450);
      expect(onPageChange).not.toHaveBeenCalled();
    });

    it('nextGroup=null の上スワイプは onPageChange("next") を呼ぶ（最終ページからの先送り）', () => {
      const onPageChange = vi.fn();
      const { container } = render(
        <ViewerSlideTrack
          {...TTB_PROPS}
          onPageChange={onPageChange}
          currentGroup={GROUP3}
          prevGroup={GROUP2}
          nextGroup={null}
        />
      );
      swipeVertical(container.firstChild as HTMLElement, 600, 350);
      expect(onPageChange).toHaveBeenCalledWith('next');
    });

    it('上部タップ → onTap("top")', () => {
      const onTap = vi.fn();
      const { container } = render(
        <ViewerSlideTrack
          {...TTB_PROPS}
          onTap={onTap}
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
        />
      );
      const track = container.firstChild as HTMLElement;
      Object.defineProperty(track, 'getBoundingClientRect', {
        value: () => ({ left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 }),
        configurable: true
      });
      act(() => {
        track.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            button: 0,
            pointerId: 1,
            clientX: 195,
            clientY: 80
          })
        );
        track.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            clientX: 195,
            clientY: 81
          })
        );
      });
      expect(onTap).toHaveBeenCalledWith('top');
    });

    it('下部タップ → onTap("bottom")', () => {
      const onTap = vi.fn();
      const { container } = render(
        <ViewerSlideTrack
          {...TTB_PROPS}
          onTap={onTap}
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
        />
      );
      const track = container.firstChild as HTMLElement;
      Object.defineProperty(track, 'getBoundingClientRect', {
        value: () => ({ left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 }),
        configurable: true
      });
      act(() => {
        track.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            button: 0,
            pointerId: 1,
            clientX: 195,
            clientY: 760
          })
        );
        track.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            pointerId: 1,
            clientX: 195,
            clientY: 761
          })
        );
      });
      expect(onTap).toHaveBeenCalledWith('bottom');
    });
  });

  describe('暗転防止: スナップ後 next スロットの img が current に再利用される', () => {
    it('グループ更新時に next スロットの img が unmount されず current で同一ノードになる（リマウントなし）', () => {
      const { container, rerender } = render(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
        />
      );

      // next スロットに描画されている page 3 の img を取得
      const imgPage3Before = Array.from(container.querySelectorAll('img')).find(
        (img) => img.alt === 'ページ 3'
      ) as HTMLImageElement;
      expect(imgPage3Before).toBeDefined();

      // 親がページを進めた後の props 変化をシミュレート（current=3, prev=2, next=null）
      rerender(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          currentGroup={GROUP3}
          prevGroup={GROUP2}
          nextGroup={null}
        />
      );

      // page 3 の img が同一 DOM ノードであること = リマウントなし = 暗転なし
      const imgPage3After = Array.from(container.querySelectorAll('img')).find(
        (img) => img.alt === 'ページ 3'
      ) as HTMLImageElement;
      expect(imgPage3After).toBeDefined();
      expect(imgPage3After).toBe(imgPage3Before);
    });
  });

  describe('fitEpoch による回転時の再フィット remount', () => {
    it('fitEpoch が変わると current スロットの img が別インスタンスに remount される（回転後の再フィット強制）', () => {
      const { container, rerender } = render(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
          fitEpoch='0:P'
        />
      );
      const imgBefore = Array.from(container.querySelectorAll('img')).find(
        (img) => img.alt === 'ページ 2'
      ) as HTMLImageElement;
      expect(imgBefore).toBeDefined();

      // 回転（ボタン or 物理）で fitEpoch が変化した想定（グループは不変）
      rerender(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
          fitEpoch='90:P'
        />
      );
      const imgAfter = Array.from(container.querySelectorAll('img')).find(
        (img) => img.alt === 'ページ 2'
      ) as HTMLImageElement;
      expect(imgAfter).toBeDefined();
      expect(imgAfter).not.toBe(imgBefore);
    });

    it('fitEpoch が同じならページ送りで img は同一ノード（暗転防止を維持）', () => {
      const { container, rerender } = render(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
          fitEpoch='0:P'
        />
      );
      const imgPage3Before = Array.from(container.querySelectorAll('img')).find(
        (img) => img.alt === 'ページ 3'
      ) as HTMLImageElement;
      expect(imgPage3Before).toBeDefined();

      // ページ送り（fitEpoch は不変）
      rerender(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          currentGroup={GROUP3}
          prevGroup={GROUP2}
          nextGroup={null}
          fitEpoch='0:P'
        />
      );
      const imgPage3After = Array.from(container.querySelectorAll('img')).find(
        (img) => img.alt === 'ページ 3'
      ) as HTMLImageElement;
      expect(imgPage3After).toBeDefined();
      expect(imgPage3After).toBe(imgPage3Before);
    });
  });

  describe('custom モード（zoomMode=custom）のレイアウト', () => {
    function renderCustomMode() {
      const { container } = render(
        <ViewerSlideTrack
          {...COMMON_PROPS}
          zoomMode='custom'
          currentGroup={GROUP2}
          prevGroup={GROUP1}
          nextGroup={GROUP3}
        />
      );
      // trackRef 直下の内側 flex div（container > trackRef > innerDiv）
      return container.querySelector('div > div > div') as HTMLElement | null;
    }

    it('custom モード時、inner div に justify-safe-center / items-safe-center クラスが付く', () => {
      const innerDiv = renderCustomMode();
      expect(innerDiv).not.toBeNull();
      const cls = innerDiv!.className;
      expect(cls).toMatch(/justify-safe-center|\[justify-content:safe/);
      expect(cls).toMatch(/items-safe-center|\[align-items:safe/);
    });

    it('custom モード時、inner div に min-h-full と min-w-full が付く', () => {
      const innerDiv = renderCustomMode();
      expect(innerDiv).not.toBeNull();
      const cls = innerDiv!.className;
      expect(cls).toContain('min-h-full');
      expect(cls).toContain('min-w-full');
    });
  });
});
