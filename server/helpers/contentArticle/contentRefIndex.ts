import path from 'path';
import { listCbzImageEntryNames } from '../cbzReader';
import { logger } from '../logger';
import { computeTotalPages, isPdfBackedContent, isViewableContentType } from '../viewerPaging';
import { normalizePendingName, type PendingRef } from './pendingRefs';
import { buildTaRefUrl } from './taContentRef';

/**
 * 保存が終わった作品の状態から、保存前のファイルを指す未確定参照（`ta:pending/…`）を
 * 作品側の参照 URL（`ta:page/N` / `ta:file/N` / `ta:content/<id>/…`）へ解決する。
 *
 * **番号は名前から引く**。フロントとサーバーでファイルの並びが違い、音声はトラック順へ
 * 並び替わるため、保存後の ContentFile / cbz の並びだけを正とする。
 * 引けなければ null（書き換えない）。別の画像へ倒さない。
 *
 * 名前の規則（根拠は finalize の保存処理）:
 * - 手元の画像だけの manga / cg は `archiveImagesToCbz` が entry 名 = アップロード名（フラット）の
 *   cbz にまとめ、画像は ContentFile にならない（processMainSlot.ts:allImages → archiveImagesToCbz）
 * - それ以外は `saveContentFiles` がアップロード名のまま保存（zip / cbz はそのまま、中身のパスも不変）
 * - 作り直し（keep）では新規ファイルが cbz のフラットな entry になり、重複は `uniqueName` で改名される
 *   → 呼び出し側が `renames`（staging 名 → 最終名）で渡す
 */

export interface RefTargetFile {
  fileIndex: number;
  fileName: string | null;
  originalName?: string | null;
  /** PDF のページ数など（computeTotalPages が使う） */
  length?: number | null;
}

export interface ContentRefIndexInput {
  /** 記事の作品 */
  articleContentId: number;
  /** 解決先の作品（記事の作品自身か、同じ家族の別の作品） */
  content: { contentId: number; contentTypeId: string; files: readonly RefTargetFile[] };
  /** 作品フォルダの絶対パス（ContentFile.fileName をここに join する） */
  contentDir: string;
  /** keep の作り直しで改名された分: staging 名 → 最終名 */
  renames?: ReadonlyMap<string, string>;
  /** cbz の画像 entry のフルパス一覧（ページ順）。テストでの呼び出し回数の観測用に差し替え可能 */
  listCbzEntries?: (cbzPath: string) => Promise<string[]>;
}

export type PendingRefResolver = (ref: PendingRef) => string | null;

/**
 * ファイル参照（`ta:file/N`）で引く作品形式。フロントの `resolveTaRef.ts` の FILE_ENDPOINTS と
 * 同じ集合（`contentRefIndex.test.ts` が taRefModeFor との一致を固定する）
 */
const FILE_CONTENT_TYPES: ReadonlySet<string> = new Set([
  'video',
  'voice',
  'audio',
  'novel',
  'files'
]);

export function isFileRefContentType(contentTypeId: string): boolean {
  return FILE_CONTENT_TYPES.has(contentTypeId);
}

function nfc(name: string | null | undefined): string | null {
  return name == null ? null : normalizePendingName(name);
}

/** 先勝ちで Map に入れる */
function setFirst<V>(map: Map<string, V>, key: string | null, value: V): void {
  if (key !== null && !map.has(key)) map.set(key, value);
}

async function safeListEntries(
  list: (cbzPath: string) => Promise<string[]>,
  cbzPath: string
): Promise<string[]> {
  try {
    return await list(cbzPath);
  } catch (err) {
    logger.warn('contentRefIndex', 'Could not open the CBZ to resolve article references', {
      cbzPath,
      err
    });
    return [];
  }
}

/**
 * 作品 1 件ぶんの解決関数を作る。cbz は最大 1 回だけ開き、以降は Map を引くだけ。
 * 呼ぶ側は参照を持つスロットの作品ごとに 1 つ作る（slotKey → 作品の対応は呼び出し側が持つ）
 */
export async function createContentRefResolver(
  input: ContentRefIndexInput
): Promise<PendingRefResolver> {
  const { articleContentId, content, contentDir, renames } = input;
  const list = input.listCbzEntries ?? listCbzImageEntryNames;
  const contentId = content.contentId === articleContentId ? undefined : content.contentId;
  const files = [...content.files].sort((a, b) => a.fileIndex - b.fileIndex);

  const renameMap = new Map<string, string>();
  for (const [from, to] of renames ?? []) renameMap.set(normalizePendingName(from), to);
  const finalName = (fileName: string) => nfc(renameMap.get(fileName) ?? fileName) ?? fileName;

  const asPage = (page: number) => buildTaRefUrl({ kind: 'page', page }, contentId);
  const asFile = (fileIndex: number) => buildTaRefUrl({ kind: 'file', fileIndex }, contentId);

  const viewableLike = {
    contentTypeId: content.contentTypeId,
    path: null,
    contentFiles: files.map((f) => ({
      fileIndex: f.fileIndex,
      fileName: f.fileName,
      length: f.length ?? null
    }))
  };

  if (isViewableContentType(content.contentTypeId)) {
    // PDF: 1 ファイルに N ページ
    if (isPdfBackedContent(viewableLike)) {
      const total = computeTotalPages(viewableLike);
      return (ref) =>
        ref.target.kind === 'page' && ref.target.page <= total ? asPage(ref.target.page) : null;
    }

    // image: 1 ファイル = 1 ページ（ContentFile の並びがそのままページ順）
    if (content.contentTypeId === 'image') {
      const pageByName = new Map<string, number>();
      files.forEach((f, i) => setFirst(pageByName, nfc(f.fileName), i + 1));
      return (ref) => {
        if (ref.target.kind !== 'file') return null;
        const page = pageByName.get(finalName(ref.fileName));
        return page === undefined ? null : asPage(page);
      };
    }

    // manga / cg: 先頭の ContentFile が cbz（zip）。ページ = その画像 entry のベースネーム numeric 順
    const container = files[0]?.fileName;
    if (!container) return () => null;
    const containerName = nfc(container);
    const entryNames = await safeListEntries(list, path.join(contentDir, container));
    const pageByEntry = new Map<string, number>();
    entryNames.forEach((name, i) => setFirst(pageByEntry, nfc(name), i + 1));
    const savedAsFile = new Set(files.map((f) => nfc(f.fileName)));

    return (ref) => {
      const fileName = finalName(ref.fileName);
      if (ref.target.kind === 'entry') {
        // 元の zip / cbz の中の 1 枚: そのアーカイブが cbz そのものの場合だけ
        if (fileName !== containerName) return null;
        const page = pageByEntry.get(normalizePendingName(ref.target.entryName));
        return page === undefined ? null : asPage(page);
      }
      if (ref.target.kind === 'file') {
        // 別の ContentFile として保存されたファイル（zip そのもの・2 つ目以降の zip 等）はページに出来ない。
        // 手元の画像だけの場合は ContentFile にならず cbz のフラットな entry になる
        if (savedAsFile.has(fileName)) return null;
        const page = pageByEntry.get(fileName);
        return page === undefined ? null : asPage(page);
      }
      return null;
    };
  }

  if (isFileRefContentType(content.contentTypeId)) {
    // fileName を優先し、無ければ採録の元の名前。fileIndex は保存後の値（音声はトラック順に並び替え済み）
    const byFileName = new Map<string, number>();
    const byOriginalName = new Map<string, number>();
    for (const f of files) {
      setFirst(byFileName, nfc(f.fileName), f.fileIndex);
      setFirst(byOriginalName, nfc(f.originalName), f.fileIndex);
    }
    return (ref) => {
      // entry 参照は、その zip ファイル全体を指す
      if (ref.target.kind === 'page') return null;
      const name = finalName(ref.fileName);
      const fileIndex = byFileName.get(name) ?? byOriginalName.get(name);
      return fileIndex === undefined ? null : asFile(fileIndex);
    };
  }

  return () => null;
}
