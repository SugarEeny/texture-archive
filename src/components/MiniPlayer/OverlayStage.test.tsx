import { describe, it, expect, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import { OverlayStage } from './OverlayStage';
import {
  OverlayPlaybackMockProvider,
  createMockOverlayLayer,
  createMockOverlayPlaybackValue,
  type OverlayPlaybackMockValue
} from '../../test-utils/mockOverlayPlayback';

function setup(over: Partial<OverlayPlaybackMockValue> = {}) {
  const layer = createMockOverlayLayer({ id: 'v:2:0', kind: 'video', title: '夜の図書館' });
  const value = createMockOverlayPlaybackValue({ layers: [layer], stageLayerId: 'v:2:0', ...over });
  const r = render(
    <OverlayPlaybackMockProvider value={value}>
      <OverlayStage />
    </OverlayPlaybackMockProvider>
  );
  return { value, ...r };
}

describe('OverlayStage', () => {
  it('マウントで mountStage に容器を渡し、アンマウントで returnStage', () => {
    const { value, unmount } = setup();
    expect(value.mountStage).toHaveBeenCalledTimes(1);
    const container = (value.mountStage as Mock).mock.calls[0][0] as HTMLElement;
    expect(screen.getByTestId('overlay-stage')).toContainElement(container);
    expect(value.returnStage).not.toHaveBeenCalled();
    unmount();
    expect(value.returnStage).toHaveBeenCalledTimes(1);
  });

  it('cleanup 時点では容器がまだ DOM にある（親が消える前に戻す）', () => {
    const { value, unmount } = setup();
    let attached: boolean | null = null;
    const container = (value.mountStage as Mock).mock.calls[0][0] as HTMLElement;
    (value.returnStage as Mock).mockImplementation(() => {
      attached = container.isConnected;
    });
    unmount();
    expect(attached).toBe(true);
  });

  it('題名・時刻・小札を出し、16:9 の箱になる', () => {
    setup();
    expect(screen.getByText('夜の図書館')).toBeInTheDocument();
    expect(screen.getByText('映像は 1 つだけ')).toBeInTheDocument();
    expect(screen.getByText('0:00 / 1:00')).toBeInTheDocument();
    expect(screen.getByTestId('overlay-stage')).toHaveClass('aspect-video', 'rounded-xl');
  });

  it('stageLayerId が null なら何も描かず mountStage も呼ばない', () => {
    const { value, container } = setup({ stageLayerId: null });
    expect(container).toBeEmptyDOMElement();
    expect(value.mountStage).not.toHaveBeenCalled();
  });
});
