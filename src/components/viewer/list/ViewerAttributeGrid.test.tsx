import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerAttributeGrid } from './ViewerAttributeGrid';
import type { PageAttributeBadge } from '../../../utils/pageAttributeBadges';

// VirtuosoGrid は jsdom で動かないため、シンプルなリストにモック（ViewerThumbnailGrid.test.tsx と同形）
vi.mock('react-virtuoso', () => ({
  VirtuosoGrid: ({
    totalCount,
    itemContent
  }: {
    totalCount: number;
    itemContent: (i: number) => React.ReactNode;
  }) => (
    <div>
      {Array.from({ length: totalCount }, (_, i) => (
        <div key={i}>{itemContent(i)}</div>
      ))}
    </div>
  )
}));

vi.mock('../../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));

// x 座標をページ番号に写す偽ヒットテスト（10px ごとに 1 ページ）。jsdom には無いので差し込む。
function stubElementFromPoint(buttons: HTMLElement[]) {
  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true,
    writable: true,
    value: (x: number) => buttons[Math.floor(x / 10)] ?? null
  });
}

afterEach(() => {
  Reflect.deleteProperty(document, 'elementFromPoint');
});

function pointerEvent(type: string, x: number, pointerType = 'mouse'): PointerEvent {
  const ev = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: 0
  });
  Object.defineProperty(ev, 'pointerId', { value: 1, configurable: true });
  Object.defineProperty(ev, 'pointerType', { value: pointerType, configurable: true });
  Object.defineProperty(ev, 'button', { value: 0, configurable: true });
  return ev;
}

function setup(over: Partial<React.ComponentProps<typeof ViewerAttributeGrid>> = {}) {
  const onToggle = vi.fn();
  const onSweep = vi.fn();
  const { container } = render(
    <ViewerAttributeGrid
      contentId={1}
      totalPages={3}
      initialPage={1}
      selected={new Set()}
      badges={new Map()}
      onToggle={onToggle}
      onSweep={onSweep}
      {...over}
    />
  );
  return { onToggle, onSweep, user: userEvent.setup(), container };
}

describe('ViewerAttributeGrid', () => {
  it('totalPages 分のアイテムを描画する', () => {
    setup({ totalPages: 3 });
    expect(screen.getAllByRole('button')).toHaveLength(3);
  });

  it('selected が aria-pressed に伝わる', () => {
    setup({ totalPages: 3, selected: new Set([2]) });
    const buttons = screen.getAllByRole('button');
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'true');
    expect(buttons[2]).toHaveAttribute('aria-pressed', 'false');
  });

  it('badges の Map から引き当てて typeLabel を表示する', () => {
    const badge: PageAttributeBadge = {
      source: 'db',
      typeLabel: '表紙',
      spread: null,
      hasChapter: false
    };
    setup({ totalPages: 3, badges: new Map([[2, badge]]) });
    expect(screen.getByText('表紙')).toBeInTheDocument();
  });

  it('クリックで onToggle(page) が呼ばれる', async () => {
    const { onToggle, user } = setup({ totalPages: 3 });
    await user.click(screen.getAllByRole('button')[1]);
    expect(onToggle).toHaveBeenCalledWith(2);
  });

  it('ラッパ上のドラッグ（pointerdown→pointermove→pointerup）で onSweep が 1〜3 を true でまとめて通知する', () => {
    const { onSweep, container } = setup({ totalPages: 3 });
    stubElementFromPoint(screen.getAllByRole('button'));
    const wrapper = container.firstElementChild as HTMLElement;
    act(() => {
      wrapper.dispatchEvent(pointerEvent('pointerdown', 5)); // page1
      wrapper.dispatchEvent(pointerEvent('pointermove', 25)); // page3、4px 以上移動
      wrapper.dispatchEvent(pointerEvent('pointerup', 25));
    });
    const pages = onSweep.mock.calls.flatMap(([p]) => p as readonly number[]);
    expect([...new Set(pages)].sort((a, b) => a - b)).toEqual([1, 2, 3]);
    for (const [, selected] of onSweep.mock.calls) expect(selected).toBe(true);
  });

  it('スイープ直後の click では onToggle が呼ばれない', () => {
    const { onToggle, onSweep, container } = setup({ totalPages: 3 });
    const buttons = screen.getAllByRole('button');
    stubElementFromPoint(buttons);
    const wrapper = container.firstElementChild as HTMLElement;
    act(() => {
      wrapper.dispatchEvent(pointerEvent('pointerdown', 5)); // page1
      wrapper.dispatchEvent(pointerEvent('pointermove', 25)); // page3
      wrapper.dispatchEvent(pointerEvent('pointerup', 25));
    });
    expect(onSweep).toHaveBeenCalled();
    act(() => {
      buttons[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('スイープを伴わない素のクリックは onToggle(page) を呼ぶ（回帰）', async () => {
    const { onToggle, user } = setup({ totalPages: 3 });
    await user.click(screen.getAllByRole('button')[1]);
    expect(onToggle).toHaveBeenCalledWith(2);
  });

  it('既定ではラッパに touch-none が無い', () => {
    const { container } = setup({ totalPages: 3 });
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).not.toContain('touch-none');
  });

  // touch-action は「触れた要素から最寄りのスクロール容器まで」で決まるため、スクロール容器
  // （Virtuoso のスクローラ）より外側のラッパに付けるだけでは内側のスクロールが止まらない
  // （iOS シミュレーターで実測: ON のまま縦になぞるとグリッドがスクロールした）。
  // 子孫（サムネとスクローラ自身）にも当てる
  it('touchSweep でラッパと子孫に touch-none が付く', () => {
    const { container } = setup({ totalPages: 3, touchSweep: true });
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toHaveClass('touch-none', '[&_*]:touch-none');
  });

  it('touchSweep の間だけラッパに data-no-tab-swipe が付く', () => {
    const on = setup({ totalPages: 3, touchSweep: true }).container.firstElementChild;
    expect(on).toHaveAttribute('data-no-tab-swipe');
    const off = setup({ totalPages: 3 }).container.firstElementChild;
    expect(off).not.toHaveAttribute('data-no-tab-swipe');
  });

  it('ラッパは常に select-none と [-webkit-touch-callout:none] を持つ', () => {
    const { container } = setup({ totalPages: 3 });
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toHaveClass('select-none', '[-webkit-touch-callout:none]');
  });

  it('touchSweep なら touch の pointerdown→move（別サムネ）→up で onSweep が届く', () => {
    const { onSweep, container } = setup({ totalPages: 3, touchSweep: true });
    stubElementFromPoint(screen.getAllByRole('button'));
    const wrapper = container.firstElementChild as HTMLElement;
    act(() => {
      wrapper.dispatchEvent(pointerEvent('pointerdown', 5, 'touch')); // page1
      wrapper.dispatchEvent(pointerEvent('pointermove', 25, 'touch')); // page3
      wrapper.dispatchEvent(pointerEvent('pointerup', 25, 'touch'));
    });
    expect(onSweep).toHaveBeenCalled();
  });
});
