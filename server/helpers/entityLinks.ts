/**
 * クリエイター / サークルの外部リンクの入力検証・保存・プラットフォーム解決。
 *
 * `platformId` は「手動上書き」専用で既定は null。null のリンクは**保存時ではなく
 * レスポンス生成時に** URL のホスト名から `platform_domains` を引いて解決する。
 * 焼き付けないので、後からドメインを登録すれば既存リンクも一斉に紐付く。
 */

import { z } from 'zod';
import { HttpError } from './HttpError';
import type { PrismaClient } from './prismaClient';
import { domainCandidates, extractHostname, normalizeLinkUrl } from './urlDomain';

/** 検証済みのリンク入力（url は正規化済み） */
export interface LinkInput {
  url: string;
  label: string | null;
  platformId: number | null;
}

/** DB から読んだリンク行のうち、解決に必要な最小形 */
export interface LinkRow {
  id: number;
  url: string;
  label: string | null;
  sortOrder: number;
  platformId: number | null;
}

/** クライアントへ返す 1 リンク（API 契約: フロントと共有） */
export interface EntityLink {
  id: number;
  url: string;
  label: string | null;
  sortOrder: number;
  platform: { id: number; name: string; iconPath: string | null } | null;
  /** platform が null のときは null */
  resolvedBy: 'manual' | 'domain' | null;
}

const PLATFORM_SELECT = { id: true, name: true, iconPath: true } as const;

const URL_MESSAGE = 'http(s) の URL を入力してください';

const linkInputSchema = z
  .object({
    url: z
      .string({ message: URL_MESSAGE })
      .transform((v) => normalizeLinkUrl(v))
      .refine((v): v is string => v !== null, { message: URL_MESSAGE }),
    label: z
      .string()
      .nullish()
      .transform((v) => v?.trim() || null),
    platformId: z
      .number({ message: 'platformId は正の整数で指定してください' })
      .int({ message: 'platformId は正の整数で指定してください' })
      .positive({ message: 'platformId は正の整数で指定してください' })
      .nullish()
      .transform((v) => v ?? null)
  })
  .strict();

const linkInputsSchema = z.array(linkInputSchema, { message: 'links は配列で指定してください' });

/**
 * リクエスト body の `links` を検証して正規化する。
 * 不正な入力は日本語メッセージ付きの 400 にする（zod の既定は英語のため必ず message を付ける）。
 */
export function parseLinkInputs(raw: unknown): LinkInput[] {
  const parsed = linkInputsSchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? 'links の形式が不正です');
  }
  return parsed.data;
}

/**
 * リンク行にプラットフォームを解決して API 形へ変換する（入力順を保つ）。
 *
 * クエリは**リンク件数によらず 2 本まで**に抑える（N+1 を作らない）:
 * ①未解決行のホスト名候補をまとめて `platform_domains` へ `in` で 1 回
 * ②手動指定 `platformId` をまとめて `platforms` へ `in` で 1 回
 * 両者は互いに独立なので並列に投げる。
 */
export async function resolveLinks(db: PrismaClient, rows: LinkRow[]): Promise<EntityLink[]> {
  if (rows.length === 0) return [];

  const manualIds = new Set<number>();
  const candidatesByRow = new Map<number, string[]>();
  const domains = new Set<string>();
  for (const row of rows) {
    if (row.platformId !== null) {
      manualIds.add(row.platformId);
      continue;
    }
    const hostname = extractHostname(row.url);
    if (!hostname) continue;
    const candidates = domainCandidates(hostname);
    candidatesByRow.set(row.id, candidates);
    for (const candidate of candidates) domains.add(candidate);
  }

  const [domainRows, manualPlatforms] = await Promise.all([
    domains.size > 0
      ? db.platformDomain.findMany({
          where: { domain: { in: [...domains] } },
          select: { domain: true, platform: { select: PLATFORM_SELECT } }
        })
      : [],
    manualIds.size > 0
      ? db.platform.findMany({ where: { id: { in: [...manualIds] } }, select: PLATFORM_SELECT })
      : []
  ]);

  const platformByDomain = new Map(domainRows.map((d) => [d.domain, d.platform]));
  const platformById = new Map(manualPlatforms.map((p) => [p.id, p]));

  return rows.map((row) => {
    const base = { id: row.id, url: row.url, label: row.label, sortOrder: row.sortOrder };
    if (row.platformId !== null) {
      // 手動指定は URL のドメインより優先する（ドメインへのフォールバックはしない）
      const platform = platformById.get(row.platformId) ?? null;
      return { ...base, platform, resolvedBy: platform ? ('manual' as const) : null };
    }
    // domainCandidates は完全一致 → 親ドメインの順。最初に当たったものを採る
    for (const candidate of candidatesByRow.get(row.id) ?? []) {
      const platform = platformByDomain.get(candidate);
      if (platform) return { ...base, platform, resolvedBy: 'domain' as const };
    }
    return { ...base, platform: null, resolvedBy: null };
  });
}

/**
 * リンク行を所有者 ID ごとにまとめて解決する（一覧の N+1 を避けるための共通処理）。
 * リンクを 1 件も持たない ID も空配列で埋めるので、呼び出し側は `get` の結果をそのまま使える。
 */
async function resolveByOwner(
  db: PrismaClient,
  ownerIds: number[],
  rows: (LinkRow & { ownerId: number })[]
): Promise<Map<number, EntityLink[]>> {
  const map = new Map<number, EntityLink[]>(ownerIds.map((id) => [id, []]));
  // 並べ替えは DB に頼まない。`in` と orderBy を一緒に使うと Prisma が読み出しを分割せず、
  // ID の件数が変数の上限（`SQLITE_MAX_BIND_VALUES`）に縛られる
  const ordered = [...rows].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
  const resolved = await resolveLinks(db, ordered);
  resolved.forEach((link, i) => {
    map.get(ordered[i].ownerId)?.push(link);
  });
  return map;
}

const LINK_SELECT = {
  id: true,
  url: true,
  label: true,
  sortOrder: true,
  platformId: true
} as const;

/** クリエイターのリンクを一括で取得・解決する（リンク 0 件の ID も空配列で入る） */
export async function loadCreatorLinks(
  db: PrismaClient,
  creatorIds: number[]
): Promise<Map<number, EntityLink[]>> {
  if (creatorIds.length === 0) return new Map();
  const rows = await db.creatorLink.findMany({
    where: { creatorId: { in: creatorIds } },
    select: { ...LINK_SELECT, creatorId: true }
  });
  return resolveByOwner(
    db,
    creatorIds,
    rows.map(({ creatorId, ...row }) => ({ ...row, ownerId: creatorId }))
  );
}

/** サークル / 出版社のリンクを一括で取得・解決する */
export async function loadPublisherLinks(
  db: PrismaClient,
  publisherIds: number[]
): Promise<Map<number, EntityLink[]>> {
  if (publisherIds.length === 0) return new Map();
  const rows = await db.publisherLink.findMany({
    where: { publisherId: { in: publisherIds } },
    select: { ...LINK_SELECT, publisherId: true }
  });
  return resolveByOwner(
    db,
    publisherIds,
    rows.map(({ publisherId, ...row }) => ({ ...row, ownerId: publisherId }))
  );
}

/**
 * リンクを全置換する。並び順はリクエストの配列順（index を sortOrder に振る）。
 * 削除 → 作成の順序には意味があるため直列だが、行同士は独立なので createMany で1回にまとめる。
 */
export async function syncCreatorLinks(
  db: PrismaClient,
  creatorId: number,
  inputs: LinkInput[]
): Promise<void> {
  await db.creatorLink.deleteMany({ where: { creatorId } });
  if (inputs.length === 0) return;
  await db.creatorLink.createMany({
    data: inputs.map((input, sortOrder) => ({ ...input, creatorId, sortOrder }))
  });
}

/** サークル / 出版社のリンクを全置換する（`syncCreatorLinks` と同じ規則） */
export async function syncPublisherLinks(
  db: PrismaClient,
  publisherId: number,
  inputs: LinkInput[]
): Promise<void> {
  await db.publisherLink.deleteMany({ where: { publisherId } });
  if (inputs.length === 0) return;
  await db.publisherLink.createMany({
    data: inputs.map((input, sortOrder) => ({ ...input, publisherId, sortOrder }))
  });
}
