import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { unknownPathRoute } from './UnknownPathRedirect';

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>ホーム</p> },
      { path: '/contents', element: <p>作品一覧</p> },
      unknownPathRoute
    ],
    { initialEntries: [path] }
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('unknownPathRoute', () => {
  // 初回セットアップ画面は URL を問わず出るので、/setup で作るとログイン直後に存在しない
  // ルートを描いて React Router の開発者向けエラー画面になっていた（TrueNAS で実際に起きた）
  it('知らない URL はホームへ置き換えで移る', async () => {
    const router = renderAt('/setup');
    expect(await screen.findByText('ホーム')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/');
    // 戻るで知らない URL に戻らないよう、履歴を積まずに置き換える
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('知っている URL はそのまま', async () => {
    renderAt('/contents');
    expect(await screen.findByText('作品一覧')).toBeInTheDocument();
  });
});
