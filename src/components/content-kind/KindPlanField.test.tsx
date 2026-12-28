import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../services/api', () => ({ api: { getSubscriptionPlans: vi.fn() } }));

import { api } from '../../services/api';
import { KindPlanField } from './KindPlanField';

const getSubscriptionPlans = vi.mocked(api.getSubscriptionPlans);

const PLANS = [
  { id: 4, name: '500円プラン', tier: 1, authorId: 10, archivedAt: null },
  { id: 5, name: '廃止プラン', tier: 2, authorId: 10, archivedAt: '2026-01-01T00:00:00.000Z' }
];

beforeEach(() => {
  getSubscriptionPlans.mockReset();
  getSubscriptionPlans.mockResolvedValue(PLANS);
});

const openSelect = () =>
  fireEvent.pointerDown(screen.getByRole('combobox', { name: 'プラン' }), {
    button: 0,
    ctrlKey: false,
    pointerType: 'mouse'
  });

describe('KindPlanField', () => {
  it('作者が確定するまでは無効で、プランを取りに行かない', () => {
    render(<KindPlanField authorId={null} planId={null} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'プラン' })).toBeDisabled();
    expect(screen.getByText('作者を一覧から選ぶと、プランを付けられます。')).toBeInTheDocument();
    expect(screen.getByText('任意')).toBeInTheDocument();
    expect(getSubscriptionPlans).not.toHaveBeenCalled();
  });

  it('作者の id でプランを取り、廃止済みを除いて選べる', async () => {
    const onChange = vi.fn();
    render(<KindPlanField authorId={10} planId={null} onChange={onChange} />);
    await waitFor(() =>
      expect(getSubscriptionPlans).toHaveBeenCalledWith({ authorId: 10, includeArchived: true })
    );
    openSelect();
    fireEvent.click(await screen.findByRole('option', { name: '500円プラン' }));
    expect(onChange).toHaveBeenCalledWith(4);
    expect(screen.queryByRole('option', { name: '廃止プラン' })).not.toBeInTheDocument();
  });

  it('選んだプランは解除できる', async () => {
    const onChange = vi.fn();
    render(<KindPlanField authorId={10} planId={4} onChange={onChange} />);
    await userEvent.click(await screen.findByRole('button', { name: 'プランの選択を解除' }));
    expect(onChange).toHaveBeenCalledWith(null);
  });

  it('作者にプランが無ければ、その旨を出す', async () => {
    getSubscriptionPlans.mockResolvedValue([]);
    render(<KindPlanField authorId={10} planId={null} onChange={vi.fn()} />);
    expect(await screen.findByText('この作者のプランはありません')).toBeInTheDocument();
  });
});
