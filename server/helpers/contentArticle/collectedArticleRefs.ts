import type { PrismaClient } from '../prismaClient';
import { listSourcesByCollected, type ArticleBodySource } from './articleBodySources';
import { listCollectedRefs, rewriteCollectedRefs, type CollectedRef } from './collectedRefs';
import {
  resolveCollectedRef,
  type ImportedSetInfo,
  type ResolveContext
} from './resolveCollectedRef';

/**
 * 採録由来の記事の本文にある採録の参照（`ta:images/n`）を、取り込み済みの束が決まった
 * 作品側の参照（`ta:page/n` ・ `ta:file/n` など）へ書き換える（DB を引く側。純関数は `collectedRefs.ts`）。
 *
 * 呼び出し側は 2 つある: 記事の保存・作成（束が既に取り込み済みの場合）と、finalize の成功後
 * （束が取り込み済みになった瞬間）。どちらも冪等なので、順序や重複呼び出しを気にしなくてよい。
 *
 * 解決の規則は純関数 `resolveCollectedRef.ts` を参照（kind ごと・取り込み先が記事の作品か同じ家族か）。
 * ここは材料（取り込み済みの束・家族・作品ファイル）を DB から集めて渡すだけ。
 */

/**
 * 解決に要る材料を DB から集める。本文にある参照の kind の分だけ引く（参照が無ければ何も引かない）:
 * 同じ採録の取り込み済みの束 → 取り込み先が別の作品なら家族 → 非 images の束の取り込み先の
 * 作品ファイルを**作品ごとに 1 回**で。
 */
async function loadResolveContext(
  db: PrismaClient,
  article: ArticleBodySource,
  kinds: ReadonlySet<string>
): Promise<ResolveContext | null> {
  const rows = await db.collectedFileSet.findMany({
    where: {
      collectedId: article.collectedId as number,
      kind: { in: [...kinds] },
      importedAt: { not: null },
      importedContentId: { not: null }
    },
    select: { kind: true, fileCount: true, importedContentId: true }
  });
  const sets = new Map<string, ImportedSetInfo>(
    rows.map((r) => [
      r.kind,
      { fileCount: r.fileCount, importedContentId: r.importedContentId as number }
    ])
  );
  if (sets.size === 0) return null;

  const targets = new Set([...sets.values()].map((s) => s.importedContentId));
  const familyContentIds =
    targets.size === 1 && targets.has(article.shortRefContentId)
      ? new Set<number>()
      : await loadFamilyContentIds(db, article.shortRefContentId);

  // 非 images の束の取り込み先（記事の作品か家族の作品）だけ、作品ファイルを引く
  const fileTargets = new Set(
    [...sets.entries()]
      .filter(([kind]) => kind !== 'images')
      .map(([, s]) => s.importedContentId)
      .filter((id) => id === article.shortRefContentId || familyContentIds.has(id))
  );
  const filesByContent = new Map<number, { fileName: string | null; fileIndex: number }[]>();
  await Promise.all(
    [...fileTargets].map(async (contentId) => {
      filesByContent.set(
        contentId,
        await db.contentFile.findMany({
          where: { contentId },
          select: { fileName: true, fileIndex: true }
        })
      );
    })
  );
  return { articleContentId: article.shortRefContentId, familyContentIds, sets, filesByContent };
}

/** 記事の作品と同じ家族（自分自身を除く）: 親・自分の差分・親が同じ兄弟。削除済みは含めない */
async function loadFamilyContentIds(db: PrismaClient, contentId: number): Promise<Set<number>> {
  const self = await db.content.findUnique({
    where: { id: contentId },
    select: { parentContentId: true }
  });
  const parentId = self?.parentContentId ?? null;
  const family = await db.content.findMany({
    where: {
      deletedAt: null,
      id: { not: contentId },
      OR: [
        { parentContentId: contentId },
        ...(parentId === null ? [] : [{ id: parentId }, { parentContentId: parentId }])
      ]
    },
    select: { id: true }
  });
  return new Set(family.map((c) => c.id));
}

/** 本文の口 1 件を書き換える。書き換えて保存したら true（人が間に編集していたら上書きせず false） */
async function rewriteSource(db: PrismaClient, article: ArticleBodySource): Promise<boolean> {
  if (article.collectedId === null) return false;
  const kinds = new Set(listCollectedRefs(await article.read()).map((ref) => ref.kind));
  if (kinds.size === 0) return false;
  const ctx = await loadResolveContext(db, article, kinds);
  if (ctx === null) return false;
  return article.update((body) =>
    rewriteCollectedRefs(body, (ref: CollectedRef) => resolveCollectedRef(ref, ctx))
  );
}

/** この採録から作られた記事を全部書き換える。書き換えた件数を返す */
export async function rewriteCollectedArticlesRefs(
  db: PrismaClient,
  dataDir: string,
  collectedId: number
): Promise<number> {
  const articles = await listSourcesByCollected(db, dataDir, collectedId);
  let changed = 0;
  for (const article of articles) {
    if (await rewriteSource(db, article)) changed += 1;
  }
  return changed;
}
