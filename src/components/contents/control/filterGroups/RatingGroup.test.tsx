import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { RatingGroup } from './RatingGroup';
import { useFilterControls } from '../../../../hooks/useFilterControls';

function Harness() {
  const controls = useFilterControls();
  return (
    <>
      <div data-testid='search'>{useLocation().search}</div>
      <RatingGroup {...controls} />
    </>
  );
}

function renderGroup(url = '/contents') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Harness />
    </MemoryRouter>
  );
}

const search = () => screen.getByTestId('search').textContent ?? '';
const seg = (v: number) => screen.getByRole('button', { name: `スコア ${v}` });

describe('RatingGroup のスコア', () => {
  it('3 → 5 と 2 回押すと smin=3&smax=5 が 1 組で入り、範囲内が pressed になる', async () => {
    const user = userEvent.setup();
    renderGroup();
    await user.click(seg(3));
    expect(search()).toContain('smin=3');
    expect(search()).toContain('smax=3');
    await user.click(seg(5));
    expect(search()).toContain('smin=3');
    expect(search()).toContain('smax=5');
    expect([2, 3, 4, 5].map((v) => seg(v).getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'true',
      'true'
    ]);
    expect(screen.getByText('3 〜 5')).toBeInTheDocument();
  });

  it('1 点だけの範囲を再クリックすると両方消える', async () => {
    const user = userEvent.setup();
    renderGroup('/contents?smin=2&smax=2');
    await user.click(seg(2));
    expect(search()).not.toContain('smin');
    expect(search()).not.toContain('smax');
  });

  it('「未設定」で sunset が切り替わる', async () => {
    const user = userEvent.setup();
    renderGroup();
    await user.click(screen.getByRole('button', { name: '未設定' }));
    expect(search()).toContain('sunset=1');
    await user.click(screen.getByRole('button', { name: '未設定' }));
    expect(search()).not.toContain('sunset');
  });

  it('旧 URL の smin=3 だけなら 3〜5 が pressed で見出しに「3 以上」', () => {
    renderGroup('/contents?smin=3');
    expect([2, 3, 4, 5].map((v) => seg(v).getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
      'true',
      'true'
    ]);
    expect(screen.getByText('3 以上')).toBeInTheDocument();
  });
});
