import type { Prisma, PrismaClient } from '../prismaClient';
import type { MasterCsvColumn, MasterCsvKindId, MasterCsvPlanDto } from './dto';

/**
 * マスタ CSV の種目インターフェース。
 *
 * 要は **`plan()` が `commit(tx)` を閉包で持ち帰る**こと。種目ごとの中間形（タグなら
 * 「解析済みの行」）をこの型へ漏らさずに、下見と取り込みが同じ `plan()` を通れる。
 * `remap.ts` が「プレビューと実行が同じ関数を通る」ことで守っている性質と同じものを、
 * 種目が増えても守れる形にしたもの。
 */

/** トランザクションの内でも外でも読めるようにする（下見は tx を張らない） */
export type MasterCsvDb = PrismaClient | Prisma.TransactionClient;

export interface MasterCsvPlan extends Omit<MasterCsvPlanDto, 'baseline' | 'backupFile'> {
  /**
   * CSV が id 列で名指しした既存行と、スキップした新規の行の相手。指紋（baseline）の母集団になる。
   * 相手も入れるので、下見で新規だった名前が後から登録されると、黙って飛ばさず 409 で止まる
   */
  touchedIds: number[];
  /**
   * 適用する。**この plan を作ったのと同じ tx** で呼ぶこと。
   * 値は再計算しない（必要なものは閉包が全部持っている）。
   */
  commit(tx: Prisma.TransactionClient): Promise<void>;
}

export interface MasterCsvKind {
  id: MasterCsvKindId;
  /** 書き出しファイル名の接頭辞（例 `ta-tags`） */
  filePrefix: string;
  /** 画面に出す種目名（エラー文言にも使う） */
  label: string;
  columns: readonly MasterCsvColumn[];
  /** 常に全件。1 行目はヘッダ。順序は決定的でなければならない */
  exportRows(db: MasterCsvDb): Promise<string[][]>;
  /** 下見も取り込みも必ずここを通る */
  plan(db: MasterCsvDb, csv: string): Promise<MasterCsvPlan>;
}
