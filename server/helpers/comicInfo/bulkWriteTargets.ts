/**
 * 責務: ComicInfo.xml の一括書き込みで「どの作品を・どの順で処理するか」を決める純関数と、
 * その候補を DB から読むローダ。
 *
 * 対象判定は `loadComicInfoSource.ts` の事前条件（種別 manga/cg・path あり・単一ファイル・
 * 非 PDF・ページ > 0）と 1:1 で対応させる。ここで落とした候補を数に入れると
 * 「押しても減らない件数」になる。
 */
import type { PrismaClient } from '../prismaClient';

export type BulkWriteMode = 'pending' | 'all';
export type BulkWriteStep = 'new' | 'recheck';

/** 未書き込みを先に片付ける。見直しは変化が無ければ即 skip なので後回しで良い */
export const BULK_WRITE_STEP_ORDER: readonly BulkWriteStep[] = ['new', 'recheck'];

const SUPPORTED_CONTENT_TYPES = new Set(['manga', 'cg']);

/** DB から読む候補 1 件（ローダは次段の C4。ここでは型だけ） */
export interface BulkWriteCandidate {
  id: number;
  title: string;
  contentTypeId: string;
  path: string | null;
  comicInfoWrittenHash: string | null;
  /** 実体の借り手。null 以外は対象外（実体を持たず書き込みようがない） */
  fileSourceContentId: number | null;
  /** length = ページ数 */
  files: { fileIndex: number; fileName: string; length: number }[];
}

export interface BulkWriteTarget {
  id: number;
  title: string;
  step: BulkWriteStep;
}

/** 対象判定。1つでも外れたら一括書き込みの候補にしない */
function isEligible(candidate: BulkWriteCandidate): boolean {
  if (!SUPPORTED_CONTENT_TYPES.has(candidate.contentTypeId)) return false;
  if (candidate.path === null) return false;
  if (candidate.fileSourceContentId !== null) return false;
  if (candidate.files.length !== 1) return false;
  const file = candidate.files[0];
  if (file.fileName.toLowerCase().endsWith('.pdf')) return false;
  if (file.length <= 0) return false;
  return true;
}

/**
 * 同じ cbz（path + fileName）を指す候補は id の小さい方だけ残す。
 * 重複したまま両方を書くと、後勝ちで実体だけが更新され前者の記録が嘘になる。
 */
function dedupeByPath(candidates: readonly BulkWriteCandidate[]): BulkWriteCandidate[] {
  const byKey = new Map<string, BulkWriteCandidate>();
  for (const candidate of candidates) {
    const key = `${candidate.path}/${candidate.files[0].fileName}`;
    const existing = byKey.get(key);
    if (existing === undefined || candidate.id < existing.id) byKey.set(key, candidate);
  }
  return [...byKey.values()];
}

function toStep(candidate: BulkWriteCandidate): BulkWriteStep {
  return candidate.comicInfoWrittenHash === null ? 'new' : 'recheck';
}

/** 述語 → 重複排除まで通した母集団。selectBulkWriteTargets / countBulkWriteTargets の共通土台 */
function eligiblePopulation(candidates: readonly BulkWriteCandidate[]): BulkWriteCandidate[] {
  return dedupeByPath(candidates.filter(isEligible));
}

export function selectBulkWriteTargets(
  candidates: readonly BulkWriteCandidate[],
  opts: { mode: BulkWriteMode; limit?: number }
): BulkWriteTarget[] {
  const population = eligiblePopulation(candidates);
  const filtered =
    opts.mode === 'pending'
      ? population.filter((c) => c.comicInfoWrittenHash === null)
      : population;

  const byStep = new Map<BulkWriteStep, BulkWriteTarget[]>();
  for (const candidate of filtered) {
    const step = toStep(candidate);
    const list = byStep.get(step) ?? [];
    list.push({ id: candidate.id, title: candidate.title, step });
    byStep.set(step, list);
  }
  // 同じ step の中は id 降順（新しい順）。limit と組み合わせて「最近追加したものから試す」
  for (const list of byStep.values()) list.sort((a, b) => b.id - a.id);

  const ordered = BULK_WRITE_STEP_ORDER.flatMap((step) => byStep.get(step) ?? []);
  if (opts.limit === undefined) return ordered;
  return opts.limit <= 0 ? [] : ordered.slice(0, opts.limit);
}

/** 画面の「候補 N 件 / まだ書き込んでいない M 件」用 */
export function countBulkWriteTargets(candidates: readonly BulkWriteCandidate[]): {
  total: number;
  pendingTotal: number;
  alreadyWrittenTotal: number;
} {
  const population = eligiblePopulation(candidates);
  const pendingTotal = population.filter((c) => c.comicInfoWrittenHash === null).length;
  return {
    total: population.length,
    pendingTotal,
    alreadyWrittenTotal: population.length - pendingTotal
  };
}

const BULK_WRITE_CANDIDATE_SELECT = {
  id: true,
  title: true,
  contentTypeId: true,
  path: true,
  comicInfoWrittenHash: true,
  fileSourceContentId: true,
  contentFiles: { select: { fileIndex: true, fileName: true, length: true } }
} as const;

/**
 * 一括書き込みの母集団を DB から読む。
 *
 * ゴミ箱（`deletedAt`）と種別（manga/cg 以外）は DB 側で粗く絞る。
 * それ以外の細かい述語（path・借り手・複数ファイル・PDF・0ページ・重複排除）は
 * `selectBulkWriteTargets` / `countBulkWriteTargets` 側の純関数に任せる。
 */
export async function loadBulkWriteCandidates(db: PrismaClient): Promise<BulkWriteCandidate[]> {
  const rows = await db.content.findMany({
    where: { deletedAt: null, contentTypeId: { in: [...SUPPORTED_CONTENT_TYPES] } },
    select: BULK_WRITE_CANDIDATE_SELECT
  });

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    contentTypeId: row.contentTypeId,
    path: row.path,
    comicInfoWrittenHash: row.comicInfoWrittenHash,
    fileSourceContentId: row.fileSourceContentId,
    files: row.contentFiles.map((f) => ({
      fileIndex: f.fileIndex,
      fileName: f.fileName ?? '',
      length: f.length ?? 0
    }))
  }));
}
