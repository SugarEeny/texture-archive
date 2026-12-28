import { describe, it, expect, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ViewerSurfaceToggle } from './ViewerSurfaceToggle';

describe('ViewerSurfaceToggle', () => {
  it('PC と スマホ（SP） のタブを表示する', async () => {
    await act(async () => {
      render(<ViewerSurfaceToggle value='pc' onChange={vi.fn()} />);
    });
    expect(screen.getByRole('tab', { name: 'PC' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'スマホ（SP）' })).toBeInTheDocument();
  });

  it('value=pc のとき PC タブが選択状態', async () => {
    await act(async () => {
      render(<ViewerSurfaceToggle value='pc' onChange={vi.fn()} />);
    });
    expect(screen.getByRole('tab', { name: 'PC' })).toHaveAttribute('data-state', 'active');
    expect(screen.getByRole('tab', { name: 'スマホ（SP）' })).toHaveAttribute(
      'data-state',
      'inactive'
    );
  });

  it('value=sp のとき スマホ（SP） タブが選択状態', async () => {
    await act(async () => {
      render(<ViewerSurfaceToggle value='sp' onChange={vi.fn()} />);
    });
    expect(screen.getByRole('tab', { name: 'スマホ（SP）' })).toHaveAttribute(
      'data-state',
      'active'
    );
  });

  it('スマホ（SP）タブをクリックすると onChange に "sp" が渡る', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerSurfaceToggle value='pc' onChange={onChange} />);
    });
    await user.click(screen.getByRole('tab', { name: 'スマホ（SP）' }));
    expect(onChange).toHaveBeenCalledWith('sp');
  });

  it('PC タブをクリックすると onChange に "pc" が渡る', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    await act(async () => {
      render(<ViewerSurfaceToggle value='sp' onChange={onChange} />);
    });
    await user.click(screen.getByRole('tab', { name: 'PC' }));
    expect(onChange).toHaveBeenCalledWith('pc');
  });
});
