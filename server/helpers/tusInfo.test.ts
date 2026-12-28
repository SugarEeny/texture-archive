// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { listActiveTusContentIds, hasActiveTusUpload } from './tusInfo';

let tusDir: string;

beforeEach(() => {
  tusDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-tusinfo-test-'));
});

afterEach(() => {
  fs.rmSync(tusDir, { recursive: true, force: true });
});

/** tusd v2 の .info サイドカーを作る（MetaData は先頭大文字） */
function mkInfo(name: string, contentId: string): void {
  fs.writeFileSync(
    path.join(tusDir, `${name}.info`),
    JSON.stringify({ ID: name, MetaData: { contentId } })
  );
}

describe('listActiveTusContentIds', () => {
  it('受信中の contentId を 1 回の走査でまとめて返す', async () => {
    mkInfo('abc', '7');
    mkInfo('def', '42');
    mkInfo('ghi', '7');

    const ids = await listActiveTusContentIds(tusDir);

    expect(ids).toEqual(new Set([7, 42]));
  });

  it('ディレクトリが存在しなければ空集合', async () => {
    const ids = await listActiveTusContentIds(path.join(tusDir, 'nope'));

    expect(ids).toEqual(new Set());
  });

  it('破損した .info はその 1 件だけスキップする', async () => {
    fs.writeFileSync(path.join(tusDir, 'corrupt.info'), 'NOT_JSON');
    mkInfo('ok', '5');

    const ids = await listActiveTusContentIds(tusDir);

    expect(ids).toEqual(new Set([5]));
  });

  it('.info 以外のファイル（受信中の実体）は無視する', async () => {
    fs.writeFileSync(path.join(tusDir, 'abc'), 'binary-chunk');
    mkInfo('abc', '9');

    const ids = await listActiveTusContentIds(tusDir);

    expect(ids).toEqual(new Set([9]));
  });

  it('contentId が数値表現でない .info は無視する', async () => {
    mkInfo('bad', 'not-a-number');
    mkInfo('ok', '3');

    const ids = await listActiveTusContentIds(tusDir);

    expect(ids).toEqual(new Set([3]));
  });
});

describe('hasActiveTusUpload', () => {
  it('一致する contentId があれば true', async () => {
    mkInfo('abc', '7');

    expect(await hasActiveTusUpload(tusDir, 7)).toBe(true);
  });

  it('一致しなければ false', async () => {
    mkInfo('abc', '99');

    expect(await hasActiveTusUpload(tusDir, 7)).toBe(false);
  });
});
