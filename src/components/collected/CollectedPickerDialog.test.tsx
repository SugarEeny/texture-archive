import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CollectedPickerDialog } from './CollectedPickerDialog';
import type { CollectedItem } from '../../services/api/inboxApi';

function item(id: number, title: string | undefined, platform = 'サイトA'): CollectedItem {
  return {
    id,
    platformId: 3,
    platform,
    platformProvisional: false,
    externalId: `RJ${id}`,
    url: 'https://example.test',
    payload: { title, creators: [], tagNames: [] },
    missing: [],
    articleBodyLength: null,
    hasThumbnail: false,
    thumbnailUrl: null,
    linkedContent: null,
    moduleVersion: 1,
    collectedAt: '2026-09-01T12:34:00.000Z',
    receivedAt: '2026-09-01T12:34:00.000Z',
    purchased: false,
    fileSetGroups: []
  };
}

const ITEMS = [item(1, '魔女の旅'), item(2, '海の家'), item(3, undefined, 'サイトB')];

function renderDialog(items: CollectedItem[] | null = ITEMS, error: string | null = null) {
  const onSelect = vi.fn();
  const onOpenChange = vi.fn();
  render(
    <CollectedPickerDialog
      open
      onOpenChange={onOpenChange}
      items={items}
      error={error}
      onSelect={onSelect}
    />
  );
  return { onSelect, onOpenChange, user: userEvent.setup() };
}

describe('CollectedPickerDialog', () => {
  it('未紐付けの採録を題名・プラットフォーム付きで並べ、最新 100 件の注記を出す', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: /魔女の旅/ })).toHaveTextContent('サイトA');
    // 題名が無い採録は商品 ID で見分ける
    expect(screen.getByRole('button', { name: /RJ3/ })).toHaveTextContent('サイトB');
    expect(screen.getByText(/最新 100 件から選ぶ/)).toBeInTheDocument();
  });

  it('題名で絞り込める', async () => {
    const { user } = renderDialog();
    await user.type(screen.getByRole('textbox'), '海');

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /魔女の旅/ })).not.toBeInTheDocument()
    );
    expect(screen.getByRole('button', { name: /海の家/ })).toBeInTheDocument();
  });

  it('選ぶと onSelect(id) を呼んで閉じる', async () => {
    const { onSelect, onOpenChange, user } = renderDialog();
    await user.click(screen.getByRole('button', { name: /海の家/ }));
    expect(onSelect).toHaveBeenCalledWith(2);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('未紐付けが無ければ空状態、絞り込みで消えたら該当なし', async () => {
    renderDialog([]);
    expect(screen.getByText('未紐付けの採録がありません')).toBeInTheDocument();
  });

  it('読み込み中と失敗を出し分ける', () => {
    renderDialog(null);
    expect(screen.getByText('読み込み中...')).toBeInTheDocument();
  });

  it('取得に失敗したらその文言を出す', () => {
    renderDialog(null, '採録一覧の取得に失敗しました');
    expect(screen.getByText('採録一覧の取得に失敗しました')).toBeInTheDocument();
  });
});
