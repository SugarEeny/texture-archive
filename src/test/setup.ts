import '@testing-library/jest-dom';
import { cleanup } from '@testing-library/react';
import {
  resetModalHistoryStackForTest,
  waitForModalHistoryIdleForTest
} from '@/utils/modalHistoryStack';

// 戻るでモーダルを閉じる履歴スタックはモジュールに状態を持つ。UnifiedModal（closeOnBrowserBack）を
// 経由してマスタの多数のテストが間接的に使うので、消費側へ個別に足さず全テストの前に一括で戻す
beforeEach(() => {
  resetModalHistoryStackForTest();
});

// 開いたまま終わったモーダルは、アンマウント → microtask で history.go(-1) を撃つ。jsdom の go は非同期で、
// 着地の popstate が次のテストへ漏れると、そこで開いたモーダルを閉じてしまう。ここで着地を待ってから次へ進む。
// RTL の自動 cleanup と登録順が前後しても確実にアンマウントが先になるよう、明示的に cleanup() を呼ぶ（冪等）
afterEach(async () => {
  if (typeof document === 'undefined') return;
  cleanup();
  await waitForModalHistoryIdleForTest();
});

// Radix UI DialogTitle 警告を抑制
// UnifiedModal は各ダイアログが <h2> で視覚的タイトルを提供するが DialogPrimitive.Title を使わないため
// この console.error は全テストで不要なノイズとなるため抑制する
const originalConsoleError = console.error.bind(console);
console.error = (...args: Parameters<typeof console.error>) => {
  if (typeof args[0] === 'string' && args[0].includes('requires a `DialogTitle`')) return;
  originalConsoleError(...args);
};

// jsdom では matchMedia が未実装のためデフォルト false のモックを設定
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  });
}

// jsdom では scrollIntoView が未実装のためモック（Node環境では Element が存在しないためスキップ）
if (typeof Element !== 'undefined') {
  Element.prototype.scrollIntoView = vi.fn();
}

// Radix UI が使用する PointerEvent.hasPointerCapture / releasePointerCapture は jsdom 未実装のためモック
if (typeof Element !== 'undefined') {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = vi.fn(() => false);
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = vi.fn();
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = vi.fn();
  }
}

// jsdom では document.elementFromPoint が未実装のためモック。useSweepSelection（属性タブのドラッグ選択）
// の当たり判定が userEvent.click の pointerdown でも呼ばれ、無いと uncaught TypeError でテストが
// exit 1 になる（表示は passed のまま）。テストが instance 側に差し込む偽ヒットテスト
// （Object.defineProperty(document, 'elementFromPoint', …) → afterEach で delete）を邪魔しないよう
// prototype に置く
if (typeof Document !== 'undefined' && !Document.prototype.elementFromPoint) {
  Document.prototype.elementFromPoint = () => null;
}

// jsdom の localStorage はメソッドが不完全なためシンプルな実装をグローバルに注入する
// （useVideoThumbnailOffset 等が localStorage を使用するテストで必要）
// 個別テストで vi.stubGlobal('localStorage', ...) すれば上書きできる
if (typeof localStorage === 'undefined' || typeof localStorage.getItem !== 'function') {
  let _lsStore: Record<string, string> = {};
  const lsMock = {
    getItem: (k: string) => _lsStore[k] ?? null,
    setItem: (k: string, v: string) => {
      _lsStore[k] = v;
    },
    removeItem: (k: string) => {
      delete _lsStore[k];
    },
    clear: () => {
      _lsStore = {};
    },
    key: (i: number) => Object.keys(_lsStore)[i] ?? null,
    get length() {
      return Object.keys(_lsStore).length;
    }
  };
  Object.defineProperty(globalThis, 'localStorage', { value: lsMock, writable: true });
}

// VirtuosoGrid など仮想スクロールライブラリが使用する ResizeObserver は jsdom 未実装のためモック
globalThis.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom では未実装のブラウザ API をモック
Object.defineProperty(URL, 'createObjectURL', {
  writable: true,
  value: vi.fn(() => 'blob:mock-url')
});

Object.defineProperty(URL, 'revokeObjectURL', {
  writable: true,
  value: vi.fn()
});

// canvas の getContext / toBlob は jsdom 未実装のためモック（Node環境では HTMLCanvasElement が存在しないためスキップ）
if (typeof HTMLCanvasElement !== 'undefined') {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    writable: true,
    value: vi.fn(() => ({ drawImage: vi.fn() }))
  });

  Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
    writable: true,
    value: vi.fn((callback: (blob: Blob | null) => void) => {
      callback(new Blob(['frame'], { type: 'image/jpeg' }));
    })
  });
}
