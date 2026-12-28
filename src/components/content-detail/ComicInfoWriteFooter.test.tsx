import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComicInfoWriteFooter } from './ComicInfoWriteFooter';
import type { useComicInfoWrite } from '../../hooks/useComicInfoWrite';

type Write = ReturnType<typeof useComicInfoWrite>;

function buildWrite(overrides: Partial<Write> = {}): Write {
  return {
    phase: 'idle',
    overwriteForeign: false,
    notice: null,
    error: null,
    result: null,
    begin: vi.fn(),
    cancel: vi.fn(),
    setOverwriteForeign: vi.fn(),
    write: vi.fn(),
    reset: vi.fn(),
    ...overrides
  };
}

describe('ComicInfoWriteFooter', () => {
  it('idle: 「cbz に書き込む」を出し、押すと begin が呼ばれる', async () => {
    const write = buildWrite({ phase: 'idle' });
    render(<ComicInfoWriteFooter existing='none' write={write} />);
    await userEvent.click(screen.getByRole('button', { name: 'cbz に書き込む' }));
    expect(write.begin).toHaveBeenCalledTimes(1);
  });

  it('confirm（existing が none）: 警告文と キャンセル/書き込む を出し、CheckCard は出さない', async () => {
    const write = buildWrite({ phase: 'confirm' });
    render(<ComicInfoWriteFooter existing='none' write={write} />);
    expect(
      screen.getByText(
        'cbz を作り直して ComicInfo.xml を差し替えます。既存の ComicInfo.xml は置き換わります。'
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    const writeButton = screen.getByRole('button', { name: '書き込む' });
    expect(writeButton).not.toBeDisabled();
    await userEvent.click(writeButton);
    expect(write.write).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(write.cancel).toHaveBeenCalledTimes(1);
  });

  it('confirm（existing が foreign）: CheckCard を出し、チェック無しは書き込む disabled', async () => {
    const write = buildWrite({ phase: 'confirm', overwriteForeign: false });
    render(<ComicInfoWriteFooter existing='foreign' write={write} />);
    const checkbox = screen.getByRole('checkbox', {
      name: '他のツールが作った ComicInfo.xml を上書きする'
    });
    expect(checkbox).not.toBeChecked();
    expect(screen.getByRole('button', { name: '書き込む' })).toBeDisabled();
    await userEvent.click(checkbox);
    expect(write.setOverwriteForeign).toHaveBeenCalledWith(true);
  });

  it('confirm（existing が foreign かつチェック済み）: 書き込む が有効になる', () => {
    const write = buildWrite({ phase: 'confirm', overwriteForeign: true });
    render(<ComicInfoWriteFooter existing='foreign' write={write} />);
    expect(screen.getByRole('button', { name: '書き込む' })).not.toBeDisabled();
  });

  it('confirm: notice があれば警告枠で出す', () => {
    const write = buildWrite({ phase: 'confirm', notice: 'スキップしました' });
    render(<ComicInfoWriteFooter existing='none' write={write} />);
    expect(screen.getByText('スキップしました')).toBeInTheDocument();
  });

  it('writing: スピナーと文言を出し、ボタンは出さない', () => {
    const write = buildWrite({ phase: 'writing' });
    render(<ComicInfoWriteFooter existing='none' write={write} />);
    expect(screen.getByText('書き込んでいます…')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('done: 「書き込みました」を出す', () => {
    const write = buildWrite({ phase: 'done' });
    render(<ComicInfoWriteFooter existing='none' write={write} />);
    expect(screen.getByText('書き込みました')).toBeInTheDocument();
  });

  it('error: 文言と「戻る」を出し、押すと reset が呼ばれる', async () => {
    const write = buildWrite({ phase: 'error', error: '書き込みに失敗しました' });
    render(<ComicInfoWriteFooter existing='none' write={write} />);
    expect(screen.getByText('書き込みに失敗しました')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '戻る' }));
    expect(write.reset).toHaveBeenCalledTimes(1);
  });
});
