import { describe, it, expect } from 'vitest';
import { parseContentDispositionFilename } from './contentDisposition';

describe('parseContentDispositionFilename', () => {
  it('ダブルクォート付きの filename を取り出す', () => {
    expect(
      parseContentDispositionFilename('attachment; filename="ta-backup-20260812-090503.db"')
    ).toBe('ta-backup-20260812-090503.db');
  });

  it('クォート無しの filename も取り出す', () => {
    expect(parseContentDispositionFilename('attachment; filename=export.json')).toBe('export.json');
  });

  it('filename* (RFC 5987) を優先してデコードする', () => {
    expect(
      parseContentDispositionFilename(
        'attachment; filename="fallback.txt"; filename*=UTF-8\'\'%E8%A8%AD%E5%AE%9A.json'
      )
    ).toBe('設定.json');
  });

  it('ヘッダーが無い / filename を含まないなら null', () => {
    expect(parseContentDispositionFilename(null)).toBeNull();
    expect(parseContentDispositionFilename('attachment')).toBeNull();
  });

  it('パス区切りを含む値はベース名だけにする', () => {
    // サーバーが意図せずパスを載せても、保存先を遡られないようにする
    expect(parseContentDispositionFilename('attachment; filename="../../etc/passwd"')).toBe(
      'passwd'
    );
  });
});
