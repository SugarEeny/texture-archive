import * as fs from 'fs';
import * as path from 'path';
import { hasActiveTusUpload, TUSD_UPLOAD_DIR_NAME } from './tusInfo';

async function hasStagedFiles(stagingDir: string): Promise<boolean> {
  if (!fs.existsSync(stagingDir)) return false;
  const entries = await fs.promises.readdir(stagingDir, { recursive: true, withFileTypes: true });
  return entries.some((e) => e.isFile());
}

export async function isContentProcessing(dataDir: string, contentId: number): Promise<boolean> {
  const stagingDir = path.join(dataDir, '.staging', String(contentId));
  const tusUploadDir = path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
  const [staged, tus] = await Promise.all([
    hasStagedFiles(stagingDir),
    hasActiveTusUpload(tusUploadDir, contentId)
  ]);
  return staged || tus;
}
