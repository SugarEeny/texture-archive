import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { act } from 'react';
import { ViewerPsdLoading } from './ViewerPsdLoading';

describe('ViewerPsdLoading', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('150ms 経つまでは何も出さない', () => {
    render(<ViewerPsdLoading name='LingSha.psd' />);
    expect(screen.queryByText(/読み込み中/)).toBeNull();
  });

  it('150ms 経つと文言・スピナー・注記を出す', () => {
    render(<ViewerPsdLoading name='LingSha.psd' />);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.getByText('LingSha.psd を読み込み中…')).toBeInTheDocument();
    expect(
      screen.getByText('初回はサーバーで描画するため、数秒かかることがあります')
    ).toBeInTheDocument();
  });

  it('name が無ければ既定のラベルにする', () => {
    render(<ViewerPsdLoading name={null} />);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.getByText('PSD を読み込み中…')).toBeInTheDocument();
  });

  it('150ms 未満でアンマウントされたら表示しない（タイマーを解除する）', () => {
    const { unmount } = render(<ViewerPsdLoading name='a.psd' />);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    unmount();
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.queryByText(/読み込み中/)).toBeNull();
  });
});
