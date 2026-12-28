/**
 * プラットフォーム統合で使う、DB 非依存の純粋関数。
 * 採録系の受け皿で同じ鍵の行が from / to の両方にあるときの残す側の決定と、
 * 種別違いの統合を止める判定を持つ。
 */
import { HttpError } from '../HttpError';

/** 同じ鍵で衝突した受け皿の行の組 */
export interface InboxCollisionPair {
  fromId: number;
  toId: number;
  /** 人の印（確定・取り込み済みなど）が付いているか */
  fromMarked: boolean;
  toMarked: boolean;
}

export interface InboxCollisionPlan {
  /** 捨てる to 側の行 id（from を残して後で付け替える） */
  dropToIds: number[];
  /** 捨てる from 側の行 id */
  dropFromIds: number[];
}

/**
 * 人の印がある方を残す。from だけに印があれば to を捨て、
 * それ以外（両方にある・どちらにも無い・to だけにある）は to を残して from を捨てる
 */
export function planInboxCollisions(pairs: readonly InboxCollisionPair[]): InboxCollisionPlan {
  const dropToIds: number[] = [];
  const dropFromIds: number[] = [];
  for (const pair of pairs) {
    if (pair.fromMarked && !pair.toMarked) dropToIds.push(pair.toId);
    else dropFromIds.push(pair.fromId);
  }
  return { dropToIds, dropFromIds };
}

/** 種別（type）が違い、from に作品か契約が 1 件でもあれば統合できない（409） */
export function assertPlatformTypeMergeable(input: {
  fromType: string;
  toType: string;
  fromContents: number;
  fromContracts: number;
}): void {
  if (input.fromType === input.toType) return;
  if (input.fromContents === 0 && input.fromContracts === 0) return;
  throw new HttpError(
    409,
    `種別の違うプラットフォームへは、作品か契約があると統合できません（作品 ${input.fromContents}件・契約 ${input.fromContracts}件）`
  );
}
