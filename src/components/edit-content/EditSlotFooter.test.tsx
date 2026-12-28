import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditSlotFooter } from './EditSlotFooter';

const baseProps = {
  existingFileCount: 0,
  newFiles: [] as File[],
  hasChanges: true,
  onReset: vi.fn(),
  onOpenModal: vi.fn(),
  showFileListButton: false
};

describe('EditSlotFooter', () => {
  it('existingFileCount=0 かつ newFiles=[] のとき件数テキストが空', () => {
    render(<EditSlotFooter {...baseProps} />);
    // 件数テキストが空（span に何もないか空文字）
    const left = screen.getByTestId('file-count-text');
    expect(left.textContent).toBe('');
  });

  it('existingFileCount=2 + newFiles=[100byte] のとき "3 件 / 100 B" を表示', () => {
    const newFiles = [new File([new Uint8Array(100)], 'new.png')];
    render(<EditSlotFooter {...baseProps} existingFileCount={2} newFiles={newFiles} />);
    expect(screen.getByTestId('file-count-text').textContent).toBe('3 件 / 100 B');
  });

  it('RotateCcw クリック → onReset 呼び出し', async () => {
    const onReset = vi.fn();
    render(<EditSlotFooter {...baseProps} onReset={onReset} />);
    await userEvent.click(screen.getByRole('button', { name: 'リセット' }));
    expect(onReset).toHaveBeenCalledOnce();
  });

  it('showFileListButton=false のとき Maximize2 ボタンが表示されない', () => {
    render(<EditSlotFooter {...baseProps} showFileListButton={false} />);
    expect(screen.queryByRole('button', { name: 'リストを拡大表示' })).not.toBeInTheDocument();
  });

  it('hasChanges=false のときリセットボタンが表示されない', () => {
    render(<EditSlotFooter {...baseProps} hasChanges={false} />);
    expect(screen.queryByRole('button', { name: 'リセット' })).not.toBeInTheDocument();
  });

  it('hasChanges=true のときリセットボタンが表示される', () => {
    render(<EditSlotFooter {...baseProps} hasChanges={true} />);
    expect(screen.getByRole('button', { name: 'リセット' })).toBeInTheDocument();
  });

  it('showFileListButton=true のとき Maximize2 表示・クリック → onOpenModal', async () => {
    const onOpenModal = vi.fn();
    render(<EditSlotFooter {...baseProps} showFileListButton={true} onOpenModal={onOpenModal} />);
    const btn = screen.getByRole('button', { name: 'リストを拡大表示' });
    expect(btn).toBeInTheDocument();
    await userEvent.click(btn);
    expect(onOpenModal).toHaveBeenCalledOnce();
  });
});
