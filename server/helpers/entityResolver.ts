// タグだけは別名で 1 入力 → N ID に解決するため tagResolver.ts に分離している
// （戻り値の型が違い、ここの resolveEntity とは共有できない）
import type { PrismaClient, Prisma } from './prismaClient';

/** $transaction の中からも呼べるようにトランザクションクライアントも受ける（tagResolver と同じ） */
type Db = PrismaClient | Prisma.TransactionClient;

type EntityInput = { id?: number | null; name?: string } | null | undefined;

/**
 * 名前で**引くだけ**（作らない）の口。採録の解決（`GET /inbox/collected/:id/resolved`。
 * 候補提示だけで何も書かない）が使う。resolve* と同じ NFC 完全一致で、前後の空白や
 * 大小の違いは当てない。見つからなくてもマスタを増やさない。
 *
 * 解決順は Publisher / Series / Creator の 3 種共通で「本名 → 別名」。
 * タグ（tagResolver）が逆の「別名 → 本体」なのは `Tag.title` が単独では一意ではなく
 * （分割で複数の出典が同じ本体へ集約される）、別名側を先に見ないと解決結果が保存の
 * たびに巻き戻るため。Publisher.name / Series.title / Creator.name は別名の有無に
 * かかわらず本名側から素直に引けるので、この 3 種には当てはまらない。
 */
export async function lookupPublisherId(name: string, db: Db): Promise<number | null> {
  const nfcName = name.normalize('NFC');
  const found = await db.publisher.findUnique({ where: { name: nfcName } });
  if (found) return found.id;
  const alias = await db.publisherAlias.findUnique({ where: { name: nfcName } });
  return alias?.publisherId ?? null;
}

export async function lookupSeriesId(name: string, db: Db): Promise<number | null> {
  const nfcName = name.normalize('NFC');
  const found = await db.series.findUnique({ where: { title: nfcName } });
  if (found) return found.id;
  const alias = await db.seriesAlias.findUnique({ where: { name: nfcName } });
  return alias?.seriesId ?? null;
}

/**
 * 名前一致の Creator id を**本名一致 ∪ 別名一致**の和集合で返す（重複除去）。
 * Creator.name は unique ではなく同名別人が居うるので、`resolveCreator`（先頭 1 件を採る）
 * と違ってここでは人物を推測しない。「ちょうど 1 件のときだけ id にする」といった規則は
 * 呼び出し側が件数で決める。
 *
 * 並びは**本名一致群が先**、各群は id 昇順に固定する（本名・別名それぞれ複数あり得るため、
 * 呼び出し側が先頭を採るときの結果を安定させる）。
 */
export async function lookupCreatorIds(name: string, db: Db): Promise<number[]> {
  const nfcName = name.normalize('NFC');
  const [byName, byAlias] = await Promise.all([
    db.creator.findMany({
      where: { name: nfcName },
      select: { id: true },
      orderBy: { id: 'asc' }
    }),
    db.creatorAlias.findMany({
      where: { name: nfcName },
      select: { creatorId: true },
      orderBy: { creatorId: 'asc' }
    })
  ]);

  const seen = new Set<number>();
  const ids: number[] = [];
  for (const row of byName) {
    if (seen.has(row.id)) continue;
    seen.add(row.id);
    ids.push(row.id);
  }
  for (const row of byAlias) {
    if (seen.has(row.creatorId)) continue;
    seen.add(row.creatorId);
    ids.push(row.creatorId);
  }
  return ids;
}

/**
 * id があればそれ、name があれば **引いて無ければ作る**。
 * NFC 正規化: NFD 入力（macOS ファイル名由来等）による同名エンティティの重複作成と
 * 検索不一致を防ぐ（検索側も NFC 正規化されるため、保存も NFC に統一する）
 */
async function resolveEntity(
  data: EntityInput,
  lookup: (nfcName: string) => Promise<number | null>,
  creator: (nfcName: string) => Promise<{ id: number }>
): Promise<number | null> {
  if (!data) return null;
  if (data.id != null) return data.id;
  if (!data.name) return null;

  const nfcName = data.name.normalize('NFC');
  const existing = await lookup(nfcName);
  if (existing !== null) return existing;
  const created = await creator(nfcName);
  return created.id;
}

export function resolvePublisher(data: EntityInput, db: Db): Promise<number | null> {
  return resolveEntity(
    data,
    (name) => lookupPublisherId(name, db),
    (name) => db.publisher.create({ data: { name } })
  );
}

export function resolveSeries(data: EntityInput, db: Db): Promise<number | null> {
  return resolveEntity(
    data,
    (name) => lookupSeriesId(name, db),
    (name) => db.series.create({ data: { title: name } })
  );
}

export function resolveCreator(
  data: { id?: number | null; name?: string },
  db: Db
): Promise<number | null> {
  return resolveEntity(
    data,
    // 本名一致が 1 件以上あればその先頭（id 昇順）、無ければ別名一致の先頭
    // （lookupCreatorIds が本名群を先に並べて返すので、そのまま先頭を採ればよい）
    async (name) => (await lookupCreatorIds(name, db))[0] ?? null,
    (name) => db.creator.create({ data: { name } })
  );
}
