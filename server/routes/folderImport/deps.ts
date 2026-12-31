import type { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { openImportRoot } from '../../helpers/folderImport/importRoot';
import { HttpError } from '../../helpers/HttpError';
import type { PrismaClient } from '../../helpers/prismaClient';

export interface FolderImportDeps {
  db: PrismaClient;
  dataDir: string;
  /** 移行元（IMPORT_DIR） */
  importDir: string;
  registry: BackgroundTaskRegistry;
}

const ROOT_ERRORS = {
  missing: '移行元のフォルダがつながっていません',
  'overlaps-data': '移行元が、作品のデータの置き場所と重なっています'
} as const;

/** 移行元の実体のパス。使えなければ 409 */
export async function requireImportRoot(deps: FolderImportDeps): Promise<string> {
  const root = await openImportRoot(deps.importDir, deps.dataDir);
  if (!root.available) throw new HttpError(409, ROOT_ERRORS[root.reason]);
  return root.realPath;
}
