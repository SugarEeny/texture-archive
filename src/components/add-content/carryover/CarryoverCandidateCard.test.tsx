import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CarryoverCandidate } from '../../../services/api/carryoverApi';
import { CarryoverCandidateCard, type CarryoverCardItem } from './CarryoverCandidateCard';

function makeCandidate(overrides: Partial<CarryoverCandidate> = {}): CarryoverCandidate {
  return {
    contentId: 1,
    title: 'ダンジョン飯 4巻',
    thumbnailUrl: '/api/media/1/thumbnail',
    score: 0.92,
    values: {
      creators: [],
      tags: [],
      seriesName: null,
      publisher: null,
      author: null,
      contentTypeId: 'manga',
      maturityRatingId: null,
      platform: null
    },
    ...overrides
  };
}

function renderCard(item?: Partial<CarryoverCardItem>) {
  const onPick = vi.fn();
  const card: CarryoverCardItem = {
    candidate: makeCandidate(),
    summary: 'クレジット・タグ・シリーズ ほか2件',
    ...item
  };
  render(<CarryoverCandidateCard item={card} onPick={onPick} />);
  return { onPick, card };
}

describe('CarryoverCandidateCard', () => {
  it('類似度をパーセントのバッジで出す', () => {
    renderCard();

    expect(screen.getByText('類似 92%')).toBeInTheDocument();
  });

  // 幹が完全一致 = 同じシリーズの巻数違い。パーセントより「番号違い」の方が読み手に有益
  it('幹が完全一致した候補はパーセントでなく番号違いと出す', () => {
    renderCard({ candidate: makeCandidate({ score: 1 }) });

    expect(screen.getByText('番号違い')).toBeInTheDocument();
    expect(screen.queryByText('類似 100%')).not.toBeInTheDocument();
  });

  it('引き継ぐを押すとその候補を伴って onPick を呼ぶ', async () => {
    const user = userEvent.setup();
    const { onPick, card } = renderCard();

    await user.click(screen.getByRole('button', { name: '引き継ぐ' }));

    expect(onPick).toHaveBeenCalledWith(card.candidate);
  });

  it('タイトルと引き継げる項目の要約を出す', () => {
    renderCard();

    expect(screen.getByText('ダンジョン飯 4巻')).toBeInTheDocument();
    expect(screen.getByText('クレジット・タグ・シリーズ ほか2件')).toBeInTheDocument();
  });

  it('サムネがあれば画像を出す', () => {
    renderCard();

    expect(screen.getByRole('img', { name: 'ダンジョン飯 4巻' })).toHaveAttribute(
      'src',
      '/api/media/1/thumbnail'
    );
  });

  it('サムネが無ければタイトルの頭文字で代替する', () => {
    renderCard({ candidate: makeCandidate({ thumbnailUrl: null }) });

    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('ダ')).toBeInTheDocument();
  });
});
