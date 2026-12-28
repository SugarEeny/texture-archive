/**
 * 統合の「種別ごとの差分」を関数として持つ記述子（計画 D6）。
 *
 * `applyMerge.ts` / `previewMerge.ts` が持つ手順（順序）は 3 種で共通だが、
 * 実テーブル（Creator/Publisher/Series とその別名・お気に入り・参照）は種別ごとに違う。
 * その違いをここに閉じ込め、呼び出し側は `EntityMergeKind` を渡すだけで済むようにする。
 *
 * series（C8a）/ publisher（C8b）/ creator（C8c）まで実装済み。
 *
 * `handledRelations` は `relationCoverage.test.ts` が schema.prisma の実際の FK と
 * 突き合わせる自己申告リスト。FK を足したのに統合側（moveRefs 等）を直し忘れると
 * そのテストが赤くなる（前例: apiScopeCoverage.test.ts）。
 */
import type { Prisma } from '../../prismaClient';
import type {
  EntityMergeCounts,
  EntityMergeKeepName,
  EntityMergeKind,
  EntityMergeSide
} from '../types';
import { creatorMergeOps } from './creator';
import { platformMergeOps } from './platform';
import { publisherMergeOps } from './publisher';
import { seriesMergeOps } from './series';

/**
 * PrismaClient / `$transaction` のトランザクションクライアントのどちらでも受ける。
 * `applyMerge` は tx 内から、`previewMerge`（下見単独呼び出し時）は tx の外から同じ関数を呼ぶ
 */
export type EntityMergeDb = Prisma.TransactionClient;

/** 改名後に第三者と衝突しないかの判定に渡す文脈 */
export interface EntityMergeConflictContext {
  from: EntityMergeSide;
  to: EntityMergeSide;
  finalName: string;
  keepName: EntityMergeKeepName;
}

export interface EntityMergeKindOps {
  /** id が存在すれば {id, name, distinguishingText} を返す。無ければ null（404 判定は呼び出し側） */
  load(db: EntityMergeDb, id: number): Promise<EntityMergeSide | null>;
  /** 改名が第三者と衝突しないか（409 相当）。衝突が無い種別・条件では何もしない */
  findConflicts(db: EntityMergeDb, ctx: EntityMergeConflictContext): Promise<void>;
  /** from 側が統合で動かす件数（移動前の生数。下見・結果表示の両方に使う）。toId は両側を見ないと数えられない項目（重複して捨てる行）用 */
  count(db: EntityMergeDb, fromId: number, toId: number): Promise<EntityMergeCounts>;
  /** from への参照（別名を除く）を to へ付け替える。D4 の表のうち「参照」の列 */
  moveRefs(db: EntityMergeDb, fromId: number, toId: number): Promise<void>;
  /** from の別名行を to へ付け替える */
  moveAliases(db: EntityMergeDb, fromId: number, toId: number): Promise<void>;
  /** アイコン（creator はカバー・成人向けも）を to 優先で引き継ぐ。アイコンを持たない種別（Series）は何もしない */
  adoptIcon(db: EntityMergeDb, fromId: number, toId: number): Promise<void>;
  /** from 行を削除する。参照・別名の付け替えが終わった後に呼ぶこと（Cascade で道連れにしない） */
  delete(db: EntityMergeDb, fromId: number): Promise<void>;
  /** keepName='from' のときだけ呼ぶ。to の名前を finalName へ差し替える */
  rename(db: EntityMergeDb, toId: number, finalName: string): Promise<void>;
  /**
   * 消えた側の名前を to の別名として加え、正の名前（finalName）と同じになった
   * 既存の別名行を削除する（計画 D5 ⑥）。names は `resolveKeptAliasNames` で
   * finalName と重複・空・重複除去済みのものを渡すこと
   */
  addAliases(db: EntityMergeDb, toId: number, finalName: string, names: string[]): Promise<void>;
  /**
   * この kind が moveRefs/moveAliases で処理しているモデル名（schema.prisma の model 名）の一覧。
   * `relationCoverage.test.ts` が schema.prisma を解析した実際の FK 一覧と突き合わせる自己申告
   */
  handledRelations: string[];
}

const registry: Partial<Record<EntityMergeKind, EntityMergeKindOps>> = {
  series: seriesMergeOps,
  publisher: publisherMergeOps,
  creator: creatorMergeOps,
  platform: platformMergeOps
};

/** 種別に対応する記述子を返す。未実装の種別は例外にする */
export function getEntityMergeKindOps(kind: EntityMergeKind): EntityMergeKindOps {
  const ops = registry[kind];
  if (!ops) throw new Error(`entityMerge: kind '${kind}' はまだ実装されていません`);
  return ops;
}
