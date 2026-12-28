// 購入ページ（showPublisher）では primaryCreator と publisher が同じ「サークル / 作者」
// 欄を取り合う。どちらを入れるかを決める純関数。
//
// **両方あれば publisher を採る。** primaryCreator は元々「音声ファイルの albumartist」のレーンで
// （mergeAudioTracks が入れる）、買い切りサイトの採録では publisher にサークル名、primaryCreator に
// クレジットの 1 人目（声優等）が入ることが実データで分かっている。片方しか無ければそれを採るので、
// 音声ファイルの取り込み（publisher が無い）は従来どおり primaryCreator が入る。
//
// 定期購読・SNS（showPublisher が false）では primaryCreator が「作者」欄の必須値になるため畳まない。

import type { ExtractedMetadata } from './types';

/** 「サークル / 作者」欄へ入れる 1 つの値。畳まないページでは null */
export interface MergedPrimaryEntity {
  value: string;
  field: 'primaryCreator' | 'publisher';
}

export function mergedPrimaryEntity(
  metadata: Pick<ExtractedMetadata, 'primaryCreator' | 'publisher'>,
  showPublisher: boolean
): MergedPrimaryEntity | null {
  if (!showPublisher) return null;
  const { primaryCreator, publisher } = metadata;
  if (publisher) return { value: publisher, field: 'publisher' };
  if (primaryCreator) return { value: primaryCreator, field: 'primaryCreator' };
  return null;
}
