import { useRef } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useSettingsAnchor, type SettingTarget } from './useSettingsAnchor';

interface Props {
  setting?: SettingTarget;
  anchorId: string | null;
  jump?: string;
  /** 節の上に増える行の高さ（読み込みが終わった、など） */
  above?: number;
  showTarget?: boolean;
  /** カテゴリの先頭の節（動かさずに目立たせるだけ） */
  first?: boolean;
}

/** jsdom はレイアウトを持たないので、位置だけを属性で与える */
function Probe({ anchorId, setting, jump = 'a', above = 100, showTarget = true, first }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useSettingsAnchor(ref, { anchorId, flashId: first ? 'home' : anchorId }, setting ?? null, jump);
  return (
    <div ref={ref} data-testid='scroller' data-top={50}>
      <div key={above}>上の節</div>
      {showTarget && (
        <section key={`t-${above}`} id='settings-home' data-top={50 + above}>
          ホーム
          <div data-setting='ホームの表示先' data-top={250 + above} />
        </section>
      )}
    </div>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const base = Number(this.getAttribute('data-top') ?? 0);
    const scroller = this.closest<HTMLElement>('[data-testid=scroller]');
    const scrolled = scroller && scroller !== this ? scroller.scrollTop : 0;
    return { top: base - scrolled } as DOMRect;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const scroller = () => screen.getByTestId('scroller');
const flush = () => act(async () => {});

describe('useSettingsAnchor', () => {
  it('節の見出しが上端の少し下に来るまで動かす', () => {
    render(<Probe anchorId='home' />);
    expect(scroller().scrollTop).toBe(100 - 20);
  });

  it('移動先が無ければ一番上に戻す', () => {
    const { rerender } = render(<Probe anchorId='home' />);
    rerender(<Probe anchorId={null} />);
    expect(scroller().scrollTop).toBe(0);
  });

  it('同じ項目をもう一度押しても移動する', () => {
    const { rerender } = render(<Probe anchorId='home' jump='a' />);
    scroller().scrollTop = 0;
    rerender(<Probe anchorId='home' jump='b' />);
    expect(scroller().scrollTop).toBe(80);
  });

  // 上の節の読み込みが後から終わると、合わせた位置がずれる
  it('直後に上の節の高さが変わったら合わせ直す', async () => {
    const { rerender } = render(<Probe anchorId='home' />);
    rerender(<Probe anchorId='home' above={300} />);
    await flush();
    expect(scroller().scrollTop).toBe(280);
  });

  it('後から現れた節にも移動する', async () => {
    const { rerender } = render(<Probe anchorId='home' showTarget={false} />);
    expect(scroller().scrollTop).toBe(0);
    rerender(<Probe anchorId='home' />);
    await flush();
    expect(scroller().scrollTop).toBe(80);
  });

  describe('開いた節', () => {
    const section = () => document.querySelector('#settings-home')!;

    it('目立たせて、消える動きまで終わったら元に戻す', () => {
      render(<Probe anchorId='home' />);
      expect(section()).toHaveAttribute('data-setting-flash');
      act(() => void vi.advanceTimersByTime(1900));
      expect(section()).toHaveAttribute('data-setting-flash');
      act(() => void vi.advanceTimersByTime(100));
      expect(section()).not.toHaveAttribute('data-setting-flash');
    });

    it('先頭の節は、一番上のまま目立たせるだけにする', () => {
      render(<Probe anchorId={null} first />);
      expect(scroller().scrollTop).toBe(0);
      expect(section()).toHaveAttribute('data-setting-flash');
    });

    it('場所を選んでいなければ目立たせない', () => {
      render(<Probe anchorId={null} />);
      expect(section()).not.toHaveAttribute('data-setting-flash');
    });

    // 続けて別の項目を押したときに、前の項目の目印が残らないように
    it('ほかの場所へ移ったら、すぐに消す', () => {
      const { rerender } = render(<Probe anchorId='home' />);
      rerender(<Probe anchorId={null} />);
      expect(section()).not.toHaveAttribute('data-setting-flash');
    });
  });

  describe('検索から来た設定', () => {
    const row = () => document.querySelector('[data-setting]')!;

    it('その行まで動かし、節ではなく行を目立たせる', () => {
      render(<Probe anchorId='home' setting={{ label: 'ホームの表示先' }} />);
      expect(scroller().scrollTop).toBe(300 - 96);
      expect(row()).toHaveAttribute('data-setting-flash');
      expect(document.querySelector('#settings-home')).not.toHaveAttribute('data-setting-flash');
    });

    it('条件がそろわず出ていない設定は、それを出す設定を見せる', () => {
      render(
        <Probe anchorId='home' setting={{ label: '出ていない設定', shownBy: 'ホームの表示先' }} />
      );
      expect(row()).toHaveAttribute('data-setting-flash');
    });

    it('行が後から現れても移動して目立たせる', async () => {
      const setting = { label: 'ホームの表示先' };
      const { rerender } = render(<Probe anchorId='home' setting={setting} showTarget={false} />);
      rerender(<Probe anchorId='home' setting={setting} />);
      await flush();
      expect(scroller().scrollTop).toBe(204);
      expect(row()).toHaveAttribute('data-setting-flash');
    });
  });

  // 読み込みに何秒かかるかは決められないので、時間では打ち切らない
  it('読み込みが遅くても合わせ直す', async () => {
    const { rerender } = render(<Probe anchorId='home' />);
    act(() => void vi.advanceTimersByTime(30_000));
    rerender(<Probe anchorId='home' above={300} />);
    await flush();
    expect(scroller().scrollTop).toBe(280);
  });

  it.each([
    ['ホイール', () => fireEvent.wheel(scroller())],
    ['タッチ', () => fireEvent.touchStart(scroller())]
  ])('利用者が触ったら（%s）、もう合わせ直さない', async (_label, touch) => {
    const { rerender } = render(<Probe anchorId='home' />);
    touch();
    rerender(<Probe anchorId='home' above={300} />);
    await flush();
    expect(scroller().scrollTop).toBe(80);
  });
});
