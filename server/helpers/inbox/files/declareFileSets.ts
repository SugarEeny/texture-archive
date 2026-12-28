import type { PrismaClient } from '../../prismaClient';
import type { SaveCollectedOutcome } from '../saveCollected';
import type { CollectedFileKind, CollectedFiles } from './collectedFilesSchema';
import {
  declareFileSet,
  type DeclareAccumulator,
  type DeclareFileSetDeps,
  type FileSetDeclareResult
} from './declareFileSet';

/**
 * 封筒の `files` が配列（kind ごとの宣言）のときの入口。kind ごとに `declareFileSet` へ回す。
 *
 * - **全体の上限とディスクの空きは配列の順に累積で判定する**。1 回の宣言で新しく作る束の合計を
 *   足していくので、先に通った kind の分も次の kind の判定に効く（kind ごとに
 *   `over-quota` / `disk-full` になりうる。一部の kind だけ通ることがある）
 * - 姿が `kept` なら全 kind が `kept`（各 `declareFileSet` が束に触れず返す）
 * - **宣言に無い kind の束には触らない**（消すのは人。§14）
 * - 検証（配列の形・kind の重複・各要素）は呼び出し側が parse で済ませてからここへ来る
 *   （外部入力の検証と副作用を同居させない）
 */
export type FileSetsDeclareEntry = { kind: CollectedFileKind } & FileSetDeclareResult;

export interface DeclareFileSetsInput {
  collectedId: number;
  outcome: SaveCollectedOutcome;
  collectedAt: string;
  files: CollectedFiles[];
}

export async function declareFileSets(
  db: PrismaClient,
  dataDir: string,
  input: DeclareFileSetsInput,
  deps: Partial<DeclareFileSetDeps> = {}
): Promise<FileSetsDeclareEntry[]> {
  const accumulator: DeclareAccumulator = { newBytes: 0n };
  const results: FileSetsDeclareEntry[] = [];
  // 累積が順序に依存するので直列に回す
  for (const files of input.files) {
    const result = await declareFileSet(
      db,
      dataDir,
      {
        collectedId: input.collectedId,
        outcome: input.outcome,
        collectedAt: input.collectedAt,
        files
      },
      deps,
      accumulator
    );
    results.push({ kind: files.kind, ...result });
  }
  return results;
}
