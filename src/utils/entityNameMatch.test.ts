import { describe, it, expect } from 'vitest';
import { isSameEntityName, isExistingEntityName } from './entityNameMatch';

describe('isSameEntityName', () => {
  it('同じ表記なら true', () => {
    expect(isSameEntityName('ONE PIECE', 'ONE PIECE')).toBe(true);
  });

  it('**大文字小文字が違えば false**（SQLite の UNIQUE は大小を区別し、別行が作られる）', () => {
    expect(isSameEntityName('ONE PIECE', 'one piece')).toBe(false);
  });

  it('NFD と NFC は同じ名前とみなす（書き込み側が NFC へ正規化してから引くため）', () => {
    // 'が' = U+304B U+3099（NFD）と U+304C（NFC）
    expect(isSameEntityName('が', 'が')).toBe(true);
  });

  it('**カタカナとひらがなは別名**（kanaMatch は検索用で、同一性の判定には使えない）', () => {
    expect(isSameEntityName('サクラ', 'さくら')).toBe(false);
  });

  it('前後の空白は落とさない（書き込み側が trim しないため、trim が要る欄は呼び出し側で行う）', () => {
    expect(isSameEntityName(' A ', 'A')).toBe(false);
  });

  it('空文字同士は true（呼び出し側が「未入力なら判定しない」を先に見る前提）', () => {
    expect(isSameEntityName('', '')).toBe(true);
  });
});

/**
 * 保存時の解決順（entityResolver: 本名 → 別名 → 新規作成）に合わせ、
 * 「(新規作成)」バッジの判定も本名・別名のどちらかに一致すれば既存として扱う。
 */
describe('isExistingEntityName', () => {
  it('本名に一致すれば true', () => {
    const candidates = [{ name: 'あかつき社', aliases: [] }];
    expect(isExistingEntityName(candidates, 'あかつき社')).toBe(true);
  });

  it('別名に一致すれば true（旧名を入力しても保存時は既存へ紐づくため）', () => {
    const candidates = [{ name: 'あかつき社', aliases: ['旧あかつき社名'] }];
    expect(isExistingEntityName(candidates, '旧あかつき社名')).toBe(true);
  });

  it('本名にも別名にも一致しなければ false', () => {
    const candidates = [{ name: 'あかつき社', aliases: ['旧あかつき社名'] }];
    expect(isExistingEntityName(candidates, '別の名前')).toBe(false);
  });

  it('候補が空なら false', () => {
    expect(isExistingEntityName([], '何か')).toBe(false);
  });

  it('別名の比較も isSameEntityName と同じ規則（大小を畳まない）', () => {
    const candidates = [{ name: 'あかつき社', aliases: ['ExistingAlias'] }];
    expect(isExistingEntityName(candidates, 'existingalias')).toBe(false);
  });

  it('複数候補のうち1件でも本名/別名が一致すれば true', () => {
    const candidates = [
      { name: 'あかつき社', aliases: [] },
      { name: 'あおぞら社', aliases: ['旧あおぞら社名'] }
    ];
    expect(isExistingEntityName(candidates, '旧あおぞら社名')).toBe(true);
  });
});
