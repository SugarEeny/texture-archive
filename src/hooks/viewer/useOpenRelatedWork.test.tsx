// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import type { RelationWork } from '../../types/contentRelation';
import { useOpenRelatedWork } from './useOpenRelatedWork';
import { useViewerExitGuard } from './useViewerExitGuard';

const work: RelationWork = {
  id: 2,
  title: '相手',
  thumbnailUrl: null,
  contentTypeId: 'novel',
  platformName: null,
  volNumber: null,
  progressPercent: 0,
  isCompleted: false,
  uploadState: null
};

function Viewer() {
  const id = Number(useParams().id);
  const close = useViewerExitGuard(id, false);
  const open = useOpenRelatedWork(() => ({ pos: '120', restart: null }));
  return (
    <>
      <p>viewer {id}</p>
      <button onClick={() => open(work)}>open</button>
      <button onClick={close}>close</button>
    </>
  );
}

function renderAt(url: string, idx: number) {
  window.history.replaceState({ idx }, '', url);
  render(
    <BrowserRouter>
      <Routes>
        <Route path='/contents/:id/view' element={<Viewer />} />
        <Route path='/contents/:id' element={<p>detail</p>} />
      </Routes>
    </BrowserRouter>
  );
}

const location = () => window.location.pathname + window.location.search;
const goBack = async () => {
  await act(async () => {
    window.history.back();
  });
};

afterEach(() => {
  window.history.replaceState({ idx: 0 }, '', '/');
});

describe('useOpenRelatedWork', () => {
  it('直リンクから開いても、戻ると元の作品の位置へ戻る（詳細へ飛ばされない）', async () => {
    renderAt('/contents/1/view?restart=1', 0);
    fireEvent.click(screen.getByText('open'));
    expect(location()).toBe('/contents/2/view');
    expect(screen.getByText('viewer 2')).toBeInTheDocument();

    await goBack();
    await waitFor(() => expect(screen.getByText('viewer 1')).toBeInTheDocument());
    expect(location()).toBe('/contents/1/view?pos=120');
  });

  it('通常の遷移では、相手のビューアーの「閉じる」でも元の作品へ戻る', async () => {
    renderAt('/contents/1/view', 3);
    fireEvent.click(screen.getByText('open'));
    await act(async () => {
      fireEvent.click(screen.getByText('close'));
    });
    await waitFor(() => expect(location()).toBe('/contents/1/view?pos=120'));
    expect(screen.getByText('viewer 1')).toBeInTheDocument();
  });
});
