import { describe, it, expect, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createBrowserRouter, useLocation } from 'react-router-dom';
import { useState } from 'react';
import { UnifiedModal } from '../UnifiedModal';
import { UnsavedChangesModal } from './UnsavedChangesModal';
import { useUnsavedChangesGuard } from '../../hooks/useUnsavedChangesGuard';

// 実ブラウザ履歴を使うルーターで、フォームが汚れた状態のモーダルを戻るで閉じても、
// 未保存ガード（useBlocker）のダイアログが出ず URL も変わらないことを確かめる結合テスト
function FormPage() {
  const location = useLocation();
  const [modalOpen, setModalOpen] = useState(false);
  const guard = useUnsavedChangesGuard({ isDirty: true, collectCarryover: undefined });
  return (
    <div>
      <span data-testid='path'>{location.pathname}</span>
      <button onClick={() => setModalOpen(true)}>モーダルを開く</button>
      <UnifiedModal open={modalOpen} onOpenChange={setModalOpen}>
        <p>確認モーダル</p>
      </UnifiedModal>
      <UnsavedChangesModal
        open={guard.isBlocked}
        destinationKind={guard.destinationKind}
        onCancel={guard.cancel}
        onLeave={guard.proceed}
        onLeaveWithCarryover={guard.proceedWithCarryover}
      />
    </div>
  );
}

describe('未保存ガードとモーダルの戻る', () => {
  beforeEach(() => {
    window.history.pushState({}, '', '/contents/add/purchase');
  });

  it('汚れたフォームでモーダルを開いて戻ると、モーダルだけ閉じてガードも URL も動かない', async () => {
    const router = createBrowserRouter([{ path: '*', element: <FormPage /> }]);
    render(<RouterProvider router={router} />);

    act(() => screen.getByRole('button', { name: 'モーダルを開く' }).click());
    expect(await screen.findByText('確認モーダル')).toBeInTheDocument();

    act(() => window.history.back());

    await waitFor(() => expect(screen.queryByText('確認モーダル')).not.toBeInTheDocument());
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(screen.queryByText('入力内容が破棄されます')).not.toBeInTheDocument();
    expect(screen.queryByText('入力中の項目を引き継ぎますか？')).not.toBeInTheDocument();
    expect(screen.getByTestId('path')).toHaveTextContent('/contents/add/purchase');
    expect(window.location.pathname).toBe('/contents/add/purchase');
  });
});
