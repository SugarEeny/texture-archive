// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { MASTER_CSV_KINDS, findMasterCsvKind } from './registry';
import { MASTER_CSV_KIND_IDS } from './dto';

describe('マスタ CSV の種目レジストリ', () => {
  it('宣言した id 集合とレジストリの鍵が一致する', () => {
    // 型でも強制されるが、実行時にも一致していることを固定する
    expect(Object.keys(MASTER_CSV_KINDS).sort()).toEqual([...MASTER_CSV_KIND_IDS].sort());
  });

  it('各エントリの id は自分の鍵と同じ', () => {
    for (const [key, kind] of Object.entries(MASTER_CSV_KINDS)) {
      expect(kind.id).toBe(key);
    }
  });

  it('id は URL とスコープの正規表現に載る形に限る', () => {
    // apiScopeRules の文字クラスと合わなくなると fail-closed で黙って 403 になる
    for (const id of MASTER_CSV_KIND_IDS) {
      expect(id).toMatch(/^[a-z0-9-]+$/);
    }
  });

  it('どの種目も鍵の列を1つだけ持ち、書き換えられる列を1つ以上持つ', () => {
    for (const kind of Object.values(MASTER_CSV_KINDS)) {
      expect(kind.columns.filter((c) => c.role === 'key')).toHaveLength(1);
      expect(kind.columns.filter((c) => c.role === 'writable').length).toBeGreaterThan(0);
    }
  });

  it('列名は重複しない', () => {
    for (const kind of Object.values(MASTER_CSV_KINDS)) {
      const keys = kind.columns.map((c) => c.key);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('ファイル名の接頭辞とラベルを持つ', () => {
    for (const kind of Object.values(MASTER_CSV_KINDS)) {
      expect(kind.filePrefix).toMatch(/^ta-[a-z-]+$/);
      expect(kind.label.length).toBeGreaterThan(0);
    }
  });

  it('未知の id には undefined を返す（ルートが 404 にできる）', () => {
    expect(findMasterCsvKind('tags')).toBe(MASTER_CSV_KINDS.tags);
    expect(findMasterCsvKind('creators')).toBeUndefined();
    expect(findMasterCsvKind('__proto__')).toBeUndefined();
  });
});
