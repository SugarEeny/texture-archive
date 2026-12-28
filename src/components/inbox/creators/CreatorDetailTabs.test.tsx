import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreatorDetailTabs } from './CreatorDetailTabs';
import type { CreatorTab } from '../../../utils/creators/creatorInboxFilter';

const panels = {
  profile: <p>プロフィールの中身</p>,
  plans: <p>プランの中身</p>,
  payments: <p>決済の中身</p>
};

function Harness({
  initial = 'profile',
  pending = { profile: 2, plans: 0, payments: 3 },
  onTabChange
}: {
  initial?: CreatorTab;
  pending?: Record<CreatorTab, number>;
  onTabChange?: (t: CreatorTab) => void;
}) {
  const [tab, setTab] = useState<CreatorTab>(initial);
  return (
    <CreatorDetailTabs
      tab={tab}
      onTabChange={(t) => {
        onTabChange?.(t);
        setTab(t);
      }}
      pending={pending}
      panels={panels}
    />
  );
}

describe('CreatorDetailTabs', () => {
  it('プロフィール / プラン / 決済の 3 つを常に出し、親の選択が選択中', () => {
    render(<Harness initial='plans' />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['プロフィール2', 'プラン', '決済3']);
    expect(screen.getByRole('tab', { name: /^プラン/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('未処理件数は warning の枠のバッジ。0 なら出さない', () => {
    render(<Harness />);
    const badge = screen.getByText('2');
    expect(badge.className).toContain('border-warning');
    expect(badge.className).toContain('text-warning');
    expect(screen.getByRole('tab', { name: 'プラン' })).toBeInTheDocument();
  });

  it('押すと onTabChange', async () => {
    const onTabChange = vi.fn();
    render(<Harness onTabChange={onTabChange} />);
    await userEvent.click(screen.getByRole('tab', { name: /^決済/ }));
    expect(onTabChange).toHaveBeenCalledWith('payments');
  });

  it('開いていないタブの中身は描かず、開いた後は隠すだけ（消さない）', async () => {
    render(<Harness />);
    expect(screen.getByText('プロフィールの中身')).toBeVisible();
    expect(screen.queryByText('プランの中身')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /^プラン/ }));
    expect(screen.getByText('プランの中身')).toBeVisible();
    expect(screen.getByText('プロフィールの中身')).not.toBeVisible();
    await userEvent.click(screen.getByRole('tab', { name: /^プロフィール/ }));
    expect(screen.getByText('プロフィールの中身')).toBeVisible();
    expect(screen.getByText('プランの中身')).not.toBeVisible();
  });
});
