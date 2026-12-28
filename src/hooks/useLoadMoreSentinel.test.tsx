import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render } from '@testing-library/react';

type Callback = (entries: Array<{ isIntersecting: boolean }>) => void;
const observers: Array<{
  cb: Callback;
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}> = [];

beforeEach(() => {
  observers.length = 0;
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(cb: Callback) {
        observers.push({ cb, observe: this.observe, disconnect: this.disconnect });
      }
    }
  );
});
afterEach(() => vi.unstubAllGlobals());

import { useLoadMoreSentinel } from './useLoadMoreSentinel';

function Probe({
  onLoadMore,
  enabled,
  watchKey
}: {
  onLoadMore: () => void;
  enabled: boolean;
  watchKey?: number;
}) {
  const ref = useLoadMoreSentinel(onLoadMore, enabled, watchKey);
  return <div ref={ref} />;
}

describe('useLoadMoreSentinel', () => {
  it('目印が見えたら onLoadMore を呼ぶ。見えていない通知では呼ばない', () => {
    const onLoadMore = vi.fn();
    render(<Probe onLoadMore={onLoadMore} enabled />);
    observers[0].cb([{ isIntersecting: false }]);
    expect(onLoadMore).not.toHaveBeenCalled();
    observers[0].cb([{ isIntersecting: true }]);
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('enabled=false では観測しない', () => {
    render(<Probe onLoadMore={vi.fn()} enabled={false} />);
    expect(observers).toHaveLength(0);
  });

  it('watchKey が変わると観測し直す（続きを足した後も見えたままなら再判定させる）', () => {
    const { rerender } = render(<Probe onLoadMore={vi.fn()} enabled watchKey={1} />);
    rerender(<Probe onLoadMore={vi.fn()} enabled watchKey={2} />);
    expect(observers).toHaveLength(2);
    expect(observers[0].disconnect).toHaveBeenCalled();
  });

  it('アンマウントで観測を止める', () => {
    const { unmount } = render(<Probe onLoadMore={vi.fn()} enabled />);
    unmount();
    expect(observers[0].disconnect).toHaveBeenCalled();
  });
});
