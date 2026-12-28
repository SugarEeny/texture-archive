import type { MasterCsvKind } from '../kind';
import { TAG_CSV_COLUMNS, tagRowsToCsv } from './columns';
import { loadTagSnapshot } from './snapshot';
import { planTags } from './planTags';

export const tagsCsvKind: MasterCsvKind = {
  id: 'tags',
  filePrefix: 'ta-tags',
  label: 'タグ',
  columns: TAG_CSV_COLUMNS,
  exportRows: async (db) => tagRowsToCsv(await loadTagSnapshot(db)),
  plan: planTags
};
