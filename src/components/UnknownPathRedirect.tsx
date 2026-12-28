import { Navigate, type RouteObject } from 'react-router-dom';

/**
 * どのルートにも当たらない URL はホームへ置き換えで移す。
 * 無いと React Router の開発者向けエラー画面（404）が出る。初回セットアップ画面は URL を問わず
 * 出るため、`/setup` などで管理者を作るとログイン直後にこの画面になっていた。
 */
export const unknownPathRoute: RouteObject = {
  path: '*',
  element: <Navigate to='/' replace />
};
