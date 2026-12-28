import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedCandidateSection } from './CollectedCandidateSection';
import type { MatchCandidate } from '../../../services/api/inboxApi';

const CANDIDATES: MatchCandidate[] = [
  { contentId: 5, title: '似た作品A', thumbnailUrl: null, score: 0.92 },
  { contentId: 6, title: '似た作品B', thumbnailUrl: null, score: 0.4 }
];

function renderSection(
  over: {
    candidates?: MatchCandidate[];
    isLoading?: boolean;
  } = {}
) {
  const onAdopt = vi.fn();
  const onDismiss = vi.fn();
  const { container } = render(
    <CollectedCandidateSection
      candidates={over.candidates ?? CANDIDATES}
      isLoading={over.isLoading ?? false}
      onAdopt={onAdopt}
      onDismiss={onDismiss}
    />
  );
  return { onAdopt, onDismiss, container, user: userEvent.setup() };
}

describe('CollectedCandidateSection', () => {
  it('候補があれば見出し・件数・行を出す', () => {
    renderSection();
    expect(screen.getByText('似た作品')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText('似た作品A')).toBeInTheDocument();
    expect(screen.getByText('92%')).toBeInTheDocument();
    expect(screen.getByText('似た作品B')).toBeInTheDocument();
    expect(screen.getByText('40%')).toBeInTheDocument();
  });

  it('「採用」で onAdopt(contentId) を呼ぶ', async () => {
    const { onAdopt, user } = renderSection();
    await user.click(screen.getAllByRole('button', { name: '採用' })[0]);
    expect(onAdopt).toHaveBeenCalledWith(5);
  });

  it('「どれも違う」で onDismiss を呼ぶ', async () => {
    const { onDismiss, user } = renderSection();
    await user.click(screen.getByRole('button', { name: 'どれも違う' }));
    expect(onDismiss).toHaveBeenCalled();
  });

  it('候補が0件、または読み込み中は何も描かない', () => {
    const { container: empty } = renderSection({ candidates: [] });
    expect(empty).toBeEmptyDOMElement();

    const { container: loading } = renderSection({ isLoading: true });
    expect(loading).toBeEmptyDOMElement();
  });
});
