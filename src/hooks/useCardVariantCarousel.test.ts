import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCardVariantCarousel } from './useCardVariantCarousel';

function wheel(el: HTMLElement, opts: Partial<WheelEventInit> = {}) {
  const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...opts });
  // ネイティブ dispatchEvent 経由の setState は act() でラップしないと反映が保証されない
  act(() => {
    el.dispatchEvent(e);
  });
  return e;
}

describe('useCardVariantCarousel - goNext/goPrev の境界クランプ', () => {
  it('先頭で goPrev しても index は 0 のまま', () => {
    const el = document.createElement('div');
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => result.current.goPrev());
    expect(result.current.index).toBe(0);
    expect(result.current.isFirst).toBe(true);
  });

  it('末尾を超えて goNext しても index は count-1 でクランプされる', () => {
    const el = document.createElement('div');
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => result.current.goNext());
    act(() => result.current.goNext());
    act(() => result.current.goNext());
    expect(result.current.index).toBe(2);
    expect(result.current.isLast).toBe(true);
  });
});

describe('useCardVariantCarousel - 初期表示位置（保存済みバリアントの復元）', () => {
  it('initialIndex を渡すとその位置から始まる', () => {
    const el = document.createElement('div');
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3, 2));
    expect(result.current.index).toBe(2);
    expect(result.current.isLast).toBe(true);
  });

  it('initialIndex が範囲外なら count-1 / 0 にクランプされる', () => {
    const el = document.createElement('div');
    const elRef = { current: el };
    const { result: over } = renderHook(() => useCardVariantCarousel(elRef, 2, 9));
    expect(over.current.index).toBe(1);
    const { result: under } = renderHook(() => useCardVariantCarousel(elRef, 2, -3));
    expect(under.current.index).toBe(0);
  });

  it('setIndex で外部から表示位置を差し替えられる（範囲外はクランプ）', () => {
    const el = document.createElement('div');
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => result.current.setIndex(2));
    expect(result.current.index).toBe(2);
    act(() => result.current.setIndex(99));
    expect(result.current.index).toBe(2);
  });
});

describe('useCardVariantCarousel - ホイールでの切替', () => {
  it('横方向優勢のホイール（deltaX > deltaY）で次へ切替わり、preventDefault される', () => {
    const el = document.createElement('div');
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    const e = wheel(el, { deltaX: 120, deltaY: 0 });
    expect(e.defaultPrevented).toBe(true);
    expect(result.current.index).toBe(1);
  });

  it('Shift+ホイール（deltaY使用）で前後に切替わる', () => {
    const el = document.createElement('div');
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    wheel(el, { deltaY: 120, shiftKey: true });
    expect(result.current.index).toBe(1);
    wheel(el, { deltaY: -120, shiftKey: true });
    // クールダウン中なので直後の逆方向操作は無視される
    expect(result.current.index).toBe(1);
  });

  it('Shift+ホイールでブラウザが横軸に変換して渡す場合（deltaX に値・deltaY=0）でも切替わる', () => {
    // Chrome/Firefox は Shift+ホイールを横スクロールとして解釈し、
    // deltaX に量を入れて deltaY=0 で発火する（shiftKey=true のまま）
    const el = document.createElement('div');
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    wheel(el, { deltaX: 120, deltaY: 0, shiftKey: true });
    expect(result.current.index).toBe(1);
  });

  it('縦方向優勢のホイール（shiftKeyなし）は無視し、preventDefault しない（一覧スクロールへ委譲）', () => {
    const el = document.createElement('div');
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    const e = wheel(el, { deltaX: 0, deltaY: 120 });
    expect(e.defaultPrevented).toBe(false);
    expect(result.current.index).toBe(0);
  });

  it('バリアントが1件以下なら wheel イベントに反応しない', () => {
    const el = document.createElement('div');
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 1));
    const e = wheel(el, { deltaX: 120, deltaY: 0 });
    expect(e.defaultPrevented).toBe(false);
    expect(result.current.index).toBe(0);
  });
});

function makeThumb(left = 0, width = 200): HTMLElement {
  const el = document.createElement('div');
  Object.defineProperty(el, 'getBoundingClientRect', {
    value: () => ({ left, width, right: left + width, top: 0, bottom: 100, height: 100 }),
    configurable: true
  });
  return el;
}

function ptrDown(el: HTMLElement, x: number, y = 50, opts: Partial<PointerEventInit> = {}) {
  el.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
      clientX: x,
      clientY: y,
      ...opts
    })
  );
}
function ptrMove(el: HTMLElement, x: number, y = 50) {
  el.dispatchEvent(
    new PointerEvent('pointermove', {
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
      clientX: x,
      clientY: y
    })
  );
}
function ptrUp(el: HTMLElement, x: number, y = 50) {
  el.dispatchEvent(
    new PointerEvent('pointerup', {
      bubbles: true,
      pointerId: 1,
      pointerType: 'touch',
      clientX: x,
      clientY: y
    })
  );
}

describe('useCardVariantCarousel - 横スワイプでの切替', () => {
  it('左スワイプ（横優勢・コミット閾値以上）で次へ切替わる', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      ptrMove(el, 90);
    }); // dx=-60 > TAP_THRESHOLD、横優勢
    act(() => {
      ptrUp(el, 90);
    }); // |dx|=60 >= コミット閾値(width*0.25=50)
    expect(result.current.index).toBe(1);
  });

  it('右スワイプ（横優勢・コミット閾値以上）で前へ切替わる', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => result.current.goNext());
    expect(result.current.index).toBe(1);
    act(() => {
      ptrDown(el, 50);
    });
    act(() => {
      ptrMove(el, 110);
    }); // dx=+60
    act(() => {
      ptrUp(el, 110);
    });
    expect(result.current.index).toBe(0);
  });

  it('先頭で右スワイプしても index は 0 のままクランプされる', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 50);
    });
    act(() => {
      ptrMove(el, 110);
    });
    act(() => {
      ptrUp(el, 110);
    });
    expect(result.current.index).toBe(0);
  });

  it('縦優勢のドラッグは index が変わらず、確定前 touchmove は preventDefault しない', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 100, 20);
    });
    act(() => {
      ptrMove(el, 95, 80); // dx=-5, dy=60 → 縦優勢
    });
    const ev = new Event('touchmove', { cancelable: true, bubbles: true });
    act(() => {
      el.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(false);
    act(() => {
      ptrUp(el, 95, 80);
    });
    expect(result.current.index).toBe(0);
  });

  it('横方向に確定した後の touchmove は preventDefault される（縦スクロール抑止）', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      ptrMove(el, 90); // dx=-60 → 横優勢で確定
    });
    const ev = new Event('touchmove', { cancelable: true, bubbles: true });
    act(() => {
      el.dispatchEvent(ev);
    });
    expect(ev.defaultPrevented).toBe(true);
  });

  it('コミット閾値未満かつ低速の横移動では切り替わらない', () => {
    const el = makeThumb(0, 200); // コミット閾値 = max(40, 200*0.25) = 50
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    // jsdom では down→up の実経過時間がほぼ 0ms で velocity が発散するため、
    // Date.now を制御して「ゆっくりの小移動」を表現する
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000);
    act(() => {
      ptrDown(el, 100);
    });
    act(() => {
      ptrMove(el, 80); // dx=-20（横優勢だが閾値未満）
    });
    nowSpy.mockReturnValue(1600); // 600ms 経過 → velocity 0.033px/ms
    act(() => {
      ptrUp(el, 80);
    });
    nowSpy.mockRestore();
    expect(result.current.index).toBe(0);
  });

  it('横スワイプでコミットした後 consumeSuppressedClick が 1 回だけ true を返す', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      ptrMove(el, 90);
    });
    act(() => {
      ptrUp(el, 90);
    });
    let first: boolean;
    let second: boolean;
    act(() => {
      first = result.current.consumeSuppressedClick();
    });
    act(() => {
      second = result.current.consumeSuppressedClick();
    });
    expect(first!).toBe(true);
    expect(second!).toBe(false);
  });

  it('短いタップ（移動なし）では consumeSuppressedClick が false のまま', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 100);
    });
    act(() => {
      ptrUp(el, 100);
    });
    let val: boolean;
    act(() => {
      val = result.current.consumeSuppressedClick();
    });
    expect(val!).toBe(false);
  });

  it('pointerType が mouse の場合は無視する', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 150, 50, { pointerType: 'mouse' });
    });
    act(() => {
      ptrMove(el, 90);
    });
    act(() => {
      ptrUp(el, 90);
    });
    expect(result.current.index).toBe(0);
  });

  it('バリアントが1件以下ならスワイプに反応しない', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 1));
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      ptrMove(el, 90);
    });
    act(() => {
      ptrUp(el, 90);
    });
    expect(result.current.index).toBe(0);
  });

  it('button 要素上でのポインタ操作はスワイプとして扱わない', () => {
    const el = makeThumb(0, 200);
    const button = document.createElement('button');
    el.appendChild(button);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      button.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 150,
          clientY: 50
        })
      );
    });
    act(() => {
      ptrMove(el, 90);
    });
    act(() => {
      ptrUp(el, 90);
    });
    expect(result.current.index).toBe(0);
  });
});

/**
 * TrackRow (useRowScrub) を模した子要素。pointerdown で stopPropagation し、
 * pointercancel を受けたことを記録できる（capture フェーズでの回避策・ハンドオフの検証用）。
 */
function makeRowChild(): { row: HTMLElement; cancelSpy: ReturnType<typeof vi.fn> } {
  const row = document.createElement('div');
  const cancelSpy = vi.fn();
  row.addEventListener('pointerdown', (e) => e.stopPropagation());
  row.addEventListener('pointercancel', cancelSpy);
  return { row, cancelSpy };
}

describe('useCardVariantCarousel - トラック行（stopPropagation する子要素）上からのスワイプ', () => {
  it('行の上から始めた横スワイプでも index が切り替わる（capture フェーズで回避）', () => {
    const el = makeThumb(0, 200);
    const { row } = makeRowChild();
    el.appendChild(row);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 150,
          clientY: 50
        })
      );
    });
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
    });
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
    });
    expect(result.current.index).toBe(1);
  });

  it('横方向が確定した瞬間、開始要素（行）へ合成 pointercancel が dispatch される', () => {
    const el = makeThumb(0, 200);
    const { row, cancelSpy } = makeRowChild();
    el.appendChild(row);
    const elRef = { current: el };
    renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 150,
          clientY: 50
        })
      );
    });
    expect(cancelSpy).not.toHaveBeenCalled();
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      ); // dx=-60 → 横優勢で確定
    });
    expect(cancelSpy).toHaveBeenCalledTimes(1);
  });

  it('ハンドオフ用の合成 pointercancel で自ジェスチャの状態が破棄されない（続く pointerup で正しくコミットされる）', () => {
    const el = makeThumb(0, 200);
    const { row } = makeRowChild();
    el.appendChild(row);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 150,
          clientY: 50
        })
      );
    });
    act(() => {
      // 横優勢確定 → 合成 pointercancel が row へ dispatch されバブルして戻ってくる
      row.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
    });
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 70,
          clientY: 50
        })
      ); // dx=-80、閾値以上 → コミットされるはず（自ジェスチャがリセットされていれば index は 0 のまま）
    });
    expect(result.current.index).toBe(1);
  });

  it('無関係な pointerId の pointerup/pointercancel は進行中の自ジェスチャを巻き込まない', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 150); // pointerId=1 で開始
    });
    act(() => {
      ptrMove(el, 90); // dx=-60 → 横優勢で確定（まだコミット前）
    });
    act(() => {
      // 無関係な pointerId=99 の pointerup/pointercancel が割り込む
      el.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          pointerId: 99,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
      el.dispatchEvent(
        new PointerEvent('pointercancel', {
          bubbles: true,
          pointerId: 99,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
    });
    act(() => {
      ptrUp(el, 90); // pointerId=1 の本来の release → 巻き込まれていなければここでコミット
    });
    expect(result.current.index).toBe(1);
  });
});

describe('useCardVariantCarousel - suppressClick フラグは次の pointerdown でクリアされる', () => {
  it('スワイプ後にクリックが合成されないまま次の意図的なタップをすると consumeSuppressedClick は false になる', () => {
    // タッチ端末では横スワイプ後に click が合成されないことがある。その場合でも
    // 次の新しいジェスチャ（意図的なタップ）の pointerdown で抑止フラグの取り残しがクリアされる。
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      ptrMove(el, 90);
    });
    act(() => {
      ptrUp(el, 90);
    }); // コミット（index=1）、consumeSuppressedClick は未消費のまま true が残っている
    act(() => {
      ptrDown(el, 100); // 新しい意図的なタップの開始
    });
    act(() => {
      ptrUp(el, 100); // 移動なし → 単なるタップ
    });
    let val: boolean;
    act(() => {
      val = result.current.consumeSuppressedClick();
    });
    expect(val!).toBe(false);
  });
});

describe('useCardVariantCarousel - 暗黙のポインタキャプチャ（実ブラウザの touch）に惑わされない【回帰】', () => {
  it('単体作品（行なし）でも、pointerdown 直後の暗黙キャプチャ由来 gotpointercapture でスワイプが潰れない', () => {
    // 実ブラウザは touch の pointerdown ごとに対象要素へ暗黙のポインタキャプチャを行い、
    // 移動前・行の有無に関係なく bubble する gotpointercapture を発火する。
    // これを「子孫がスクラブ確立した」信号と誤認すると、単体作品（TrackRow が無い）でも
    // スワイプが機能しなくなる回帰が起きる。
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      // 暗黙キャプチャを模す（同一 pointerId・移動前）
      el.dispatchEvent(new PointerEvent('gotpointercapture', { bubbles: true, pointerId: 1 }));
    });
    act(() => {
      ptrMove(el, 90);
    });
    act(() => {
      ptrUp(el, 90);
    });
    expect(result.current.index).toBe(1);
  });

  it('行の上からの素早い横スワイプ（長押しなし）でも、暗黙キャプチャ由来 gotpointercapture でスワイプが潰れない', () => {
    const el = makeThumb(0, 200);
    const { row } = makeRowChild();
    el.appendChild(row);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 150,
          clientY: 50
        })
      );
    });
    act(() => {
      // 長押し確立（250ms）を待たずに来る暗黙キャプチャ
      row.dispatchEvent(new PointerEvent('gotpointercapture', { bubbles: true, pointerId: 1 }));
    });
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
    });
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
    });
    expect(result.current.index).toBe(1);
  });
});

describe('useCardVariantCarousel - 子孫が長押しスクラブを確立中はカルーセルを譲る（ta:rowscrubstart）', () => {
  it('ta:rowscrubstart（同一pointerId）受信後は、横移動→pointerup しても index が変わらない', () => {
    const el = makeThumb(0, 200);
    const { row } = makeRowChild();
    el.appendChild(row);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 150,
          clientY: 50
        })
      );
    });
    act(() => {
      // useRowScrub が長押し確立時に発火する明示イベントを模す
      row.dispatchEvent(
        new CustomEvent('ta:rowscrubstart', { bubbles: true, detail: { pointerId: 1 } })
      );
    });
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
    });
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerup', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
    });
    expect(result.current.index).toBe(0);
  });

  it('ta:rowscrubstart 受信後の横移動では、開始要素へ合成 pointercancel（ハンドオフ）を dispatch しない', () => {
    const el = makeThumb(0, 200);
    const { row, cancelSpy } = makeRowChild();
    el.appendChild(row);
    const elRef = { current: el };
    renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 150,
          clientY: 50
        })
      );
    });
    act(() => {
      row.dispatchEvent(
        new CustomEvent('ta:rowscrubstart', { bubbles: true, detail: { pointerId: 1 } })
      );
    });
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
    });
    expect(cancelSpy).not.toHaveBeenCalled();
  });

  it('無関係な pointerId の ta:rowscrubstart は自ジェスチャに影響せず、横スワイプは従来どおり切替わる', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 150); // pointerId=1 で開始
    });
    act(() => {
      el.dispatchEvent(
        new CustomEvent('ta:rowscrubstart', { bubbles: true, detail: { pointerId: 99 } })
      );
    });
    act(() => {
      ptrMove(el, 90);
    });
    act(() => {
      ptrUp(el, 90);
    });
    expect(result.current.index).toBe(1);
  });
});

describe('useCardVariantCarousel - 指追従ドラッグ（dragDx / isDragging）', () => {
  it('横確定後の pointermove で dragDx が移動量に追従する（中間 index・非圧縮）', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => result.current.goNext()); // index=1（両端でないのでラバーバンド非適用）
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      ptrMove(el, 100); // dx=-50 → 横確定＋追従
    });
    expect(result.current.dragDx).toBe(-50);
    act(() => {
      ptrMove(el, 120); // dx=-30 へ戻す
    });
    expect(result.current.dragDx).toBe(-30);
  });

  it('横確定で isDragging が true になり、pointerup で false に戻る', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    expect(result.current.isDragging).toBe(false);
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      ptrMove(el, 100);
    });
    expect(result.current.isDragging).toBe(true);
    act(() => {
      ptrUp(el, 100);
    });
    expect(result.current.isDragging).toBe(false);
  });

  it('コミット（距離閾値以上）の pointerup で index が進み dragDx は 0 に戻る', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      ptrMove(el, 90); // dx=-60 >= 閾値50
    });
    act(() => {
      ptrUp(el, 90);
    });
    expect(result.current.index).toBe(1);
    expect(result.current.dragDx).toBe(0);
  });

  it('キャンセル（閾値未満・低速）の pointerup で index 不変・dragDx=0・isDragging=false', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000);
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      ptrMove(el, 120); // dx=-30（横確定・閾値50未満）
    });
    expect(result.current.dragDx).toBe(-30);
    nowSpy.mockReturnValue(1600); // 600ms 経過 → velocity 0.05px/ms
    act(() => {
      ptrUp(el, 120);
    });
    nowSpy.mockRestore();
    expect(result.current.index).toBe(0);
    expect(result.current.dragDx).toBe(0);
    expect(result.current.isDragging).toBe(false);
  });

  it('先頭(index=0)での右ドラッグは dragDx がラバーバンド圧縮（0.3倍）される', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 50);
    });
    act(() => {
      ptrMove(el, 110); // dx=+60 → 先頭で戻り方向
    });
    expect(result.current.dragDx).toBeCloseTo(18, 5);
  });

  it('末尾(index=count-1)での左ドラッグも dragDx がラバーバンド圧縮される', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => result.current.goNext());
    act(() => result.current.goNext()); // index=2（末尾）
    act(() => {
      ptrDown(el, 150);
    });
    act(() => {
      ptrMove(el, 90); // dx=-60 → 末尾で進み方向
    });
    expect(result.current.dragDx).toBeCloseTo(-18, 5);
  });

  it('縦確定時は dragDx が 0 のまま・isDragging も false のまま', () => {
    const el = makeThumb(0, 200);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      ptrDown(el, 100, 20);
    });
    act(() => {
      ptrMove(el, 95, 80); // dx=-5, dy=60 → 縦優勢
    });
    expect(result.current.dragDx).toBe(0);
    expect(result.current.isDragging).toBe(false);
  });

  it('合成 pointercancel（ハンドオフ）が自分にバブルしても dragDx 追従が継続する', () => {
    const el = makeThumb(0, 200);
    const { row } = makeRowChild();
    el.appendChild(row);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 150,
          clientY: 50
        })
      );
    });
    act(() => {
      // 横確定 → 行へ合成 pointercancel が dispatch されバブルして戻ってくる
      row.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 90,
          clientY: 50
        })
      );
    });
    expect(result.current.dragDx).toBe(-60);
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 70,
          clientY: 50
        })
      );
    });
    expect(result.current.dragDx).toBe(-80);
  });

  it('ta:rowscrubstart（同一pointerId）受信で dragDx=0・isDragging=false に戻る', () => {
    const el = makeThumb(0, 200);
    const { row } = makeRowChild();
    el.appendChild(row);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 150,
          clientY: 50
        })
      );
    });
    act(() => {
      row.dispatchEvent(
        new PointerEvent('pointermove', {
          bubbles: true,
          pointerId: 1,
          pointerType: 'touch',
          clientX: 100,
          clientY: 50
        })
      );
    });
    expect(result.current.dragDx).toBe(-50);
    act(() => {
      row.dispatchEvent(
        new CustomEvent('ta:rowscrubstart', { bubbles: true, detail: { pointerId: 1 } })
      );
    });
    expect(result.current.dragDx).toBe(0);
    expect(result.current.isDragging).toBe(false);
  });
});

describe('useCardVariantCarousel - フリック速度でのコミット', () => {
  it('距離閾値未満でも高速フリック（velocity >= 0.5px/ms）なら切替わる', () => {
    const el = makeThumb(0, 400); // コミット閾値 = max(40, 400*0.25) = 100
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000);
    act(() => {
      ptrDown(el, 200);
    });
    act(() => {
      ptrMove(el, 140); // dx=-60（閾値100未満）
    });
    nowSpy.mockReturnValue(1040); // 40ms → velocity 1.5px/ms
    act(() => {
      ptrUp(el, 140);
    });
    nowSpy.mockRestore();
    expect(result.current.index).toBe(1);
  });

  it('同じ移動量でも低速（velocity < 0.5px/ms）なら切替わらない', () => {
    const el = makeThumb(0, 400);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000);
    act(() => {
      ptrDown(el, 200);
    });
    act(() => {
      ptrMove(el, 140); // dx=-60（閾値100未満）
    });
    nowSpy.mockReturnValue(1600); // 600ms → velocity 0.1px/ms
    act(() => {
      ptrUp(el, 140);
    });
    nowSpy.mockRestore();
    expect(result.current.index).toBe(0);
  });

  it('端方向への高速フリックでも index はクランプされたまま', () => {
    const el = makeThumb(0, 400);
    const elRef = { current: el };
    const { result } = renderHook(() => useCardVariantCarousel(elRef, 3));
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000);
    act(() => {
      ptrDown(el, 50);
    });
    act(() => {
      ptrMove(el, 110); // dx=+60 → 先頭で戻り方向
    });
    nowSpy.mockReturnValue(1020); // 20ms → velocity 3px/ms
    act(() => {
      ptrUp(el, 110);
    });
    nowSpy.mockRestore();
    expect(result.current.index).toBe(0);
  });
});
