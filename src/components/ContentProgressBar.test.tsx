import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContentProgressBar } from './ContentProgressBar';

class ResizeObserverMock {
  observe = vi.fn();
  disconnect = vi.fn();
}

beforeAll(() => {
  vi.stubGlobal('ResizeObserver', ResizeObserverMock);
});

const mockWidths = (barW: number, tipW: number) => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get() {
      const tid = (this as HTMLElement).getAttribute?.('data-testid');
      if (tid === 'progress-bar-container') return barW;
      if (tid === 'progress-tooltip') return tipW;
      return 0;
    }
  });
};

const restoreWidths = () => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get: () => 0
  });
};

describe('ContentProgressBar', () => {
  it('progressPercent=null のときバーを表示しない', () => {
    const { container } = render(<ContentProgressBar progressPercent={null} isCompleted={false} />);
    expect(container.firstChild).toBeNull();
  });

  it('progressPercent=0 のときバーを表示するが幅 0', () => {
    render(<ContentProgressBar progressPercent={0} isCompleted={false} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toBeInTheDocument();
    expect(bar).toHaveStyle({ width: '0%' });
  });

  it('progressPercent=50 のとき幅 50%', () => {
    render(<ContentProgressBar progressPercent={50} isCompleted={false} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveStyle({ width: '50%' });
  });

  it('progressPercent=100 のとき幅 100%', () => {
    render(<ContentProgressBar progressPercent={100} isCompleted={false} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveStyle({ width: '100%' });
  });

  it('isCompleted=true のとき完了クラスが付く', () => {
    render(<ContentProgressBar progressPercent={100} isCompleted={true} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveClass('bg-on-art-fg');
  });

  it('isCompleted=false のとき完了クラスが付かない', () => {
    render(<ContentProgressBar progressPercent={100} isCompleted={false} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).not.toHaveClass('bg-on-art-fg');
  });

  it('label と positionPercent を渡すと吹き出し要素が表示される', () => {
    render(
      <ContentProgressBar
        progressPercent={50}
        isCompleted={false}
        positionPercent={30}
        label='5 / 120'
      />
    );
    expect(screen.getByText('5 / 120')).toBeInTheDocument();
  });

  it('label を渡さないと吹き出し要素が表示されない', () => {
    render(<ContentProgressBar progressPercent={50} isCompleted={false} positionPercent={30} />);
    expect(screen.queryByTestId('progress-tooltip')).not.toBeInTheDocument();
  });

  it('label と positionPercent を渡すと円形マーカーが存在する', () => {
    render(
      <ContentProgressBar
        progressPercent={50}
        isCompleted={false}
        positionPercent={30}
        label='5 / 120'
      />
    );
    expect(screen.getByTestId('progress-position-marker')).toBeInTheDocument();
  });

  it('label=null のとき円形マーカーが存在しない', () => {
    render(<ContentProgressBar progressPercent={50} isCompleted={false} positionPercent={30} />);
    expect(screen.queryByTestId('progress-position-marker')).not.toBeInTheDocument();
  });
});

describe('ContentProgressBar シーク機能', () => {
  const seekSetup = () => {
    const onSeek = vi.fn();
    const formatSeekLabel = vi.fn((pct: number) => `${Math.round(pct)} / 100`);
    render(
      <ContentProgressBar
        progressPercent={50}
        isCompleted={false}
        positionPercent={30}
        label='30 / 100'
        onSeek={onSeek}
        formatSeekLabel={formatSeekLabel}
      />
    );
    return { onSeek, formatSeekLabel };
  };

  it('onSeek 未指定なら拡張ゾーンが存在しない', () => {
    render(<ContentProgressBar progressPercent={50} isCompleted={false} />);
    expect(screen.queryByTestId('seek-zone')).not.toBeInTheDocument();
  });

  it('onSeek 指定時に拡張ゾーンが存在する', () => {
    seekSetup();
    expect(screen.getByTestId('seek-zone')).toBeInTheDocument();
  });

  it('拡張ゾーン mouseMove で吹き出しラベルが更新される', () => {
    const { formatSeekLabel } = seekSetup();
    const zone = screen.getByTestId('seek-zone');
    Object.defineProperty(zone, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 100 })
    });
    fireEvent.mouseMove(zone, { clientX: 40 });
    expect(formatSeekLabel).toHaveBeenCalledWith(40);
  });

  it('拡張ゾーン mouseLeave でホバー状態が解除される', () => {
    const { formatSeekLabel } = seekSetup();
    const zone = screen.getByTestId('seek-zone');
    Object.defineProperty(zone, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 100 })
    });
    fireEvent.mouseMove(zone, { clientX: 40 });
    fireEvent.mouseLeave(zone);
    expect(formatSeekLabel).toHaveBeenCalledTimes(1);
  });

  it('拡張ゾーン click で onSeek が呼ばれる', () => {
    const { onSeek } = seekSetup();
    const zone = screen.getByTestId('seek-zone');
    Object.defineProperty(zone, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 100 })
    });
    fireEvent.mouseMove(zone, { clientX: 60 });
    fireEvent.click(zone, { clientX: 60 });
    expect(onSeek).toHaveBeenCalledWith(60);
  });

  it('onSelectIntent が true を返すとき拡張ゾーン click で onSeek が呼ばれない', () => {
    const onSeek = vi.fn();
    const onSelectIntent = vi.fn().mockReturnValue(true);
    render(
      <ContentProgressBar
        progressPercent={50}
        isCompleted={false}
        onSeek={onSeek}
        onSelectIntent={onSelectIntent}
      />
    );
    const zone = screen.getByTestId('seek-zone');
    Object.defineProperty(zone, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 100 })
    });
    fireEvent.mouseMove(zone, { clientX: 50 });
    fireEvent.click(zone, { clientX: 50 });
    expect(onSelectIntent).toHaveBeenCalled();
    expect(onSeek).not.toHaveBeenCalled();
  });

  it('保存位置の白丸マーカーは hover 中も positionPercent に固定', () => {
    seekSetup();
    const zone = screen.getByTestId('seek-zone');
    Object.defineProperty(zone, 'getBoundingClientRect', {
      value: () => ({ left: 0, width: 100 })
    });
    fireEvent.mouseMove(zone, { clientX: 70 });
    const marker = screen.getByTestId('progress-position-marker');
    expect(marker).toHaveStyle({ left: '30%' });
  });
});

// ============================================================
// 複数ファイル動画 (files による区切り線 — 常時表示)
// ============================================================

const multiFiles = [
  { fileIndex: 0, fileName: 'ep1.mp4', length: 60000 },
  { fileIndex: 1, fileName: 'ep2.mp4', length: 90000 }
];
// total=150000ms: file0=0–40%, file1=40–100%

describe('ContentProgressBar 複数ファイル動画', () => {
  it('ファイル境界の区切り線が描画される（1本）', () => {
    render(<ContentProgressBar progressPercent={30} isCompleted={false} files={multiFiles} />);
    const dividers = document.querySelectorAll('[data-testid="file-divider"]');
    expect(dividers.length).toBe(1);
  });

  it('区切り線は境界% の left 位置に配置される', () => {
    render(<ContentProgressBar progressPercent={30} isCompleted={false} files={multiFiles} />);
    const divider = document.querySelector('[data-testid="file-divider"]') as HTMLElement;
    expect(divider.style.left).toBe('40%');
  });

  it('files が空/単一なら区切り線なし', () => {
    render(<ContentProgressBar progressPercent={50} isCompleted={false} files={[]} />);
    expect(document.querySelectorAll('[data-testid="file-divider"]').length).toBe(0);
  });
});

// barW=200, tipW=40, EDGE_MARGIN=4 → clamp range [24, 176]
describe('吹き出し位置 clamp', () => {
  beforeEach(() => mockWidths(200, 40));
  afterEach(restoreWidths);

  it('中間位置 (30%) では translateX(-50%) で円マーカーと中心一致 (left 60px)', () => {
    render(
      <ContentProgressBar
        progressPercent={50}
        isCompleted={false}
        positionPercent={30}
        label='5 / 120'
      />
    );
    expect(screen.getByTestId('progress-tooltip')).toHaveStyle({
      left: '60px',
      transform: 'translateX(-50%)'
    });
  });

  it('0% 位置では左端 clamp (left 24px)', () => {
    render(
      <ContentProgressBar
        progressPercent={0}
        isCompleted={false}
        positionPercent={0}
        label='1 / 120'
      />
    );
    expect(screen.getByTestId('progress-tooltip')).toHaveStyle({
      left: '24px',
      transform: 'translateX(-50%)'
    });
  });

  it('100% 位置では右端 clamp (left 176px)', () => {
    render(
      <ContentProgressBar
        progressPercent={100}
        isCompleted={false}
        positionPercent={100}
        label='120 / 120'
      />
    );
    expect(screen.getByTestId('progress-tooltip')).toHaveStyle({
      left: '176px',
      transform: 'translateX(-50%)'
    });
  });
});
