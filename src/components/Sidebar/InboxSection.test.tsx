import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { resetInboxCountsForTest, seedInboxCountsForTest } from '../../utils/inboxCountsStore';

vi.mock('../../services/api', () => ({
  api: { getInboxCounts: vi.fn().mockResolvedValue({ metadata: 0, creators: 0, publishers: 0 }) }
}));

import { InboxSection } from './InboxSection';

function setup(pathname: string, open: boolean) {
  render(
    <InboxSection
      id='inbox'
      open={open}
      activeInside={false}
      onToggle={vi.fn()}
      pathname={pathname}
      navigate={vi.fn()}
      isAdmin
    />
  );
}

describe('InboxSection', () => {
  beforeEach(() => {
    resetInboxCountsForTest();
  });

  it('件数ストアを seed すると子にバッジが出る', () => {
    seedInboxCountsForTest({ metadata: 5, creators: 2, publishers: 0 });
    setup('/contents', true);
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
  });

  it('畳んでいて見ていない種類に未処理があれば点が出る', () => {
    seedInboxCountsForTest({ metadata: 0, creators: 2, publishers: 0 });
    setup('/contents', false);
    expect(screen.getByText('未処理あり')).toBeInTheDocument();
  });

  it('見ている種類だけが未処理なら点は出ない', () => {
    seedInboxCountsForTest({ metadata: 0, creators: 2, publishers: 0 });
    setup('/inbox/creators', false);
    expect(screen.queryByText('未処理あり')).toBeNull();
  });

  it('開いていれば点は出ない', () => {
    seedInboxCountsForTest({ metadata: 1, creators: 2, publishers: 0 });
    setup('/contents', true);
    expect(screen.queryByText('未処理あり')).toBeNull();
  });
});
