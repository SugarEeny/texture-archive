// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { createWriteGuard, isUserWritablePath } from './writeGuard';

const makeRes = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn() }) as unknown as Response;

const run = (method: string, url: string, role: string) => {
  const guard = createWriteGuard();
  const req = {
    method,
    // Express の req.path は mount 位置からの相対パス。/api マウント下では '/contents/1' 等
    path: url,
    user: { id: 'u1', username: 'x', role }
  } as unknown as Request;
  const res = makeRes();
  const next = vi.fn() as unknown as NextFunction;
  guard(req, res, next);
  return { res, next };
};

describe('createWriteGuard', () => {
  it('GET / HEAD は role を問わず素通しする', () => {
    for (const method of ['GET', 'HEAD']) {
      const { res, next } = run(method, '/contents', 'user');
      expect(next).toHaveBeenCalled();
      expect(res.status).not.toHaveBeenCalled();
    }
  });

  it('admin はあらゆる書き込みを通す', () => {
    const { res, next } = run('DELETE', '/contents/1/permanent', 'admin');
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  // 閲覧専用モデル: user は作品もマスタも書き換えられない
  it.each([
    ['POST', '/contents'],
    ['PUT', '/contents/1'],
    ['DELETE', '/contents/1'],
    ['DELETE', '/contents/1/permanent'],
    ['POST', '/contents/batch-delete'],
    ['PUT', '/contents/1/restore'],
    ['POST', '/contents/1/finalize'],
    ['POST', '/contents/1/thumbnail'],
    ['POST', '/platforms'],
    ['PUT', '/tags/1'],
    ['DELETE', '/creators/1'],
    ['POST', '/publishers'],
    ['POST', '/series'],
    ['DELETE', '/tag-categories/1'],
    ['PATCH', '/subscription-plans/1'],
    ['POST', '/price-records'],
    ['POST', '/upload-plain'],
    ['PUT', '/contents/1/page-annotations'],
    ['PUT', '/contents/1/moment-annotations'],
    ['PUT', '/settings/video'],
    ['PUT', '/settings/completion-lists'],
    ['PUT', '/settings/contents-view'],
    // 集計の意味（日境界・読了閾値）を決めるサーバー全体の設定なので admin 限定。
    // 個人設定は別パス（/settings/user-stats）にしてあり、権限差をパスで分けている
    ['PUT', '/settings/stats']
  ])('user の %s %s は 403', (method, url) => {
    const { res, next } = run(method, url, 'user');
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  // user 自身の視聴状態だけは書ける（＝方式Aの個人状態）
  it.each([
    ['PUT', '/contents/1/progress'],
    ['PUT', '/contents/1/video/progress'],
    ['POST', '/contents/1/bookmarks'],
    ['PATCH', '/contents/1/bookmarks/5'],
    ['DELETE', '/contents/1/bookmarks/5'],
    // v15 でユーザー個人の設定になった
    ['PUT', '/settings/viewer'],
    ['PUT', '/settings/views'],
    // 統計を記録するかどうかの個人設定。無いと role=user が自分の設定を変えられない
    ['PUT', '/settings/user-stats'],
    // `/` の行き先（個人設定）。無いと role=user がホームを選べない
    ['PUT', '/settings/home'],
    // 新着バッジの個人設定。無いと role=user が自分の設定を変えられない
    ['PUT', '/settings/new-badge'],
    // ブックマークリストの連続再生の個人設定。無いと role=user が自分の設定を変えられない
    ['PUT', '/settings/bookmark-list-playback'],
    // 他のユーザーの共有を表示するかの個人設定。無いと role=user が自分の設定を変えられない
    ['PUT', '/settings/shared-visibility'],
    // タグの並び順の個人設定。無いと role=user が自分の設定を変えられない
    ['PUT', '/settings/tag-order'],
    // ダッシュボードは個人の飾り棚。無いと role=user が自分の盤すら保存できない
    ['POST', '/dashboards'],
    ['PUT', '/dashboards/clx0000000000000000000000'],
    ['PATCH', '/dashboards/clx0000000000000000000000'],
    ['DELETE', '/dashboards/clx0000000000000000000000'],
    ['PUT', '/dashboards/order']
  ])('user の %s %s は通す', (method, url) => {
    const { res, next } = run(method, url, 'user');
    expect(next).toHaveBeenCalled();
    expect(res.status).not.toHaveBeenCalled();
  });

  it('req.user が無い場合は 401', () => {
    const guard = createWriteGuard();
    const req = { method: 'POST', path: '/contents' } as unknown as Request;
    const res = makeRes();
    const next = vi.fn() as unknown as NextFunction;
    guard(req, res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});

describe('isUserWritablePath', () => {
  // 新しい書き込みルートが増えても既定は admin 限定（fail-closed）であることを構造で固定する
  it('未知のパスは既定で false', () => {
    expect(isUserWritablePath('POST', '/some/new/route')).toBe(false);
    expect(isUserWritablePath('PUT', '/contents/1/whatever')).toBe(false);
  });

  it('progress は末尾一致で判定し、部分一致で緩まない', () => {
    expect(isUserWritablePath('PUT', '/contents/1/progress')).toBe(true);
    expect(isUserWritablePath('PUT', '/contents/1/progress/extra')).toBe(false);
    expect(isUserWritablePath('POST', '/contents/1/progress')).toBe(false);
  });

  it('id が数値でないパスは受け付けない', () => {
    expect(isUserWritablePath('PUT', '/contents/abc/progress')).toBe(false);
    expect(isUserWritablePath('DELETE', '/contents/1/bookmarks/xyz')).toBe(false);
  });

  it('お気に入りの PUT / DELETE は user にも許す', () => {
    for (const kind of ['creators', 'publishers', 'series']) {
      expect(isUserWritablePath('PUT', `/favorites/${kind}/1`)).toBe(true);
      expect(isUserWritablePath('DELETE', `/favorites/${kind}/1`)).toBe(true);
    }
  });

  it('お気に入りは kind とメソッドと id 形式を厳格に見る', () => {
    expect(isUserWritablePath('POST', '/favorites/creators/1')).toBe(false);
    expect(isUserWritablePath('PUT', '/favorites/tags/1')).toBe(false);
    expect(isUserWritablePath('PUT', '/favorites/creators/abc')).toBe(false);
    expect(isUserWritablePath('PUT', '/favorites/creators/1/extra')).toBe(false);
  });

  it('マイリストの作成・更新・削除・項目操作は user にも許す', () => {
    expect(isUserWritablePath('POST', '/content-lists')).toBe(true);
    expect(isUserWritablePath('PATCH', '/content-lists/1')).toBe(true);
    expect(isUserWritablePath('DELETE', '/content-lists/1')).toBe(true);
    expect(isUserWritablePath('PUT', '/content-lists/1/items')).toBe(true);
    expect(isUserWritablePath('DELETE', '/content-lists/1/items')).toBe(true);
  });

  /**
   * プレイリストは role='user' が自分のぶんを作って編集できないと意味がない。
   * ルートを足したのに USER_WRITABLE への登録を忘れると、stubAuth を使うルートテストは
   * writeGuard を通らないので green のまま、本番の user だけ 403 になる。
   */
  it('プレイリストの書き込みは user に開いている', () => {
    expect(isUserWritablePath('POST', '/playlists')).toBe(true);
    expect(isUserWritablePath('PUT', '/playlists/order')).toBe(true);
    expect(isUserWritablePath('PATCH', '/playlists/1')).toBe(true);
    expect(isUserWritablePath('DELETE', '/playlists/1')).toBe(true);
    expect(isUserWritablePath('PUT', '/playlists/1/items')).toBe(true);
    expect(isUserWritablePath('POST', '/playlists/1/items')).toBe(true);
    expect(isUserWritablePath('PUT', '/playlists/1/items/reorder')).toBe(true);
    expect(isUserWritablePath('DELETE', '/playlists/1/items/2')).toBe(true);
    expect(isUserWritablePath('PUT', '/content-lists/1/items/2')).toBe(true);
    expect(isUserWritablePath('DELETE', '/content-lists/1/items/2')).toBe(true);
  });

  it('ブックマークリストの作成・更新・並べ替え・削除は user に開いている', () => {
    expect(isUserWritablePath('POST', '/bookmark-lists')).toBe(true);
    expect(isUserWritablePath('PUT', '/bookmark-lists/order')).toBe(true);
    expect(isUserWritablePath('PUT', '/bookmark-lists/excerpts')).toBe(true);
    expect(isUserWritablePath('PATCH', '/bookmark-lists/1')).toBe(true);
    expect(isUserWritablePath('DELETE', '/bookmark-lists/1')).toBe(true);
    expect(isUserWritablePath('PUT', '/bookmark-lists/1/items/2')).toBe(true);
    expect(isUserWritablePath('DELETE', '/bookmark-lists/1/items/2')).toBe(true);
    expect(isUserWritablePath('PUT', '/bookmark-lists/1/reorder')).toBe(true);
    expect(isUserWritablePath('PUT', '/bookmark-lists/1/items/abc')).toBe(false);
    expect(isUserWritablePath('PATCH', '/bookmark-lists/abc')).toBe(false);
    expect(isUserWritablePath('PUT', '/bookmark-lists')).toBe(false);
  });

  it('マイリストもメソッドと id 形式を厳格に見る', () => {
    expect(isUserWritablePath('PUT', '/content-lists')).toBe(false);
    expect(isUserWritablePath('PATCH', '/content-lists/abc')).toBe(false);
    expect(isUserWritablePath('PUT', '/content-lists/1/items/abc')).toBe(false);
    expect(isUserWritablePath('PUT', '/content-lists/1/items/2/extra')).toBe(false);
  });

  it('ダッシュボードの作成・更新・削除・並び替えは user にも許す', () => {
    // id は cuid（数値ではない）なので、数値 id 前提の NUM では判定できない
    const id = 'clx0000000000000000000000';
    expect(isUserWritablePath('POST', '/dashboards')).toBe(true);
    expect(isUserWritablePath('PUT', `/dashboards/${id}`)).toBe(true);
    expect(isUserWritablePath('PATCH', `/dashboards/${id}`)).toBe(true);
    expect(isUserWritablePath('DELETE', `/dashboards/${id}`)).toBe(true);
    expect(isUserWritablePath('PUT', '/dashboards/order')).toBe(true);
  });

  it('ダッシュボードもメソッドと階層を厳格に見る', () => {
    expect(isUserWritablePath('PUT', '/dashboards')).toBe(false);
    expect(isUserWritablePath('POST', '/dashboards/abc')).toBe(false);
    expect(isUserWritablePath('PUT', '/dashboards/abc/extra')).toBe(false);
    // パス区切りやドットを id に紛れ込ませない
    expect(isUserWritablePath('DELETE', '/dashboards/../users')).toBe(false);
  });

  it('閲覧セッションの記録は user にも許す', () => {
    // 閲覧統計は自分の記録なので進捗・ブックマークと同じ「個人状態」の扱い。
    // ここに足さないと role=user の閲覧が一切記録されない（fail-closed で 403 になる）
    expect(isUserWritablePath('POST', '/stats/session')).toBe(true);
    expect(isUserWritablePath('PATCH', '/stats/session/1')).toBe(true);
  });

  it('統計設定は全体（admin 限定）と個人（user 可）をパスで分ける', () => {
    // 同一パスに GET/PUT の権限差を持たせると全体設定の admin 限定が崩れるため、
    // 個人設定は /settings/user-stats という別パスにしてある
    expect(isUserWritablePath('PUT', '/settings/user-stats')).toBe(true);
    expect(isUserWritablePath('PUT', '/settings/stats')).toBe(false);
    // 前方一致・部分一致で緩まないこと
    expect(isUserWritablePath('PUT', '/settings/user-stats/extra')).toBe(false);
    expect(isUserWritablePath('POST', '/settings/user-stats')).toBe(false);
  });

  it('ホームの行き先は PUT だけを user に許す', () => {
    expect(isUserWritablePath('PUT', '/settings/home')).toBe(true);
    expect(isUserWritablePath('POST', '/settings/home')).toBe(false);
    expect(isUserWritablePath('DELETE', '/settings/home')).toBe(false);
    // 前方一致で緩まないこと
    expect(isUserWritablePath('PUT', '/settings/home/extra')).toBe(false);
  });

  it('新着バッジの設定は PUT だけを user に許す', () => {
    expect(isUserWritablePath('PUT', '/settings/new-badge')).toBe(true);
    expect(isUserWritablePath('POST', '/settings/new-badge')).toBe(false);
    expect(isUserWritablePath('DELETE', '/settings/new-badge')).toBe(false);
    // 前方一致で緩まないこと
    expect(isUserWritablePath('PUT', '/settings/new-badge/extra')).toBe(false);
  });

  it('他のユーザーの共有の表示設定は PUT だけを user に許す', () => {
    expect(isUserWritablePath('PUT', '/settings/shared-visibility')).toBe(true);
    expect(isUserWritablePath('POST', '/settings/shared-visibility')).toBe(false);
    expect(isUserWritablePath('DELETE', '/settings/shared-visibility')).toBe(false);
    expect(isUserWritablePath('PUT', '/settings/shared-visibility/extra')).toBe(false);
  });

  it('タグの並び順の設定は PUT だけを user に許す', () => {
    expect(isUserWritablePath('PUT', '/settings/tag-order')).toBe(true);
    expect(isUserWritablePath('POST', '/settings/tag-order')).toBe(false);
    expect(isUserWritablePath('DELETE', '/settings/tag-order')).toBe(false);
    expect(isUserWritablePath('PUT', '/settings/tag-order/extra')).toBe(false);
  });

  it('ブックマークリストの連続再生の設定は PUT だけを user に許す', () => {
    expect(isUserWritablePath('PUT', '/settings/bookmark-list-playback')).toBe(true);
    expect(isUserWritablePath('POST', '/settings/bookmark-list-playback')).toBe(false);
    expect(isUserWritablePath('DELETE', '/settings/bookmark-list-playback')).toBe(false);
    expect(isUserWritablePath('PUT', '/settings/bookmark-list-playback/extra')).toBe(false);
  });

  it('閲覧セッションもメソッドと id 形式を厳格に見る', () => {
    // 集計 API（GET）は素通しでよいが、書き込みはこの2つ以外に広げない
    expect(isUserWritablePath('POST', '/stats/session/1')).toBe(false);
    expect(isUserWritablePath('PATCH', '/stats/session')).toBe(false);
    expect(isUserWritablePath('PATCH', '/stats/session/abc')).toBe(false);
    expect(isUserWritablePath('DELETE', '/stats/session/1')).toBe(false);
    expect(isUserWritablePath('POST', '/stats/anything')).toBe(false);
  });
});

describe('isUserWritablePath — 採録は user に開かない', () => {
  it('投函も含め、採録まわりの書き込みは1つも user に開かない', () => {
    // 採録は投函・閲覧・実体化のすべてが admin の作業。閲覧も実体化もできない相手が
    // 書き込みだけできる状態を作らない（件数・容量の上限もどこにも無い）
    expect(isUserWritablePath('POST', '/inbox/collected')).toBe(false);
    expect(isUserWritablePath('DELETE', '/inbox/collected')).toBe(false);
    expect(isUserWritablePath('POST', '/inbox/collected/12/materialize')).toBe(false);
    expect(isUserWritablePath('POST', '/inbox/anything')).toBe(false);
    expect(isUserWritablePath('PUT', '/inbox/collected')).toBe(false);
  });
});

describe('マスタ CSV', () => {
  it('選んだ行の書き出しは user にも許し、下見・取り込みは許さない', () => {
    // 書き出しは ID を本文で渡すための POST で、何も書かない
    expect(isUserWritablePath('POST', '/master-csv/tags/export')).toBe(true);
    expect(isUserWritablePath('POST', '/master-csv/tag-categories/export')).toBe(true);
    expect(isUserWritablePath('POST', '/master-csv/tags/preview')).toBe(false);
    expect(isUserWritablePath('POST', '/master-csv/tags/import')).toBe(false);
  });
});
