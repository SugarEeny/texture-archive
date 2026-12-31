import type { Prisma, PrismaClient } from '../prismaClient';
import {
  arrangeMatches,
  EDITABLE_STATES,
  importUnitKey,
  type ArrangedRow,
  type Placement
} from './arrangeMatches';
import type { ImportUnit, ImportUnitKind } from './groupImportUnits';
import { matchColumns, parsedColumns, unitColumns, type StoredImportUnit } from './importItemRows';
import type { ImportMatch } from './matchImportUnits';
import { yieldToOthers } from './yieldToOthers';

/** 一度に書く行数。SQLite の変数の上限に当てず、書き込みの間にほかの処理を挟めるようにする */
const WRITE_CHUNK = 200;

/** まとめ直すときに読む、保存してある件の列 */
export const ARRANGED_ROW_SELECT = {
  id: true,
  sourcePath: true,
  unitKey: true,
  state: true,
  contentId: true,
  leadId: true,
  role: true,
  manifestHash: true,
  decision: true,
  decidedByUser: true,
  targetContentId: true,
  targetCollectedId: true
} satisfies Prisma.FolderImportItemSelect;

type SavedRow = ArrangedRow & { sourcePath: string; unitKey: string };
type ItemUpdate = { id: number; data: Prisma.FolderImportItemUncheckedUpdateInput };

/** 保存し終えた件数を知らせる */
export type OnSaved = (done: number, total: number) => void;

function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** 小分けにして書く。1 回ごとにほかの要求へ譲る（数万件を続けて書くと、その間サーバーが止まる） */
async function writeInChunks<T>(
  items: readonly T[],
  size: number,
  write: (batch: T[]) => Promise<unknown>
): Promise<void> {
  for (const batch of chunk(items, size)) {
    await write(batch);
    await yieldToOthers();
  }
}

function updateItems(
  db: PrismaClient,
  updates: readonly ItemUpdate[],
  onWritten: (count: number) => void
): Promise<void> {
  return writeInChunks(updates, WRITE_CHUNK, async (batch) => {
    await db.$transaction(
      batch.map(({ id, data }) => db.folderImportItem.update({ where: { id }, data }))
    );
    onWritten(batch.length);
  });
}

/** 書いた件数を足しながら知らせる */
function countSaved(total: number, onSaved: OnSaved): (count: number) => void {
  let done = 0;
  onSaved(done, total);
  return (count) => {
    done += count;
    onSaved(done, total);
  };
}

/**
 * 件を本体につなぎ、同じトランザクションで本体を対象にする。
 * 途中で落ちても、続きのページが欠けた作品が対象になることはない。
 */
async function saveWorks(
  db: PrismaClient,
  idAt: (index: number) => number,
  placements: readonly Placement[]
): Promise<void> {
  const works = new Map<number, ItemUpdate[]>();
  placements.forEach((placement, i) => {
    const { isKept, leadIndex, role, variantLabel } = placement;
    if (isKept || leadIndex === null) return;
    const updates = works.get(leadIndex) ?? [];
    works.set(leadIndex, updates);
    updates.push({ id: idAt(i), data: { leadId: idAt(leadIndex), role, variantLabel } });
  });
  await writeInChunks([...works], WRITE_CHUNK / 4, (batch) =>
    db.$transaction(
      batch
        .flatMap(([leadIndex, updates]): ItemUpdate[] =>
          placements[leadIndex].isAutoTarget
            ? [...updates, { id: idAt(leadIndex), data: { decision: 'target' } }]
            : updates
        )
        .map(({ id, data }) => db.folderImportItem.update({ where: { id }, data }))
    )
  );
}

/** 走査の結果を保存する。増えた件を足し、無くなった件を消す */
export async function saveScannedUnits(
  db: PrismaClient,
  scan: { id: number; unit: string },
  units: readonly ImportUnit[],
  matches: readonly ImportMatch[],
  sameAs: ReadonlyMap<string, string>,
  onSaved: OnSaved
): Promise<void> {
  const where = { scanId: scan.id };
  const existing: SavedRow[] = await db.folderImportItem.findMany({
    where,
    select: ARRANGED_ROW_SELECT
  });
  const byKey = new Map(existing.map((row) => [importUnitKey(row), row]));
  const keys = units.map(importUnitKey);
  const rows = keys.map((key) => byKey.get(key));
  // 見つからなくなった分。取り込み済みは、元のファイルを消した後でも記録として残す
  const found = new Set(keys);
  const vanished = existing.filter(
    (row) => !found.has(importUnitKey(row)) && EDITABLE_STATES.includes(row.state)
  );
  const placements = arrangeMatches(
    units.map((unit, i) => ({
      ...unit,
      fileCount: unit.files.length,
      sameAs: sameAs.get(keys[i]) ?? null
    })),
    matches,
    rows,
    scan.unit as ImportUnitKind,
    vanished
  );

  const creates: Prisma.FolderImportItemCreateManyInput[] = [];
  const updates: ItemUpdate[] = [];
  units.forEach((unit, i) => {
    const row = rows[i];
    const columns = unitColumns(unit, sameAs.get(keys[i]) ?? null);
    if (!row) {
      creates.push({ scanId: scan.id, ...columns, ...matchColumns(matches[i], placements[i]) });
    } else if (EDITABLE_STATES.includes(row.state)) {
      updates.push({
        id: row.id,
        data: { ...columns, ...matchColumns(matches[i], placements[i], row) }
      });
    }
  });
  await writeInChunks(vanished, WRITE_CHUNK, (gone) =>
    db.folderImportItem.deleteMany({ where: { id: { in: gone.map((row) => row.id) } } })
  );
  const onWritten = countSaved(creates.length + updates.length, onSaved);
  await writeInChunks(creates, WRITE_CHUNK, async (data) => {
    await db.folderImportItem.createMany({ data });
    onWritten(data.length);
  });
  await updateItems(db, updates, onWritten);

  const saved = await db.folderImportItem.findMany({
    where,
    select: { id: true, sourcePath: true, unitKey: true }
  });
  const idByKey = new Map(saved.map((row) => [importUnitKey(row), row.id]));
  await saveWorks(db, (i) => idByKey.get(keys[i])!, placements);
}

/** 照合だけをやり直した結果を保存する */
export async function saveRematchedUnits(
  db: PrismaClient,
  unitKind: ImportUnitKind,
  rows: readonly (SavedRow & { fileCount: number; totalBytes: bigint })[],
  units: readonly StoredImportUnit[],
  matches: readonly ImportMatch[],
  onSaved: OnSaved
): Promise<void> {
  const placements = arrangeMatches(
    rows.map((row, i) => ({ ...row, ...units[i], totalBytes: Number(row.totalBytes) })),
    matches,
    rows,
    unitKind
  );
  const updates = rows.flatMap((row, i): ItemUpdate[] => {
    if (!EDITABLE_STATES.includes(row.state)) return [];
    const columns = parsedColumns(row.sourcePath, row.unitKey, units[i]);
    return [{ id: row.id, data: { ...columns, ...matchColumns(matches[i], placements[i], row) } }];
  });
  await updateItems(db, updates, countSaved(updates.length, onSaved));
  await saveWorks(db, (i) => rows[i].id, placements);
}
