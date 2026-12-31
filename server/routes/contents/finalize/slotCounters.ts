import * as fs from 'fs';
import path from 'path';
import { countCbzImagePages } from '../../../helpers/cbzReader';
import { isArchiveFile } from '../../../helpers/archiveEntries';
import { isPageImageFileName } from '../../../helpers/renderedImage/renderedImageKinds';

/**
 * savedPath 配下の pHash 対象画像数を数える。
 * アーカイブファイル（cbz 等）は内部ページ数、loose 画像ファイル（`isPageImageFileName` =
 * sharp で直接読める画像 ∪ psd/clip）は 1 件として計上。genSavedImages のカウンター版として機能する。
 */
export async function countHashTargets(dir: string): Promise<number> {
  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && !e.name.startsWith('.'));
  let total = 0;
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (isArchiveFile(e.name)) total += (await countCbzImagePages(abs)) ?? 0;
    else if (isPageImageFileName(e.name)) total += 1;
  }
  return total;
}

/** staging に実ファイルがある or keep マニフェストがあるスロット数を数える */
export function countActiveSlots(slots: readonly unknown[], stagingBase: string): number {
  let count = 0;
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i] as Record<string, unknown> | null | undefined;
    const hasKeep = Array.isArray(slot?.keep) && slot.keep !== null;
    const slotDir = path.join(stagingBase, `slot_${i}`);
    const stagingExists = fs.existsSync(slotDir);
    const fileCount = stagingExists ? fs.readdirSync(slotDir).length : 0;
    if (hasKeep || fileCount > 0) count++;
  }
  return count;
}
