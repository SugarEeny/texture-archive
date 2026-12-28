import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UploadMethodSection } from './UploadMethodSection';

beforeEach(() => localStorage.clear());

describe('UploadMethodSection', () => {
  it('アップロード方式の既定は標準（tus）で、選ぶと切り替わる', async () => {
    render(<UploadMethodSection />);
    expect(screen.getByRole('radio', { name: /^標準/ })).toBeChecked();
    await userEvent.click(screen.getByText('シンプル'));
    expect(screen.getByRole('radio', { name: /^シンプル/ })).toBeChecked();
  });
});
