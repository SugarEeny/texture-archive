// スロット内のファイル群から埋め込みメタデータを取り出すディスパッチャ。
// 抽出できなければ null（＝取り込みダイアログを出さない）。

import { isAudioFile, isReadableArchive } from '../fileUtils';
import type { ExtractedMetadata } from './types';
import { readComicInfoXml } from './readComicInfo';
import { parseComicInfoXml } from './parseComicInfoXml';
import { readEpubOpfXml } from './readEpubMetadata';
import { parseEpubMetadata } from './parseEpubMetadata';
import { extractAudioTags } from './extractAudioTags';
import { extractAudioMetadata } from './extractAudioMetadata';

function isEpub(name: string): boolean {
  return (name.split('.').pop()?.toLowerCase() ?? '') === 'epub';
}

export async function extractFileMetadata(files: File[]): Promise<ExtractedMetadata | null> {
  const epub = files.find((f) => isEpub(f.name));
  if (epub) {
    const opfXml = await readEpubOpfXml(epub);
    return opfXml ? parseEpubMetadata(opfXml) : null;
  }

  const archive = files.find((f) => isReadableArchive(f.name));
  if (archive) {
    const xml = await readComicInfoXml(archive);
    return xml ? parseComicInfoXml(xml) : null;
  }

  const audioFiles = files.filter((f) => isAudioFile(f.name));
  if (audioFiles.length > 0) {
    return extractAudioMetadata(audioFiles, extractAudioTags);
  }

  return null;
}
