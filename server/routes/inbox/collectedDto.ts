import { Prisma } from '../../helpers/prismaClient';
import type { LinkedContent } from '../../helpers/inbox/linkedContents';
import type { CollectedFileKind } from '../../helpers/inbox/files/collectedFilesSchema';
import { groupSetsByKind } from '../../helpers/inbox/files/representativeSet';
import { isFileSetActive } from '../../helpers/inbox/files/uploadActivity';
import { isPendingFileSetStale } from '../../helpers/storage/usage/inboxFileLeftovers';
import type { CollectedPayload } from '../../helpers/inbox/collectedSchema';
import type {
  CollectedCompleteFileSet,
  CollectedFileSetGroup,
  CollectedPendingFileSet
} from '../../helpers/inbox/collectedDtoTypes';

/**
 * 採録（`CollectedMetadata`）を API の形へ写す部品。
 *
 * `collected.ts`（投函と一覧）から切り出してあるのは、同じ DTO を返す口が
 * 一覧・単品の外にも増えるため（サムネイル配信・解決結果）。形を1箇所に置かないと、
 * 口ごとに `hasThumbnail` の畳み方や日付の直列化がずれていく。
 */

/** `missing` 列が「採録成功」を表す値。schema の `@default` / saveCollected の EMPTY_MISSING と同じ表現 */
export const EMPTY_MISSING = '[]';

/** 一覧・単品で同じ形を返すための select。thumbnailPath は DTO 側で hasThumbnail / thumbnailUrl に畳む */
export const COLLECTED_SELECT = {
  id: true,
  platformId: true,
  platform: { select: { name: true, provisional: true } },
  externalId: true,
  url: true,
  payload: true,
  thumbnailPath: true,
  moduleVersion: true,
  missing: true,
  collectedAt: true,
  receivedAt: true,
  // 金額は引かない。買った事実の有無（真偽）だけ DTO へ畳む（money:read の枠を越えないため）
  purchasedAt: true,
  // 束（CollectedFileSet）は DB だけで要約する（ディスクは読まない）。1採録につき
  // complete / pending は高々1行ずつ（@@unique([collectedId, state])）なので select で絞らず
  // 全件引いて toCollectedDto 側で state ごとに振り分ける
  fileSets: {
    select: {
      id: true,
      state: true,
      kind: true,
      fileCount: true,
      totalBytes: true,
      createdAt: true,
      completedAt: true,
      importedAt: true,
      importedContentId: true
    }
  }
} as const;

export type CollectedRow = Prisma.CollectedMetadataGetPayload<{ select: typeof COLLECTED_SELECT }>;

/**
 * 受信途中の束の「通信中（active）」「放置（stale）」を1か所で決める。一覧・単品の要約
 * （`summarizeFileSets`）と詳細（`routes/inbox/files.ts` の `buildPendingDetail`）の
 * 両方がここを呼ぶ —— `CollectedPendingFileSetDetail` が `CollectedPendingFileSet` を
 * extends しているため、規則がずれると同じ束なのに一覧と詳細で表示が食い違う。
 *
 * **通信中なら stale は false**。実際に動いているものを「止まっている」扱いにしない
 * （放置＝ストレージ掃除の対象、という意味と矛盾するため）
 */
export function pendingFileSetActivity(
  setId: number,
  createdAt: Date
): { active: boolean; stale: boolean } {
  const active = isFileSetActive(setId);
  return { active, stale: !active && isPendingFileSetStale(createdAt) };
}

type FileSetSummaryRow = CollectedRow['fileSets'][number];

function toCompleteSummary(set: FileSetSummaryRow): CollectedCompleteFileSet {
  return {
    setId: set.id,
    kind: set.kind as CollectedFileKind,
    fileCount: set.fileCount,
    totalBytes: Number(set.totalBytes),
    completedAt: (set.completedAt ?? set.createdAt).toISOString(),
    imported:
      set.importedAt === null
        ? null
        : { contentId: set.importedContentId, at: set.importedAt.toISOString() }
  };
}

function toPendingSummary(set: FileSetSummaryRow): CollectedPendingFileSet {
  return {
    setId: set.id,
    kind: set.kind as CollectedFileKind,
    fileCount: set.fileCount,
    totalBytes: Number(set.totalBytes),
    createdAt: set.createdAt.toISOString(),
    ...pendingFileSetActivity(set.id, set.createdAt)
  };
}

/**
 * kind ごとの群（束のある kind だけ・表示の順）。`completedAt` は 'complete' への遷移時に必ず書かれる
 * （acceptCollectedFile.ts）ので通常は非 null。万一欠けていても行の作成時刻へ倒し、応答を欠落させない
 */
function summarizeFileSetGroups(fileSets: CollectedRow['fileSets']): CollectedFileSetGroup[] {
  return groupSetsByKind(fileSets).map((group) => ({
    kind: group.kind,
    complete: group.complete === null ? null : toCompleteSummary(group.complete),
    pending: group.pending === null ? null : toPendingSummary(group.pending)
  }));
}

/**
 * サムネイル配信口の URL。**組み立てはここだけ**（配信側の `thumbnail.ts` はパスの `:id` を
 * 受けるだけで自分の URL を知らない）。クライアントが `<img src>` に入れる値なので、
 * ルータのマウント位置（`/api`）込みで返す。
 */
export function buildCollectedThumbnailUrl(id: number): string {
  return `/api/inbox/collected/${id}/thumbnail`;
}

/**
 * 採録行を API の形へ。
 *
 * - `payload` / `missing` は DB では JSON 文字列だが**パースして返す**。
 *   生のまま返すとクライアント全員が二重パースを覚える羽目になる（保存形式は内部都合）
 * - **`thumbnailPath` は返さない。** data 相対の保存先はサーバ内部の都合で、クライアントが
 *   辿れるのは配信口の URL（`thumbnailUrl`）だけ。`hasThumbnail` は既存の読み手（拡張の
 *   疎通確認）のために残す
 * - `linkedContent` は同じ鍵 `(platformId, externalId)` を持つ作品。呼び出し側が
 *   `linkedContents.ts` で引いて渡す（DTO の中で DB を引かない）。ゴミ箱の作品も含み、
 *   `deletedAt` で伝える
 * - `platform` は id だけでなく名前も返す。拡張は自分が送った名前しか持っておらず、
 *   id では突き合わせられない（投函の封筒も名前で送る）
 */
export function toCollectedDto(row: CollectedRow, linkedContent: LinkedContent | null) {
  // 記事本文は一覧に載せない（最大 20 万文字 × ページ件数で膨らむ）。文字数だけ返し、
  // 本文は /resolved だけが返す。型でも CollectedItem.payload から外してある
  const { articleBody, ...payload } = JSON.parse(row.payload) as CollectedPayload;
  return {
    id: row.id,
    platformId: row.platformId,
    platform: row.platform.name,
    platformProvisional: row.platform.provisional,
    externalId: row.externalId,
    url: row.url,
    payload,
    articleBodyLength: articleBody === undefined ? null : articleBody.length,
    missing: JSON.parse(row.missing) as unknown,
    hasThumbnail: row.thumbnailPath !== null,
    thumbnailUrl: row.thumbnailPath !== null ? buildCollectedThumbnailUrl(row.id) : null,
    linkedContent:
      linkedContent === null
        ? null
        : {
            id: linkedContent.id,
            title: linkedContent.title,
            deletedAt: linkedContent.deletedAt?.toISOString() ?? null
          },
    moduleVersion: row.moduleVersion,
    collectedAt: row.collectedAt.toISOString(),
    receivedAt: row.receivedAt.toISOString(),
    purchased: row.purchasedAt !== null,
    fileSetGroups: summarizeFileSetGroups(row.fileSets)
  };
}

/** パスの `:id`。数値以外をそのまま findUnique へ渡すと Prisma が投げる（＝500）ので先に弾く */
export function parseCollectedId(raw: unknown): number | null {
  return typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : null;
}
