import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DownloadIosActions } from './DownloadIosActions';

const base = {
  pendingShare: false,
  onShare: vi.fn(),
  copyUrl: null,
  onCopyLink: vi.fn(),
  copyResult: null
};

describe('DownloadIosActions', () => {
  it('押し直し待ちもコピー用のリンクも無ければ何も出さない', () => {
    const { container } = render(<DownloadIosActions {...base} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('押し直し待ちなら「保存する」を出す', () => {
    render(<DownloadIosActions {...base} pendingShare />);
    expect(screen.getByRole('button', { name: '保存する' })).toBeInTheDocument();
  });

  it('コピー用のリンクがあれば「リンクをコピー」を出し、押すと onCopyLink を呼ぶ', async () => {
    const user = userEvent.setup();
    const onCopyLink = vi.fn();
    render(<DownloadIosActions {...base} copyUrl='http://x/a' onCopyLink={onCopyLink} />);

    await user.click(screen.getByRole('button', { name: 'リンクをコピー' }));

    expect(onCopyLink).toHaveBeenCalledTimes(1);
  });

  it('コピーした後は「コピーしました」にする', () => {
    render(<DownloadIosActions {...base} copyUrl='http://x/a' copyResult='copied' />);
    expect(screen.getByRole('button', { name: 'コピーしました' })).toBeInTheDocument();
  });

  // iOS でコピーが効かない場合があるので、長押しで手動コピーできる欄に URL を出す
  it('コピーに失敗したら URL を選択できる欄に出す', () => {
    render(<DownloadIosActions {...base} copyUrl='http://x/a' copyResult='failed' />);
    expect(screen.getByRole('textbox', { name: 'ダウンロードのリンク' })).toHaveValue('http://x/a');
    expect(screen.getByText(/長押ししてコピー/)).toBeInTheDocument();
  });
});
