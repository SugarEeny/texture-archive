import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditFileSlotPanel } from './EditFileSlotPanel';
import type { ExistingEditSlot } from '../../hooks/useEditFileSlots';

const mainSlot: ExistingEditSlot = {
  kind: 'existing-main',
  id: 'main',
  label: 'メインスロット',
  files: [{ fileIndex: 0, fileName: 'main.cbz', length: null, fileSize: null }],
  markedForDeletion: false
};

const variantSlot: ExistingEditSlot = {
  kind: 'existing-variant',
  id: 'variant_10',
  contentId: 10,
  label: 'DLC1',
  files: [],
  markedForDeletion: false
};

describe('EditFileSlotPanel', () => {
  it('メインスロットとバリアントスロットを表示する', () => {
    render(
      <EditFileSlotPanel
        existingSlots={[mainSlot, variantSlot]}
        onMarkForDeletion={vi.fn()}
        onRestoreVariant={vi.fn()}
      />
    );
    expect(screen.getByText('メインスロット')).toBeInTheDocument();
    expect(screen.getByText('DLC1')).toBeInTheDocument();
  });

  it('バリアントスロットに削除ボタンを表示する', () => {
    render(
      <EditFileSlotPanel
        existingSlots={[mainSlot, variantSlot]}
        onMarkForDeletion={vi.fn()}
        onRestoreVariant={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /削除/ })).toBeInTheDocument();
  });

  it('メインスロットには削除ボタンを表示しない', () => {
    render(
      <EditFileSlotPanel
        existingSlots={[mainSlot]}
        onMarkForDeletion={vi.fn()}
        onRestoreVariant={vi.fn()}
      />
    );
    expect(screen.queryByRole('button', { name: /削除/ })).not.toBeInTheDocument();
  });

  it('削除ボタンをクリックすると onMarkForDeletion が呼ばれる', async () => {
    const onMark = vi.fn();
    render(
      <EditFileSlotPanel
        existingSlots={[mainSlot, variantSlot]}
        onMarkForDeletion={onMark}
        onRestoreVariant={vi.fn()}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /削除/ }));
    expect(onMark).toHaveBeenCalledWith(10);
  });

  it('削除マーク済みスロットはラベルがオレンジ打ち消し線スタイル', () => {
    const markedSlot = { ...variantSlot, markedForDeletion: true };
    render(
      <EditFileSlotPanel
        existingSlots={[mainSlot, markedSlot]}
        onMarkForDeletion={vi.fn()}
        onRestoreVariant={vi.fn()}
      />
    );
    const label = screen.getByText('DLC1');
    // OR で書くと片方が欠けても通ってしまい、色の回帰を検出できない。個別に見る
    expect(label.className).toContain('text-warning');
    expect(label.className).toContain('line-through');
  });

  it('削除マーク済みスロットに復元ボタンを表示する', () => {
    const markedSlot = { ...variantSlot, markedForDeletion: true };
    render(
      <EditFileSlotPanel
        existingSlots={[mainSlot, markedSlot]}
        onMarkForDeletion={vi.fn()}
        onRestoreVariant={vi.fn()}
      />
    );
    expect(screen.getByRole('button', { name: /復元/ })).toBeInTheDocument();
  });

  it('復元ボタンをクリックすると onRestoreVariant が呼ばれる', async () => {
    const onRestore = vi.fn();
    const markedSlot = { ...variantSlot, markedForDeletion: true };
    render(
      <EditFileSlotPanel
        existingSlots={[mainSlot, markedSlot]}
        onMarkForDeletion={vi.fn()}
        onRestoreVariant={onRestore}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /復元/ }));
    expect(onRestore).toHaveBeenCalledWith(10);
  });
});
