// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { requiredScopeFor } from './apiScopeRules';

describe('requiredScopeFor — fail-closed', () => {
  it('ルール表に無いパスは null を返す', () => {
    // null = ガードが 403 で落とす。新しいエンドポイントを足してルール表に書き忘れても
    // 「誰でも通る穴」ではなく「キーからは使えない」側へ倒れる
    expect(requiredScopeFor('GET', '/no-such-endpoint')).toBeNull();
    expect(requiredScopeFor('POST', '/contents/1/teleport')).toBeNull();
  });

  it('既知パスでも想定外のメソッドなら null', () => {
    expect(requiredScopeFor('DELETE', '/stats/activity')).toBeNull();
  });
});

describe('requiredScopeFor — 作品リソース実体と作品情報の切り分け', () => {
  it('バイナリ配信は files:read', () => {
    // /contents/:id/ の下にバイナリとメタが混在するため prefix では切れない。
    // ここが崩れると「情報だけ見せるつもりのキー」で本編が読めてしまう
    expect(requiredScopeFor('GET', '/contents/12/page/3')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/download')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/download/entry')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/video/file')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/peaks/file')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/peaks/window')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/loop-seam')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/video/hls/master.m3u8')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/video/hls/media.m3u8')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/video/hls/init.mp4')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/video/hls/segment.m4s')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/video/frame')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/video/frame/exact')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/audio/file')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/document/file')).toBe('files:read');
    // psd レイヤーの合成（手順9）。page/:n の prefix ルールにそのまま乗る
    // （page/:n の直後が "/" なら以降の segment は問わない設計のため、専用ルールは足さない）
    expect(requiredScopeFor('GET', '/contents/12/page/3/layers/composite')).toBe('files:read');
  });

  it('作品のメタ情報は contents:read', () => {
    expect(requiredScopeFor('GET', '/contents')).toBe('contents:read');
    expect(requiredScopeFor('GET', '/contents/count')).toBe('contents:read');
    expect(requiredScopeFor('GET', '/contents/filter-redirects')).toBe('contents:read');
    expect(requiredScopeFor('GET', '/contents/12')).toBe('contents:read');
    expect(requiredScopeFor('GET', '/contents/12/archive-entries')).toBe('contents:read');
    expect(requiredScopeFor('GET', '/contents/12/page-metas')).toBe('contents:read');
    expect(requiredScopeFor('GET', '/contents/12/comic-info')).toBe('contents:read');
    // DB → ComicInfo.xml 書き出しプレビュー。cbz 読み取りと同じメタ情報の扱い
    expect(requiredScopeFor('GET', '/contents/12/comic-info/preview')).toBe('contents:read');
    expect(requiredScopeFor('GET', '/contents/12/completion-lists')).toBe('contents:read');
    // 再生方式の判定 JSON。配信 URL を教える入口なのでメタ側に置く
    expect(requiredScopeFor('GET', '/contents/12/video/playback')).toBe('contents:read');
    expect(requiredScopeFor('GET', '/contents/12/peaks')).toBe('contents:read');
  });

  it('page と page-metas / page-annotations を取り違えない', () => {
    // `/page` で前方一致させると page-metas がバイナリ扱いになる
    expect(requiredScopeFor('GET', '/contents/12/page/3')).toBe('files:read');
    expect(requiredScopeFor('GET', '/contents/12/page-metas')).toBe('contents:read');
    expect(requiredScopeFor('GET', '/contents/12/page-annotations')).toBe('contents:read');
  });

  it('page-attributes（ComicInfo <Page> 相当）の一覧取得は contents:read', () => {
    expect(requiredScopeFor('GET', '/contents/12/page-attributes')).toBe('contents:read');
  });

  it('差分グループの一覧取得は contents:read', () => {
    expect(requiredScopeFor('GET', '/contents/12/diff-groups')).toBe('contents:read');
  });

  it('サムネイルとアイコンは media:read', () => {
    // 一覧の見た目だけ欲しいクライアントに本編を渡さずに済ませるため files:read と分ける
    expect(requiredScopeFor('GET', '/media/12/thumbnail')).toBe('media:read');
    expect(requiredScopeFor('GET', '/media/creators/5/icon')).toBe('media:read');
    expect(requiredScopeFor('GET', '/media/publishers/5/icon')).toBe('media:read');
    expect(requiredScopeFor('GET', '/media/tags/5/icon')).toBe('media:read');
    expect(requiredScopeFor('GET', '/tags/overview')).toBe('master:read');
    expect(requiredScopeFor('GET', '/tags/5/profile')).toBe('master:read');
    expect(requiredScopeFor('GET', '/tags/5/icon-candidates')).toBe('master:read');
  });

  it('クリエイターのカバー画像は media:read', () => {
    expect(requiredScopeFor('GET', '/media/creators/5/cover')).toBe('media:read');
    expect(requiredScopeFor('GET', '/media/creators/x/cover')).toBeNull();
    expect(requiredScopeFor('GET', '/media/tags/5/cover')).toBeNull();
  });

  it('サブスクプランのバナー画像は media:read（アイコンと同じ軽量画像の枠）', () => {
    expect(requiredScopeFor('GET', '/media/subscription-plans/5/banner')).toBe('media:read');
    // 数値以外の id は取りこぼさず fail-closed のまま
    expect(requiredScopeFor('GET', '/media/subscription-plans/x/banner')).toBeNull();
  });
});

describe('requiredScopeFor — 作品の書き込み', () => {
  it('作成・更新・削除・復元は contents:write', () => {
    expect(requiredScopeFor('POST', '/contents')).toBe('contents:write');
    expect(requiredScopeFor('PUT', '/contents/12')).toBe('contents:write');
    expect(requiredScopeFor('DELETE', '/contents/12')).toBe('contents:write');
    expect(requiredScopeFor('DELETE', '/contents/12/permanent')).toBe('contents:write');
    expect(requiredScopeFor('PUT', '/contents/12/article')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/contents/12/variants')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/contents/12/promote')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/contents/12/kind')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/contents/12/bookmark-carry-preview')).toBe('contents:write');
    expect(requiredScopeFor('PUT', '/contents/12/restore')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/contents/batch-delete')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/contents/batch-permanent')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/contents/batch-restore')).toBe('contents:write');
  });

  it('サムネイル差し替えと注釈の更新も contents:write', () => {
    expect(requiredScopeFor('POST', '/contents/12/thumbnail')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/contents/12/thumbnail/from-page')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/contents/12/thumbnail/from-frame')).toBe('contents:write');
    // 注釈はライブラリ共有のメタデータなので個人状態(progress)ではなく作品側に寄せる
    expect(requiredScopeFor('PUT', '/contents/12/page-annotations/3')).toBe('contents:write');
    expect(requiredScopeFor('PUT', '/contents/12/moment-annotations/0/1500')).toBe(
      'contents:write'
    );
    // 曲単体（ファイル単位）の注釈は :positionMs の代わりに file を取る
    expect(requiredScopeFor('PUT', '/contents/12/moment-annotations/0/file')).toBe(
      'contents:write'
    );
    // page-attributes（ComicInfo <Page> 相当）の更新も注釈と同じ枠
    expect(requiredScopeFor('PUT', '/contents/12/page-attributes/3')).toBe('contents:write');
    // ComicInfo.xml の書き込み（cbz の実体を書き換える）も作品の編集として contents:write
    expect(requiredScopeFor('PUT', '/contents/12/comic-info')).toBe('contents:write');
    // 差分グループの手動修正と再計算はメタ情報の書き換え
    expect(requiredScopeFor('PUT', '/contents/12/diff-groups')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/contents/12/diff-groups/recompute')).toBe('contents:write');
  });

  // 誤登録・二重計上を直す唯一の口。別枠（money:write）は作らず contents:write に寄せている
  it('価格記録の削除（DELETE /contents/:id/price-records/:recordId）も contents:write', () => {
    expect(requiredScopeFor('DELETE', '/contents/1/price-records/ckxxxxxxxxxxxxxxxxxxxxxxxx')).toBe(
      'contents:write'
    );
  });
});

describe('requiredScopeFor — アップロード', () => {
  it('TUS はメソッドを問わず upload:write', () => {
    // TUS は PATCH / HEAD / DELETE を tusd へ透過する（routes/upload.ts の router.all）。
    // メソッドで絞るとここが穴になるので、パス単位で固定する
    for (const m of ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS']) {
      expect(requiredScopeFor(m, '/upload')).toBe('upload:write');
      expect(requiredScopeFor(m, '/upload/abc123')).toBe('upload:write');
    }
    expect(requiredScopeFor('POST', '/upload-plain')).toBe('upload:write');
  });

  it('finalize と中断も upload:write', () => {
    expect(requiredScopeFor('POST', '/contents/12/finalize')).toBe('upload:write');
    expect(requiredScopeFor('DELETE', '/contents/12/abort-upload')).toBe('upload:write');
  });
});

describe('requiredScopeFor — 引き継ぎ候補', () => {
  it('引き継ぎ候補の閲覧は contents:read（作品のメタ情報だから）', () => {
    expect(requiredScopeFor('GET', '/carryover-candidates')).toBe('contents:read');
  });
});

describe('requiredScopeFor — マスタ', () => {
  it('マスタの閲覧は master:read', () => {
    for (const p of [
      '/master-data',
      '/search-suggestions',
      '/tag-suggestions',
      '/people-suggestions',
      '/tags',
      '/tag-categories',
      '/creators',
      '/creators/overview',
      '/creators/5/profile',
      '/publishers',
      '/publishers/overview',
      '/publishers/5/profile',
      '/series',
      '/series/overview',
      '/series/5/profile',
      '/platforms',
      '/subscription-plans'
    ]) {
      expect(requiredScopeFor('GET', p)).toBe('master:read');
    }
  });

  it('マスタの書き込みは master:write', () => {
    expect(requiredScopeFor('POST', '/tags')).toBe('master:write');
    expect(requiredScopeFor('PUT', '/tags/5')).toBe('master:write');
    expect(requiredScopeFor('DELETE', '/tag-categories/5')).toBe('master:write');
    expect(requiredScopeFor('POST', '/creators')).toBe('master:write');
    expect(requiredScopeFor('POST', '/creators/5/icon')).toBe('master:write');
    expect(requiredScopeFor('POST', '/tags/5/icon')).toBe('master:write');
    expect(requiredScopeFor('DELETE', '/tags/5/icon')).toBe('master:write');
    expect(requiredScopeFor('POST', '/tags/5/icon/from-content')).toBe('master:write');
    expect(requiredScopeFor('PUT', '/publishers/5')).toBe('master:write');
    expect(requiredScopeFor('DELETE', '/series/5')).toBe('master:write');
    expect(requiredScopeFor('POST', '/platforms')).toBe('master:write');
    expect(requiredScopeFor('PATCH', '/subscription-plans/5/archive')).toBe('master:write');
  });

  it('サブスクプランのバナー画像の登録・削除は master:write', () => {
    expect(requiredScopeFor('POST', '/subscription-plans/5/banner')).toBe('master:write');
    expect(requiredScopeFor('DELETE', '/subscription-plans/5/banner')).toBe('master:write');
  });

  it('クリエイターのカバー画像の登録・削除は master:write', () => {
    expect(requiredScopeFor('POST', '/creators/5/cover')).toBe('master:write');
    expect(requiredScopeFor('DELETE', '/creators/5/cover')).toBe('master:write');
    expect(requiredScopeFor('GET', '/creators/5/cover')).toBeNull();
  });

  it('マスタ CSV の書き出しは master:read、下見と取り込みは master:write', () => {
    expect(requiredScopeFor('GET', '/master-csv/tags')).toBe('master:read');
    expect(requiredScopeFor('GET', '/master-csv/tag-categories')).toBe('master:read');
    // 選んだ行だけの書き出し。ID を本文で渡すための POST で、何も書かない
    expect(requiredScopeFor('POST', '/master-csv/tags/export')).toBe('master:read');
    expect(requiredScopeFor('POST', '/master-csv/tags/preview')).toBe('master:write');
    expect(requiredScopeFor('POST', '/master-csv/tags/import')).toBe('master:write');
  });

  it('マスタ CSV の種目 id に数字が入っても引ける', () => {
    // apiScopeCoverage の samplePath() は `:kind` を一律 `1` に置換するので、
    // 文字クラスに 0-9 が無いと網羅テストが落ちる
    expect(requiredScopeFor('GET', '/master-csv/1')).toBe('master:read');
    expect(requiredScopeFor('POST', '/master-csv/1/preview')).toBe('master:write');
  });

  it('マスタ CSV の裸のパスと未知の動作は null（fail-closed）', () => {
    expect(requiredScopeFor('POST', '/master-csv/tags')).toBeNull();
    expect(requiredScopeFor('POST', '/master-csv/tags/apply')).toBeNull();
    expect(requiredScopeFor('DELETE', '/master-csv/tags')).toBeNull();
  });

  // 総称ルールの正規表現は `/tags/\d+` までしか見ないので、非数値の固定パスは
  // 専用ルールで先に捕まえないと fail-closed で 403 になる
  it('タグの統合・分割（/tags/remap）も master:write', () => {
    expect(requiredScopeFor('POST', '/tags/remap')).toBe('master:write');
    expect(requiredScopeFor('POST', '/tags/remap/preview')).toBe('master:write');
  });

  it('クリエイター・出版社・シリーズ・プラットフォームの統合（/merge）も master:write', () => {
    for (const segment of ['creators', 'publishers', 'series', 'platforms']) {
      expect(requiredScopeFor('POST', `/${segment}/merge`)).toBe('master:write');
      expect(requiredScopeFor('POST', `/${segment}/merge/preview`)).toBe('master:write');
    }
  });

  it('役割マスタと採録の役割対応表の閲覧は master:read', () => {
    expect(requiredScopeFor('GET', '/creator-types')).toBe('master:read');
    expect(requiredScopeFor('GET', '/role-aliases')).toBe('master:read');
  });

  // 役割マスタの id は文字列（'author' 等）なので総称の `/${N}` に乗らない。専用ルールで捕まえる
  it('役割マスタの書き込みは文字列 id でも master:write', () => {
    expect(requiredScopeFor('POST', '/creator-types')).toBe('master:write');
    expect(requiredScopeFor('PUT', '/creator-types/illust')).toBe('master:write');
    expect(requiredScopeFor('DELETE', '/creator-types/voice-1')).toBe('master:write');
    // apiScopeCoverage の samplePath() は `:id` を `1` に置換するので、数字だけの id も引けること
    expect(requiredScopeFor('PUT', '/creator-types/1')).toBe('master:write');
  });

  it('役割対応表の書き込みと「覚える」（固定パス）は master:write', () => {
    expect(requiredScopeFor('POST', '/role-aliases')).toBe('master:write');
    expect(requiredScopeFor('PUT', '/role-aliases/5')).toBe('master:write');
    expect(requiredScopeFor('DELETE', '/role-aliases/5')).toBe('master:write');
    expect(requiredScopeFor('POST', '/role-aliases/remember')).toBe('master:write');
  });

  it('役割の未知のパスは null（fail-closed）', () => {
    expect(requiredScopeFor('GET', '/role-aliases/5')).toBeNull();
    expect(requiredScopeFor('POST', '/role-aliases/5/foo')).toBeNull();
    // 文字クラスは creatorTypeGuards.ts の CREATOR_TYPE_ID_PATTERN と同じ小文字のみ（大文字は作れないので引かない）
    expect(requiredScopeFor('POST', '/creator-types/Foo')).toBeNull();
  });

  it('採録の用語対応表（作品形式・レーティング）の閲覧は master:read', () => {
    expect(requiredScopeFor('GET', '/term-aliases')).toBe('master:read');
  });

  it('用語対応表の書き込みと「覚える」（固定パス）は master:write', () => {
    expect(requiredScopeFor('POST', '/term-aliases')).toBe('master:write');
    expect(requiredScopeFor('PUT', '/term-aliases/5')).toBe('master:write');
    expect(requiredScopeFor('DELETE', '/term-aliases/5')).toBe('master:write');
    expect(requiredScopeFor('POST', '/term-aliases/remember')).toBe('master:write');
  });

  it('用語対応表の未知のパスは null（fail-closed。単品 GET を持たないので GET /term-aliases/:id も null）', () => {
    expect(requiredScopeFor('GET', '/term-aliases/5')).toBeNull();
    expect(requiredScopeFor('POST', '/term-aliases/5/foo')).toBeNull();
  });
});

describe('requiredScopeFor — 個人状態', () => {
  it('進捗・ブックマークは progress', () => {
    expect(requiredScopeFor('PUT', '/contents/12/progress')).toBe('progress:write');
    expect(requiredScopeFor('GET', '/contents/12/video/progress')).toBe('progress:read');
    expect(requiredScopeFor('PUT', '/contents/12/video/progress')).toBe('progress:write');
    expect(requiredScopeFor('POST', '/contents/12/bookmarks')).toBe('progress:write');
    expect(requiredScopeFor('PATCH', '/contents/12/bookmarks/3')).toBe('progress:write');
    expect(requiredScopeFor('DELETE', '/contents/12/bookmarks/3')).toBe('progress:write');
  });

  it('マイリスト・お気に入りは lists', () => {
    expect(requiredScopeFor('GET', '/content-lists')).toBe('lists:read');
    expect(requiredScopeFor('POST', '/content-lists')).toBe('lists:write');
    expect(requiredScopeFor('PATCH', '/content-lists/5')).toBe('lists:write');
    expect(requiredScopeFor('DELETE', '/content-lists/5')).toBe('lists:write');
    expect(requiredScopeFor('PUT', '/content-lists/5/items')).toBe('lists:write');
    expect(requiredScopeFor('PUT', '/content-lists/5/items/12')).toBe('lists:write');
    expect(requiredScopeFor('DELETE', '/content-lists/5/items/12')).toBe('lists:write');
    expect(requiredScopeFor('GET', '/favorites')).toBe('lists:read');
    expect(requiredScopeFor('PUT', '/favorites/creators/5')).toBe('lists:write');
    expect(requiredScopeFor('DELETE', '/favorites/series/5')).toBe('lists:write');
  });

  it('ブックマークリストは lists', () => {
    expect(requiredScopeFor('GET', '/bookmark-lists')).toBe('lists:read');
    expect(requiredScopeFor('GET', '/bookmark-lists/5')).toBe('lists:read');
    expect(requiredScopeFor('GET', '/bookmark-lists/memberships/7')).toBe('lists:read');
    expect(requiredScopeFor('POST', '/bookmark-lists')).toBe('lists:write');
    expect(requiredScopeFor('PUT', '/bookmark-lists/order')).toBe('lists:write');
    expect(requiredScopeFor('PATCH', '/bookmark-lists/5')).toBe('lists:write');
    expect(requiredScopeFor('DELETE', '/bookmark-lists/5')).toBe('lists:write');
    expect(requiredScopeFor('PUT', '/bookmark-lists/5/items/9')).toBe('lists:write');
    expect(requiredScopeFor('DELETE', '/bookmark-lists/5/items/9')).toBe('lists:write');
    expect(requiredScopeFor('PUT', '/bookmark-lists/5/reorder')).toBe('lists:write');
  });
});

describe('requiredScopeFor — 統計と金額', () => {
  it('集計の閲覧は stats:read', () => {
    for (const p of [
      '/stats/activity',
      '/stats/transfer',
      '/stats/library',
      '/stats/health',
      '/stats/rankings',
      '/stats/tags'
    ]) {
      expect(requiredScopeFor('GET', p)).toBe('stats:read');
    }
  });

  it('閲覧セッションの記録は stats:write', () => {
    expect(requiredScopeFor('POST', '/stats/session')).toBe('stats:write');
    expect(requiredScopeFor('PATCH', '/stats/session/12')).toBe('stats:write');
  });

  it('金額は stats:read から切り離して money:read にする', () => {
    // stats:read を渡したダッシュボードに購入額まで見せないための別枠
    expect(requiredScopeFor('GET', '/stats/money')).toBe('money:read');
    expect(requiredScopeFor('GET', '/contents/12/price-records')).toBe('money:read');
  });
});

describe('requiredScopeFor — 設定と管理', () => {
  it('設定の読み書きは settings', () => {
    expect(requiredScopeFor('GET', '/settings/viewer')).toBe('settings:read');
    expect(requiredScopeFor('PUT', '/settings/viewer')).toBe('settings:write');
    expect(requiredScopeFor('GET', '/settings/views')).toBe('settings:read');
    expect(requiredScopeFor('GET', '/settings/user-stats')).toBe('settings:read');
    expect(requiredScopeFor('GET', '/settings/stats')).toBe('settings:read');
    // `/` の行き先。総称ルール（/settings/[a-z-]+）で捕まる想定を明示しておく
    expect(requiredScopeFor('GET', '/settings/home')).toBe('settings:read');
    expect(requiredScopeFor('PUT', '/settings/home')).toBe('settings:write');
    // 新着バッジの個人設定。同じく総称ルールで捕まる想定を明示しておく
    expect(requiredScopeFor('GET', '/settings/new-badge')).toBe('settings:read');
    expect(requiredScopeFor('PUT', '/settings/new-badge')).toBe('settings:write');
    expect(requiredScopeFor('GET', '/settings/bookmark-list-playback')).toBe('settings:read');
    expect(requiredScopeFor('PUT', '/settings/bookmark-list-playback')).toBe('settings:write');
    expect(requiredScopeFor('GET', '/settings/shared-visibility')).toBe('settings:read');
    expect(requiredScopeFor('PUT', '/settings/shared-visibility')).toBe('settings:write');
    expect(requiredScopeFor('GET', '/settings/tag-order')).toBe('settings:read');
    expect(requiredScopeFor('PUT', '/settings/tag-order')).toBe('settings:write');
    expect(requiredScopeFor('PUT', '/settings/video')).toBe('settings:write');
    expect(requiredScopeFor('GET', '/settings/completion-lists')).toBe('settings:read');
    expect(requiredScopeFor('PUT', '/settings/contents-view')).toBe('settings:write');
    expect(requiredScopeFor('GET', '/dashboards')).toBe('settings:read');
    expect(requiredScopeFor('POST', '/dashboards')).toBe('settings:write');
  });

  it('ダッシュボードは :id・order まで settings スコープで捕まえる', () => {
    // id は cuid（数値ではない）。1件取得・保存・並び替えを取りこぼすと fail-closed で 403 になる
    const id = 'clx0000000000000000000000';
    expect(requiredScopeFor('GET', `/dashboards/${id}`)).toBe('settings:read');
    expect(requiredScopeFor('PUT', `/dashboards/${id}`)).toBe('settings:write');
    expect(requiredScopeFor('PATCH', `/dashboards/${id}`)).toBe('settings:write');
    expect(requiredScopeFor('DELETE', `/dashboards/${id}`)).toBe('settings:write');
    expect(requiredScopeFor('PUT', '/dashboards/order')).toBe('settings:write');
    // 階層は1段まで（想定外のサブリソースは fail-closed で null）
    expect(requiredScopeFor('GET', `/dashboards/${id}/widgets`)).toBeNull();
  });

  it('ユーザー管理・エクスポート・ストレージは admin', () => {
    expect(requiredScopeFor('GET', '/users')).toBe('admin');
    expect(requiredScopeFor('POST', '/users')).toBe('admin');
    expect(requiredScopeFor('DELETE', '/users/abc')).toBe('admin');
    expect(requiredScopeFor('GET', '/export/db')).toBe('admin');
    expect(requiredScopeFor('GET', '/storage/overview')).toBe('admin');
    expect(requiredScopeFor('DELETE', '/storage/page-cache')).toBe('admin');
    // 実体ファイルの残骸掃除（B2）も他の /storage/* と同じ総称ルールに乗る
    expect(requiredScopeFor('DELETE', '/storage/inbox-files')).toBe('admin');
    expect(requiredScopeFor('DELETE', '/storage/inbox-profile-images')).toBe('admin');
    expect(requiredScopeFor('GET', '/backups')).toBe('admin');
    expect(requiredScopeFor('POST', '/backups/ta-backup-20260101-000000.db/restore')).toBe('admin');
  });

  it('アップロードタスク /upload-tasks は GET も含めて admin', () => {
    expect(requiredScopeFor('GET', '/upload-tasks')).toBe('admin');
    expect(requiredScopeFor('POST', '/upload-tasks')).toBe('admin');
    expect(requiredScopeFor('POST', '/upload-tasks/3f2b8c1e/events')).toBe('admin');
  });

  it('SSE の口 /events は admin', () => {
    expect(requiredScopeFor('GET', '/events')).toBe('admin');
  });

  it('ComicInfo.xml の一括書き込みは GET も含めて admin', () => {
    // 数百件の cbz を実際に書き換える保守作業。contents:write のキーで撃てるようにしない
    expect(requiredScopeFor('GET', '/comic-info/bulk-write')).toBe('admin');
    expect(requiredScopeFor('POST', '/comic-info/bulk-write')).toBe('admin');
    // 差分グループの全件走査も GET を含めて admin
    expect(requiredScopeFor('GET', '/diff-groups/status')).toBe('admin');
    expect(requiredScopeFor('POST', '/diff-groups/backfill')).toBe('admin');
  });

  it('サーバー能力は視聴側スコープに含める', () => {
    // コーデック等の再生可否判定に使う公開情報で、設定として編集する対象ではない。
    // settings:read に置くと動画を見るだけのキーに設定閲覧権が要る形になる
    expect(requiredScopeFor('GET', '/server-info')).toBe('contents:read');
  });
});

describe('requiredScopeFor — 採録の受け皿', () => {
  it('投函は inbox:write / 読み出しは inbox:read', () => {
    expect(requiredScopeFor('POST', '/inbox/collected')).toBe('inbox:write');
    expect(requiredScopeFor('GET', '/inbox/collected')).toBe('inbox:read');
    expect(requiredScopeFor('GET', '/inbox/collected/12')).toBe('inbox:read');
  });

  it('パブリッシャーのプロフィールの削除 2 口は admin（inbox:write ではない）', () => {
    expect(requiredScopeFor('DELETE', '/inbox/publisher-profiles/3')).toBe('admin');
    expect(requiredScopeFor('POST', '/inbox/publisher-profiles/batch-delete')).toBe('admin');
    expect(requiredScopeFor('DELETE', '/inbox/publisher-profiles/3')).not.toBe('inbox:write');
    expect(requiredScopeFor('POST', '/inbox/publisher-profiles/batch-delete')).not.toBe(
      'inbox:write'
    );
  });

  it('クリエイターの届いたプラン・プロフィールの削除は admin（inbox:write でも master:write でもない）', () => {
    expect(requiredScopeFor('POST', '/inbox/creators/delete')).toBe('admin');
  });

  it('サムネイルの配信も inbox:read（既存の GET ルールが /:id 配下を覆う。書き込みは開かない）', () => {
    // ルールは足していない。`^/inbox/collected(\/|$)` が /:id/thumbnail まで覆うことを固定する
    expect(requiredScopeFor('GET', '/inbox/collected/1/thumbnail')).toBe('inbox:read');
    expect(requiredScopeFor('POST', '/inbox/collected/1/thumbnail')).toBeNull();
  });

  // 解決結果だけは実支払額（purchase.price）を返すので money:read。一覧のルールより
  // 前に置いていないと総称ルールに食われ、収集プリセットのキーで金額が読めてしまう
  it('解決結果（/resolved）だけ money:read で、書き込みは開かない', () => {
    expect(requiredScopeFor('GET', '/inbox/collected/1/resolved')).toBe('money:read');
    expect(requiredScopeFor('GET', '/inbox/collected/1')).toBe('inbox:read');
    expect(requiredScopeFor('POST', '/inbox/collected/1/resolved')).toBeNull();
  });

  it('作品ファイル（束）の詳細・1件配信は明示の行で inbox:read、書き込みは開かない', () => {
    expect(requiredScopeFor('GET', '/inbox/collected/1/files')).toBe('inbox:read');
    expect(requiredScopeFor('GET', '/inbox/collected/1/files/0')).toBe('inbox:read');
    expect(requiredScopeFor('POST', '/inbox/collected/1/files')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/collected/1/files/0')).toBeNull();
  });

  it('完了済みの作品ファイルを捨てる DELETE は明示の行で admin（総称には拾われない）', () => {
    // `^/inbox/collected/\d+$` は末尾 $ でこの URL に一致しないので、
    // ルールを足していなければここは null（fail-closed で 403）のまま
    expect(requiredScopeFor('DELETE', '/inbox/collected/1/files')).toBe('admin');
    expect(requiredScopeFor('DELETE', '/inbox/collected/1/files')).not.toBe('inbox:write');
    // :index 付き（1件配信のパス）は削除の対象ではない
    expect(requiredScopeFor('DELETE', '/inbox/collected/1/files/0')).toBeNull();
  });

  it('作品ファイルを staging へ置く POST は upload:write（finalize / abort-upload と同じ枠）', () => {
    expect(requiredScopeFor('POST', '/inbox/collected/1/files/stage')).toBe('upload:write');
    expect(requiredScopeFor('POST', '/inbox/collected/1/files/stage')).not.toBe('inbox:write');
    expect(requiredScopeFor('POST', '/inbox/collected/1/files/stage')).not.toBe('admin');
    // DELETE は別の口（束を捨てる）の専用規則にしか一致しないので、この URL には無い
    expect(requiredScopeFor('DELETE', '/inbox/collected/1/files/stage')).toBeNull();
  });

  it('採録は contents:* を要求しない', () => {
    // 拡張に渡すキーで作品を消せてはいけない。ここが崩れると権限の分離が消える
    expect(requiredScopeFor('POST', '/inbox/collected')).not.toBe('contents:write');
  });

  it('セグメント境界で切れており、似た名前のパスを巻き込まない', () => {
    expect(requiredScopeFor('POST', '/inboxes/collected')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/collected/extra')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox')).toBeNull();
  });

  it('別のサイトで持っている作品の照会は inbox:read（POST だが何も書かない。口は 1 本）', () => {
    expect(requiredScopeFor('POST', '/inbox/owned-elsewhere')).toBe('inbox:read');
    expect(requiredScopeFor('GET', '/inbox/owned-elsewhere')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/owned-elsewhere/x')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/owned-elsewherex')).toBeNull();
  });

  it('照会の結果に出す作品の絵は inbox:read（GET だけ。media:read を持たない拡張のキーで読む）', () => {
    expect(requiredScopeFor('GET', '/inbox/owned-elsewhere/contents/12/thumbnail')).toBe(
      'inbox:read'
    );
    expect(requiredScopeFor('POST', '/inbox/owned-elsewhere/contents/12/thumbnail')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox/owned-elsewhere/contents/x/thumbnail')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox/owned-elsewhere/contents/12')).toBeNull();
  });

  it('プラン一覧の投函は inbox:write（口は POST /inbox/plans ちょうど 1 本）', () => {
    expect(requiredScopeFor('POST', '/inbox/plans')).toBe('inbox:write');
    expect(requiredScopeFor('GET', '/inbox/plans')).toBeNull();
    expect(requiredScopeFor('DELETE', '/inbox/plans')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/plans/1')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/plansx')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/plans/1/image')).toBeNull();
  });

  it('旧 GET /inbox/plans/creators は撤去済み（規則に無い）', () => {
    expect(requiredScopeFor('GET', '/inbox/plans/creators')).toBeNull();
  });

  it('プランの確定は master:write（POST /inbox/plans/confirm ちょうど 1 本）', () => {
    expect(requiredScopeFor('POST', '/inbox/plans/confirm')).toBe('master:write');
    expect(requiredScopeFor('GET', '/inbox/plans/confirm')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/plans/confirm/1')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/plans/confirmx')).toBeNull();
  });

  it('取り込みの件数は money:read（GET /inbox/counts ちょうど 1 本）', () => {
    expect(requiredScopeFor('GET', '/inbox/counts')).toBe('money:read');
    expect(requiredScopeFor('GET', '/inbox/counts/1')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox/countsx')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/counts')).toBeNull();
  });

  it('届いたプランの画像は money:read（GET /inbox/plans/:id/image ちょうど 1 本）', () => {
    expect(requiredScopeFor('GET', '/inbox/plans/12/image')).toBe('money:read');
    expect(requiredScopeFor('GET', '/inbox/plans/x/image')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox/plans/12/image/x')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox/plans/12')).toBeNull();
    expect(requiredScopeFor('DELETE', '/inbox/plans/12/image')).toBeNull();
  });

  it('クリエイターのプロフィールの投函は inbox:write（口は POST /inbox/creator-profiles ちょうど 1 本）', () => {
    expect(requiredScopeFor('POST', '/inbox/creator-profiles')).toBe('inbox:write');
    expect(requiredScopeFor('GET', '/inbox/creator-profiles')).toBeNull();
    // 比較の取得と画像の配信は inbox:read（POST の規則とは別の口）
    expect(requiredScopeFor('GET', '/inbox/creator-profiles/12')).toBe('inbox:read');
    expect(requiredScopeFor('GET', '/inbox/creator-profiles/12/icon')).toBe('inbox:read');
    expect(requiredScopeFor('GET', '/inbox/creator-profiles/12/cover')).toBe('inbox:read');
    expect(requiredScopeFor('GET', '/inbox/creator-profiles/x')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox/creator-profiles/12/other')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/creator-profiles/12')).toBeNull();
    expect(requiredScopeFor('DELETE', '/inbox/creator-profiles/12')).toBeNull();
    expect(requiredScopeFor('DELETE', '/inbox/creator-profiles')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/creator-profiles/1')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/creator-profilesx')).toBeNull();
  });

  it('決済の投函は inbox:write、一覧は money:read（金額を返すので拡張のキーからは読ませない）', () => {
    expect(requiredScopeFor('POST', '/inbox/payments')).toBe('inbox:write');
    expect(requiredScopeFor('GET', '/inbox/payments')).toBe('money:read');
    // 決済に他のメソッド・サブパスの口は無い（総称ルールへ落ちない）
    expect(requiredScopeFor('DELETE', '/inbox/payments')).toBeNull();
    expect(requiredScopeFor('PATCH', '/inbox/payments/1')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/payments/extra')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox/paymentsx')).toBeNull();
  });

  it('同じ人かもしれない組は、読むのが inbox:read、「別の人」と決めるのは master:write', () => {
    expect(requiredScopeFor('GET', '/inbox/creators/same')).toBe('inbox:read');
    expect(requiredScopeFor('POST', '/inbox/creators/same')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/creators/separate')).toBe('master:write');
    expect(requiredScopeFor('GET', '/inbox/creators/separate')).toBeNull();
  });

  it('クリエイター単位の確定は master:write（POST /inbox/creators/confirm ちょうど 1 本）', () => {
    expect(requiredScopeFor('POST', '/inbox/creators/confirm')).toBe('master:write');
    expect(requiredScopeFor('GET', '/inbox/creators/confirm')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/creators/confirm/1')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/creators/confirmx')).toBeNull();
  });

  it('クリエイター単位の取り込みの一覧も money:read（決済の額を含むので。口は GET のみ）', () => {
    expect(requiredScopeFor('GET', '/inbox/creators')).toBe('money:read');
    expect(requiredScopeFor('POST', '/inbox/creators')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox/creators/other')).toBeNull();
  });

  it('決済の案の取得も money:read（POST などの口は無い）', () => {
    expect(requiredScopeFor('GET', '/inbox/payments/payees')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox/payments/proposals')).toBe('money:read');
    expect(requiredScopeFor('POST', '/inbox/payments/payees')).toBeNull();
    expect(requiredScopeFor('GET', '/inbox/payments/other')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/payments/keep-open')).toBe('master:write');
    expect(requiredScopeFor('GET', '/inbox/payments/keep-open')).toBeNull();
  });

  it('決済の確定と「取り込まない」印は master:write（POST のみ）', () => {
    expect(requiredScopeFor('POST', '/inbox/payments/import')).toBe('master:write');
    expect(requiredScopeFor('POST', '/inbox/payments/skip')).toBe('master:write');
    expect(requiredScopeFor('GET', '/inbox/payments/import')).toBeNull();
    expect(requiredScopeFor('DELETE', '/inbox/payments/skip')).toBeNull();
  });

  it('採録の作者の対応を覚える口は master:write（POST のみ）', () => {
    expect(requiredScopeFor('POST', '/inbox/payee-creators/remember')).toBe('master:write');
    expect(requiredScopeFor('GET', '/inbox/payee-creators/remember')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/payee-creators')).toBeNull();
  });

  // 買った事実は採録の封筒で入るので、購入の投函口はもう無い（キーからも叩けない）
  it('購入の投函口は無い', () => {
    expect(requiredScopeFor('POST', '/inbox/purchases')).toBeNull();
    expect(requiredScopeFor('PATCH', '/inbox/purchases/1')).toBeNull();
  });

  it('購入の読み出しだけは money:read を要求する', () => {
    // 一覧が返すのは実際に支払った額。/stats/money と同じ扱いにしないと、
    // 収集プリセット（inbox:read だけ持つ）のキーで全購入履歴の金額が読めてしまう
    expect(requiredScopeFor('GET', '/inbox/purchases')).toBe('money:read');
    expect(requiredScopeFor('GET', '/inbox/purchases')).not.toBe('inbox:read');
  });

  it('購入も似た名前のパスを巻き込まない', () => {
    expect(requiredScopeFor('POST', '/inboxes/purchases')).toBeNull();
    expect(requiredScopeFor('POST', '/inbox/purchases/extra')).toBeNull();
  });

  it('作品への紐付けだけ contents:write（拡張のキーでは叩けない）', () => {
    // どの作品なのかを決めるのは人の判断。inbox:* で作品の鍵を書き換えられると、
    // サイト側の商品IDの読み違いがそのまま別作品の購入になる
    expect(requiredScopeFor('POST', '/inbox/attach')).toBe('contents:write');
    expect(requiredScopeFor('POST', '/inbox/attach')).not.toBe('inbox:write');
  });

  it('実体ファイルの中継（TUS）は upload と同じくメソッドを問わず inbox:write', () => {
    for (const m of ['POST', 'HEAD', 'PATCH', 'DELETE', 'OPTIONS']) {
      expect(requiredScopeFor(m, '/inbox/uploads')).toBe('inbox:write');
      expect(requiredScopeFor(m, '/inbox/uploads/abc123')).toBe('inbox:write');
    }
    // upload:write ではない（拡張のキーに作品側アップロードの権限まで渡さない）
    expect(requiredScopeFor('POST', '/inbox/uploads')).not.toBe('upload:write');
  });

  it('途中で諦めた束の後始末は inbox:write', () => {
    expect(requiredScopeFor('DELETE', '/inbox/collected/12/pending-files')).toBe('inbox:write');
    // 単品の削除（admin）に食われていないことも固定する
    expect(requiredScopeFor('DELETE', '/inbox/collected/12')).toBe('admin');
  });
});
