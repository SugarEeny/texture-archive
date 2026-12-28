import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AudioSeekRow } from './AudioSeekRow';
import { LOOP_OFF, type LoopRange } from '../../../utils/loopRange';
import type { ContentDetailBookmark } from '../../../types/ui';

function makeBm(over: Partial<ContentDetailBookmark> = {}): ContentDetailBookmark {
  return {
    id: 1,
    fileIndex: 0,
    positionStart: 30000,
    positionEnd: null,
    comment: null,
    createdAt: new Date().toISOString(),
    ...over
  };
}

function renderRow(over: Partial<Parameters<typeof AudioSeekRow>[0]> = {}) {
  const seek = vi.fn();
  const props = {
    currentTime: 0,
    duration: 120,
    seek,
    bookmarks: [] as ContentDetailBookmark[],
    currentFileIndex: 0,
    loopRange: LOOP_OFF,
    ...over
  };
  const result = render(<AudioSeekRow {...props} />);
  return { ...result, seek };
}

describe('AudioSeekRow', () => {
  it('aria-label="シーク" のスライダーを描画する', () => {
    // アクセシブルネームは Root の aria-label からは合成されない（role="slider" は入れ子の
    // Thumb 側）ため、既存の AudioTransportBar.test.tsx と同じ流儀で属性セレクタで確かめる
    renderRow();
    expect(document.querySelector('[data-slot=slider][aria-label="シーク"]')).toBeInTheDocument();
    expect(screen.getByRole('slider')).toBeInTheDocument();
  });

  it('duration=0 でもエラーにならない', () => {
    expect(() => renderRow({ duration: 0 })).not.toThrow();
  });

  it('しおりマーカーが点=幅2px・範囲=帯（パーセント幅）で出る', () => {
    const bookmarks = [
      makeBm({ id: 1, fileIndex: 0, positionStart: 30000, positionEnd: null, comment: '点' }),
      makeBm({ id: 2, fileIndex: 0, positionStart: 60000, positionEnd: 90000, comment: '範囲' })
    ];
    renderRow({ bookmarks });
    expect(screen.getByTitle('点')).toHaveStyle({ width: '2px' });
    const range = screen.getByTitle('範囲');
    expect(range.style.width).not.toBe('2px');
    expect(range.style.width).toContain('%');
  });

  it('別トラックのしおりは出ない', () => {
    renderRow({ bookmarks: [makeBm({ id: 1, fileIndex: 1, comment: '別トラック' })] });
    expect(screen.queryByTitle('別トラック')).not.toBeInTheDocument();
  });

  it('現在時刻と長さを mm:ss で表示する', () => {
    renderRow({ currentTime: 30, duration: 180 });
    expect(screen.getByText('0:30')).toBeInTheDocument();
    expect(screen.getByText('3:00')).toBeInTheDocument();
  });

  it('スクラブ中（pointerDown〜pointerUp の間）は指の位置を表示し、外部の currentTime 変化に引きずられない', () => {
    const { seek, rerender } = renderRow({ currentTime: 10, duration: 100 });
    const root = document.querySelector<HTMLElement>('[data-slot=slider]')!;
    root.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 20 }) as DOMRect;
    root.hasPointerCapture = vi.fn(() => true);

    fireEvent.pointerDown(root, { pointerId: 1, clientX: 5 });
    fireEvent.pointerMove(root, { pointerId: 1, clientX: 11 });
    expect(seek).not.toHaveBeenCalled();

    // ドラッグ中に外部の currentTime が別値へ変わっても、pointerUp までは scrub 表示のまま
    rerender(
      <AudioSeekRow
        currentTime={50}
        duration={100}
        seek={seek}
        bookmarks={[]}
        currentFileIndex={0}
        loopRange={LOOP_OFF}
      />
    );
    expect(screen.getByText('0:11')).toBeInTheDocument();

    // 離したら 1 回だけ seek し、表示は currentTime へ戻る
    fireEvent.pointerUp(root, { pointerId: 1, clientX: 11 });
    expect(seek).toHaveBeenCalledExactlyOnceWith(11);
    expect(screen.getByText('0:50')).toBeInTheDocument();
  });

  describe('A-B 区間リピートのオーバーレイ', () => {
    it('looping 中は帯が出るが、時刻ラベルは出さない（ループ行に出るため）', () => {
      const looping: LoopRange = { phase: 'looping', a: 10, b: 30, count: 0 };
      const { container } = renderRow({ loopRange: looping, duration: 100 });
      expect(container.querySelector('.bg-primary.h-3')).toBeInTheDocument();
      expect(screen.queryByText(/^A /)).not.toBeInTheDocument();
      expect(screen.queryByText(/^B /)).not.toBeInTheDocument();
    });

    it('A 待ち（armed）は A の縦線ラベルだけ出る', () => {
      const armed: LoopRange = { phase: 'armed', a: 10, b: null, count: 0 };
      renderRow({ loopRange: armed, duration: 100 });
      expect(screen.getByText(/^A /)).toBeInTheDocument();
      expect(screen.queryByText(/^B /)).not.toBeInTheDocument();
    });

    it('phase=off では A/B ラベルが増えず、行の上余白も付かない', () => {
      const { container } = renderRow({ loopRange: LOOP_OFF });
      expect(screen.queryByText(/^A /)).not.toBeInTheDocument();
      expect(screen.queryByText(/^B /)).not.toBeInTheDocument();
      expect(container.firstChild).not.toHaveClass('pt-6');
    });

    it('looping 中は行の上に余白が付く（A/B ラベル分の空け）', () => {
      const looping: LoopRange = { phase: 'looping', a: 10, b: 30, count: 0 };
      const { container } = renderRow({ loopRange: looping, duration: 100 });
      expect(container.firstChild).toHaveClass('pt-6');
    });
  });

  it('曲単体（kind=file）のしおりはマーカーに出ない', () => {
    renderRow({
      bookmarks: [makeBm({ comment: '曲全体', kind: 'file', positionStart: 0 })]
    });
    expect(screen.queryByTitle('曲全体')).not.toBeInTheDocument();
  });
});
