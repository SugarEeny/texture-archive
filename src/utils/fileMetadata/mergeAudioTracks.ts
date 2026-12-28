// 1スロットに入った複数の音声ファイルを「1作品」のメタデータへ畳み込む。
// アルバム内で値が割れている項目（トラックごとの title 等）は作品情報になり得ないため捨てる。
// ただしアーティストだけは、割れていても「クレジット」として全員拾う。
// 純関数。

import type { ExtractedCreator, ExtractedMetadata, RawAudioTag } from './types';
import { mapRole } from './roleMap';

/** 全トラックで同じ値だったときだけその値を返す */
function commonValue<T>(tracks: RawAudioTag[], pick: (t: RawAudioTag) => T | undefined) {
  const first = pick(tracks[0]);
  if (first == null || first === '') return undefined;
  return tracks.every((t) => pick(t) === first) ? first : undefined;
}

export function mergeAudioTracks(tracks: RawAudioTag[]): ExtractedMetadata | null {
  if (tracks.length === 0) return null;

  // 全曲共通のアーティストは作品の代表者。必須欄（サークル / 作者）へ入る。
  // albumartist が無いアルバムでは全曲共通の artist が同じ役割を果たす
  const primaryCreator =
    commonValue(tracks, (t) => t.albumartist) ?? commonValue(tracks, (t) => t.artist);

  const creators: ExtractedCreator[] = [];
  const seen = new Set<string>();
  const push = (name: string | undefined, sourceRole: string) => {
    if (!name) return;
    // albumartist と artist は同じロールへ写るため、重複判定は名前だけでなくロール込みで行う。
    // 作品形式は渡さない（演者と作曲者を畳まないため。役割は resolveCreatorRoles が後段で決める）
    const key = `${mapRole('audio', sourceRole)}\t${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    creators.push({ name, sourceRole });
  };
  // 代表者になれなかった（＝トラックごとに割れた）アーティストはクレジットとして残す
  const pushPerformer = (name: string | undefined, sourceRole: string) => {
    if (name === primaryCreator) return;
    push(name, sourceRole);
  };

  for (const t of tracks) {
    pushPerformer(t.albumartist, 'albumartist');
    pushPerformer(t.artist, 'artist');
  }
  for (const t of tracks) push(t.composer, 'composer');

  const year = commonValue(tracks, (t) => t.year);
  const genre = commonValue(tracks, (t) => t.genre?.[0]);
  const title = commonValue(tracks, (t) => t.album);
  const releaseDate = year ? `${year}-01-01` : undefined;

  const hasAnything = title || primaryCreator || creators.length > 0 || genre || releaseDate;
  if (!hasAnything) return null;

  return {
    source: 'audio',
    title,
    primaryCreator,
    creators,
    tagNames: genre ? [genre] : [],
    releaseDate
  };
}
