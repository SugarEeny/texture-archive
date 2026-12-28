import type { PrismaClient } from '../../prismaClient';
import { titleInfo, type TitleInfo } from './titleCompare';

/**
 * 購入のある採録だけの軽い索引。金額・購入日・作品への紐付きは持たない
 * （照会は inbox:read で返すため、載せないことで漏らしようを無くす）。
 */
export interface OwnedCollectedRow {
  id: number;
  platformId: number;
  externalId: string;
  info: TitleInfo;
  publisher: string | null;
  publisherExternalId: string | null;
  primaryCreator: string | null;
  primaryCreatorExternalId: string | null;
  creatorNames: string[];
}

export interface OwnedCollectedIndex {
  rows: OwnedCollectedRow[];
  byId: Map<number, OwnedCollectedRow>;
  /** 比較キー → 採録 id。key が空の題名は載せない */
  byKey: Map<string, number[]>;
}

/** 無効化の呼び忘れがあっても最後には追いつくための保険 */
export const OWNED_COLLECTED_TTL_MS = 60_000;

let cached: { value: OwnedCollectedIndex; expiresAt: number } | null = null;
let inFlight: Promise<OwnedCollectedIndex> | null = null;
/** invalidate のたびに進める。走行中の読み込みが古い値を書き戻さないための印 */
let generation = 0;

/**
 * 索引を返す。同時アクセスは in-flight を共有する。
 * 読み込みの途中で invalidate されたら、その結果はキャッシュへ書き戻さない（呼び出し元には返す）。
 * 失敗はキャッシュしない。
 */
export function getOwnedCollectedIndex(db: PrismaClient): Promise<OwnedCollectedIndex> {
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value);
  cached = null;
  if (inFlight) return inFlight;

  const startedAt = generation;
  let promise: Promise<OwnedCollectedIndex> | null = null;
  const clear = (): void => {
    if (inFlight === promise) inFlight = null;
  };
  promise = loadIndex(db).then(
    (value) => {
      if (startedAt === generation) {
        cached = { value, expiresAt: Date.now() + OWNED_COLLECTED_TTL_MS };
      }
      clear();
      return value;
    },
    (err: unknown) => {
      clear();
      throw err;
    }
  );
  inFlight = promise;
  return promise;
}

/** 採録・購入の書き込みの直後に呼ぶ */
export function invalidateOwnedCollectedIndex(): void {
  generation += 1;
  cached = null;
  inFlight = null;
}

export function resetOwnedCollectedIndexForTest(): void {
  invalidateOwnedCollectedIndex();
}

function str(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v.normalize('NFC') : null;
}

interface PayloadFields {
  title: string | null;
  publisher: string | null;
  publisherExternalId: string | null;
  primaryCreator: string | null;
  primaryCreatorExternalId: string | null;
  creatorNames: string[];
}

/** payload から必要な項目だけを防御的に読む（壊れていても落ちない。本文などは保持しない） */
function readPayload(raw: string): PayloadFields {
  let obj: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      obj = parsed as Record<string, unknown>;
    }
  } catch {
    // 壊れた payload は空として扱う
  }
  const creators = Array.isArray(obj.creators) ? obj.creators : [];
  const creatorNames = creators.flatMap((c) => {
    const name = c && typeof c === 'object' ? str((c as Record<string, unknown>).name) : null;
    return name === null ? [] : [name];
  });
  return {
    title: str(obj.title),
    publisher: str(obj.publisher),
    publisherExternalId: str(obj.publisherExternalId),
    primaryCreator: str(obj.primaryCreator),
    primaryCreatorExternalId: str(obj.primaryCreatorExternalId),
    creatorNames
  };
}

async function loadIndex(db: PrismaClient): Promise<OwnedCollectedIndex> {
  // 金額の列は select しない
  const found = await db.collectedMetadata.findMany({
    where: { purchasedAt: { not: null } },
    select: { id: true, platformId: true, externalId: true, title: true, payload: true }
  });
  const rows: OwnedCollectedRow[] = [];
  const byId = new Map<number, OwnedCollectedRow>();
  const byKey = new Map<string, number[]>();
  for (const f of found) {
    const { title, ...rest } = readPayload(f.payload);
    const row: OwnedCollectedRow = {
      id: f.id,
      platformId: f.platformId,
      externalId: f.externalId,
      info: titleInfo(f.title ?? title ?? ''),
      ...rest
    };
    rows.push(row);
    byId.set(row.id, row);
    if (row.info.key === '') continue;
    const bucket = byKey.get(row.info.key);
    if (bucket) bucket.push(row.id);
    else byKey.set(row.info.key, [row.id]);
  }
  return { rows, byId, byKey };
}
