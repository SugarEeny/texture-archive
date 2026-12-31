// マスタ CSV の型はサーバ側の宣言を唯一の正とし、type-only で再 export する
// （src/types/dashboard.ts と同じ取り決め）。
// server/helpers/masterCsv/dto.ts は **外部 import を持たない**ので境界を越えて安全。
export type {
  MasterCsvKindId,
  MasterCsvExportProfile,
  MasterCsvColumn,
  MasterCsvColumnRole,
  MasterCsvRowError,
  MasterCsvDiffField,
  MasterCsvRef,
  MasterCsvDiffRow,
  MasterCsvSkippedRow,
  MasterCsvSummary,
  MasterCsvPlanDto
} from '../../server/helpers/masterCsv/dto';

export {
  MASTER_CSV_KIND_IDS,
  MASTER_CSV_EXPORT_PROFILES,
  MASTER_CSV_LIMITS
} from '../../server/helpers/masterCsv/dto';
