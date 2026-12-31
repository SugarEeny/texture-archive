// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import { checkUploadAllowed, diskFreeBytes, formatBytes, formatBytesGB } from './uploadLimits';

const GiB = 1024 * 1024 * 1024;

describe('formatBytes', () => {
  it('大きさに合う単位で出す', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1.7 * 1024 ** 4)).toBe('1.7 TB');
    expect(formatBytes(3000 * 1024 ** 4)).toBe('3000.0 TB');
  });
});

describe('formatBytesGB', () => {
  it('1024 進数で GB 表記・小数1桁にする', () => {
    expect(formatBytesGB(50 * GiB)).toBe('50.0 GB');
    expect(formatBytesGB(1 * GiB)).toBe('1.0 GB');
  });

  it('端数は四捨五入される', () => {
    // 12.34 GiB → 12.3 GB（toFixed の丸め）
    expect(formatBytesGB(12.34 * GiB)).toBe('12.3 GB');
  });
});

describe('checkUploadAllowed', () => {
  it('上限内・空き十分なら ok', () => {
    const result = checkUploadAllowed({
      length: 10 * GiB,
      maxFileBytes: 50 * GiB,
      freeBytes: 100 * GiB,
      diskReserveBytes: 1 * GiB
    });
    expect(result).toEqual({ ok: true });
  });

  it('length が maxFileBytes を超えると 413（メッセージに上限のGB表記）', () => {
    const result = checkUploadAllowed({
      length: 60 * GiB,
      maxFileBytes: 50 * GiB,
      freeBytes: 100 * GiB,
      diskReserveBytes: 1 * GiB
    });
    expect(result).toEqual({
      ok: false,
      status: 413,
      message: 'ファイルが大きすぎます（上限 50.0 GB）'
    });
  });

  it('freeBytes - diskReserveBytes が length に満たなければ 507', () => {
    const result = checkUploadAllowed({
      length: 44 * GiB,
      maxFileBytes: 50 * GiB,
      freeBytes: 12.3 * GiB,
      diskReserveBytes: 1 * GiB // 必要 = length + reserve = 45 GiB
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(507);
      expect(result.message).toBe('ディスクの空きが足りません（空き 12.3 GB / 必要 45.0 GB）');
    }
  });

  it('usable === length ちょうど（境界）は ok（507 にしない）', () => {
    const result = checkUploadAllowed({
      length: 10 * GiB,
      maxFileBytes: 50 * GiB,
      freeBytes: 11 * GiB,
      diskReserveBytes: 1 * GiB
    });
    expect(result).toEqual({ ok: true });
  });

  it('freeBytes が null なら空き容量チェックを飛ばす（413 対象でなければ ok）', () => {
    const result = checkUploadAllowed({
      length: 10 * GiB,
      maxFileBytes: 50 * GiB,
      freeBytes: null,
      diskReserveBytes: 1 * GiB
    });
    expect(result).toEqual({ ok: true });
  });

  it('413 と 507 の両方に該当する場合は 413 を優先する', () => {
    const result = checkUploadAllowed({
      length: 60 * GiB,
      maxFileBytes: 50 * GiB,
      freeBytes: 1 * GiB,
      diskReserveBytes: 1 * GiB
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.status).toBe(413);
  });
});

describe('diskFreeBytes', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('実在するディレクトリでは 0 以上の数値を返す', async () => {
    const result = await diskFreeBytes(os.tmpdir());
    expect(typeof result).toBe('number');
    expect(result).not.toBeNull();
    if (result !== null) expect(result).toBeGreaterThanOrEqual(0);
  });

  it('statfs が失敗した場合は null を返す（例外を投げない）', async () => {
    vi.spyOn(fs.promises, 'statfs').mockRejectedValue(new Error('ENOSYS'));
    const result = await diskFreeBytes('/does/not/matter');
    expect(result).toBeNull();
  });
});
