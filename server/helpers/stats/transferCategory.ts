/**
 * リクエストパスを通信量の集計カテゴリへ落とす純粋関数。
 *
 * 「何にバイトを使ったか」を見せるための分類なので、**同じ `/video/` 配下でも
 * 進捗 API は api 側に寄せる**（再生位置の PUT を video に混ぜると
 * 「動画で何GB使ったか」の数字が汚れる）。
 */

export const TRANSFER_CATEGORIES = [
  'video',
  'audio',
  'page',
  'thumbnail',
  'document',
  'download',
  'upload',
  'api'
] as const;

export type TransferCategory = (typeof TRANSFER_CATEGORIES)[number];

/** 実体のバイトを運ぶ経路だけを列挙する。ここに無いものは api 扱い */
const RULES: ReadonlyArray<{ re: RegExp; category: TransferCategory }> = [
  // /video/progress と /video/playback は転送ではなくメタ情報なので除く
  { re: /^\/contents\/\d+\/video\/(file|frame|hls)\b/, category: 'video' },
  { re: /^\/contents\/\d+\/audio\/file\b/, category: 'audio' },
  { re: /^\/contents\/\d+\/document\/file\b/, category: 'document' },
  { re: /^\/contents\/\d+\/page\/\d+/, category: 'page' },
  { re: /^\/contents\/\d+\/download\b/, category: 'download' },
  {
    re: /^\/media\/(\d+\/thumbnail|creators\/\d+\/icon|publishers\/\d+\/icon)\b/,
    category: 'thumbnail'
  },
  { re: /^\/upload(-plain)?(\/|$)/, category: 'upload' },
  // 採録に添える実体ファイルの中継（TUS）も同じ tusd を使う転送経路
  { re: /^\/inbox\/uploads(\/|$)/, category: 'upload' }
];

export function categorizeTransfer(pathname: string): TransferCategory {
  const path = pathname.split('?')[0];
  for (const rule of RULES) {
    if (rule.re.test(path)) return rule.category;
  }
  return 'api';
}
