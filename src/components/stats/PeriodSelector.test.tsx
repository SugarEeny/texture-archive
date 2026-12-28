import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeriodSelector } from './PeriodSelector';

describe('PeriodSelector', () => {
  it('5つの期間を選択肢として出す', () => {
    render(<PeriodSelector value='7d' onChange={vi.fn()} />);

    for (const label of ['24時間', '7日', '30日', '1年', '全期間']) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
  });

  // 選択状態は色だけでなく aria-pressed でも伝える（読み上げ・テストの両方で判定できる）
  it('選択中の期間だけ押下状態にする', () => {
    render(<PeriodSelector value='30d' onChange={vi.fn()} />);

    expect(screen.getByRole('button', { name: '30日' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '7日' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('押すと期間 id を通知する', async () => {
    const onChange = vi.fn();
    render(<PeriodSelector value='7d' onChange={onChange} />);

    await userEvent.click(screen.getByRole('button', { name: '全期間' }));

    expect(onChange).toHaveBeenCalledWith('all');
  });

  // 同じ値を選び直したときの再取得を避けるのは呼び出し側の責務にせず、ここで止める
  it('選択中の期間を押しても通知しない', async () => {
    const onChange = vi.fn();
    render(<PeriodSelector value='7d' onChange={onChange} />);

    await userEvent.click(screen.getByRole('button', { name: '7日' }));

    expect(onChange).not.toHaveBeenCalled();
  });

  it('グループにラベルを付ける', () => {
    render(<PeriodSelector value='7d' onChange={vi.fn()} />);

    expect(screen.getByRole('group', { name: '期間' })).toBeInTheDocument();
  });

  // 面の色はテーマトークンで塗る（ライト/ダークで反転するのでパレット固定色は使えない）
  it('選択中はカード面・未選択は薄い文字色で塗り分ける', () => {
    render(<PeriodSelector value='7d' onChange={vi.fn()} />);

    expect(screen.getByRole('button', { name: '7日' }).className).toContain('bg-card');
    expect(screen.getByRole('button', { name: '30日' }).className).toContain(
      'text-muted-foreground'
    );
  });
});
