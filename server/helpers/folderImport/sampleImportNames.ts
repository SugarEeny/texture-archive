import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { groupImportUnits } from './groupImportUnits';
import type { FolderImportSampleRow, FolderImportSettings } from './importDtoTypes';
import { importFileStem } from './importFileRules';
import { loadImportTargets } from './loadImportTargets';
import { createKnownIdResolver } from './matchImportUnits';
import { parseImportName } from './parseImportName';
import { scanImportFiles } from './scanImportFiles';

/** これだけ見つけたら、残りのフォルダは読まない */
const SAMPLE_FILES = 300;
const SAMPLE_ROWS = 8;
/** 1 作品のページだけで見本が埋まらないようにする */
const ROWS_PER_UNIT = 3;

/** 走査の前に、実際のファイル名がどう読まれるかを見せる。走査と同じ規則を通し、何も保存しない */
export async function sampleImportNames(
  db: PrismaClient,
  rootRealPath: string,
  settings: Pick<FolderImportSettings, 'rootPath' | 'contentTypeId' | 'platformId' | 'unit'>
): Promise<FolderImportSampleRow[]> {
  let found = 0;
  const [{ files }, targets] = await Promise.all([
    scanImportFiles(rootRealPath, settings.rootPath, {
      isCanceled: () => found >= SAMPLE_FILES,
      onProgress: (count) => (found = count)
    }),
    loadImportTargets(db, settings.platformId)
  ]);
  const resolveKnownId = createKnownIdResolver(targets);
  const { units } = groupImportUnits(files, { ...settings, resolveKnownId });
  const rows = units.flatMap((unit) => {
    const unitName = (unit.unitKey || path.posix.basename(unit.sourcePath)).normalize('NFC');
    return unit.files.slice(0, ROWS_PER_UNIT).map((file) => ({
      name: path.posix.basename(file.relPath).normalize('NFC'),
      externalId: unit.parsed.externalId,
      page: parseImportName(importFileStem(file.relPath), resolveKnownId).page,
      unitName,
      unitFileCount: unit.files.length,
      blocked: unit.blocked
    }));
  });
  return rows.slice(0, SAMPLE_ROWS);
}
