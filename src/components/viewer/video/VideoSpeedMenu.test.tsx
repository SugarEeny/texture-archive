import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { VideoSpeedMenu } from './VideoSpeedMenu';

describe('VideoSpeedMenu', () => {
  it('現在の再生速度を表示する', () => {
    render(<VideoSpeedMenu rate={1} onChange={vi.fn()} />);
    expect(screen.getByTitle('再生速度')).toHaveTextContent('1x');
  });

  it('クリックで速度選択肢が表示される', async () => {
    const user = userEvent.setup();
    render(<VideoSpeedMenu rate={1} onChange={vi.fn()} />);
    await user.click(screen.getByTitle('再生速度'));
    expect(screen.getByText('0.5x')).toBeInTheDocument();
    expect(screen.getByText('2x')).toBeInTheDocument();
  });

  it('sp=true のとき速度ラベルを非表示にし、アイコンのみにする', () => {
    render(<VideoSpeedMenu rate={1} onChange={vi.fn()} sp={true} />);
    expect(screen.getByTitle('再生速度').textContent).not.toContain('1x');
  });

  it('sp=false (デフォルト) のとき速度ラベルを表示する', () => {
    render(<VideoSpeedMenu rate={1.5} onChange={vi.fn()} />);
    expect(screen.getByTitle('再生速度')).toHaveTextContent('1.5x');
  });

  it('速度選択で onChange が呼ばれる', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<VideoSpeedMenu rate={1} onChange={onChange} />);
    await user.click(screen.getByTitle('再生速度'));
    await user.click(screen.getByText('1.5x'));
    expect(onChange).toHaveBeenCalledWith(1.5);
  });
});
