import { describe, it, expect } from 'vitest';
import { groupFieldRows } from './fieldRows';
import type { FieldDef, FieldRow } from './fields';

const f = (key: string): FieldDef => ({ kind: 'text', key, label: key });
const A = f('a');
const B = f('b');
const C = f('c');
const D = f('d');

const row = (keys: string[]): FieldRow => ({ keys, gridClass: 'grid-cols-2' });

const shape = (segs: ReturnType<typeof groupFieldRows>) =>
  segs.map((s) => (s.type === 'field' ? s.field.key : s.members.map((m) => m.key)));

describe('groupFieldRows', () => {
  it('rows 無しなら全部 1 欄で順序を保つ', () => {
    expect(shape(groupFieldRows([A, B, C]))).toEqual(['a', 'b', 'c']);
    expect(shape(groupFieldRows([A, B, C], []))).toEqual(['a', 'b', 'c']);
  });

  it('連続する 2 欄が 1 行になる', () => {
    expect(shape(groupFieldRows([A, B, C], [row(['b', 'c'])]))).toEqual(['a', ['b', 'c']]);
  });

  it('行の位置は最初のメンバーの位置、メンバー順は fields 順', () => {
    expect(shape(groupFieldRows([A, B, C, D], [row(['d', 'b'])]))).toEqual(['a', ['b', 'd'], 'c']);
  });

  it('一部が隠れていれば残りで行のまま描く', () => {
    const segs = groupFieldRows([A, C], [row(['a', 'b', 'c'])]);
    expect(shape(segs)).toEqual([['a', 'c']]);
    expect(groupFieldRows([B], [row(['a', 'b'])])[0].type).toBe('row');
  });

  it('全員いなければ行を出さない', () => {
    expect(shape(groupFieldRows([C], [row(['a', 'b'])]))).toEqual(['c']);
  });

  it('fields に無い key は無視する', () => {
    expect(shape(groupFieldRows([A, B], [row(['a', 'zzz', 'b'])]))).toEqual([['a', 'b']]);
  });
});
