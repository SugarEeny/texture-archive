import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { ViewerLandingOverlay } from './ViewerLandingOverlay';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('ViewerLandingOverlay', () => {
  it('面はすぐに被せるが、遅延の前はスピナーを出さない（速ければ何も見えない）', () => {
    render(<ViewerLandingOverlay />);
    expect(screen.getByTestId('viewer-landing-overlay')).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByTestId('viewer-landing-spinner')).not.toBeInTheDocument();
  });

  it('遅延を過ぎるとスピナーが出る', () => {
    render(<ViewerLandingOverlay />);
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.getByTestId('viewer-landing-spinner')).toBeInTheDocument();
  });

  it('delayMs を渡すとその時間で出る', () => {
    render(<ViewerLandingOverlay delayMs={500} />);
    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(screen.queryByTestId('viewer-landing-spinner')).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId('viewer-landing-spinner')).toBeInTheDocument();
  });
});
