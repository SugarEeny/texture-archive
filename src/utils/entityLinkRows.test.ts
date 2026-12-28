import { describe, it, expect } from 'vitest';
import {
  toLinkRows,
  createLinkRow,
  isBlankLinkRow,
  isValidLinkUrl,
  isValidLinkRows,
  toLinkInputs,
  isSameLinks,
  setLinkRowUrl,
  setLinkRowLabel,
  setLinkRowPlatform,
  moveLinkRow,
  removeLinkRow
} from './entityLinkRows';
import type { EntityLink } from '@/services/api';

function link(over: Partial<EntityLink> = {}): EntityLink {
  return {
    id: 1,
    url: 'https://example.com/a',
    label: null,
    sortOrder: 0,
    platform: null,
    resolvedBy: null,
    ...over
  };
}

const sampleStoreA = { id: 10, name: 'サンプルストアA', iconPath: 'platforms/10/icon.webp' };

describe('toLinkRows', () => {
  it('サーバーのリンクを編集用の行へ変換する', () => {
    const rows = toLinkRows([link({ id: 7, url: 'https://example.com/a', label: '本店' })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      url: 'https://example.com/a',
      label: '本店',
      platformId: null,
      platform: null
    });
  });

  it('label が null の行は空文字にする（入力欄が uncontrolled にならないため）', () => {
    expect(toLinkRows([link({ label: null })])[0].label).toBe('');
  });

  it('手動解決の行は platformId を持つ（保存時にそのまま上書き指定を送り直す）', () => {
    const rows = toLinkRows([link({ platform: sampleStoreA, resolvedBy: 'manual' })]);
    expect(rows[0].platformId).toBe(10);
    expect(rows[0].platform).toEqual(sampleStoreA);
  });

  it('ドメイン解決の行は platformId を持たない（自動判定のまま保存し直す）', () => {
    const rows = toLinkRows([link({ platform: sampleStoreA, resolvedBy: 'domain' })]);
    expect(rows[0].platformId).toBeNull();
    // 表示だけはサーバーの解決結果をそのまま出す
    expect(rows[0].platform).toEqual(sampleStoreA);
  });

  it('行ごとに一意な key を振る（DB の id が無い新規行と混在するため）', () => {
    const rows = toLinkRows([link({ id: 1 }), link({ id: 2 })]);
    expect(rows[0].key).not.toBe(rows[1].key);
  });

  it('空配列は空配列', () => {
    expect(toLinkRows([])).toEqual([]);
  });
});

describe('createLinkRow', () => {
  it('空の行を作る', () => {
    expect(createLinkRow()).toMatchObject({ url: '', label: '', platformId: null, platform: null });
  });

  it('呼ぶたびに違う key を振る', () => {
    expect(createLinkRow().key).not.toBe(createLinkRow().key);
  });
});

function row(over: Partial<ReturnType<typeof createLinkRow>> = {}) {
  return { ...createLinkRow(), ...over };
}

describe('isBlankLinkRow', () => {
  it('URL が空白だけの行は未入力とみなす', () => {
    expect(isBlankLinkRow(row({ url: '   ' }))).toBe(true);
  });

  it('ラベルだけ書かれていても URL が空なら未入力', () => {
    expect(isBlankLinkRow(row({ url: '', label: '本店' }))).toBe(true);
  });

  it('URL があれば未入力ではない', () => {
    expect(isBlankLinkRow(row({ url: 'https://example.com' }))).toBe(false);
  });
});

describe('isValidLinkUrl', () => {
  it('http / https は有効', () => {
    expect(isValidLinkUrl('https://example.com/a')).toBe(true);
    expect(isValidLinkUrl('http://example.org')).toBe(true);
  });

  it('スキーム省略は有効（サーバーが https:// を補う）', () => {
    expect(isValidLinkUrl('example.net/shop')).toBe(true);
  });

  it('前後の空白は無視する', () => {
    expect(isValidLinkUrl('  https://example.com  ')).toBe(true);
  });

  it('javascript: は無効（サーバーでも弾くが多層で守る）', () => {
    expect(isValidLinkUrl('javascript:alert(1)')).toBe(false);
  });

  it('data: / file: / ftp: など http(s) 以外のスキームは無効', () => {
    expect(isValidLinkUrl('data:text/html,x')).toBe(false);
    expect(isValidLinkUrl('file:///etc/passwd')).toBe(false);
    expect(isValidLinkUrl('ftp://example.com')).toBe(false);
  });

  it('スキーム判定は大文字小文字を無視する', () => {
    expect(isValidLinkUrl('JavaScript:alert(1)')).toBe(false);
    expect(isValidLinkUrl('HTTPS://example.com')).toBe(true);
  });

  it('パスに含まれるコロンをスキームと誤検出しない', () => {
    expect(isValidLinkUrl('example.com/a:b')).toBe(true);
  });

  it('空文字は無効（未入力の判定は isBlankLinkRow の役目）', () => {
    expect(isValidLinkUrl('   ')).toBe(false);
  });
});

describe('isValidLinkRows', () => {
  it('未入力の行だけなら有効（追加ボタンを押しただけで保存を止めない）', () => {
    expect(isValidLinkRows([row(), row({ label: 'メモ' })])).toBe(true);
  });

  it('1行でも不正な URL があれば無効', () => {
    expect(
      isValidLinkRows([row({ url: 'https://example.com' }), row({ url: 'javascript:x' })])
    ).toBe(false);
  });

  it('全て正しい URL なら有効', () => {
    expect(
      isValidLinkRows([row({ url: 'https://example.com' }), row({ url: 'example.net' })])
    ).toBe(true);
  });
});

describe('toLinkInputs', () => {
  it('未入力の行は送らない', () => {
    expect(toLinkInputs([row({ url: 'https://example.com' }), row()])).toEqual([
      { url: 'https://example.com', label: null, platformId: null }
    ]);
  });

  it('URL とラベルの前後の空白を落とす', () => {
    expect(toLinkInputs([row({ url: '  https://example.com  ', label: '  本店  ' })])).toEqual([
      { url: 'https://example.com', label: '本店', platformId: null }
    ]);
  });

  it('空のラベルは null で送る', () => {
    expect(toLinkInputs([row({ url: 'https://example.com', label: '   ' })])[0].label).toBeNull();
  });

  it('手動指定のプラットフォームは platformId を送る', () => {
    const inputs = toLinkInputs([
      row({ url: 'https://example.com', platformId: 10, platform: sampleStoreA })
    ]);
    expect(inputs[0].platformId).toBe(10);
  });

  it('sortOrder は送らない（配列順をサーバーが振り直す）', () => {
    const inputs = toLinkInputs([row({ url: 'https://example.com' })]);
    expect(inputs[0]).not.toHaveProperty('sortOrder');
  });

  it('並び順は配列順のまま', () => {
    const inputs = toLinkInputs([
      row({ url: 'https://example.com/1' }),
      row({ url: 'https://example.com/2' })
    ]);
    expect(inputs.map((i) => i.url)).toEqual(['https://example.com/1', 'https://example.com/2']);
  });
});

describe('isSameLinks', () => {
  it('同じ内容なら同じ（保存ボタンを有効にしない）', () => {
    const a = [row({ url: 'https://example.com', label: '本店' })];
    const b = [row({ url: 'https://example.com', label: '本店' })];
    expect(isSameLinks(a, b)).toBe(true);
  });

  it('URL が変われば違う', () => {
    expect(
      isSameLinks([row({ url: 'https://example.com' })], [row({ url: 'https://example.net' })])
    ).toBe(false);
  });

  it('ラベルが変われば違う', () => {
    const a = [row({ url: 'https://example.com', label: '' })];
    const b = [row({ url: 'https://example.com', label: '本店' })];
    expect(isSameLinks(a, b)).toBe(false);
  });

  it('手動プラットフォームが変われば違う', () => {
    const a = [row({ url: 'https://example.com', platformId: null })];
    const b = [row({ url: 'https://example.com', platformId: 10 })];
    expect(isSameLinks(a, b)).toBe(false);
  });

  it('並び順が変われば違う', () => {
    const a = [row({ url: 'https://example.com/1' }), row({ url: 'https://example.com/2' })];
    expect(isSameLinks(a, [a[1], a[0]])).toBe(false);
  });

  it('未入力の行を足しただけでは変更にならない（送信内容が変わらないため）', () => {
    const a = [row({ url: 'https://example.com' })];
    expect(isSameLinks([...a, row()], a)).toBe(true);
  });

  it('件数が違えば違う', () => {
    expect(isSameLinks([row({ url: 'https://example.com' })], [])).toBe(false);
  });

  it('表示用の platform だけが違っても同じ（送信内容に含まれないため）', () => {
    const a = [row({ url: 'https://example.com', platform: sampleStoreA })];
    const b = [row({ url: 'https://example.com', platform: null })];
    expect(isSameLinks(a, b)).toBe(true);
  });
});

describe('行の操作', () => {
  it('setLinkRowUrl は指定した行の URL だけ変える', () => {
    const rows = [row({ url: 'https://example.com/1' }), row({ url: 'https://example.com/2' })];
    const next = setLinkRowUrl(rows, 1, 'https://example.org');
    expect(next.map((r) => r.url)).toEqual(['https://example.com/1', 'https://example.org']);
  });

  it('setLinkRowUrl は自動判定の表示を消す（フロントで再判定はできないため）', () => {
    const rows = [row({ url: 'https://example.com', platformId: null, platform: sampleStoreA })];
    expect(setLinkRowUrl(rows, 0, 'https://example.net')[0].platform).toBeNull();
  });

  it('setLinkRowUrl は手動指定の表示は残す（利用者の明示指定を勝手に消さない）', () => {
    const rows = [row({ url: 'https://example.com', platformId: 10, platform: sampleStoreA })];
    const next = setLinkRowUrl(rows, 0, 'https://example.net');
    expect(next[0].platform).toEqual(sampleStoreA);
    expect(next[0].platformId).toBe(10);
  });

  it('setLinkRowLabel は指定した行のラベルだけ変える', () => {
    const rows = [row({ label: 'A' }), row({ label: 'B' })];
    expect(setLinkRowLabel(rows, 0, 'A2').map((r) => r.label)).toEqual(['A2', 'B']);
  });

  it('setLinkRowPlatform は platformId と表示を同時に更新する', () => {
    const next = setLinkRowPlatform([row()], 0, sampleStoreA);
    expect(next[0]).toMatchObject({ platformId: 10, platform: sampleStoreA });
  });

  it('setLinkRowPlatform に null を渡すと自動判定へ戻す', () => {
    const rows = [row({ platformId: 10, platform: sampleStoreA })];
    expect(setLinkRowPlatform(rows, 0, null)[0]).toMatchObject({
      platformId: null,
      platform: null
    });
  });

  it('moveLinkRow は隣と入れ替える', () => {
    const rows = [row({ url: 'a' }), row({ url: 'b' })];
    expect(moveLinkRow(rows, 0, 1).map((r) => r.url)).toEqual(['b', 'a']);
    expect(moveLinkRow(rows, 1, -1).map((r) => r.url)).toEqual(['b', 'a']);
  });

  it('moveLinkRow は端を越えない', () => {
    const rows = [row({ url: 'a' }), row({ url: 'b' })];
    expect(moveLinkRow(rows, 0, -1)).toEqual(rows);
    expect(moveLinkRow(rows, 1, 1)).toEqual(rows);
  });

  it('removeLinkRow は指定した行を消す', () => {
    const rows = [row({ url: 'a' }), row({ url: 'b' })];
    expect(removeLinkRow(rows, 0).map((r) => r.url)).toEqual(['b']);
  });
});
