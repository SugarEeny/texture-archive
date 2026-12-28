import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDocumentTapNav } from './useDocumentTapNav';

// getSelection のモックが後続テストへ漏れるとタップが全て無視される
afterEach(() => vi.restoreAllMocks());

function Harness({
  writingMode,
  handlers,
  scrollMode
}: {
  writingMode: 'horizontal' | 'vertical';
  handlers: { next: () => void; prev: () => void; toggleBar: () => void };
  scrollMode?: boolean;
}) {
  const onTap = useDocumentTapNav({ writingMode, scrollMode, ...handlers });
  return (
    <div data-testid='surface' onClick={onTap} style={{ width: 300 }}>
      本文
    </div>
  );
}

function setup(writingMode: 'horizontal' | 'vertical', scrollMode = false) {
  const handlers = { next: vi.fn(), prev: vi.fn(), toggleBar: vi.fn() };
  const { getByTestId } = render(
    <Harness writingMode={writingMode} handlers={handlers} scrollMode={scrollMode} />
  );
  const surface = getByTestId('surface');
  vi.spyOn(surface, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 300,
    height: 600,
    right: 300,
    bottom: 600,
    x: 0,
    y: 0,
    toJSON: () => ({})
  } as DOMRect);
  return { handlers, surface };
}

describe('useDocumentTapNav', () => {
  it('横書き: 右タップで次、左タップで前、中央でバー切替', () => {
    const { handlers, surface } = setup('horizontal');
    fireEvent.click(surface, { clientX: 290 });
    fireEvent.click(surface, { clientX: 10 });
    fireEvent.click(surface, { clientX: 150 });
    expect(handlers.next).toHaveBeenCalledTimes(1);
    expect(handlers.prev).toHaveBeenCalledTimes(1);
    expect(handlers.toggleBar).toHaveBeenCalledTimes(1);
  });

  it('縦書き: 左タップで次、右タップで前（右→左送り）', () => {
    const { handlers, surface } = setup('vertical');
    fireEvent.click(surface, { clientX: 10 });
    fireEvent.click(surface, { clientX: 290 });
    expect(handlers.next).toHaveBeenCalledTimes(1);
    expect(handlers.prev).toHaveBeenCalledTimes(1);
  });

  it('テキスト選択中はページ送りしない', () => {
    const { handlers, surface } = setup('horizontal');
    vi.spyOn(window, 'getSelection').mockReturnValue({
      isCollapsed: false
    } as Selection);
    fireEvent.click(surface, { clientX: 290 });
    expect(handlers.next).not.toHaveBeenCalled();
  });

  it('スクロールモードではどこをタップしてもバー切替のみ（ページ送りしない）', () => {
    const { handlers, surface } = setup('horizontal', true);
    fireEvent.click(surface, { clientX: 290 });
    fireEvent.click(surface, { clientX: 10 });
    expect(handlers.next).not.toHaveBeenCalled();
    expect(handlers.prev).not.toHaveBeenCalled();
    expect(handlers.toggleBar).toHaveBeenCalledTimes(2);
  });
});
