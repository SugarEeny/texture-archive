import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DownloadShareButton } from './DownloadShareButton';

describe('DownloadShareButton', () => {
  it('「保存する」ボタンを表示する', () => {
    render(<DownloadShareButton onShare={vi.fn()} />);
    expect(screen.getByRole('button', { name: '保存する' })).toBeInTheDocument();
  });

  it('押すと onShare を呼ぶ', async () => {
    const user = userEvent.setup();
    const onShare = vi.fn();
    render(<DownloadShareButton onShare={onShare} />);

    await user.click(screen.getByRole('button', { name: '保存する' }));

    expect(onShare).toHaveBeenCalledTimes(1);
  });
});
