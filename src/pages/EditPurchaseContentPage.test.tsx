import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import type { ProcessingInfo } from '../hooks/useProcessingStatus';

const mockUseProcessingStatus = vi.fn<() => ProcessingInfo | null>(() => null);
vi.mock('../hooks/useProcessingStatus', () => ({
  useProcessingStatus: () => mockUseProcessingStatus()
}));

// フォームの初期値は最初に描いた作品から作られる。作品が変わったら作り直されることを、
// 最初に受け取った id を useState に覚えさせて確かめる
const mountedWith: number[] = [];
function useMockEditForm(id: number) {
  const [firstId] = useState(id);
  mountedWith.push(firstId);
  return { isLoading: true, loadError: null, content: null, masterData: null };
}
vi.mock('../hooks/useEditPurchaseForm', () => ({
  useEditPurchaseForm: (id: number) => useMockEditForm(id)
}));

import EditPurchaseContentPage, { PLATFORM_TYPE } from './EditPurchaseContentPage';
import { releaseDateLabelOf } from '../utils/releaseDateLabel';

function renderPage(id = '1') {
  return render(
    <MemoryRouter initialEntries={[`/contents/${id}/edit/purchase`]}>
      <Routes>
        <Route path='/contents/:id/edit/purchase' element={<EditPurchaseContentPage />} />
        <Route path='/contents/:id' element={<div data-testid='detail-page'>詳細ページ</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('EditPurchaseContentPage - 処理中ガード', () => {
  it('処理中でない場合はページを表示する（ローディングスピナー）', () => {
    renderPage();
    expect(screen.queryByTestId('detail-page')).not.toBeInTheDocument();
  });

  it('処理中の場合は詳細ページへリダイレクトする', () => {
    mockUseProcessingStatus.mockReturnValue({
      status: 'uploading',
      progress: 30,
      label: 'アップロード中 30%'
    });
    renderPage('42');
    expect(screen.getByTestId('detail-page')).toBeInTheDocument();
  });
});

// 変更確認モーダル（EditConfirmModal）が表示する日付欄のラベルは、この定数
// （EditContentShell の platformTypeFilter と共有）から FIELD_LABELS.releaseDate を作る。
// PLATFORM_TYPE は文字列リテラルとして export しているので、FIELD_LABELS 自体（オブジェクト）を
// export せずに済む（react-refresh/only-export-components を避ける）
describe('EditPurchaseContentPage - 変更確認の日付欄の呼び名', () => {
  it('買い切りページでは日付欄のラベルが「発売日」になる', () => {
    expect(releaseDateLabelOf(PLATFORM_TYPE)).toBe('発売日');
  });
});

// 本体の入れ替えは、編集ページから新しい本体の編集ページへ置き換えで遷移する。
// 同じルートで :id だけが変わるので、ページを作り直さないと旧本体の作品形式などが残る
// （実機で、記事になった本体の作品形式が「CG集」のまま出た）
/** 本体の入れ替え後と同じく、置き換えで別の作品の編集ページへ移るボタン */
function GoTo({ to }: { to: string }) {
  const navigate = useNavigate();
  const go = () => navigate(to, { replace: true });
  return (
    <button type='button' onClick={go}>
      次の作品へ
    </button>
  );
}

describe('EditPurchaseContentPage - 作品が変わったら作り直す', () => {
  it(':id が変わると、フォームを新しい作品で作り直す', () => {
    // 前のテストの「処理中」が残るとリダイレクトされてページが描かれない
    mockUseProcessingStatus.mockReturnValue(null);
    mountedWith.length = 0;
    render(
      <MemoryRouter initialEntries={['/contents/1/edit/purchase']}>
        <GoTo to='/contents/2/edit/purchase' />
        <Routes>
          <Route path='/contents/:id/edit/purchase' element={<EditPurchaseContentPage />} />
        </Routes>
      </MemoryRouter>
    );
    expect(mountedWith.at(-1)).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: '次の作品へ' }));
    expect(mountedWith.at(-1)).toBe(2);
  });
});
