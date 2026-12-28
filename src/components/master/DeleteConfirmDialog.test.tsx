import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { DeleteConfirmDialog } from './DeleteConfirmDialog';

async function renderDialog(props: Partial<React.ComponentProps<typeof DeleteConfirmDialog>> = {}) {
  const onOpenChange = vi.fn();
  const onConfirm = vi.fn();
  await act(async () => {
    render(
      <DeleteConfirmDialog
        open={true}
        onOpenChange={onOpenChange}
        entityName='プレミアム'
        onConfirm={onConfirm}
        {...props}
      />
    );
  });
  return { onOpenChange, onConfirm };
}

describe('DeleteConfirmDialog', () => {
  // 編集ダイアログの上に重ねて開くので、下のダイアログごと暗くなる層を使う
  it('重ねて開く層（stacked）で開く', async () => {
    await renderDialog();
    expect(screen.getByTestId('unified-modal-backdrop')).toHaveClass('z-[72]');
    expect(screen.getByTestId('unified-modal-viewport')).toHaveClass('z-[74]');
  });

  // 下の編集ダイアログが既にぼかしを掛けているので、重ねたときに二重にぼかさない
  it('背景は暗くするだけでぼかさない', async () => {
    await renderDialog();
    const backdrop = screen.getByTestId('unified-modal-backdrop');
    expect(backdrop).toHaveClass('bg-black/20');
    expect(backdrop).not.toHaveClass('backdrop-blur-sm');
  });

  it('対象名を出し、「削除する」で onConfirm と閉じる', async () => {
    const { onOpenChange, onConfirm } = await renderDialog();
    expect(screen.getByText('「プレミアム」')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '削除する' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('「キャンセル」では onConfirm を呼ばずに閉じる', async () => {
    const { onOpenChange, onConfirm } = await renderDialog();
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('usageCount > 0 なら紐付けの解除を伝える / 0 なら出さない', async () => {
    await renderDialog({ usageCount: 3 });
    expect(screen.getByText('3件の作品への紐付けも解除されます。')).toBeInTheDocument();
  });

  it('usageCount が 0 なら紐付けの文を出さない', async () => {
    await renderDialog({ usageCount: 0 });
    expect(screen.queryByText(/紐付けも解除されます/)).not.toBeInTheDocument();
  });

  // 削除はゴミ箱の作品からも紐付けを外すので、件数はゴミ箱込みのまま内数を添える（タグだけが渡す）
  it('trashedCount > 0 なら紐付けの件数にゴミ箱の内数を添える', async () => {
    await renderDialog({ usageCount: 12, trashedCount: 1 });
    expect(
      screen.getByText('12件の作品への紐付けも解除されます（うちゴミ箱 1件）。')
    ).toBeInTheDocument();
  });

  it('trashedCount が 0 なら内数を添えない', async () => {
    await renderDialog({ usageCount: 3, trashedCount: 0 });
    expect(screen.getByText('3件の作品への紐付けも解除されます。')).toBeInTheDocument();
  });

  it('description を出す', async () => {
    await renderDialog({ description: '過去の支出集計も変わります' });
    expect(screen.getByText('過去の支出集計も変わります')).toBeInTheDocument();
  });

  // 警告の注記は任意。既存の呼び出し（notice なし）は何も増えない
  it('notice を渡すと警告色の枠で出し、渡さなければ出ない', async () => {
    await renderDialog({ notice: '元の決済 3 件は未取り込みに戻ります。' });
    const notice = screen.getByText('元の決済 3 件は未取り込みに戻ります。');
    expect(notice).toHaveClass('text-warning', 'border-warning');
  });

  it('notice が無ければ警告の注記は出ない', async () => {
    await renderDialog();
    expect(screen.queryByTestId('delete-confirm-notice')).not.toBeInTheDocument();
  });
});
