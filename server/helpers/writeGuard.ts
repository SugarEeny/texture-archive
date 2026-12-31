import type { RequestHandler } from 'express';

/**
 * 書き込み系 API の認可（方式A: role='user' は閲覧専用）。
 *
 * **fail-closed 設計**: 個々の書き込みルートに requireAdmin を貼って回るのではなく、
 * 「GET/HEAD 以外は既定で admin 限定」とし、user が書いてよいものだけを
 * 下のアローリストで明示する。列挙漏れが「制限が効かない穴」ではなく
 * 「admin 限定になりすぎる」側に倒れるため、新しいルートが増えても安全側に落ちる。
 *
 * user に許すのは方式Aで個人状態と定めたもの（進捗・ブックマーク）のみ。
 * 星評価（annotations）はライブラリ共有のメタデータなので admin 限定。
 * 個人設定（viewer / views）は段階3で UserSetting へ分離した時点でここに追加する。
 */

/** :id 部分は数値のみ許可する（パス比較を数値 id 前提で厳格にする） */
const NUM = '[0-9]+';

/**
 * Dashboard.id は cuid で数値ではないため NUM では判定できない。
 * 英数字と `-` `_` に限り、`/` や `.` を紛れ込ませられないようにする。
 */
const CUID = '[A-Za-z0-9_-]+';

const USER_WRITABLE: ReadonlyArray<{ method: string; pattern: RegExp }> = [
  // 読書・再生位置
  { method: 'PUT', pattern: new RegExp(`^/contents/${NUM}/progress$`) },
  { method: 'PUT', pattern: new RegExp(`^/contents/${NUM}/video/progress$`) },
  // 閲覧セッション（統計）。自分の閲覧の記録なので進捗と同じ個人状態の扱い。
  // ここに無いと role=user の閲覧が一切記録されない。集計系（GET）は素通しなので追加不要
  { method: 'POST', pattern: /^\/stats\/session$/ },
  { method: 'PATCH', pattern: new RegExp(`^/stats/session/${NUM}$`) },
  // ブックマーク
  { method: 'POST', pattern: new RegExp(`^/contents/${NUM}/bookmarks$`) },
  { method: 'PATCH', pattern: new RegExp(`^/contents/${NUM}/bookmarks/${NUM}$`) },
  { method: 'DELETE', pattern: new RegExp(`^/contents/${NUM}/bookmarks/${NUM}$`) },
  // 個人設定（v15 で UserSetting へ分離）。サーバー全体の設定
  // （/settings/video・/settings/completion-lists）は admin 限定のまま
  { method: 'PUT', pattern: /^\/settings\/viewer$/ },
  { method: 'PUT', pattern: /^\/settings\/views$/ },
  // 統計の記録 ON/OFF（自分の分だけ）。集計の意味を決める全体設定は別パスの
  // /settings/stats（admin 限定）にあり、ここには含めない
  { method: 'PUT', pattern: /^\/settings\/user-stats$/ },
  // `/` を開いたときの行き先。自分のアカウントの入口をどこにするかの個人設定なので
  // user にも許す（無いと role=user はホームを選べない）
  { method: 'PUT', pattern: /^\/settings\/home$/ },
  // 新着バッジの個人設定。自分の分だけ書くので user にも許す
  { method: 'PUT', pattern: /^\/settings\/new-badge$/ },
  // ブックマークリストの連続再生の個人設定。同じく自分の分だけ書くので user にも許す
  { method: 'PUT', pattern: /^\/settings\/bookmark-list-playback$/ },
  // 他のユーザーの共有を表示するかの個人設定。同じく自分の分だけ書くので user にも許す
  { method: 'PUT', pattern: /^\/settings\/shared-visibility$/ },
  // タグの候補の並び順の個人設定。同じく自分の分だけ書くので user にも許す
  { method: 'PUT', pattern: /^\/settings\/tag-order$/ },
  // お気に入り（クリエイター/パブリッシャー/シリーズ）。ユーザーごとの個人状態なので user にも許す。
  // kind はワイルドカードにせず列挙し、4種目を足す時は意図的にここを増やす（fail-closed 維持）
  { method: 'PUT', pattern: new RegExp(`^/favorites/(creators|publishers|series)/${NUM}$`) },
  { method: 'DELETE', pattern: new RegExp(`^/favorites/(creators|publishers|series)/${NUM}$`) },
  // マイリスト（作品単位のお気に入り / ブックマーク）。ユーザーごとの個人状態なので user にも許す。
  // 作成者以外を弾く認可・お気に入り（システムリスト）の保護は
  // helpers/contentListAccess.ts が担当する（ここは role の関門だけ）
  { method: 'POST', pattern: /^\/content-lists$/ },
  { method: 'PATCH', pattern: new RegExp(`^/content-lists/${NUM}$`) },
  { method: 'DELETE', pattern: new RegExp(`^/content-lists/${NUM}$`) },
  { method: 'PUT', pattern: new RegExp(`^/content-lists/${NUM}/items$`) },
  { method: 'DELETE', pattern: new RegExp(`^/content-lists/${NUM}/items$`) },
  { method: 'PUT', pattern: new RegExp(`^/content-lists/${NUM}/items/${NUM}$`) },
  { method: 'DELETE', pattern: new RegExp(`^/content-lists/${NUM}/items/${NUM}$`) },
  // マスタ CSV の、選んだ行だけの書き出し。ID を本文で渡すための POST で、何も書かない
  // （全件の GET と同じ人に開く。R18 タグの扱いはルート側が見る）
  { method: 'POST', pattern: /^\/master-csv\/[a-z0-9-]+\/export$/ },
  // ダッシュボード。ユーザーごとの個人の飾り棚なので user にも許す
  // （ここに無いと role=user は自分のダッシュボードすら保存できない）。
  // 所有者以外を弾く認可は helpers/dashboardAccess.ts が担当する
  // （**admin も他人の盤は編集できない** — ここは role の関門だけ）
  // プレイリスト。ワイルドカードにせずメソッド×パスを1件ずつ列挙する（fail-closed を維持する）
  { method: 'POST', pattern: /^\/playlists$/ },
  { method: 'PUT', pattern: /^\/playlists\/order$/ },
  { method: 'PATCH', pattern: new RegExp(`^/playlists/${NUM}$`) },
  { method: 'DELETE', pattern: new RegExp(`^/playlists/${NUM}$`) },
  { method: 'PUT', pattern: new RegExp(`^/playlists/${NUM}/items$`) },
  { method: 'POST', pattern: new RegExp(`^/playlists/${NUM}/items$`) },
  { method: 'PUT', pattern: new RegExp(`^/playlists/${NUM}/items/reorder$`) },
  { method: 'DELETE', pattern: new RegExp(`^/playlists/${NUM}/items/${NUM}$`) },
  // ブックマークリスト。所有者以外を弾く認可は helpers/bookmarkListAccess.ts（admin も他人のは不可）
  { method: 'POST', pattern: /^\/bookmark-lists$/ },
  { method: 'PUT', pattern: /^\/bookmark-lists\/order$/ },
  { method: 'PUT', pattern: /^\/bookmark-lists\/excerpts$/ },
  { method: 'PATCH', pattern: new RegExp(`^/bookmark-lists/${NUM}$`) },
  { method: 'DELETE', pattern: new RegExp(`^/bookmark-lists/${NUM}$`) },
  { method: 'PUT', pattern: new RegExp(`^/bookmark-lists/${NUM}/items/${NUM}$`) },
  { method: 'DELETE', pattern: new RegExp(`^/bookmark-lists/${NUM}/items/${NUM}$`) },
  { method: 'PUT', pattern: new RegExp(`^/bookmark-lists/${NUM}/reorder$`) },

  { method: 'POST', pattern: /^\/dashboards$/ },
  // 並び替えは :id より先に評価される必要は無い（どちらも user に許すため）が、
  // 「order は予約語」であることを明示するために独立して並べる
  { method: 'PUT', pattern: /^\/dashboards\/order$/ },
  { method: 'PUT', pattern: new RegExp(`^/dashboards/${CUID}$`) },
  { method: 'PATCH', pattern: new RegExp(`^/dashboards/${CUID}$`) },
  { method: 'DELETE', pattern: new RegExp(`^/dashboards/${CUID}$`) }
  // 採録（/inbox/*）はここに**入れない**。投函・閲覧・実体化のすべてが admin の作業
  // なので、既定の「GET 以外は admin」に任せる。一度 user へ開くと、閲覧も実体化も
  // できない相手が書き込みだけできる状態になり、しかも件数・容量の上限がどこにも無い
];

export function isUserWritablePath(method: string, path: string): boolean {
  // 末尾スラッシュは同一視する（/contents/1/progress/ と /contents/1/progress）
  const normalized = path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
  return USER_WRITABLE.some((r) => r.method === method && r.pattern.test(normalized));
}

/**
 * requireAuth の**後**に置く。GET/HEAD は素通し、それ以外は admin か
 * アローリスト該当のみ通す。
 */
export function createWriteGuard(): RequestHandler {
  return (req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') {
      next();
      return;
    }
    if (!req.user) {
      res.status(401).json({ error: '認証が必要です' });
      return;
    }
    if (req.user.role === 'admin') {
      next();
      return;
    }
    if (isUserWritablePath(req.method, req.path)) {
      next();
      return;
    }
    res.status(403).json({ error: 'この操作には管理者権限が必要です' });
  };
}
