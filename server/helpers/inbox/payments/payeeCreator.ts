import { looseNameBase, nameWithoutAnnouncement } from '../../creatorNameBase';
import type { PrismaClient } from '../../prismaClient';
import { accountKey } from '../accounts/judgeAccounts';
import { loadCreatorHints, type CreatorHint } from '../accounts/loadCreatorHints';
import type {
  CreatorCandidateDto,
  PayeeCreatorDto,
  PayeeCreatorMatchKind
} from './paymentDtoTypes';

/**
 * 決済の支払先（サイト上の ID + 表示名）に対応する Creator（`docs/inbox-extension.md` §16-6）。
 *
 * 決まり方は 2 段:
 * 1. **覚えた対応表**（`CollectedPayeeCreator`、`(platformId, payeeExternalId)` が鍵）— 人が選んだ結果。
 *    表示名が変わっても追える。クリエイターを消すと道連れで消えるので、ここで引けた id は必ず実在する
 * 2. 無ければ**名前の候補**（本名 → 別名の NFC 完全一致。無ければ末尾の告知を除いて同じ人。
 *    `lookupCreatorIdsByStableName` と同じ規則）。**ちょうど 1 件のときだけ** `creator`（match=name）に
 *    する。2 件以上は人物を推測せず `creator: null` で、候補だけ返して人に選ばせる
 *
 * 名前以外の手がかり（プロフィールのアカウント・同じリンク）は候補の先頭に理由付きで足すだけで、
 * それだけでは決めない。**名前の一致と違う人を指していたら、名前の一致でも決めない**。
 *
 * `candidates` は覚えた対応があっても返す（手がかり → 本名 → 別名 → 似た名前。各群は id 昇順）。
 *
 * **支払先が何件でも、問い合わせの回数は増えない**（`IN` で引いてメモリで突き合わせる。似た名前を探すときだけ全員の名前を 1 回読む）
 * （支払先の一覧が支払先ごとに引くと、公開して支払先が増えたとき問い合わせが支払先の数の 3 倍になる）。
 */
export interface PayeeCreatorMatch {
  creator: PayeeCreatorDto | null;
  /** どちらで決まったか。決まらなければ null */
  match: PayeeCreatorMatchKind | null;
  candidates: CreatorCandidateDto[];
}

export interface PayeeRef {
  platformId: number;
  payeeExternalId: string;
  payeeName: string;
}

/** SQLite の変数の上限（既定 32766）に余裕を持たせた `IN` の区切り */
const IN_CHUNK = 500;

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** 返す Map の鍵。`payeeKey(platformId, payeeExternalId)` で引く */
export function payeeKey(platformId: number, payeeExternalId: string): string {
  return accountKey({ platformId, externalId: payeeExternalId });
}

export async function resolvePayeeCreator(
  db: PrismaClient,
  platformId: number,
  payeeExternalId: string,
  payeeName: string
): Promise<PayeeCreatorMatch> {
  const map = await resolvePayeeCreators(db, [{ platformId, payeeExternalId, payeeName }]);
  return map.get(payeeKey(platformId, payeeExternalId)) as PayeeCreatorMatch;
}

/** 支払先をまとめて解決する。鍵は `payeeKey(platformId, payeeExternalId)` */
export async function resolvePayeeCreators(
  db: PrismaClient,
  payees: readonly PayeeRef[]
): Promise<Map<string, PayeeCreatorMatch>> {
  const out = new Map<string, PayeeCreatorMatch>();
  if (payees.length === 0) return out;
  const names = [...new Set(payees.map((p) => p.payeeName.normalize('NFC')))];
  const remembered = await findRemembered(db, payees);
  const keyOf = (p: PayeeRef) => payeeKey(p.platformId, p.payeeExternalId);
  const open = payees.filter((p) => !remembered.has(keyOf(p)));
  const [candidatesByName, hints] = await Promise.all([
    findCreatorCandidates(db, names),
    loadCreatorHints(
      db,
      open.map((p) => ({ platformId: p.platformId, externalId: p.payeeExternalId }))
    )
  ]);
  const hinted = await loadHintedCreators(db, hints);
  for (const p of payees) {
    const key = keyOf(p);
    const byName = candidatesByName.get(p.payeeName.normalize('NFC')) ?? [];
    const byHint = (hints.get(key) ?? []).flatMap(({ creatorId, via }) => {
      const creator = hinted.get(creatorId);
      return creator ? [{ ...creator, via }] : [];
    });
    const candidates = [...byHint, ...byName.filter((c) => !byHint.some((h) => h.id === c.id))];
    const rem = remembered.get(key);
    const sameName = byName.filter((c) => c.via !== 'at');
    const only = sameName.length === 1 ? sameName[0] : undefined;
    if (rem) out.set(key, { creator: rem, match: 'remembered', candidates });
    else if (only && byHint.every((h) => h.id === only.id)) {
      out.set(key, { creator: { id: only.id, name: only.name }, match: 'name', candidates });
    } else out.set(key, { creator: null, match: null, candidates });
  }
  return out;
}

const CREATOR_SELECT = { id: true, name: true, distinguishingText: true } as const;
type CreatorRow = Omit<CreatorCandidateDto, 'via'>;

async function loadHintedCreators(
  db: PrismaClient,
  hints: ReadonlyMap<string, readonly CreatorHint[]>
): Promise<Map<number, CreatorRow>> {
  const ids = [...new Set([...hints.values()].flat().map((h) => h.creatorId))];
  const rows = await Promise.all(
    chunk(ids, IN_CHUNK).map((part) =>
      db.creator.findMany({ where: { id: { in: part } }, select: CREATOR_SELECT })
    )
  );
  return new Map(rows.flat().map((row) => [row.id, row]));
}

/**
 * 覚えた対応。プラットフォームごと・externalId 500 件ごとに `IN` で引き、組で突き合わせる
 * （プラットフォームは数件なので、組の OR を組み立てるより単純。支払先が 500 未満なら 1 回）
 */
async function findRemembered(
  db: PrismaClient,
  payees: readonly PayeeRef[]
): Promise<Map<string, PayeeCreatorDto>> {
  const idsByPlatform = new Map<number, Set<string>>();
  for (const p of payees) {
    const set = idsByPlatform.get(p.platformId) ?? new Set<string>();
    set.add(p.payeeExternalId);
    idsByPlatform.set(p.platformId, set);
  }
  const wheres = [...idsByPlatform].flatMap(([platformId, ids]) =>
    chunk([...ids], IN_CHUNK).map((part) => ({ platformId, payeeExternalId: { in: part } }))
  );
  const rows = (
    await Promise.all(
      wheres.map((where) =>
        db.collectedPayeeCreator.findMany({
          where,
          select: {
            platformId: true,
            payeeExternalId: true,
            creator: { select: { id: true, name: true } }
          }
        })
      )
    )
  ).flat();
  return new Map(rows.map((r) => [payeeKey(r.platformId, r.payeeExternalId), r.creator]));
}

/**
 * 名前（NFC 完全一致）で引けるクリエイターを名前ごとに。本名一致が先、別名一致が後。
 * 同じ人は本名一致に寄せる。各群は id 昇順
 */
async function findCreatorCandidates(
  db: PrismaClient,
  names: readonly string[]
): Promise<Map<string, CreatorCandidateDto[]>> {
  const select = CREATOR_SELECT;
  const parts = chunk(names, IN_CHUNK);
  const [byName, byAlias] = await Promise.all([
    Promise.all(
      parts.map((part) =>
        db.creator.findMany({ where: { name: { in: part } }, select, orderBy: { id: 'asc' } })
      )
    ).then((r) => r.flat()),
    Promise.all(
      parts.map((part) =>
        db.creatorAlias.findMany({
          where: { name: { in: part } },
          select: { name: true, creator: { select } },
          orderBy: { creatorId: 'asc' }
        })
      )
    ).then((r) => r.flat())
  ]);

  const out = new Map<string, CreatorCandidateDto[]>();
  const seen = new Map<string, Set<number>>();
  const push = (name: string, c: CreatorCandidateDto) => {
    const s = seen.get(name) ?? new Set<number>();
    if (s.has(c.id)) return;
    s.add(c.id);
    seen.set(name, s);
    const list = out.get(name);
    if (list) list.push(c);
    else out.set(name, [c]);
  };
  // 区切りをまたぐと id 昇順が崩れるので、群ごとに並べ直してから積む
  for (const c of [...byName].sort((a, b) => a.id - b.id)) push(c.name, { ...c, via: 'name' });
  for (const a of [...byAlias].sort((x, y) => x.creator.id - y.creator.id)) {
    push(a.name, { ...a.creator, via: 'alias' });
  }
  const missing = names.filter((name) => !out.has(name));
  if (missing.length > 0) {
    const similar = await loadSimilarNames(db);
    for (const name of missing) for (const c of similar(name)) push(name, c);
  }
  return out;
}

/** 「@」より前が短い・ありふれた名前だと大勢当たるので、候補に出す数を抑える */
const MAX_AT_CANDIDATES = 5;

/**
 * 同じ名前の人がいないときに、末尾の告知を除いて同じ人、それも無ければ「@」より前が同じ人を引く関数を作る。
 * マスタの側にも告知が付いているので索引では引けない。全員の名前を 1 度だけ読んで突き合わせる。
 */
async function loadSimilarNames(
  db: PrismaClient
): Promise<(name: string) => CreatorCandidateDto[]> {
  const [creators, aliases] = await Promise.all([
    db.creator.findMany({ select: CREATOR_SELECT, orderBy: { id: 'asc' } }),
    db.creatorAlias.findMany({
      select: { name: true, creator: { select: CREATOR_SELECT } },
      orderBy: { creatorId: 'asc' }
    })
  ]);
  const rows = [...creators.map((creator) => ({ name: creator.name, creator })), ...aliases];
  const groupBy = (baseOf: (name: string) => string) => {
    const groups = new Map<string, Map<number, CreatorRow>>();
    for (const { name, creator } of rows) {
      const base = baseOf(name);
      const group = groups.get(base) ?? new Map<number, CreatorRow>();
      group.set(creator.id, creator);
      groups.set(base, group);
    }
    return (name: string) => [...(groups.get(baseOf(name))?.values() ?? [])];
  };
  const byAnnouncement = groupBy(nameWithoutAnnouncement);
  const byAt = groupBy(looseNameBase);
  return (name) => {
    const same = byAnnouncement(name);
    if (same.length > 0) return same.map((c) => ({ ...c, via: 'announcement' }));
    return byAt(name)
      .slice(0, MAX_AT_CANDIDATES)
      .map((c) => ({ ...c, via: 'at' }));
  };
}
