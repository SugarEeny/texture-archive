import { isImageContentType } from '../finalizeValidation';
import type { FingerprintKind } from '../duplicates/blockIndex';

/**
 * コンテンツ種別から、どの指紋を取るかを決める。
 *
 * ゲーム・小説・その他ファイルは知覚ハッシュも音響指紋も原理的に取れない。
 * これらの重複は、タイトルの類似度やファイル構成といった別の軸に任せる。
 * 知らない種別も null にして、種別が増えたときに黙って壊れないようにする。
 */
export function fingerprintKindFor(contentTypeId: string | undefined): FingerprintKind | null {
  if (isImageContentType(contentTypeId)) return 'image';
  if (contentTypeId === 'video') return 'video';
  if (contentTypeId === 'audio' || contentTypeId === 'voice') return 'audio';
  return null;
}
