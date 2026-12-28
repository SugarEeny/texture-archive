// 書き出した ComicInfo.xml のバイト列から短い指紋を取る純関数。
// 利用元: Phase 3 の cbz 書き込み判定（同じ内容なら書き直さない）。
// 依存: node:crypto のみ。
// 注意: ハッシュ対象は XML 文字列そのもの（buildComicInfoXml の出力）。ファイルは読まない。
import { createHash } from 'crypto';

export function hashComicInfoXml(xml: string): string {
  return createHash('sha256').update(xml, 'utf8').digest('hex');
}
