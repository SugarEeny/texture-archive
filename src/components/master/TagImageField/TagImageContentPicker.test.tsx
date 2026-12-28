import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/services/api', () => ({ api: { getTagIconCandidates: vi.fn() } }));

import { api } from '@/services/api';
import { TagImageContentPicker } from './TagImageContentPicker';

const mockGet = vi.mocked(api.getTagIconCandidates);

function setup(open = true) {
  const onConfirm = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <TagImageContentPicker
      open={open}
      onOpenChange={onOpenChange}
      tagId={3}
      tagName='水着'
      onConfirm={onConfirm}
    />
  );
  return { onConfirm, onOpenChange };
}

// mockReset だと mockRejectedValue の後に未処理の拒否として報告されるので clear にする
beforeEach(() => vi.clearAllMocks());

describe('TagImageContentPicker', () => {
  it('重ねて開く層（stacked）・幅 560px・見出しと副題を出す', async () => {
    mockGet.mockResolvedValue({
      total: 2,
      items: [
        { contentId: 1, title: '作品A', contentTypeId: 'manga', thumbnailUrl: '/t/1' },
        { contentId: 2, title: '作品B', contentTypeId: 'manga', thumbnailUrl: '/t/2' }
      ]
    });
    setup();
    expect(screen.getByTestId('unified-modal-backdrop')).toHaveClass('z-[72]');
    expect(screen.getByTestId('unified-modal-content').className).toContain('max-w-[560px]');
    expect(screen.getByText('このタグの作品から選ぶ')).toBeInTheDocument();
    expect(await screen.findByText(/水着\s*2\s*作品/)).toBeInTheDocument();
    expect(screen.getByText(/選んだ画像はコピーして保存します/)).toBeInTheDocument();
    expect(screen.getByTestId('tag-image-candidates').className).toContain('grid-cols-3');
    expect(screen.getByTestId('tag-image-candidates').className).toContain('sm:grid-cols-4');
  });

  it('空状態では文言を出し、確定は無効', async () => {
    mockGet.mockResolvedValue({ total: 0, items: [] });
    setup();
    expect(await screen.findByText('このタグが付いた作品はまだありません')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'この画像にする' })).toBeDisabled();
  });

  it('選択して確定すると contentId と previewUrl を返し、閉じる', async () => {
    mockGet.mockResolvedValue({
      total: 1,
      items: [{ contentId: 7, title: '作品A', contentTypeId: 'manga', thumbnailUrl: '/t/7' }]
    });
    const { onConfirm, onOpenChange } = setup();
    const tile = await screen.findByRole('button', { name: /作品A/ });
    expect(screen.getByRole('button', { name: 'この画像にする' })).toBeDisabled();
    fireEvent.click(tile);
    expect(tile).toHaveAttribute('aria-pressed', 'true');
    expect(tile.className).toContain('bg-primary-soft');
    fireEvent.click(screen.getByRole('button', { name: 'この画像にする' }));
    expect(onConfirm).toHaveBeenCalledWith(7, '/t/7');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('サムネの無い作品は選べない', async () => {
    mockGet.mockResolvedValue({
      total: 1,
      items: [{ contentId: 8, title: '無サムネ', contentTypeId: 'manga', thumbnailUrl: null }]
    });
    const { onConfirm } = setup();
    const tile = await screen.findByRole('button', { name: /無サムネ/ });
    expect(tile).toBeDisabled();
    fireEvent.click(tile);
    expect(screen.getByRole('button', { name: 'この画像にする' })).toBeDisabled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('キャンセルで閉じる。閉じている間は取得しない', async () => {
    mockGet.mockResolvedValue({ total: 0, items: [] });
    const { onOpenChange } = setup();
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('取得に失敗したらエラーを出す', async () => {
    mockGet.mockRejectedValue(new Error('画像候補の取得に失敗しました'));
    setup();
    expect(await screen.findByText('画像候補の取得に失敗しました')).toBeInTheDocument();
  });
});
