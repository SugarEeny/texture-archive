import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { ViewerVerticalScroll } from './ViewerVerticalScroll';

vi.mock('../../hooks/viewer/useContainerSize', () => ({
  useContainerSize: () => ({ w: 400, h: 600 })
}));

// エラーカード（ViewerPageError）が使う API だけ差し替える。getContentPageUrl 等は本物のまま
// （importOriginal 部分モック。丸ごと差し替えると他のテストが使う実装が消える）
vi.mock('../../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      describePageLoadFailure: vi.fn().mockResolvedValue('画像が壊れています'),
      preflightDownload: vi.fn()
    }
  };
});

const naturalSizes = new Map([
  [1, { width: 800, height: 1200 }],
  [2, { width: 600, height: 900 }],
  [3, { width: 400, height: 800 }]
]);

function makeProps(overrides?: Partial<React.ComponentProps<typeof ViewerVerticalScroll>>) {
  const snapRef = createRef<((page: number, behavior?: ScrollBehavior) => void) | null>();
  return {
    contentId: 1,
    totalPages: 3,
    currentPage: 1,
    naturalSizes,
    zoomMode: 'fit' as const,
    modeScale: 1,
    imageGap: 0,
    onPageChange: vi.fn(),
    snapToPageRef: snapRef,
    imgRef: vi.fn(),
    ...overrides
  };
}

describe('ViewerVerticalScroll', () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
  });

  it('クラッシュなしでレンダリングされる', () => {
    expect(() => render(<ViewerVerticalScroll {...makeProps()} />)).not.toThrow();
  });

  it('totalPages 分のページスロットがレンダリングされる', () => {
    render(<ViewerVerticalScroll {...makeProps()} />);
    const imgs = document.querySelectorAll('img[alt^="ページ"]');
    // visibleRange内の画像のみ（window仮想化）
    expect(imgs.length).toBeGreaterThan(0);
    expect(imgs.length).toBeLessThanOrEqual(3);
  });

  it('snapToPageRef にスナップ関数が設定される', () => {
    const props = makeProps();
    render(<ViewerVerticalScroll {...props} />);
    expect(typeof props.snapToPageRef.current).toBe('function');
  });

  it('ページ画像に alt="ページ N" が設定される', () => {
    render(<ViewerVerticalScroll {...makeProps()} />);
    expect(screen.getAllByAltText(/ページ \d+/).length).toBeGreaterThan(0);
  });

  it('スクロールコンテナに safe-area 上部 padding（--viewer-safe-top）が付く', () => {
    const { container } = render(<ViewerVerticalScroll {...makeProps()} />);
    const scrollContainer = container.querySelector('.overflow-y-auto');
    expect(scrollContainer).toHaveClass('pt-[var(--viewer-safe-top)]');
  });
});

describe('naturalSizes 確定後の再スナップ（黒画面回帰）', () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
  });

  it('naturalSizes が空→確定に変わると現在ページへ再スナップする', () => {
    // 2ページ目以降に復帰した状態で横長画像コンテンツを開くシナリオ
    // naturalSizes 空でマウント → その後 naturalSizes 確定 → 再スナップされるべき
    const props = makeProps({
      currentPage: 3,
      zoomMode: 'fit',
      naturalSizes: new Map() // 初期は空（API ロード前）
    });
    const { rerender } = render(<ViewerVerticalScroll {...props} />);
    // マウント時スナップを除外
    vi.mocked(Element.prototype.scrollTo).mockClear();

    // naturalSizes 確定（横長画像を含む: offsets が大幅に縮む）
    const loadedSizes = new Map([
      [1, { width: 1600, height: 400 }],
      [2, { width: 1600, height: 400 }],
      [3, { width: 1600, height: 400 }]
    ]);
    rerender(<ViewerVerticalScroll {...props} naturalSizes={loadedSizes} />);
    expect(Element.prototype.scrollTo).toHaveBeenCalled();
  });
});

describe('拡大モード変更時の再スナップ', () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
  });

  it('zoomMode を変更すると現在ページへ再スナップする', () => {
    const props = makeProps({ currentPage: 2, zoomMode: 'fit' });
    const { rerender } = render(<ViewerVerticalScroll {...props} />);
    // マウント時スナップを除外
    vi.mocked(Element.prototype.scrollTo).mockClear();

    rerender(<ViewerVerticalScroll {...props} zoomMode='fit-width' />);
    expect(Element.prototype.scrollTo).toHaveBeenCalled();
  });

  it('currentPage だけの変化では再スナップしない', () => {
    const props = makeProps({ currentPage: 1, zoomMode: 'fit' });
    const { rerender } = render(<ViewerVerticalScroll {...props} />);
    // マウント時スナップを除外
    vi.mocked(Element.prototype.scrollTo).mockClear();

    rerender(<ViewerVerticalScroll {...props} currentPage={3} />);
    expect(Element.prototype.scrollTo).not.toHaveBeenCalled();
  });
});

describe('原寸大(dot)モードの横スクロール', () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
  });

  it('dot モードのスクロールコンテナは overflow-x-auto を持つ', () => {
    const { container } = render(<ViewerVerticalScroll {...makeProps({ zoomMode: 'dot' })} />);
    // outerRef(overflow-hidden) の子が scrollRef
    const scrollContainer = container.firstElementChild?.firstElementChild;
    expect(scrollContainer?.classList.contains('overflow-x-auto')).toBe(true);
  });

  it('fit モードのスクロールコンテナは overflow-x-hidden を持つ', () => {
    const { container } = render(<ViewerVerticalScroll {...makeProps({ zoomMode: 'fit' })} />);
    const scrollContainer = container.firstElementChild?.firstElementChild;
    expect(scrollContainer?.classList.contains('overflow-x-hidden')).toBe(true);
  });

  it('dot で画面より幅広の画像スロットは justify-start でクリップなし', () => {
    // page1: 800×1200 → 幅800 > containerW(400) → 広い
    render(<ViewerVerticalScroll {...makeProps({ zoomMode: 'dot', currentPage: 1 })} />);
    const img = screen.getByAltText('ページ 1');
    const slot = img.parentElement!;
    expect(slot.classList.contains('justify-start')).toBe(true);
    expect(slot.classList.contains('overflow-hidden')).toBe(false);
    expect(slot.classList.contains('justify-center')).toBe(false);
  });

  it('dot で画面幅に収まる画像スロットは justify-center', () => {
    // page3: 400×800 → 幅400 = containerW(400) → 収まる
    // currentPage=1 の visibleRange は [0,3] なので page3 も描画される
    render(<ViewerVerticalScroll {...makeProps({ zoomMode: 'dot', currentPage: 1 })} />);
    const img = screen.getByAltText('ページ 3');
    const slot = img.parentElement!;
    expect(slot.classList.contains('justify-center')).toBe(true);
  });
});

describe('画像の読み込み失敗', () => {
  beforeEach(() => {
    Element.prototype.scrollTo = vi.fn();
  });

  it('img が onError になると ViewerPageError（見出し）を表示する', async () => {
    render(<ViewerVerticalScroll {...makeProps()} />);
    fireEvent.error(screen.getByAltText('ページ 1'));
    await waitFor(() => expect(screen.getByText('この画像は表示できません')).toBeInTheDocument());
  });
});
