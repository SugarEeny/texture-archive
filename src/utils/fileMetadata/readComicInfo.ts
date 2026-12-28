// zip/cbz 同梱の ComicInfo.xml を取り出す。エントリ名の大文字小文字は実データで揺れる。

import { openZipEntries } from '../zipEntry';

const COMIC_INFO_NAME = 'comicinfo.xml';

export async function readComicInfoXml(file: File): Promise<string | null> {
  try {
    const entries = await openZipEntries(file);
    // ルート直下を想定しつつ、書庫によってはフォルダ配下にあるため basename で照合する
    const name = entries.names.find((n) => n.split('/').pop()?.toLowerCase() === COMIC_INFO_NAME);
    return name ? await entries.getText(name) : null;
  } catch {
    return null;
  }
}
