import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { CollectedPlanDto } from '../../../../server/helpers/inbox/payments/paymentDtoTypes';
import { ReceivedPlansSection } from './ReceivedPlansSection';
import { RECEIVED_PLANS_OPEN_KEY } from '../../../hooks/inbox/payments/useReceivedPlansOpen';

function plan(over: Partial<CollectedPlanDto> = {}): CollectedPlanDto {
  return {
    id: 1,
    name: 'ライトプラン',
    fee: 300,
    currency: 'JPY',
    description: null,
    adult: null,
    supporting: false,
    gone: false,
    planId: null,
    imageUrl: null,
    ...over
  };
}

const PLANS = [
  plan({ id: 1, description: '進捗をお知らせします' }),
  plan({ id: 2, name: 'スタンダード', fee: 500, supporting: true }),
  plan({ id: 3, name: 'プレミアム', fee: 1000, adult: true }),
  plan({ id: 4, name: '旧サポーター', fee: 800, gone: true })
];

describe('ReceivedPlansSection', () => {
  beforeEach(() => localStorage.clear());

  it('0 件なら何も出さない', () => {
    const { container } = render(<ReceivedPlansSection plans={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('見出しに件数と要約を出し、既定で開いている', () => {
    render(<ReceivedPlansSection plans={PLANS} />);
    const btn = screen.getByRole('button', { name: /届いたプラン/ });
    expect(btn).toHaveAttribute('aria-expanded', 'true');
    expect(btn).toHaveTextContent('4');
    expect(btn).toHaveTextContent('未登録 3 ・ いま支援中 1');
    expect(screen.getAllByText('ライトプラン').length).toBeGreaterThan(0);
  });

  it('見出しを押すと畳み、行と一文が消えて要約は残る', () => {
    render(<ReceivedPlansSection plans={PLANS} />);
    const btn = screen.getByRole('button', { name: /届いたプラン/ });
    fireEvent.click(btn);
    expect(btn).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryAllByText('ライトプラン')).toHaveLength(0);
    expect(screen.queryByText('__')).not.toBeInTheDocument();
    expect(screen.queryByText(/未登録のプランは/)).not.toBeInTheDocument();
    expect(btn).toHaveTextContent('未登録 3');
  });

  it('保存済みの畳んだ状態で始まる', () => {
    localStorage.setItem(RECEIVED_PLANS_OPEN_KEY, 'false');
    render(<ReceivedPlansSection plans={PLANS} />);
    expect(screen.queryAllByText('ライトプラン')).toHaveLength(0);
    expect(screen.queryByText('__')).not.toBeInTheDocument();
  });

  it('行に月額・説明・支援中・成人向けを出す', () => {
    render(<ReceivedPlansSection plans={PLANS} />);
    expect(screen.getAllByText(/月額 300 JPY/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/月額 1,000 JPY/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('進捗をお知らせします').length).toBeGreaterThan(0);
    expect(screen.getAllByText('いま支援中').length).toBeGreaterThan(0);
    expect(screen.getAllByText('R18').length).toBeGreaterThan(0);
  });

  it('状態タグ 3 種を出す', () => {
    render(<ReceivedPlansSection plans={[...PLANS, plan({ id: 5, name: '登録', planId: 9 })]} />);
    expect(screen.getAllByText('未登録')).toHaveLength(6);
    expect(screen.getAllByText('サイトから消えた').length).toBeGreaterThan(0);
    expect(screen.getAllByText('マスタに登録済み').length).toBeGreaterThan(0);
  });

  it('未登録が 1 件以上のときだけ一文を出す', () => {
    const { rerender } = render(<ReceivedPlansSection plans={PLANS} />);
    expect(screen.getByText(/未登録のプランは、案のカードで選んで確定する/)).toBeInTheDocument();
    rerender(<ReceivedPlansSection plans={[plan({ planId: 2 })]} />);
    expect(screen.queryByText(/未登録のプランは/)).not.toBeInTheDocument();
  });

  it('hint を差し替えられ、null なら出さない', () => {
    const { rerender } = render(<ReceivedPlansSection plans={PLANS} hint='別の一文' />);
    expect(screen.getByText('別の一文')).toBeInTheDocument();
    expect(screen.queryByText(/案のカードで選んで/)).not.toBeInTheDocument();
    rerender(<ReceivedPlansSection plans={PLANS} hint={null} />);
    expect(screen.queryByText('別の一文')).not.toBeInTheDocument();
    expect(screen.queryByText(/案のカードで選んで/)).not.toBeInTheDocument();
  });

  it('imageUrl があれば行にサムネイル、無ければ img を出さない', () => {
    const { container } = render(
      <ReceivedPlansSection plans={[plan({ imageUrl: '/api/inbox/plans/1/image?v=a' })]} />
    );
    expect(container.querySelectorAll('img[src="/api/inbox/plans/1/image?v=a"]').length).toBe(2);
    const none = render(<ReceivedPlansSection plans={[plan()]} />);
    expect(none.container.querySelector('img')).toBeNull();
  });
});
