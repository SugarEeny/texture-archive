import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ViewerLoopEdgeField } from './ViewerLoopEdgeField';
import { formatLoopTime } from '../../utils/loopRange';

describe('ViewerLoopEdgeField', () => {
  it('label と formatLoopTime(seconds) を表示する', () => {
    render(<ViewerLoopEdgeField label='A' seconds={130.44} onNudge={vi.fn()} stepLabel='1 コマ' />);
    expect(screen.getByText('A')).toBeInTheDocument();
    expect(screen.getByText(formatLoopTime(130.44))).toBeInTheDocument();
  });

  it('[-] を押すと onNudge(-1) が呼ばれ、aria-label に stepLabel が入る', () => {
    const onNudge = vi.fn();
    render(<ViewerLoopEdgeField label='A' seconds={10} onNudge={onNudge} stepLabel='1 コマ' />);
    fireEvent.click(screen.getByRole('button', { name: 'A を 1 コマ 戻す' }));
    expect(onNudge).toHaveBeenCalledWith(-1);
  });

  it('[+] を押すと onNudge(1) が呼ばれ、aria-label に stepLabel が入る', () => {
    const onNudge = vi.fn();
    render(<ViewerLoopEdgeField label='B' seconds={10} onNudge={onNudge} stepLabel='0.1 秒' />);
    fireEvent.click(screen.getByRole('button', { name: 'B を 0.1 秒 進める' }));
    expect(onNudge).toHaveBeenCalledWith(1);
  });

  it('tone=surface はステッパーの枠に border-border-strong を使う', () => {
    render(
      <ViewerLoopEdgeField
        label='A'
        seconds={10}
        onNudge={vi.fn()}
        stepLabel='1 コマ'
        tone='surface'
      />
    );
    expect(screen.getByRole('button', { name: 'A を 1 コマ 戻す' })).toHaveClass(
      'border-border-strong'
    );
  });

  it('tone=floating（既定）はステッパーの枠に floating tone の区切り色を使う', () => {
    render(<ViewerLoopEdgeField label='A' seconds={10} onNudge={vi.fn()} stepLabel='1 コマ' />);
    const btn = screen.getByRole('button', { name: 'A を 1 コマ 戻す' });
    expect(btn).toHaveClass('border-black/10');
    expect(btn).toHaveClass('dark:border-white/5');
  });
});
