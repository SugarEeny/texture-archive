import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ProposalReviewBody } from './ProposalReviewBody';

describe('ProposalReviewBody', () => {
  it('複数の契約にまたがっている注記を出す（「単発として入れる」は無い）', () => {
    render(<ProposalReviewBody />);
    expect(
      screen.getByText('複数の契約にまたがっている。サブスク契約で期間を直すと案が出直す。')
    ).toBeInTheDocument();
    expect(screen.queryByText(/単発として入れる/)).not.toBeInTheDocument();
  });
});
