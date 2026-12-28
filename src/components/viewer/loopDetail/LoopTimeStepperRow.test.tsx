import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LoopTimeStepperRow } from './LoopTimeStepperRow';

function setup(step: 0.01 | 0.1 | 1 = 0.1) {
  const onStepChange = vi.fn();
  const onNudge = vi.fn();
  render(
    <LoopTimeStepperRow
      draft={{ a: 83.456, b: 101.02 }}
      step={step}
      onStepChange={onStepChange}
      onNudge={onNudge}
    />
  );
  return { onStepChange, onNudge };
}

describe('LoopTimeStepperRow', () => {
  it('A 端・B 端の時刻を精密形式で出す', () => {
    setup();
    expect(screen.getByText('00:01:23.456')).toBeTruthy();
    expect(screen.getByText('00:01:41.020')).toBeTruthy();
  });

  it('[−][+] で端と向きを渡す', () => {
    const { onNudge } = setup();
    fireEvent.click(screen.getByRole('button', { name: 'A 端を 0.1 秒戻す' }));
    expect(onNudge).toHaveBeenLastCalledWith('a', -1);
    fireEvent.click(screen.getByRole('button', { name: 'B 端を 0.1 秒進める' }));
    expect(onNudge).toHaveBeenLastCalledWith('b', 1);
  });

  it('刻みのセグメントは選択中だけ checked で、押すと切り替えを要求する', () => {
    const { onStepChange } = setup(0.1);
    expect(screen.getByRole('radio', { name: '0.1 秒' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('radio', { name: '1 秒' }).getAttribute('aria-checked')).toBe('false');
    fireEvent.click(screen.getByRole('radio', { name: '1 秒' }));
    expect(onStepChange).toHaveBeenCalledWith(1);
  });

  it('刻みに合わせてボタンの名前が変わる', () => {
    setup(0.01);
    expect(screen.getByRole('button', { name: 'A 端を 0.01 秒進める' })).toBeTruthy();
  });
});
