import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Dialog } from '@/components/ui/dialog';
import { FileListHeader } from './FileListHeader';

// DialogTitle は Dialog の文脈が要る
function setup(over: Partial<React.ComponentProps<typeof FileListHeader>> = {}) {
  const h = { onBack: vi.fn(), onClose: vi.fn() };
  render(
    <Dialog open>
      <FileListHeader count={6} pane='list' {...h} {...over} />
    </Dialog>
  );
  return h;
}

describe('FileListHeader', () => {
  it('「ファイル一覧」と件数・閉じるボタン', async () => {
    const h = setup();
    expect(screen.getByRole('heading', { name: 'ファイル一覧' })).toBeInTheDocument();
    expect(screen.getByText('6 ファイル')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(h.onClose).toHaveBeenCalled();
  });

  it('一覧面には戻るボタンが無い', () => {
    setup();
    expect(screen.queryByRole('button', { name: '一覧へ戻る' })).not.toBeInTheDocument();
  });

  it('プレビュー面（SP）: 戻るボタンとファイル名を出し、戻るで onBack・タイトルは SP でだけ視覚的に隠す', async () => {
    const h = setup({ pane: 'preview', previewName: '第01話.mp4' });
    expect(screen.getByText('第01話.mp4')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ファイル一覧' }).className).toContain(
      'max-sm:sr-only'
    );
    await userEvent.click(screen.getByRole('button', { name: '一覧へ戻る' }));
    expect(h.onBack).toHaveBeenCalled();
  });
});
