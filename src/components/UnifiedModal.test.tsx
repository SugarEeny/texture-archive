import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ModalBrowserBackDefaultContext } from '@/contexts/ModalBrowserBackDefaultContext';
import { UnifiedModal } from './UnifiedModal';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

/** 実際のポインタ操作に近い pointerdown を投げる（Radix はこれで dismiss を判定する） */
function pointerDown(el: Element) {
  fireEvent.pointerDown(el, { button: 0, ctrlKey: false, pointerType: 'mouse' });
}

/** 外側の左クリック。Radix Dialog は左ボタンの外側操作を click まで待ってから閉じる（deferPointerDownOutside） */
function clickOutside(el: Element) {
  pointerDown(el);
  fireEvent.click(el);
}

describe('UnifiedModal', () => {
  it('open=false のとき children を表示しない', async () => {
    await act(async () => {
      render(
        <UnifiedModal open={false} onOpenChange={() => {}}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    expect(screen.queryByText('content')).not.toBeInTheDocument();
  });

  it('open=true のとき children を表示する', async () => {
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('darkBackground=true (デフォルト) のとき backdrop に bg-black/20 を適用', async () => {
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    expect(screen.getByTestId('unified-modal-backdrop')).toHaveClass('bg-black/20');
  });

  it('darkBackground=false のとき backdrop に bg-black/20 を適用しない', async () => {
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}} darkBackground={false}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    expect(screen.getByTestId('unified-modal-backdrop')).not.toHaveClass('bg-black/20');
  });

  it('blurBackground=true (デフォルト) のとき backdrop に backdrop-blur-sm を適用', async () => {
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    expect(screen.getByTestId('unified-modal-backdrop')).toHaveClass('backdrop-blur-sm');
  });

  it('blurBackground=false のとき backdrop に backdrop-blur-sm を適用しない', async () => {
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}} blurBackground={false}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    expect(screen.getByTestId('unified-modal-backdrop')).not.toHaveClass('backdrop-blur-sm');
  });

  // 同じ z 値のまま重ねると内側の backdrop(60) が外側のカード(70) の下に潜り、下のダイアログが暗くならない。
  // jsdom は z-index を計算しないのでクラス名で固定する
  it('layer 未指定（base）の backdrop は z-[60]・カード枠は z-[70]', async () => {
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    expect(screen.getByTestId('unified-modal-backdrop')).toHaveClass('z-[60]');
    expect(screen.getByTestId('unified-modal-viewport')).toHaveClass('z-[70]');
  });

  it("layer='stacked' の backdrop は z-[72]・カード枠は z-[74]（base のカードより上、Portal 部品の z-[80] より下）", async () => {
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}} layer='stacked'>
          <div>content</div>
        </UnifiedModal>
      );
    });
    const backdrop = screen.getByTestId('unified-modal-backdrop');
    const viewport = screen.getByTestId('unified-modal-viewport');
    expect(backdrop).toHaveClass('z-[72]');
    expect(backdrop).not.toHaveClass('z-[60]');
    expect(viewport).toHaveClass('z-[74]');
    expect(viewport).not.toHaveClass('z-[70]');
  });

  it('closeOnBackdropClick=true (デフォルト) のとき外側クリックで onOpenChange(false) を呼ぶ', async () => {
    const onOpenChange = vi.fn();
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={onOpenChange}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    // Radix は外側 pointerdown の購読を setTimeout(0) で始める。待たないと先行テストが残した
    // タイマー頼みになり、単独実行や afterEach の有無で落ちる
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await act(async () => clickOutside(document.body));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('closeOnBackdropClick=false のとき外側クリックで onOpenChange を呼ばない', async () => {
    const onOpenChange = vi.fn();
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={onOpenChange} closeOnBackdropClick={false}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    await act(async () => clickOutside(document.body));
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  // backdrop に自前の onClick を持たせると Radix のレイヤー管理を迂回して
  // 「Select を閉じるためのクリック」でモーダルまで閉じてしまう（→ docs/lessons.md）
  it('モーダル内の Select を開いている間は backdrop クリックでモーダルを閉じない', async () => {
    const onOpenChange = vi.fn();
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={onOpenChange}>
          <Select>
            <SelectTrigger aria-label='役割'>
              <SelectValue placeholder='選択' />
            </SelectTrigger>
            <SelectContent className='z-[80]'>
              <SelectItem value='author'>作者</SelectItem>
            </SelectContent>
          </Select>
        </UnifiedModal>
      );
    });

    await act(async () => pointerDown(screen.getByLabelText('役割')));
    expect(screen.getByRole('listbox')).toBeInTheDocument();

    const backdrop = screen.getByTestId('unified-modal-backdrop');
    await act(async () => {
      pointerDown(backdrop);
      fireEvent.click(backdrop);
    });

    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('excludeRefs に渡した要素が open=true 時に zIndex=65 になる', async () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    const ref = { current: el };

    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}} excludeRefs={[ref]}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    expect(el.style.zIndex).toBe('65');

    document.body.removeChild(el);
  });

  it('open=false になったとき excludeRefs の zIndex が元に戻る', async () => {
    const el = document.createElement('div');
    el.style.zIndex = '20';
    document.body.appendChild(el);
    const ref = { current: el };

    let rerender: (ui: React.ReactElement) => void;
    await act(async () => {
      ({ rerender } = render(
        <UnifiedModal open={true} onOpenChange={() => {}} excludeRefs={[ref]}>
          <div>content</div>
        </UnifiedModal>
      ));
    });
    expect(el.style.zIndex).toBe('65');

    await act(async () => {
      rerender(
        <UnifiedModal open={false} onOpenChange={() => {}} excludeRefs={[ref]}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    expect(el.style.zIndex).toBe('20');

    document.body.removeChild(el);
  });

  it('animation 省略時（既定 zoom）は Content に zoom-in-95 クラスが付く', async () => {
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}}>
          <div>content</div>
        </UnifiedModal>
      );
    });
    const content = screen.getByTestId('unified-modal-content');
    expect(content).toHaveClass('zoom-in-95');
  });

  it('animation="fade" のとき Content に fade-in はあり zoom-in-95 はない', async () => {
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}} animation='fade'>
          <div>content</div>
        </UnifiedModal>
      );
    });
    const content = screen.getByTestId('unified-modal-content');
    expect(content).toHaveClass('fade-in');
    expect(content).not.toHaveClass('zoom-in-95');
  });

  it('animation="none" のとき Content に animate-in クラスが付かない', async () => {
    await act(async () => {
      render(
        <UnifiedModal open={true} onOpenChange={() => {}} animation='none'>
          <div>content</div>
        </UnifiedModal>
      );
    });
    const content = screen.getByTestId('unified-modal-content');
    expect(content).not.toHaveClass('animate-in');
  });

  describe('safe-area 対応（横画面ノッチ被り防止）', () => {
    it('中央寄せラッパーに左右 safe-area パディングクラスが付く', async () => {
      await act(async () => {
        render(
          <UnifiedModal open={true} onOpenChange={() => {}}>
            <div>content</div>
          </UnifiedModal>
        );
      });
      const viewport = screen.getByTestId('unified-modal-viewport');
      expect(viewport).toHaveClass('pl-[max(1rem,env(safe-area-inset-left))]');
      expect(viewport).toHaveClass('pr-[max(1rem,env(safe-area-inset-right))]');
    });

    it('中央寄せラッパーに上下 safe-area パディングクラスが付く', async () => {
      await act(async () => {
        render(
          <UnifiedModal open={true} onOpenChange={() => {}}>
            <div>content</div>
          </UnifiedModal>
        );
      });
      const viewport = screen.getByTestId('unified-modal-viewport');
      expect(viewport).toHaveClass('pt-[max(1rem,env(safe-area-inset-top))]');
      expect(viewport).toHaveClass('pb-[max(1rem,env(safe-area-inset-bottom))]');
    });

    it('中央寄せラッパーに旧 p-4 クラスが付かない', async () => {
      await act(async () => {
        render(
          <UnifiedModal open={true} onOpenChange={() => {}}>
            <div>content</div>
          </UnifiedModal>
        );
      });
      const viewport = screen.getByTestId('unified-modal-viewport');
      expect(viewport).not.toHaveClass('p-4');
    });
  });
});

// Radix は閉じたとき Dialog.Trigger にフォーカスを戻すが、UnifiedModal は open で開閉しトリガーを使わないので
// 戻し先が無く body へ落ちていた（マスタの行を開いて閉じるとキーボード操作の位置を見失う）
describe('UnifiedModal（閉じたときのフォーカス）', () => {
  function Harness({
    removeOpenerOnClose = false,
    onOpenAutoFocus
  }: {
    removeOpenerOnClose?: boolean;
    onOpenAutoFocus?: (e: Event) => void;
  }) {
    const [open, setOpen] = useState(false);
    const [showOpener, setShowOpener] = useState(true);
    return (
      <>
        {showOpener && <button onClick={() => setOpen(true)}>開く</button>}
        <button>別のボタン</button>
        <UnifiedModal
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next && removeOpenerOnClose) setShowOpener(false);
          }}
          onOpenAutoFocus={onOpenAutoFocus}
        >
          <button onClick={() => setOpen(false)}>閉じる</button>
        </UnifiedModal>
      </>
    );
  }

  it('閉じると、開く直前にフォーカスがあった要素へ戻る', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: '開く' });
    await user.click(opener);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('中のボタンで閉じても同じ要素へ戻る', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: '開く' });
    await user.click(opener);
    await user.click(await screen.findByRole('button', { name: '閉じる' }));
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('開いた要素が閉じる間に消えていても投げない（削除で行が消えた場合）', async () => {
    const user = userEvent.setup();
    render(<Harness removeOpenerOnClose />);
    await user.click(screen.getByRole('button', { name: '開く' }));
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('button', { name: '開く' })).toBeNull();
  });

  it('呼び出し側の onOpenAutoFocus も今までどおり呼ぶ', async () => {
    const user = userEvent.setup();
    const onOpenAutoFocus = vi.fn();
    render(<Harness onOpenAutoFocus={onOpenAutoFocus} />);
    await user.click(screen.getByRole('button', { name: '開く' }));
    await screen.findByRole('dialog');
    expect(onOpenAutoFocus).toHaveBeenCalledTimes(1);
  });

  describe('closeOnBrowserBack', () => {
    /** 開閉を持つ親。UnifiedModal は open を受けるだけなので、閉じたことを state で確かめる */
    function Host({ closeOnBrowserBack }: { closeOnBrowserBack?: boolean }) {
      const [open, setOpen] = useState(true);
      return (
        <UnifiedModal open={open} onOpenChange={setOpen} closeOnBrowserBack={closeOnBrowserBack}>
          <button onClick={() => setOpen(false)}>閉じる</button>
        </UnifiedModal>
      );
    }

    const depth = () => (history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0;

    beforeEach(() => {
      // 前のテストが残した印付きエントリの上で始めない（リセット自体は setup.ts が行う）
      history.pushState({}, '');
    });

    it('既定では履歴を 1 段積む', async () => {
      const lengthBefore = history.length;
      await act(async () => {
        render(<Host />);
      });
      expect(history.length).toBe(lengthBefore + 1);
      expect(depth()).toBe(1);
    });

    it('Context の既定が false のときは積まない（外側のフックが積む viewer 系）', async () => {
      const lengthBefore = history.length;
      await act(async () => {
        render(
          <ModalBrowserBackDefaultContext.Provider value={false}>
            <Host />
          </ModalBrowserBackDefaultContext.Provider>
        );
      });
      expect(history.length).toBe(lengthBefore);
    });

    it('明示の false は積まない', async () => {
      const lengthBefore = history.length;
      await act(async () => {
        render(<Host closeOnBrowserBack={false} />);
      });
      expect(history.length).toBe(lengthBefore);
    });

    it('Context が false でも、明示の true は積む', async () => {
      await act(async () => {
        render(
          <ModalBrowserBackDefaultContext.Provider value={false}>
            <Host closeOnBrowserBack />
          </ModalBrowserBackDefaultContext.Provider>
        );
      });
      expect(depth()).toBe(1);
    });

    it('true のとき、ブラウザの戻るで閉じる', async () => {
      await act(async () => {
        render(<Host closeOnBrowserBack />);
      });
      expect(screen.getByRole('button', { name: '閉じる' })).toBeInTheDocument();

      act(() => history.back());

      await waitFor(() =>
        expect(screen.queryByRole('button', { name: '閉じる' })).not.toBeInTheDocument()
      );
    });

    it('true のまま中のボタンで閉じると、積んだ段を巻き戻す', async () => {
      await act(async () => {
        render(<Host closeOnBrowserBack />);
      });
      expect(depth()).toBe(1);

      await userEvent.click(screen.getByRole('button', { name: '閉じる' }));

      await waitFor(() => expect(depth()).toBe(0));
    });
  });
});
