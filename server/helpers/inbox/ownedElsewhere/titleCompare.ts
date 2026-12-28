import { toMatchKey } from '../../matchKey';
import {
  PUNCT_SPACE,
  TAIL_EDITION,
  TAIL_NUMBER,
  VOLUME_MARKERS,
  buildTitleStem,
  foldFullwidthAlnum
} from '../../titleCarryover/titleStem';

const LEADING_BRACKETS = /^(?:\s*【[^】]*】)+\s*/;
const TRAILING_BRACKETS = /\s*(?:【[^】]*】\s*)+$/;

/**
 * 先頭・末尾に連なる【…】（宣伝文句: 【50%OFF】【新作】）だけを落とす。
 * 中ほどの【】は題名の一部のことが多いので残す。
 * 落とすと幹（巻数・記号を除いた形）が空になる題名（`【推しの子】 1巻`）は、題名そのものなので元の値を返す。
 */
export function stripPromoBrackets(raw: string): string {
  const stripped = raw.replace(LEADING_BRACKETS, '').replace(TRAILING_BRACKETS, '');
  if (stripped === raw) return raw;
  return hasStem(stripped) ? stripped : raw;
}

/** 巻数・記号を除いた幹が空でないか（buildTitleStem は空のとき退避するので自前で判定する） */
function hasStem(value: string): boolean {
  let key = toMatchKey(foldFullwidthAlnum(value));
  for (const marker of VOLUME_MARKERS) key = key.replace(marker, '');
  return key.replace(TAIL_EDITION, '').replace(TAIL_NUMBER, '').replace(PUNCT_SPACE, '') !== '';
}

/**
 * 同一作品の比較キー。巻数を残す（vol.1 と vol.2 は別作品のため。巻数を落とす幹は類似度用）。
 * 手順: 前後の宣伝【】除去 → 全角英数畳み → 照合キー化 → 記号・空白除去。
 */
export function titleKey(raw: string): string {
  return toMatchKey(foldFullwidthAlnum(stripPromoBrackets(raw))).replace(PUNCT_SPACE, '');
}

/**
 * 題名から巻数表記を拾う（マーカー数字 → 末尾の分冊 → 末尾の裸数字の順、`,` 連結）。無ければ null。
 * 定数は titleStem.ts と共有し、幹の判定とずれないようにする。
 */
export function extractVolume(raw: string): string | null {
  let key = toMatchKey(foldFullwidthAlnum(raw));
  const found: string[] = [];
  for (const marker of VOLUME_MARKERS) {
    key = key.replace(marker, (m) => {
      found.push(markerValue(m));
      return '';
    });
  }
  const edition = TAIL_EDITION.exec(key);
  if (edition) {
    found.push(edition[0]);
    key = key.replace(TAIL_EDITION, '');
  }
  const tail = TAIL_NUMBER.exec(key);
  if (tail) found.push(String(Number(tail[0].replace(/[^\d.]/g, ''))));
  return found.length > 0 ? found.join(',') : null;
}

/** マーカー 1 件から巻の値を取り出す。`上巻` 等は語、数字は Number で正規化 */
function markerValue(marker: string): string {
  const word = /^([上中下前後])巻$/.exec(marker);
  if (word) return word[1];
  const num = /\d+(?:\.\d+)?/.exec(marker);
  return num ? String(Number(num[0])) : marker;
}

/** 両方に巻数があり値が違うときだけ true（片方が無いときは判断しない） */
export function volumesConflict(a: string | null, b: string | null): boolean {
  return a !== null && b !== null && a !== b;
}

export interface TitleInfo {
  key: string;
  stem: string;
  volume: string | null;
}

export function titleInfo(raw: string): TitleInfo {
  return {
    key: titleKey(raw),
    stem: buildTitleStem(stripPromoBrackets(raw)),
    volume: extractVolume(raw)
  };
}
