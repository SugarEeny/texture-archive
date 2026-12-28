// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { resolveExportProfile } from './exportProfile';
import { MASTER_CSV_EXPORT_PROFILES } from './dto';
import { HttpError } from '../HttpError';

describe('resolveExportProfile', () => {
  it('未指定は Excel 用（BOM あり・CRLF）', () => {
    // BOM が無いと日本語 Windows の Excel が CP932 と誤認して全部化ける
    expect(resolveExportProfile(undefined)).toEqual({ profile: 'excel', bom: true, eol: '\r\n' });
    expect(resolveExportProfile('')).toEqual({ profile: 'excel', bom: true, eol: '\r\n' });
  });

  it('plain は BOM なし・LF', () => {
    expect(resolveExportProfile('plain')).toEqual({ profile: 'plain', bom: false, eol: '\n' });
  });

  it('excel を明示しても既定と同じ', () => {
    expect(resolveExportProfile('excel')).toEqual(resolveExportProfile(undefined));
  });

  it('BOM と改行が独立の軸にならない（用途ごとに組が決まる）', () => {
    // 4通りのうち BOM+LF / BOMなし+CRLF は誰のための組合せか説明できない
    const combos = MASTER_CSV_EXPORT_PROFILES.map((p) => {
      const { bom, eol } = resolveExportProfile(p);
      return `${bom}/${eol === '\r\n' ? 'crlf' : 'lf'}`;
    });
    expect(combos).toEqual(['true/crlf', 'false/lf']);
  });

  it('未知の値は 400 で受け付けない（黙って既定に倒さない）', () => {
    for (const value of ['utf8', 'EXCEL', 'plain ', 0, null, true]) {
      expect(() => resolveExportProfile(value)).toThrow(HttpError);
    }
    expect(() => resolveExportProfile('utf8')).toThrow(/profile は excel か plain です/);
  });

  it('弾くときの status は 400', () => {
    try {
      resolveExportProfile('xlsx');
      throw new Error('例外が投げられなかった');
    } catch (e) {
      expect((e as HttpError).status).toBe(400);
    }
  });
});
