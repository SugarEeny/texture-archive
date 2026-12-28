import type { PrismaClient } from '../prismaClient';
import { logger } from '../logger';
import { toAbsoluteContentPath } from '../storage/contentStorage';
import type { RebuildLayout } from '../slotRebuild';
import { createContentRefResolver, type PendingRefResolver } from './contentRefIndex';
import { listSourcesContaining } from './articleBodySources';
import { listPendingRefs, rewritePendingRefs } from './pendingRefs';

/**
 * 記事の本文にある保存前のファイルへの参照（`ta:pending/…`）を、finalize の成功後に
 * 作品側の参照（`ta:page/N` ・ `ta:file/N` ・ `ta:content/<id>/…`）へ書き換える（DB を引く側。
 * 名前から番号を引く規則は `contentRefIndex.ts`、書式は `pendingRefs.ts`）。
 *
 * - 番号は**作り終えた後の DB / cbz から**読み直す（フロントでは計算しない）
 * - 書き込みは「読んだ時の本文」との条件付き更新。間に人が編集していたら上書きしない（冪等）
 * - 今回の finalize に無い slotKey の参照・引けない参照は書き換えずに残す
 * - 採録の参照（`ta:images/n`）の書き換えとは独立（本文は読み直すので、先後どちらでも同居できる）
 */

/** finalize が処理したスロットと、それを引き取った作品 */
export interface FinalizedSlot {
  /** フロントの FileSlot.id */
  slotKey: string;
  contentId: number;
  /** keep の作り直しで改名された分: staging 名 → 最終名 */
  renames?: ReadonlyMap<string, string>;
}

const PENDING_MARK = 'ta:pending/';

/** keep の作り直しの結果から、新規ファイルの staging 名 → 最終名を取り出す */
export function renamesFromLayout(layout: RebuildLayout): Map<string, string> {
  const renames = new Map<string, string>();
  for (const page of layout) {
    if (page.source.kind !== 'new') continue;
    renames.set(page.source.stagingName, page.newFileName ?? page.newFilePath);
  }
  return renames;
}

async function createResolver(
  db: PrismaClient,
  dataDir: string,
  parentContentId: number,
  slot: FinalizedSlot
): Promise<PendingRefResolver | null> {
  const [content, files] = await Promise.all([
    db.content.findUnique({
      where: { id: slot.contentId },
      select: { id: true, contentTypeId: true, path: true }
    }),
    db.contentFile.findMany({
      where: { contentId: slot.contentId },
      select: { fileIndex: true, fileName: true, originalName: true, length: true }
    })
  ]);
  if (!content || content.path === null) return null;
  return createContentRefResolver({
    articleContentId: parentContentId,
    content: { contentId: content.id, contentTypeId: content.contentTypeId, files },
    contentDir: toAbsoluteContentPath(dataDir, content.path),
    renames: slot.renames
  });
}

/**
 * 作品（本体）の記事の未確定参照を書き換える。書き換えて保存した記事の数を返す。
 * 記事 1 件の失敗は warn にとどめて残りを続ける（呼び出し側も全体を try/catch すること）。
 */
export async function rewritePendingArticleRefs(
  db: PrismaClient,
  dataDir: string,
  parentContentId: number,
  slots: readonly FinalizedSlot[]
): Promise<number> {
  if (slots.length === 0) return 0;
  const slotByKey = new Map<string, FinalizedSlot>();
  for (const s of slots) if (!slotByKey.has(s.slotKey)) slotByKey.set(s.slotKey, s);

  const articles = await listSourcesContaining(db, dataDir, parentContentId, PENDING_MARK);

  let changed = 0;
  const resolvers = new Map<string, PendingRefResolver | null>();
  for (const article of articles) {
    try {
      const original = await article.read();
      const keys = new Set(listPendingRefs(original).map((r) => r.slotKey));
      // 参照されているスロットの作品だけ、resolver（= cbz を開く）を作る。同じスロットは使い回す
      for (const key of keys) {
        const slot = slotByKey.get(key);
        if (!slot || resolvers.has(key)) continue;
        resolvers.set(key, await createResolver(db, dataDir, parentContentId, slot));
      }
      const written = await article.update((body) =>
        rewritePendingRefs(body, (ref) => resolvers.get(ref.slotKey)?.(ref) ?? null)
      );
      if (written) changed += 1;
    } catch (err) {
      logger.warn('finalize', 'Failed to rewrite pending references in an article', {
        articleId: article.id,
        err
      });
    }
  }
  return changed;
}
