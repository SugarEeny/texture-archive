import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PaymentsImportEntryButton } from './PaymentsImportEntryButton';

const mockCount = vi.fn<() => { count: number | null; reload: () => void }>();
vi.mock('../../../hooks/inbox/payments/usePendingPaymentCount', () => ({
  usePendingPaymentCount: () => mockCount()
}));

function renderButton(props: React.ComponentProps<typeof PaymentsImportEntryButton>) {
  render(
    <MemoryRouter>
      <PaymentsImportEntryButton {...props} />
    </MemoryRouter>
  );
}

beforeEach(() => {
  mockCount.mockReset();
});

describe('PaymentsImportEntryButton', () => {
  it('/inbox/creators へのリンクで、文言は props', () => {
    mockCount.mockReturnValue({ count: null, reload: vi.fn() });
    renderButton({ label: '決済の取り込み' });
    expect(screen.getByRole('link', { name: '決済の取り込み' })).toHaveAttribute(
      'href',
      '/inbox/creators'
    );
  });

  it('既定は件数をバッジで添える（入口 1 の見せ方）', () => {
    mockCount.mockReturnValue({ count: 25, reload: vi.fn() });
    renderButton({ label: '決済の取り込み' });
    expect(screen.getByRole('link')).toHaveTextContent('決済の取り込み25');
    expect(screen.getByTestId('payments-entry-count')).toHaveTextContent('25');
  });

  it('paren は「決済から取り込む（25）」の形（入口 3 のデザインどおり）', () => {
    mockCount.mockReturnValue({ count: 25, reload: vi.fn() });
    renderButton({ label: '決済から取り込む', countStyle: 'paren' });
    expect(screen.getByRole('link', { name: '決済から取り込む（25）' })).toBeInTheDocument();
    expect(screen.queryByTestId('payments-entry-count')).not.toBeInTheDocument();
  });

  it.each([null, 0])('件数が %s なら件数は出さない（ボタンは残る）', (count) => {
    mockCount.mockReturnValue({ count, reload: vi.fn() });
    renderButton({ label: '決済の取り込み' });
    expect(screen.getByRole('link', { name: '決済の取り込み' })).toBeInTheDocument();
    expect(screen.queryByTestId('payments-entry-count')).not.toBeInTheDocument();
  });

  it('paren でも 0 / null は括弧を出さない', () => {
    mockCount.mockReturnValue({ count: 0, reload: vi.fn() });
    renderButton({ label: '決済から取り込む', countStyle: 'paren' });
    expect(screen.getByRole('link')).toHaveTextContent(/^決済から取り込む$/);
  });
});
