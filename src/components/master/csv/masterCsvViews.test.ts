import { describe, it, expect } from 'vitest';
import { MASTER_CSV_VIEWS } from './masterCsvViews';
import { MASTER_CSV_KIND_IDS } from '@/types/masterCsv';

describe('MASTER_CSV_VIEWS', () => {
  it('サーバーの種目 id と 1:1 で対応する', () => {
    // 型でも強制されるが、実行時にも取り違えが無いことを固定する
    expect(Object.keys(MASTER_CSV_VIEWS).sort()).toEqual([...MASTER_CSV_KIND_IDS].sort());
  });

  it('どの種目にもラベル・説明・注意書きがある', () => {
    for (const view of Object.values(MASTER_CSV_VIEWS)) {
      expect(view.label.length).toBeGreaterThan(0);
      expect(view.description.length).toBeGreaterThan(0);
      expect(view.notes.length).toBeGreaterThan(0);
    }
  });

  it('「行を消しても削除されない」ことを必ず伝える', () => {
    // 決定4の帰結。ここを落とすと、消したつもりの行が残る理由が分からなくなる
    for (const view of Object.values(MASTER_CSV_VIEWS)) {
      expect(view.notes.some((n) => n.includes('削除されません'))).toBe(true);
    }
  });

  it('保存形式の指定を必ず伝える', () => {
    for (const view of Object.values(MASTER_CSV_VIEWS)) {
      expect(view.notes.some((n) => n.includes('CSV UTF-8'))).toBe(true);
    }
  });
});
