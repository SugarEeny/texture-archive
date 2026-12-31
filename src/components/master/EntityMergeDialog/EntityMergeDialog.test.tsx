import { describe, it, expect, vi } from 'vitest';
import { render, screen, act, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EntityMergeDialog } from './EntityMergeDialog';
import type { MergeCandidateEntity } from '@/utils/entityMerge';
import type { EntityMergeKind, EntityMergePreview } from '@/services/api';

function entity(overrides: Partial<MergeCandidateEntity> & { id: number; name: string }) {
  return { usageCount: 0, aliases: [], ...overrides };
}

const FROM = entity({ id: 1, name: 'やまだ太郎' });
const OTHER = entity({
  id: 2,
  name: '山田太郎',
  usageCount: 3,
  distinguishingText: 'イラストレーター'
});
const SAME_NAME_OTHER = entity({ id: 3, name: 'やまだ太郎', usageCount: 1 });

function makePreview(overrides: Partial<EntityMergePreview> = {}): EntityMergePreview {
  return {
    from: { id: FROM.id, name: FROM.name, distinguishingText: null },
    to: { id: OTHER.id, name: OTHER.name, distinguishingText: null },
    finalName: OTHER.name,
    newAliases: [FROM.name],
    counts: { contents: 3, favorites: 1, links: 2, plans: 0, aliases: 0 },
    ...overrides
  };
}

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  kind: 'creator' as EntityMergeKind,
  from: FROM,
  candidates: [OTHER, SAME_NAME_OTHER],
  onPreview: vi.fn().mockResolvedValue(makePreview()),
  onApply: vi.fn().mockResolvedValue(makePreview())
};

async function renderDialog(
  props: Partial<typeof defaultProps & { initialToId: number; layer: 'stacked' }> = {}
) {
  const merged = { ...defaultProps, ...props };
  await act(async () => {
    render(<EntityMergeDialog {...merged} />);
  });
  return merged;
}

const previewButton = () => screen.getByRole('button', { name: '件数を確認' });
const applyButton = () => screen.getByRole('button', { name: '統合する' });
const cancelButton = () => screen.getByRole('button', { name: 'キャンセル' });

// 名前ラジオ（MergeNameChoice）にも同じ名前の項目が出うるため、候補一覧の radiogroup に絞って選ぶ
function candidateGroup() {
  return within(screen.getByRole('radiogroup', { name: '統合する相手' }));
}

function nameChoiceGroup(heading: string) {
  return within(screen.getByRole('radiogroup', { name: heading }));
}

async function selectCandidate(name: string) {
  await userEvent.click(candidateGroup().getByRole('radio', { name }));
}

/** pointerdown が Radix の外側クリック dismiss 判定に使われる（UnifiedModal.test.tsx と同じ手法） */
function pointerDownOutside() {
  return act(async () => {
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.pointerDown(document.body, { button: 0, ctrlKey: false, pointerType: 'mouse' });
  });
}

describe('EntityMergeDialog', () => {
  it('alertdialog として描画される', async () => {
    await renderDialog();
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
  });

  it('open=false のとき内容が表示されない', async () => {
    await renderDialog({ open: false });
    expect(screen.queryByText('クリエイターを統合')).not.toBeInTheDocument();
  });

  it('種別ごとの見出しが出る', async () => {
    await renderDialog({ kind: 'publisher' });
    expect(screen.getByText('パブリッシャーを統合')).toBeInTheDocument();
  });

  it('背景クリックでは閉じない', async () => {
    const onOpenChange = vi.fn();
    await renderDialog({ onOpenChange });
    await pointerDownOutside();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('候補の区別用テキストが見える', async () => {
    await renderDialog();
    expect(screen.getByText(/イラストレーター/)).toBeInTheDocument();
  });

  it('相手を選ぶまで両方のボタンが無効', async () => {
    await renderDialog();
    expect(previewButton()).toBeDisabled();
    expect(applyButton()).toBeDisabled();
  });

  it('相手を選ぶと「件数を確認」だけ有効になる', async () => {
    await renderDialog();
    await selectCandidate('山田太郎');
    expect(previewButton()).toBeEnabled();
    expect(applyButton()).toBeDisabled();
  });

  it('下見が成功すると「統合する」が有効になる', async () => {
    await renderDialog();
    await selectCandidate('山田太郎');
    await userEvent.click(previewButton());
    expect(await screen.findByRole('button', { name: '統合する' })).toBeEnabled();
  });

  it('ボタンはスクロールする本文の外に残り、下見の件数は見える位置まで動かす', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    await renderDialog();
    await selectCandidate('山田太郎');
    scroll.mockClear();
    await userEvent.click(previewButton());
    expect(applyButton()).toBeEnabled();
    const body = screen.getByTestId('modal-scroll-body');
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(body).toContainElement(scroll.mock.instances[0] as unknown as HTMLElement);
    expect(body).not.toContainElement(applyButton());
    scroll.mockRestore();
  });

  it('下見が失敗（409 等）すると「統合する」は無効のままエラーが出る', async () => {
    const onPreview = vi.fn().mockRejectedValue(new Error('同じ名前の購読プランが両方にあります'));
    await renderDialog({ onPreview });
    await selectCandidate('山田太郎');
    await userEvent.click(previewButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '同じ名前の購読プランが両方にあります'
    );
    expect(applyButton()).toBeDisabled();
  });

  it('下見 → 実行で onApply が呼ばれ、成功すると onOpenChange(false)', async () => {
    const onOpenChange = vi.fn();
    const onApply = vi.fn().mockResolvedValue(makePreview());
    await renderDialog({ onOpenChange, onApply });
    await selectCandidate('山田太郎');
    await userEvent.click(previewButton());
    await screen.findByRole('button', { name: '統合する' });
    await userEvent.click(applyButton());
    expect(onApply).toHaveBeenCalledWith({ fromId: FROM.id, toId: OTHER.id, keepName: 'to' });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('実行が失敗するとエラーが出て閉じない', async () => {
    const onOpenChange = vi.fn();
    const onApply = vi.fn().mockRejectedValue(new Error('統合に失敗しました'));
    await renderDialog({ onOpenChange, onApply });
    await selectCandidate('山田太郎');
    await userEvent.click(previewButton());
    await screen.findByRole('button', { name: '統合する' });
    await userEvent.click(applyButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('統合に失敗しました');
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it('キャンセルを押すと onOpenChange(false) が呼ばれる', async () => {
    const onOpenChange = vi.fn();
    await renderDialog({ onOpenChange });
    await userEvent.click(cancelButton());
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('同名の相手を選ぶと名前ラジオが出ない', async () => {
    await renderDialog();
    await selectCandidate('やまだ太郎');
    expect(screen.queryByText('どちらの名前を正にするか')).not.toBeInTheDocument();
  });

  it('名前が違う相手を選ぶと名前ラジオが出て、既定は相手（to）の名前', async () => {
    await renderDialog();
    await selectCandidate('山田太郎');
    expect(screen.getByText('どちらの名前を正にするか')).toBeInTheDocument();
    expect(
      nameChoiceGroup('どちらの名前を正にするか').getByRole('radio', {
        name: /山田太郎/,
        checked: true
      })
    ).toBeInTheDocument();
  });
});

describe('EntityMergeDialog: 相手が決まっている入口', () => {
  it('相手を選んだ状態で開き、件数を確認するまでは統合できない', async () => {
    const { onPreview } = await renderDialog({ initialToId: OTHER.id, layer: 'stacked' });
    expect(candidateGroup().getByRole('radio', { name: OTHER.name })).toBeChecked();
    expect(applyButton()).toBeDisabled();
    expect(screen.getByTestId('unified-modal-viewport')).toHaveClass('z-[74]');

    await userEvent.click(previewButton());
    expect(onPreview).toHaveBeenLastCalledWith({ fromId: FROM.id, toId: OTHER.id, keepName: 'to' });
    expect(applyButton()).toBeEnabled();
  });
});
