// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { isContentProcessing } from './isContentProcessing';

let testDataDir: string;

beforeEach(() => {
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-processing-test-'));
});

afterEach(() => {
  fs.rmSync(testDataDir, { recursive: true, force: true });
});

describe('isContentProcessing', () => {
  it('両ディレクトリが存在しない → false', async () => {
    expect(await isContentProcessing(testDataDir, 1)).toBe(false);
  });

  it('.staging/<id>/ が空 → false', async () => {
    fs.mkdirSync(path.join(testDataDir, '.staging', '1'), { recursive: true });
    expect(await isContentProcessing(testDataDir, 1)).toBe(false);
  });

  it('.staging/<id>/ にファイルがある → true', async () => {
    const stagingDir = path.join(testDataDir, '.staging', '1', 'slot_0');
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'video.mp4'), 'data');
    expect(await isContentProcessing(testDataDir, 1)).toBe(true);
  });

  it('.tusd_uploads/*.info の MetaData.contentId が一致 → true', async () => {
    const tusDir = path.join(testDataDir, '.tusd_uploads');
    fs.mkdirSync(tusDir, { recursive: true });
    fs.writeFileSync(
      path.join(tusDir, 'abc123.info'),
      JSON.stringify({ ID: 'abc123', MetaData: { contentId: '7' } })
    );
    expect(await isContentProcessing(testDataDir, 7)).toBe(true);
  });

  it('.tusd_uploads/*.info の MetaData.contentId が不一致 → false', async () => {
    const tusDir = path.join(testDataDir, '.tusd_uploads');
    fs.mkdirSync(tusDir, { recursive: true });
    fs.writeFileSync(
      path.join(tusDir, 'abc123.info'),
      JSON.stringify({ ID: 'abc123', MetaData: { contentId: '99' } })
    );
    expect(await isContentProcessing(testDataDir, 7)).toBe(false);
  });

  it('破損した .info はスキップして false を返す', async () => {
    const tusDir = path.join(testDataDir, '.tusd_uploads');
    fs.mkdirSync(tusDir, { recursive: true });
    fs.writeFileSync(path.join(tusDir, 'corrupt.info'), 'NOT_JSON');
    expect(await isContentProcessing(testDataDir, 42)).toBe(false);
  });
});
