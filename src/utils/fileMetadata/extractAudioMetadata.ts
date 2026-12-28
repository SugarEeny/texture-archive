// 複数の音声ファイルを1作品分のメタデータへまとめる。
// タグ読み取りは引数で受け取る（動的 import を含む I/O を切り離し、テストから差し替えられるようにする）。

import type { ExtractedMetadata, RawAudioTag } from './types';
import { mergeAudioTracks } from './mergeAudioTracks';

/** 数百トラックのボックスセットで解析が伸び続けないための上限 */
export const MAX_AUDIO_FILES = 200;

export type AudioTagReader = (file: File) => Promise<RawAudioTag | null>;

export async function extractAudioMetadata(
  audioFiles: File[],
  readTags: AudioTagReader
): Promise<ExtractedMetadata | null> {
  const targets = audioFiles.slice(0, MAX_AUDIO_FILES);
  const tags = (await Promise.all(targets.map((f) => readTags(f)))).filter((t) => t !== null);
  const merged = mergeAudioTracks(tags);
  if (!merged) return null;
  return audioFiles.length > targets.length ? { ...merged, truncated: true } : merged;
}
