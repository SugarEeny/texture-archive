/**
 * API スコープの表示定義（フロント側レジストリ）。
 *
 * サーバーの `server/helpers/apiScopes.ts` と**id を一致させて両側に置く**構造
 * （`server/helpers/exportKinds.ts` × `src/components/export/exportItems.ts` と同じ流儀）。
 * スコープを増やすときは両方に1エントリずつ足す。
 *
 * **ここに載っていないスコープが来ても落とさない** — サーバーが正で、UI は
 * 未知の id をそのまま素の文字列として見せる（サーバー先行で増やせるようにするため）。
 *
 * どのスコープを選べるかの判定はここでは持たない。`GET /api/auth/api-keys` の
 * `grantableScopes` をそのまま使う（role の対応表をフロントへ複製しない）。
 */

export interface ScopeGroup {
  label: string;
  scopes: { id: string; label: string; description: string }[];
}

export const SCOPE_GROUPS: ScopeGroup[] = [
  {
    label: '作品',
    scopes: [
      {
        id: 'contents:read',
        label: '作品情報の取得',
        description: '一覧・詳細・検索。ファイルの中身は含まない'
      },
      {
        id: 'files:read',
        label: '作品リソースの取得',
        description: 'ページ画像・動画・音声・文書・ダウンロード（作品の中身そのもの）'
      },
      {
        id: 'media:read',
        label: 'サムネイルの取得',
        description: '一覧用の小さな画像と作者・パブリッシャーのアイコンだけ'
      },
      {
        id: 'contents:write',
        label: '作品の編集',
        description: '作成・更新・削除・サムネイル差し替え'
      }
    ]
  },
  {
    label: 'マスタ',
    scopes: [
      {
        id: 'master:read',
        label: 'マスタの取得',
        description: '作者・タグ・シリーズ・パブリッシャー・プラットフォーム'
      },
      { id: 'master:write', label: 'マスタの編集', description: '作成・更新・削除' }
    ]
  },
  {
    label: '個人の記録',
    scopes: [
      { id: 'progress:read', label: '進捗の取得', description: '読書位置・再生位置・ブックマーク' },
      { id: 'progress:write', label: '進捗の記録', description: '読書位置・再生位置・ブックマーク' },
      { id: 'lists:read', label: 'マイリストの取得', description: 'マイリスト・お気に入り' },
      { id: 'lists:write', label: 'マイリストの編集', description: 'マイリスト・お気に入り' }
    ]
  },
  {
    label: '統計',
    scopes: [
      { id: 'stats:read', label: '統計の取得', description: '閲覧・蔵書・通信量。金額は含まない' },
      { id: 'stats:write', label: '閲覧の記録', description: '閲覧セッションの記録' },
      { id: 'money:read', label: '金額の取得', description: '購入額・価格履歴' }
    ]
  },
  {
    // 採録は投函も閲覧も管理者のみ。作品として実体化できるのが管理者だけなので、
    // その手前も全部そこへ揃えてある（grantableScopesFor が user には出さない）
    label: 'メタデータ取り込み（ブラウザ拡張・管理者のみ）',
    scopes: [
      {
        id: 'inbox:write',
        label: '採録の投函',
        description: 'サイトで見た作品の情報（作品ファイルの送信も含む）を溜める。管理者のみ'
      },
      {
        id: 'inbox:read',
        label: '採録の取得',
        description: '溜めた情報の一覧。管理者のみ'
      }
    ]
  },
  {
    label: 'その他',
    scopes: [
      { id: 'upload:write', label: 'アップロード', description: 'ファイルの送信と取り込みの確定' },
      { id: 'settings:read', label: '設定の取得', description: 'ビューア設定・表示設定' },
      { id: 'settings:write', label: '設定の変更', description: 'ビューア設定・表示設定' },
      {
        id: 'admin',
        label: '管理操作',
        description: 'ユーザー管理・バックアップ・ストレージ管理'
      }
    ]
  }
];

/** id → 表示ラベル。未知の id は id そのものを返す */
const LABEL_BY_ID = new Map(
  SCOPE_GROUPS.flatMap((g) => g.scopes).map((s) => [s.id, s.label] as const)
);

export function scopeLabel(id: string): string {
  return LABEL_BY_ID.get(id) ?? id;
}

/**
 * 用途プリセット。チェックを一括で入れるだけの補助で、権限そのものではない。
 * 付与できないスコープが混ざる場合は選択時に落とす（発行者の role による）。
 */
export interface ScopePreset {
  id: string;
  label: string;
  description: string;
  scopes: string[];
}

export const SCOPE_PRESETS: ScopePreset[] = [
  {
    id: 'photo-frame',
    label: 'フォトフレーム',
    description: '作品を表示するだけ。編集や統計には触れない',
    scopes: ['contents:read', 'files:read', 'media:read']
  },
  {
    id: 'reader',
    label: '読書アプリ',
    description: '表示に加えて進捗とマイリストを同期する',
    scopes: [
      'contents:read',
      'files:read',
      'media:read',
      'progress:read',
      'progress:write',
      'lists:read',
      'lists:write'
    ]
  },
  {
    id: 'importer',
    label: '取り込み（Chrome 拡張など）',
    description: '作品とマスタを作ってファイルを送る',
    scopes: ['contents:read', 'contents:write', 'master:read', 'master:write', 'upload:write']
  },
  {
    id: 'collector',
    label: 'メタデータ収集（ブラウザ拡張）',
    description: 'サイトで見た作品の情報を溜めるだけ。作品もファイルも触らない',
    // master:read は投函の platform 名を Platform マスタと一致させるため。
    // 引けないと、拡張は名前が違うことに 400 が返ってから気づくことになる
    scopes: ['inbox:read', 'inbox:write', 'master:read']
  },
  {
    id: 'dashboard',
    label: '統計ダッシュボード',
    description: '集計の閲覧のみ。金額は含まない',
    scopes: ['stats:read', 'contents:read']
  }
];
