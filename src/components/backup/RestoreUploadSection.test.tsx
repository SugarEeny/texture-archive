import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RestoreUploadSection } from './RestoreUploadSection';

describe('RestoreUploadSection', () => {
  it('ファイルを選ぶまで押せない', () => {
    render(<RestoreUploadSection onRestore={vi.fn()} />);
    expect(screen.getByRole('button', { name: /検査して復元/ })).toBeDisabled();
  });

  it('選ぶと押せるようになり、File をそのまま渡す', async () => {
    const onRestore = vi.fn();
    render(<RestoreUploadSection onRestore={onRestore} />);
    const file = new File(['SQLite format 3'], 'ta-backup-20260906-120000.db');

    await userEvent.upload(screen.getByLabelText('復元するファイル'), file);
    const button = screen.getByRole('button', { name: /検査して復元/ });
    expect(button).toBeEnabled();

    await userEvent.click(button);
    expect(onRestore).toHaveBeenCalledWith(file);
  });
});
