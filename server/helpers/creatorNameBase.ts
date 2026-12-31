/**
 * 作者名の末尾に付く、時期で変わる告知（「名前@C105 土曜東A-01a」「名前＠お仕事募集中」）の扱い。
 *
 * サイト上の ID で対応を覚えた人は、名前が変わっても追える。ここは **ID では決まらず名前で探すとき**と、
 * 名前から新しく作るときのためのもの。DB に触れない純関数。
 */

/** 告知と言い切れる言葉。これを含まない区切りの後ろ（所属・別名など）は名前の一部として残す */
const ANNOUNCEMENT = new RegExp(
  [
    // 即売会の名前と回（ABC105 のような語の途中は拾わない）
    '(?<![a-z0-9])c\\d{2,3}(?!\\d)',
    'コミケ|コミックマーケット|コミティア|comitia|例大祭|[夏冬春秋]コミ',
    // 参加する日と配置
    '[1-4１-４]日目',
    '[土日月火水木金祝]曜?日?\\s*[東西南北]',
    '[東西南北]\\s*\\d?\\s*(?:ホール)?\\s*["“「]?[a-zぁ-んァ-ヶ]["”」]?\\s*[-‐ー−]?\\s*\\d{2}\\s*[ab]?(?![a-z0-9])',
    // 仕事・頒布の知らせ
    '(?:仕事|依頼|リクエスト|skeb|コミッション|commission).*(?:募集|受付|歓迎|停止|休止|open|closed?)',
    '(?:新刊|既刊|通販|委託|予約).*(?:中|開始|あり|受付|頒布|発売)'
  ].join('|'),
  'i'
);

/** 名前と告知の間に置かれる区切り。日付の「12/30」は区切りにしない */
const SEPARATOR = /[@＠|｜【[［(（〈《]|[/／](?!\d)/u;

/** 比べるときだけ全角の英数字・記号を半角にする。長さが変わらない置き換えなので位置がずれない */
const toHalfWidth = (text: string): string =>
  text.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

const normalize = (name: string): string => name.normalize('NFC').trim();

/** 告知の始まる位置。無ければ -1 */
function announcementStart(text: string): number {
  // 区切り記号で分けた一区画ずつ見る。「名前(青)@C105」の (青) は名前なので残す
  let index = 0;
  for (const part of text.split(new RegExp(`(?=${SEPARATOR.source})`, 'u'))) {
    if (index > 0 && ANNOUNCEMENT.test(toHalfWidth(part))) return index;
    index += part.length;
  }
  // 空白だけで続ける形（「名前 C105東A01a」）は、空白の直後が告知で始まるときだけ
  for (const space of text.matchAll(/\s+/gu)) {
    if (toHalfWidth(text.slice(space.index).trimStart()).search(ANNOUNCEMENT) === 0) {
      return space.index;
    }
  }
  return -1;
}

/**
 * 末尾の告知を除いた名前。告知と言い切れなければ、名前をそのまま返す（NFC・前後の空白だけ揃える）。
 * 新しく作るクリエイターの名前にもなるので、迷うものは残す側に倒す。
 */
export function nameWithoutAnnouncement(name: string): string {
  const text = normalize(name);
  const start = announcementStart(text);
  const base = start > 0 ? text.slice(0, start).trim() : '';
  return base === '' ? text : base;
}

/**
 * 「@」より前。所属や別名のこともあるので、**人に見せる候補を探すときだけ**使い、
 * 自動の対応付けや名前の登録には使わない。
 */
export function looseNameBase(name: string): string {
  const text = nameWithoutAnnouncement(name);
  const at = text.search(/[@＠]/);
  const base = at > 0 ? text.slice(0, at).trim() : '';
  return base === '' ? text : base;
}
