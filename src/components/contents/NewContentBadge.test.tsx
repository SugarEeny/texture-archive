import { render, screen, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockLocation = { pathname: '/contents', search: '' };
vi.mock('react-router-dom', () => ({
  useLocation: () => mockLocation
}));

const getNewBadgeSetting = vi.fn();
vi.mock('../../services/api', () => ({
  api: {
    getNewBadgeSetting: () => getNewBadgeSetting(),
    putNewBadgeSetting: vi.fn()
  }
}));

import { NewContentBadge } from './NewContentBadge';
import {
  ensureNewBadgeSettingLoaded,
  resetNewBadgeSettingForTest
} from '../../utils/newBadgeSettingStore';

const SETTING = { enabled: true, days: 7, basis: 'created', hideOpened: true };
const now = new Date().toISOString();
const fresh = { createdAt: now, releaseDate: null, hasOwnProgress: false };
const old = { createdAt: '2000-01-01T00:00:00.000Z', releaseDate: null, hasOwnProgress: false };

async function loadSetting() {
  getNewBadgeSetting.mockResolvedValue(SETTING);
  await act(async () => {
    await ensureNewBadgeSettingLoaded();
  });
}

describe('NewContentBadge', () => {
  beforeEach(() => {
    resetNewBadgeSettingForTest();
    getNewBadgeSetting.mockReset();
    mockLocation.pathname = '/contents';
  });

  it('新着の作品には「新着」を出す', async () => {
    await loadSetting();
    render(<NewContentBadge item={fresh} tone='surface' />);
    expect(screen.getByText('新着')).toBeInTheDocument();
  });

  it('新着でない作品には出さない', async () => {
    await loadSetting();
    render(<NewContentBadge item={old} tone='surface' />);
    expect(screen.queryByText('新着')).not.toBeInTheDocument();
  });

  it('設定が未取得なら出さない（取得も始めない）', () => {
    render(<NewContentBadge item={fresh} tone='surface' />);
    expect(screen.queryByText('新着')).not.toBeInTheDocument();
    expect(getNewBadgeSetting).not.toHaveBeenCalled();
  });

  it('ゴミ箱では出さない', async () => {
    await loadSetting();
    mockLocation.pathname = '/trash';
    render(<NewContentBadge item={fresh} tone='surface' />);
    expect(screen.queryByText('新着')).not.toBeInTheDocument();
  });

  it('tone=on-art は固定色のクラスと pointer-events-none を持つ', async () => {
    await loadSetting();
    render(<NewContentBadge item={fresh} tone='on-art' />);
    const chip = screen.getByText('新着');
    expect(chip).toHaveClass('bg-on-art-inverse-bg', 'text-on-art-inverse-fg', 'ring-1');
    expect(chip).toHaveClass('ring-on-art-inverse-ring', 'pointer-events-none');
  });

  it('tone=surface はテーマの前景 / 背景色で、pointer-events-none を持たない', async () => {
    await loadSetting();
    render(<NewContentBadge item={fresh} tone='surface' className='shrink-0' />);
    const chip = screen.getByText('新着');
    expect(chip).toHaveClass('bg-foreground', 'text-background', 'shrink-0');
    expect(chip).not.toHaveClass('pointer-events-none');
  });
});
