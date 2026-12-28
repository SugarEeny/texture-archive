// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { getDiskUsage } from './diskUsage';

describe('getDiskUsage', () => {
  it('実在するパスのディスク容量を返す', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-disk-test-'));
    try {
      const result = await getDiskUsage(dir);

      expect(result).not.toBeNull();
      expect(result!.total).toBeGreaterThan(0);
      expect(result!.free).toBeLessThanOrEqual(result!.total);
      expect(result!.used).toBeLessThanOrEqual(result!.total);
      // free は一般ユーザーが使える量(bavail)なので、予約ブロック分だけ used と重ならない
      expect(result!.used + result!.free).toBeLessThanOrEqual(result!.total);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('取得できないパスは throw せず null を返す', async () => {
    const result = await getDiskUsage(path.join(os.tmpdir(), 'ta-does-not-exist-xyz'));

    expect(result).toBeNull();
  });
});
