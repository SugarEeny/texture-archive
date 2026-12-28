import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PromoteToMainDialog } from './PromoteToMainDialog';
import type { PromoteRequest } from '../../hooks/contents/usePromoteToMain';

const REQUEST: PromoteRequest = {
  targetId: 3,
  items: [
    {
      id: 1,
      isMain: true,
      title: '放課後の秘密 第1巻',
      label: null,
      typeName: '漫画',
      summary: '120 ページ'
    },
    { id: 2, isMain: false, title: 'x', label: '描き下ろし差分', typeName: 'CG集', summary: '' },
    { id: 3, isMain: false, title: 'y', label: '制作メモ', typeName: '記事', summary: '' }
  ]
};

function renderDialog(over: Partial<React.ComponentProps<typeof PromoteToMainDialog>> = {}) {
  const props = {
    request: REQUEST,
    submitting: false,
    error: null,
    onConfirm: vi.fn(),
    onClose: vi.fn(),
    ...over
  };
  render(<PromoteToMainDialog {...props} />);
  return props;
}

describe('PromoteToMainDialog', () => {
  it('request が null なら何も出さない', () => {
    renderDialog({ request: null });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('見出しに新本体の名前、補足に旧本体が差分 1 になることを出す', () => {
    renderDialog();
    expect(screen.getByText('「制作メモ」を本体にしますか？')).toBeInTheDocument();
    expect(
      screen.getByText('現在の本体「放課後の秘密 第1巻」は差分 1 になります')
    ).toBeInTheDocument();
  });

  it('入れ替え前後の並びと、末尾の注記（新本体のサムネイルと作品形式）を出す', () => {
    renderDialog();
    expect(screen.getByText('入れ替え前')).toBeInTheDocument();
    expect(screen.getByText('入れ替え後')).toBeInTheDocument();
    expect(screen.getAllByText('差分 2').length).toBe(2);
    expect(
      screen.getByText('一覧のカードは「制作メモ」のサムネイルと作品形式で表示されます。')
    ).toBeInTheDocument();
  });

  it('「本体にする」で onConfirm、「キャンセル」で onClose', async () => {
    const props = renderDialog();
    await userEvent.click(screen.getByRole('button', { name: '本体にする' }));
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  it('送信中はボタンが無効になり「入れ替え中…」と出る', () => {
    renderDialog({ submitting: true });
    expect(screen.getByRole('button', { name: '入れ替え中…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'キャンセル' })).toBeDisabled();
  });

  it('エラーは alert で出し、ダイアログは開いたまま', () => {
    renderDialog({ error: '実体の貸し借りがある作品は入れ替えられません' });
    expect(screen.getByRole('alert')).toHaveTextContent(
      '実体の貸し借りがある作品は入れ替えられません'
    );
    expect(screen.getByRole('button', { name: '本体にする' })).toBeEnabled();
  });

  it('対象が家族に無ければ何も出さない', () => {
    renderDialog({ request: { ...REQUEST, targetId: 99 } });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('failedCount があれば警告を出し、入れ替えボタンは無く「閉じる」だけ', async () => {
    const props = renderDialog({ failedCount: 2 });
    expect(screen.getByRole('status')).toHaveTextContent(
      '記事 2 件の本文の参照を張り替えられませんでした'
    );
    expect(screen.queryByRole('button', { name: '本体にする' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });
});
