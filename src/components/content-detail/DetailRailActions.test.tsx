import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';

const mockUseProcessingStatus = vi.fn<() => ProcessingInfo | null>(() => null);
vi.mock('../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: () => mockUseProcessingStatus()
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));

import { DetailRailActions } from './DetailRailActions';
import {
  OverlayPlaybackMockProvider,
  createMockOverlayPlaybackValue
} from '../../test-utils/mockOverlayPlayback';
import { createMockContentDetail } from '../../test-utils/mockContentDetail';
import type { MainItemRef } from '../../utils/overlayLayers';

function renderActions(opts: { type?: string; main?: MainItemRef; provider?: boolean } = {}) {
  const addLayer = vi.fn();
  const content = createMockContentDetail({
    id: 1,
    contentTypeId: opts.type ?? 'audio',
    title: '曲'
  });
  const value = createMockOverlayPlaybackValue({
    mainItem: opts.main === undefined ? { contentId: 9, fileIndex: 0 } : opts.main,
    addLayer
  });
  const wrap = (children: ReactNode) =>
    opts.provider === false ? (
      children
    ) : (
      <OverlayPlaybackMockProvider value={value}>{children}</OverlayPlaybackMockProvider>
    );
  render(wrap(<DetailRailActions content={content} targetId={content.id} />));
  return { addLayer };
}

describe('DetailRailActions の「重ねて再生」', () => {
  beforeEach(() => {
    mockUseProcessingStatus.mockReturnValue(null);
  });

  it('追加できる時は押せて、押すと addLayer が呼ばれ、説明を title に持つ', async () => {
    const { addLayer } = renderActions();
    const btn = screen.getByRole('button', { name: '重ねて再生' });
    expect(btn).toBeEnabled();
    expect(btn.getAttribute('title')).toBe('今の再生は止めず、この作品を重ねて鳴らします');
    await userEvent.click(btn);
    expect(addLayer).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'audio', contentId: 1, fileIndex: 0, title: '曲' })
    );
  });

  it('メインが無い時は disabled で title に理由が出る', () => {
    renderActions({ main: null });
    const btn = screen.getByRole('button', { name: '重ねて再生' });
    expect(btn).toBeDisabled();
    expect(btn.getAttribute('title')).toBe('再生中のものがある時だけ重ねられます');
  });

  it('音声 / 動画以外の作品と Provider 無しでは出さない', () => {
    renderActions({ type: 'manga' });
    expect(screen.queryByRole('button', { name: '重ねて再生' })).toBeNull();
  });

  it('Provider 無しでは出さない', () => {
    renderActions({ provider: false });
    expect(screen.queryByRole('button', { name: '重ねて再生' })).toBeNull();
  });
});
