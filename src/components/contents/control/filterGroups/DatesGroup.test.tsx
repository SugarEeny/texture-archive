import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { DatesGroup } from './DatesGroup';
import { useFilterControls } from '../../../../hooks/useFilterControls';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAdmin: true }) }));

function Harness() {
  const controls = useFilterControls();
  return (
    <>
      <div data-testid='search'>{useLocation().search}</div>
      <DatesGroup {...controls} />
    </>
  );
}

const search = () => new URLSearchParams(screen.getByTestId('search').textContent ?? '');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 1, 10, 12, 0, 0));
  render(
    <MemoryRouter initialEntries={['/contents']}>
      <Harness />
    </MemoryRouter>
  );
});
afterEach(() => vi.useRealTimers());

describe('DatesGroup の日付プリセットと範囲入力', () => {
  it('リリース日の「今月」を押すと印だけが URL に入り、入力欄に日付が入る（購入日は触らない）', () => {
    fireEvent.click(screen.getByRole('button', { name: 'リリース日を今月にする' }));
    expect(search().get('rdpreset')).toBe('thisMonth');
    expect(search().get('rdfrom')).toBeNull();
    expect(search().get('rdto')).toBeNull();
    expect(search().get('pdpreset')).toBeNull();
    expect(screen.getByLabelText('リリース日（開始）')).toHaveValue('2026-02-01');
    expect(screen.getByLabelText('リリース日（終了）')).toHaveValue('2026-02-28');
  });

  it('購入日の「直近 7 日」: 選択中は aria-pressed、入力欄は今日を含む 7 日', () => {
    const pill = screen.getByRole('button', { name: '購入日を直近 7 日にする' });
    expect(pill).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(pill);
    expect(search().get('pdpreset')).toBe('last7d');
    expect(screen.getByRole('button', { name: '購入日を直近 7 日にする' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByLabelText('購入日（開始）')).toHaveValue('2026-02-04');
    expect(screen.getByLabelText('購入日（終了）')).toHaveValue('2026-02-10');
  });

  it('各ピルは 8 個ずつ並ぶ', () => {
    expect(screen.getAllByRole('button', { name: /^購入日を.+にする$/ })).toHaveLength(8);
  });

  it('選択中のピルをもう一度押すと印と日付が消える', () => {
    const name = '購入日を昨年にする';
    fireEvent.click(screen.getByRole('button', { name }));
    expect(search().get('pdpreset')).toBe('lastYear');
    fireEvent.click(screen.getByRole('button', { name }));
    expect(search().get('pdpreset')).toBeNull();
    expect(screen.getByLabelText('購入日（開始）')).toHaveValue('');
  });

  it('プリセット後に入力欄を書き換えると印が消え、入力した日付が残る', () => {
    fireEvent.click(screen.getByRole('button', { name: '購入日を今月にする' }));
    fireEvent.change(screen.getByLabelText('購入日（開始）'), { target: { value: '2026-02-03' } });
    expect(search().get('pdpreset')).toBeNull();
    expect(search().get('pdfrom')).toBe('2026-02-03');
    expect(screen.getByLabelText('購入日（終了）')).toHaveValue('2026-02-28');
    expect(screen.getByRole('button', { name: '購入日を今月にする' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
  });

  it('既存の aria-label の入力で日付・価格が入り、空欄で消える', () => {
    fireEvent.change(screen.getByLabelText('購入日（開始）'), { target: { value: '2026-01-05' } });
    expect(search().get('pdfrom')).toBe('2026-01-05');
    fireEvent.change(screen.getByLabelText('購入日（開始）'), { target: { value: '' } });
    expect(search().get('pdfrom')).toBeNull();
    fireEvent.change(screen.getByLabelText('価格最小'), { target: { value: '300' } });
    expect(search().get('pmin')).toBe('300');
    fireEvent.change(screen.getByLabelText('価格最小'), { target: { value: '' } });
    expect(search().get('pmin')).toBeNull();
  });
});
