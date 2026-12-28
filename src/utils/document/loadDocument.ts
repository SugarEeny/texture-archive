import type { DocumentKind } from './documentFile';
import type { DocumentModel } from './documentModel';

/**
 * 形式別パーサへの窓口。パーサ本体は動的 import してビューアー初期チャンクから外す。
 * preloadParser で本文ダウンロードとパーサ chunk の取得を並行できる
 * （モジュールレベル Promise キャッシュは pdfClient / zipEntry と同じ前例）。
 */

type DocumentParser = (data: Blob) => Promise<DocumentModel>;

const parserCache = new Map<DocumentKind, Promise<DocumentParser>>();

async function importParser(kind: DocumentKind): Promise<DocumentParser> {
  if (kind === 'txt') {
    const { parseAozora } = await import('./aozora/parseAozora');
    return async (data: Blob) => parseAozora(new Uint8Array(await data.arrayBuffer()));
  }
  if (kind === 'epub') {
    const [{ parseEpub }, { openZipEntries }] = await Promise.all([
      import('./epub/parseEpub'),
      import('../zipEntry')
    ]);
    return async (data: Blob) => parseEpub(await openZipEntries(data));
  }
  throw new Error(`未対応のドキュメント形式です: ${kind}`);
}

/** パーサ chunk の import を先行発行する。同一 kind は同一 Promise を共有する */
export function preloadParser(kind: DocumentKind): Promise<DocumentParser> {
  let p = parserCache.get(kind);
  if (!p) {
    p = importParser(kind);
    // chunk 読み込み失敗時に再試行できるよう、失敗した Promise はキャッシュに残さない
    p.catch(() => parserCache.delete(kind));
    parserCache.set(kind, p);
  }
  return p;
}

export async function loadDocument(kind: DocumentKind, data: Blob): Promise<DocumentModel> {
  return (await preloadParser(kind))(data);
}
