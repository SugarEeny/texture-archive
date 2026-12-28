import { HttpError } from '../HttpError';
import type { CsvEol } from '../csv/formatCsv';
import { MASTER_CSV_EXPORT_PROFILES, type MasterCsvExportProfile } from './dto';

/**
 * 書き出しの用途 → BOM と改行。
 *
 * **BOM と改行を独立の軸にしない。** 4 通りのうち「BOM あり + LF」「BOM なし + CRLF」は
 * 誰のための組合せか説明できず、往復不変のテストを 4 通り回す羽目になるだけ。
 * 読み込みは BOM の有無も CRLF/LF/CR も全部受けるので、どちらで書き出しても往復は壊れない。
 */
const PROFILES: Record<MasterCsvExportProfile, { bom: boolean; eol: CsvEol }> = {
  // Excel / Google スプレッドシート / Numbers。BOM が無いと日本語 Windows の Excel が
  // CP932 と誤認してタグ名が全部化ける
  excel: { bom: true, eol: '\r\n' },
  // awk / sed / git diff 等。BOM は先頭の列名を汚し、CRLF は行末に CR を残す
  plain: { bom: false, eol: '\n' }
};

export function resolveExportProfile(raw: unknown): {
  profile: MasterCsvExportProfile;
  bom: boolean;
  eol: CsvEol;
} {
  if (raw === undefined || raw === '') {
    return { profile: 'excel', ...PROFILES.excel };
  }
  const found = MASTER_CSV_EXPORT_PROFILES.find((p) => p === raw);
  if (!found) {
    throw new HttpError(400, `profile は ${MASTER_CSV_EXPORT_PROFILES.join(' か ')} です`);
  }
  return { profile: found, ...PROFILES[found] };
}
