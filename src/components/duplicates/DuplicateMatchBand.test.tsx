import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DuplicateMatchBand } from './DuplicateMatchBand';
import { createMockDuplicatePair } from '@/test-utils/mockDuplicates';

describe('DuplicateMatchBand', () => {
  it('verified で「精査済み」が出て「未検証」が無い', () => {
    render(<DuplicateMatchBand pair={createMockDuplicatePair({ verified: true })} />);
    expect(screen.getByText('精査済み')).toBeInTheDocument();
    expect(screen.queryByText('未検証')).not.toBeInTheDocument();
  });

  it('非 verified で「未検証」が出る', () => {
    render(<DuplicateMatchBand pair={createMockDuplicatePair({ verified: false })} />);
    expect(screen.getByText('未検証')).toBeInTheDocument();
    expect(screen.queryByText('精査済み')).not.toBeInTheDocument();
  });

  it('compared: 0 でバーが無く reason がそのまま出る', () => {
    const pair = createMockDuplicatePair({
      matched: 0,
      compared: 0,
      reason: '指紋のあるトラックが無いため精査不能'
    });
    render(<DuplicateMatchBand pair={pair} />);

    expect(screen.getByText('指紋のあるトラックが無いため精査不能')).toBeInTheDocument();
    expect(screen.queryByTestId('duplicate-match-bar')).not.toBeInTheDocument();
  });

  it('音声で「トラック 3/3 が一致」が出る', () => {
    const pair = createMockDuplicatePair({ kind: 'audio', matched: 3, compared: 3 });
    render(<DuplicateMatchBand pair={pair} />);

    expect(screen.getByText('トラック 3/3 が一致')).toBeInTheDocument();
  });

  it('matched: 15, compared: 16 でバー幅が 94%', () => {
    const pair = createMockDuplicatePair({ matched: 15, compared: 16 });
    render(<DuplicateMatchBand pair={pair} />);

    const bar = screen.getByTestId('duplicate-match-bar');
    expect(bar).toHaveStyle({ width: '94%' });
  });
});
