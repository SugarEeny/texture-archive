import { storedFilePrefix } from '../inbox/files/fileSetPaths';
import type { CollectedRef } from './collectedRefs';
import { buildTaRefUrl } from './taContentRef';

/**
 * 採録の参照（`ta:<kind>/<n>`）を作品側の参照 URL へ解決する純関数（DB は引かない。
 * 引く側は `collectedArticleRefs.ts`）。
 *
 * 規則（同じ採録の**取り込み済み**の束だけが対象。無ければ null = 書き換えない）:
 * - 取り込み先が記事の作品 … images は `ta:page/n`、それ以外は `ta:file/<fileIndex>`
 * - 取り込み先が同じ家族の別の作品 … `ta:content/<id>/page/n` / `ta:content/<id>/file/<fileIndex>`
 * - 家族の外・未取り込み・範囲外の n は書き換えない
 *
 * **fileIndex は n から計算しない**: 音声は取り込み時に埋め込みタグのトラック番号順へ並び替わる。
 * 保存名（`0001.mp3`）は束の n 番目のまま `ContentFile.fileName` に残るので、その接頭辞で引く。
 */

export interface ImportedSetInfo {
  fileCount: number;
  /** 取り込み先の作品 */
  importedContentId: number;
}

export interface ResolveContext {
  /** 記事の作品 */
  articleContentId: number;
  /** 記事の作品と同じ家族（自分自身を含まない。差分・兄弟・親） */
  familyContentIds: ReadonlySet<number>;
  /** kind ごとの取り込み済みの束 */
  sets: ReadonlyMap<string, ImportedSetInfo>;
  /** 取り込み先の作品ごとの作品ファイル（保存名 → fileIndex を引く） */
  filesByContent: ReadonlyMap<number, readonly { fileName: string | null; fileIndex: number }[]>;
}

export function resolveCollectedRef(ref: CollectedRef, ctx: ResolveContext): string | null {
  const set = ctx.sets.get(ref.kind);
  if (!set || ref.position > set.fileCount) return null;
  const target = set.importedContentId;
  const own = target === ctx.articleContentId;
  if (!own && !ctx.familyContentIds.has(target)) return null;
  const contentId = own ? undefined : target;

  if (ref.kind === 'images') {
    return buildTaRefUrl({ kind: 'page', page: ref.position }, contentId);
  }
  const prefix = storedFilePrefix(ref.position - 1);
  const file = ctx.filesByContent.get(target)?.find((f) => f.fileName?.startsWith(prefix));
  if (!file) return null;
  return buildTaRefUrl({ kind: 'file', fileIndex: file.fileIndex }, contentId);
}
