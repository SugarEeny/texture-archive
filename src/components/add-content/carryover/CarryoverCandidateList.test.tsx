import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CarryoverCandidate } from '../../../services/api/carryoverApi';
import type { CarryoverCardItem } from './CarryoverCandidateCard';
import { CarryoverCandidateList } from './CarryoverCandidateList';

function makeItem(contentId: number, title: string): CarryoverCardItem {
  const candidate: CarryoverCandidate = {
    contentId,
    title,
    thumbnailUrl: null,
    score: 0.9,
    values: {
      creators: [],
      tags: [],
      seriesName: null,
      publisher: null,
      author: null,
      contentTypeId: 'manga',
      maturityRatingId: null,
      platform: null
    }
  };
  return { candidate, summary: 'クレジット・タグ' };
}

function renderList(items: CarryoverCardItem[]) {
  const onPick = vi.fn();
  const onDismiss = vi.fn();
  const { container } = render(
    <CarryoverCandidateList items={items} onPick={onPick} onDismiss={onDismiss} />
  );
  return { onPick, onDismiss, container };
}

describe('CarryoverCandidateList', () => {
  // 候補ゼロで見出しだけ残ると、フォームの上に意味の無い箱が居座る
  it('候補が無ければ何も描かない', () => {
    const { container } = renderList([]);

    expect(container).toBeEmptyDOMElement();
  });

  it('見出しと候補の件数ぶんのカードを並べる', () => {
    renderList([makeItem(1, 'ダンジョン飯 4巻'), makeItem(2, 'ダンジョン飯 3巻')]);

    expect(screen.getByText('似ている作品が見つかりました')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '引き継ぐ' })).toHaveLength(2);
    expect(screen.getByText('ダンジョン飯 4巻')).toBeInTheDocument();
    expect(screen.getByText('ダンジョン飯 3巻')).toBeInTheDocument();
  });

  it('閉じるボタンで onDismiss を呼ぶ', async () => {
    const user = userEvent.setup();
    const { onDismiss, onPick } = renderList([makeItem(1, 'ダンジョン飯 4巻')]);

    await user.click(screen.getByRole('button', { name: '引き継ぎ候補を閉じる' }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onPick).not.toHaveBeenCalled();
  });

  it('カードの引き継ぐを押すとその候補で onPick を呼ぶ', async () => {
    const user = userEvent.setup();
    const items = [makeItem(1, 'ダンジョン飯 4巻'), makeItem(2, 'ダンジョン飯 3巻')];
    const { onPick } = renderList(items);

    await user.click(screen.getAllByRole('button', { name: '引き継ぐ' })[1]);

    expect(onPick).toHaveBeenCalledWith(items[1].candidate);
  });
});
