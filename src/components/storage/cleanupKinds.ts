/**
 * 不要データの削除の「種目」と、その確認ダイアログの文面。
 *
 * `CleanupSection` から切り出してあるのは、種目が増えるたびに表だけが伸びてセクションが
 * 行数規約の目安（コンポーネント 150 行）を押し上げるため。ここに置くと文面が純データに
 * なり、画面を起こさずに読める・テストできる。
 */

export type CleanupKind = 'pageCache' | 'staging' | 'transcode' | 'inboxThumbnails' | 'inboxProfileImages' | 'inboxFiles';

export interface CleanupConfirmText {
  title: string;
  description: string;
}

/**
 * 確認文は**何が失われないか**を必ず書く。どれも「消しても作り直せる / 作品のデータは
 * 減らない」ものだけを対象にしているので、そこを言わないと押す判断ができない。
 */
export const CLEANUP_CONFIRM_TEXT: Record<CleanupKind, CleanupConfirmText> = {
  pageCache: {
    title: 'ページキャッシュを削除しますか？',
    description: 'ビューアーで再表示したときに作り直されるため、作品データは失われません。'
  },
  staging: {
    title: 'アップロード残骸を削除しますか？',
    description: '選択した作業ファイルを削除します。受信中のものは自動的に除外されます。'
  },
  transcode: {
    title: 'トランスコード残骸を削除しますか？',
    description: '再生に使われていない変換データを削除します。再生中のセッションは残ります。'
  },
  inboxThumbnails: {
    title: '採録サムネイルの孤児を削除しますか？',
    description:
      'どの採録からも参照されていない画像を削除します。採録の一覧の見た目は変わりません。'
  },
  inboxProfileImages: {
    title: 'プロフィール・プランの画像の孤児を削除しますか？',
    description:
      '届いたプロフィール（クリエイター・パブリッシャー）とプランのどれからも参照されていない画像を削除します。取り込みの一覧と、反映済みのアイコン・カバー・バナーは変わりません。'
  },
  inboxFiles: {
    title: '採録の作品ファイルの残骸を削除しますか？',
    // 受信を終えた束は対象外（取り直せない実体なので、掃除では消さない）。そこを言っておく
    description:
      '受信途中のまま 24 時間以上経った作品ファイルと、どの採録にも属さないファイルを削除します。受信を終えた作品ファイルは残ります。'
  }
};
