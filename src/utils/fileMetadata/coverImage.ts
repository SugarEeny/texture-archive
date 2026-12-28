// 表紙画像の取り出し。useAutoThumbnail が画像・アーカイブ・動画の後段で使う。
// 音声のアルバムアートと epub の cover を、既存のサムネイル自動確定と同じ土俵に載せる。

import { openZipEntries } from '../zipEntry';
import { isAudioFile } from '../fileUtils';
import { opfPathFromContainer, resolveHref } from '../document/epub/parseOpf';

const CONTAINER_PATH = 'META-INF/container.xml';

function isEpub(name: string): boolean {
  return (name.split('.').pop()?.toLowerCase() ?? '') === 'epub';
}

interface ManifestItem {
  href: string;
  mediaType: string;
}

function manifestItems(doc: Document): Map<string, ManifestItem> {
  const items = new Map<string, ManifestItem>();
  for (const item of Array.from(doc.getElementsByTagName('item'))) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    if (!id || !href) continue;
    items.set(id, { href, mediaType: item.getAttribute('media-type') ?? '' });
  }
  return items;
}

/** EPUB2 の `<meta name="cover" content="itemId">` から表紙 item の id を得る */
function coverIdFromMeta(doc: Document): string | null {
  for (const meta of Array.from(doc.getElementsByTagName('meta'))) {
    if (meta.getAttribute('name') === 'cover') return meta.getAttribute('content');
  }
  return null;
}

/** OPF から表紙画像の zip 内絶対パスを解決する。純関数 */
export function findEpubCoverPath(opfPath: string, opfXml: string): string | null {
  const doc = new DOMParser().parseFromString(opfXml, 'application/xml');

  // EPUB3: manifest の item に properties="cover-image" が付く
  for (const item of Array.from(doc.getElementsByTagName('item'))) {
    const properties = item.getAttribute('properties') ?? '';
    const href = item.getAttribute('href');
    if (href && properties.split(/\s+/).includes('cover-image')) {
      return resolveHref(opfPath, href);
    }
  }

  // EPUB2: metadata から id 参照
  const coverId = coverIdFromMeta(doc);
  const item = coverId ? manifestItems(doc).get(coverId) : undefined;
  if (item?.mediaType.startsWith('image/')) return resolveHref(opfPath, item.href);

  return null;
}

async function extractEpubCover(file: File): Promise<File | null> {
  const entries = await openZipEntries(file);
  const containerXml = await entries.getText(CONTAINER_PATH);
  if (!containerXml) return null;
  const opfPath = opfPathFromContainer(containerXml);
  if (!opfPath) return null;
  const opfXml = await entries.getText(opfPath);
  if (!opfXml) return null;

  const coverPath = findEpubCoverPath(opfPath, opfXml);
  if (!coverPath) return null;
  const blob = await entries.getBlob(coverPath);
  if (!blob) return null;

  const name = coverPath.split('/').pop() ?? 'cover';
  return new File([blob], name, { type: blob.type || 'image/jpeg' });
}

async function extractAudioCover(file: File): Promise<File | null> {
  const { parseBlob } = await import('music-metadata');
  const { common } = await parseBlob(file, { skipCovers: false });
  const picture = common.picture?.[0];
  if (!picture) return null;
  const blob = new Blob([new Uint8Array(picture.data)], { type: picture.format });
  const extension = picture.format?.split('/').pop() ?? 'jpg';
  return new File([blob], `cover.${extension}`, { type: blob.type });
}

/** 音声のアルバムアート / epub の表紙を File として返す。取れなければ null */
export async function extractCoverImageFile(file: File): Promise<File | null> {
  try {
    if (isEpub(file.name)) return await extractEpubCover(file);
    if (isAudioFile(file.name)) return await extractAudioCover(file);
    return null;
  } catch {
    return null;
  }
}
