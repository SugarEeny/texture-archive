import type { FileSlot } from '../utils/fileUtils';
import type { CollectedSlotFiles } from '../utils/collected/collectedTypes';

/** FileSlot の mock factory。テストで必要なフィールドだけ overrides で上書きする。 */
export function createMockFileSlot(overrides: Partial<FileSlot> = {}): FileSlot {
  return {
    id: 'slot-1',
    type: 'main',
    files: [],
    label: '',
    contentTypeId: 'manga',
    ...overrides
  };
}

/** `FileSlot.collectedFiles` の mock factory。テストで必要なフィールドだけ overrides で上書きする。 */
export function createMockCollectedSlotFiles(
  overrides: Partial<CollectedSlotFiles> = {}
): CollectedSlotFiles {
  return {
    collectedId: 1,
    setId: 1,
    kind: 'images',
    fileCount: 3,
    totalBytes: 300,
    exts: ['jpg'],
    platformName: 'サイトA',
    externalId: 'RJ01',
    ...overrides
  };
}
