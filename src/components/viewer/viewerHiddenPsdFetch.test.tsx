/**
 * 振り分け層のテスト: 未表示の psd ページ（`view.kind === 'psd-placeholder'`）では、
 * ViewerSlide / ViewerVerticalScrollSlots / ViewerCanvas のいずれも
 * light/original 品質の画像 URL を要求しない（`<img>` を出さない・`new Image()` を作らない）
 * ことを確かめる。表（3経路）で回す。
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { ViewerSlide } from './ViewerSlide';
import { ViewerVerticalScrollSlots } from './ViewerVerticalScrollSlots';
import { ViewerCanvas } from './ViewerCanvas';
import {
  ViewerPageSourceContext,
  type ViewerPageSourceValue
} from '../../contexts/ViewerPageSourceContext';

/** page 2 だけ未表示の psd（psd-placeholder）、他ページは通常の image */
function makeHiddenPageSource(hiddenPage: number): ViewerPageSourceValue {
  return {
    viewFor: (page, quality) =>
      page === hiddenPage
        ? { kind: 'psd-placeholder', fileName: 'a.psd', meta: null }
        : {
            kind: 'image',
            src: `/api/contents/1/page/${page}${quality ? `?q=${quality}` : ''}`,
            psdName: null
          },
    reveal: vi.fn(),
    downloadUrlFor: () => null
  };
}

describe('未表示の psd ページは URL を要求しない（振り分け層）', () => {
  it('ViewerSlide: <img> を出さず、プレースホルダーのボタンだけ出す', () => {
    render(
      <ViewerPageSourceContext.Provider value={makeHiddenPageSource(2)}>
        <ViewerSlide
          contentId={1}
          group={{ kind: 'single', page: 2 }}
          direction='rtl'
          zoomMode='fit'
          imageGap={0}
          naturalSizes={new Map()}
          modeScale={1}
          alignClass='items-center'
          justifyClass='justify-center'
          marginAutoClass=''
          imgRef={vi.fn()}
        />
      </ViewerPageSourceContext.Provider>
    );
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByRole('button', { name: /この PSD を表示する/ })).toBeInTheDocument();
  });

  it('ViewerVerticalScrollSlots: 未表示ページだけ <img> を出さない', () => {
    render(
      <ViewerPageSourceContext.Provider value={makeHiddenPageSource(2)}>
        <ViewerVerticalScrollSlots
          contentId={1}
          totalPages={3}
          heights={[100, 100, 100]}
          containerH={100}
          containerW={100}
          imageGap={0}
          visibleRange={{ start: 0, end: 2 }}
          zoomMode='fit'
          modeScale={1}
          naturalSizes={new Map()}
          imgRef={vi.fn()}
        />
      </ViewerPageSourceContext.Provider>
    );
    expect(screen.queryByAltText('ページ 2')).toBeNull();
    expect(screen.getByAltText('ページ 1')).toBeInTheDocument();
    expect(screen.getByAltText('ページ 3')).toBeInTheDocument();
  });

  it('ViewerCanvas: 未表示ページは new Image() を作らない（先読みを待たず即コミット）', () => {
    vi.useFakeTimers();
    const created: unknown[] = [];
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = '';
      constructor() {
        created.push(this);
      }
    }
    vi.stubGlobal('Image', MockImage);

    try {
      render(
        <ViewerPageSourceContext.Provider value={makeHiddenPageSource(2)}>
          <ViewerCanvas
            contentId={1}
            group={{ kind: 'single', page: 2 }}
            totalPages={3}
            zoomLevel={1}
            panOffset={{ x: 0, y: 0 }}
            zoomSource='none'
            isDragging={false}
            zoomMode='fit'
            imageGap={0}
            naturalSizes={new Map()}
            resolveScale={() => 1}
            containerOverflow='hidden'
            direction='ltr'
            imgRef={vi.fn()}
          />
        </ViewerPageSourceContext.Provider>
      );

      // デバウンス（初回マウントは delay=0 相当）タイマーを発火 → 同期部分で loadOrSkip が呼ばれる
      act(() => {
        vi.advanceTimersByTime(1);
      });

      expect(created).toHaveLength(0);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
