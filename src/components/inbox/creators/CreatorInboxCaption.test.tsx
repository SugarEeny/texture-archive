import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreatorInboxCaption } from './CreatorInboxCaption';

const kinds = {
  counts: { total: 24, payments: 12, plans: 7, profile: 5, unmatched: 3 },
  selected: [] as const,
  onToggle: vi.fn()
};

function setup(over: Partial<React.ComponentProps<typeof CreatorInboxCaption>> = {}) {
  return render(
    <CreatorInboxCaption
      count={7}
      total={24}
      chips={[]}
      spSummary='未処理 7 人'
      loading={false}
      kinds={kinds}
      {...over}
    />
  );
}

describe('CreatorInboxCaption', () => {
  it('「7 / 24 クリエイター」を出す', () => {
    setup();
    expect(screen.getByText(/\/ 24 クリエイター/).parentElement).toHaveTextContent(
      '7 / 24 クリエイター'
    );
  });

  it('ドロワーで選んだ条件をチップで出す', () => {
    setup({ chips: ['pixivFANBOX', '処理済みを含む'] });
    expect(screen.getByText('pixivFANBOX')).toBeInTheDocument();
    expect(screen.getByText('処理済みを含む')).toBeInTheDocument();
  });

  it('未処理の種類のチップを置き、押すと onToggle', async () => {
    const onToggle = vi.fn();
    setup({ kinds: { ...kinds, onToggle } });
    await userEvent.click(screen.getByRole('button', { name: /^プラン/ }));
    expect(onToggle).toHaveBeenCalledWith('plans');
  });

  it('SP の右端に未処理の人数', () => {
    setup();
    expect(screen.getByText('未処理 7 人')).toBeInTheDocument();
  });

  it('読み込み中は件数の文字だけ隠す', () => {
    setup({ loading: true });
    expect(screen.getByText(/\/ 24 クリエイター/).closest('span.invisible')).not.toBeNull();
  });
});
