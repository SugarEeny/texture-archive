import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UnifiedModal } from '@/components/UnifiedModal';
import { copyText } from '@/utils/copyText';
import { MasterDialogHeading } from './MasterDialogHeading';
import { skipRecordIdOnOpen } from './recordIdFocus';

vi.mock('@/utils/copyText', () => ({ copyText: vi.fn() }));

describe('MasterDialogHeading', () => {
  beforeEach(() => {
    vi.mocked(copyText).mockReset().mockResolvedValue(true);
  });

  it('recordId が無ければ見出しだけを出す（追加のダイアログ）', () => {
    render(<MasterDialogHeading title='シリーズを追加' />);
    expect(screen.getByRole('heading', { name: 'シリーズを追加' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('見出しの名前に ID を混ぜず、ID は押せる表示で出す', () => {
    render(<MasterDialogHeading title='シリーズを編集' recordId={123} />);
    expect(screen.getByRole('heading', { name: 'シリーズを編集' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ID 123 をコピー' })).toHaveTextContent('ID 123');
  });

  it('押すと ID の値だけをコピーして、できたことを知らせる', async () => {
    render(<MasterDialogHeading title='役割を編集' recordId='colorist' />);
    await userEvent.click(screen.getByRole('button', { name: 'ID colorist をコピー' }));
    expect(copyText).toHaveBeenCalledWith('colorist');
    expect(await screen.findByRole('status')).toHaveTextContent('コピーしました');
  });

  it('コピーできなかったら、できなかったことを知らせる', async () => {
    vi.mocked(copyText).mockResolvedValue(false);
    render(<MasterDialogHeading title='シリーズを編集' recordId={123} />);
    await userEvent.click(screen.getByRole('button', { name: 'ID 123 をコピー' }));
    expect(await screen.findByRole('status')).toHaveTextContent('コピーできませんでした');
  });

  it('ダイアログを開いたときのフォーカスは ID を飛ばして最初の欄へ行き、Tab では ID に届く', async () => {
    render(
      <UnifiedModal open onOpenChange={vi.fn()} onOpenAutoFocus={skipRecordIdOnOpen}>
        <MasterDialogHeading title='シリーズを編集' recordId={123} />
        <input aria-label='タイトル' />
      </UnifiedModal>
    );
    expect(screen.getByLabelText('タイトル')).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'ID 123 をコピー' })).toHaveFocus();
  });
});
