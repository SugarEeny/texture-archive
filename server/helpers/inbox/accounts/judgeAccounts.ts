/**
 * 「このアカウントは、あのサイトのこのアカウントと同じ人」という届いた主張から、
 * サイトのアカウント → クリエイターの対応を広げる。DB に触れない純関数。
 *
 * 自動で付けるのは、サイト自身が示す同一（`site`）か、互いにリンクしているときだけ。
 * 片方だけのリンクは、他人の紹介かもしれないので人に見せる手がかりに留める。
 */

/** サイト上のアカウント。`externalId` は決済の支払先・採録の作者 ID・プロフィールの ID と同じもの */
export interface AccountRef {
  platformId: number;
  externalId: string;
}

export interface AccountClaim {
  from: AccountRef;
  to: AccountRef;
  /** site = サイト自身が示す同一 / link = プロフィールの外部リンク */
  basis: 'site' | 'link';
}

export interface MappedAccount extends AccountRef {
  creatorId: number;
}

export interface AccountJudgement {
  /** 自動で覚えてよい対応（未対応のアカウントだけ） */
  toLink: MappedAccount[];
  /** 人に見せる手がかり（未対応のアカウントだけ）。1 つのアカウントに 2 人以上あることもある */
  hints: MappedAccount[];
  /** 同じ人のはずなのに、別々のクリエイターに付いている組 */
  split: SplitCreators[];
}

/** `claims` は同じ人とみなした根拠（自動で付けられる強さのものだけ） */
export interface SplitCreators {
  /** 小さい順 */
  creatorIds: number[];
  accounts: MappedAccount[];
  claims: AccountClaim[];
}

export const accountKey = ({ platformId, externalId }: AccountRef): string =>
  `${platformId}\u0000${externalId}`;

const byNumber = (a: number, b: number) => a - b;

/** 自動で付けてよい強さのものだけ（サイト自身が示す同一か、互いのリンク） */
function strongClaims(claims: readonly AccountClaim[]): AccountClaim[] {
  const linked = new Set(claims.map((c) => `${accountKey(c.from)}\u0001${accountKey(c.to)}`));
  return claims.filter(
    ({ from, to, basis }) =>
      basis === 'site' || linked.has(`${accountKey(to)}\u0001${accountKey(from)}`)
  );
}

/** つながりで結ばれたアカウントのまとまり */
function connectedGroups(claims: readonly AccountClaim[]): AccountRef[][] {
  const neighbors = new Map<string, AccountRef[]>();
  const connect = (from: AccountRef, to: AccountRef) => {
    const list = neighbors.get(accountKey(from));
    if (list) list.push(to);
    else neighbors.set(accountKey(from), [to]);
  };
  for (const { from, to } of claims) {
    connect(from, to);
    connect(to, from);
  }

  const seen = new Set<string>();
  const groups: AccountRef[][] = [];
  for (const { from } of claims) {
    if (seen.has(accountKey(from))) continue;
    seen.add(accountKey(from));
    const group = [from];
    for (const account of group) {
      for (const next of neighbors.get(accountKey(account)) ?? []) {
        if (seen.has(accountKey(next))) continue;
        seen.add(accountKey(next));
        group.push(next);
      }
    }
    groups.push(group);
  }
  return groups;
}

export function judgeAccounts(
  allClaims: readonly AccountClaim[],
  mappings: readonly MappedAccount[]
): AccountJudgement {
  const claims = allClaims.filter((c) => accountKey(c.from) !== accountKey(c.to));
  const creatorOf = new Map(mappings.map((m) => [accountKey(m), m.creatorId]));
  const toLink = new Map<string, MappedAccount>();
  const split = new Map<string, SplitCreators>();
  const hints = new Map<string, MappedAccount>();
  const hint = (account: AccountRef, creatorId: number) => {
    hints.set(`${accountKey(account)}\u0001${creatorId}`, { ...account, creatorId });
  };

  const strong = strongClaims(claims);
  const strongOf = new Map<string, AccountClaim[]>();
  for (const claim of strong) {
    const list = strongOf.get(accountKey(claim.from));
    if (list) list.push(claim);
    else strongOf.set(accountKey(claim.from), [claim]);
  }
  for (const group of connectedGroups(strong)) {
    const accounts = group.flatMap((account) => {
      const creatorId = creatorOf.get(accountKey(account));
      return creatorId === undefined ? [] : [{ ...account, creatorId }];
    });
    const creatorIds = [...new Set(accounts.map((a) => a.creatorId))].sort(byNumber);
    if (creatorIds.length > 1) {
      const key = creatorIds.join();
      const known = split.get(key) ?? { creatorIds, accounts: [], claims: [] };
      known.accounts.push(...accounts);
      known.claims.push(...group.flatMap((account) => strongOf.get(accountKey(account)) ?? []));
      split.set(key, known);
    }
    for (const account of group) {
      if (creatorOf.has(accountKey(account))) continue;
      if (creatorIds.length === 1) {
        toLink.set(accountKey(account), { ...account, creatorId: creatorIds[0]! });
      } else for (const creatorId of creatorIds) hint(account, creatorId);
    }
  }

  for (const { from, to } of claims) {
    for (const [account, other] of [
      [from, to],
      [to, from]
    ] as const) {
      const creatorId = creatorOf.get(accountKey(other));
      const isOpen = !creatorOf.has(accountKey(account)) && !toLink.has(accountKey(account));
      if (creatorId !== undefined && isOpen) hint(account, creatorId);
    }
  }
  return { toLink: [...toLink.values()], hints: [...hints.values()], split: [...split.values()] };
}
