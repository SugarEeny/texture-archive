// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { archiveImagesToCbz } from './cbzArchiver';
import { listCbzImageNames } from '../cbzReader';

let tmpDir: string;

beforeEach(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-cbzarchiver-test-'));
});

afterEach(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('archiveImagesToCbz', () => {
  it('outputName 省略時は basePath 直下に content.cbz を生成する', async () => {
    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stage-'));
    fs.writeFileSync(path.join(stagingDir, 'p001.jpg'), 'img1');
    const tempFiles = [{ path: path.join(stagingDir, 'p001.jpg'), originalName: 'p001.jpg' }];

    await archiveImagesToCbz(tmpDir, tempFiles);

    const cbzPath = path.join(tmpDir, 'content.cbz');
    expect(fs.existsSync(cbzPath)).toBe(true);
    const entries = await listCbzImageNames(cbzPath);
    expect(entries).toEqual(['p001.jpg']);
  });

  it('outputName 指定時は <basePath>/<outputName> に cbz を生成する', async () => {
    const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stage-'));
    fs.writeFileSync(path.join(stagingDir, 'p001.jpg'), 'img1');
    const tempFiles = [{ path: path.join(stagingDir, 'p001.jpg'), originalName: 'p001.jpg' }];

    await archiveImagesToCbz(tmpDir, tempFiles, 'MyManga.cbz');

    const cbzPath = path.join(tmpDir, 'MyManga.cbz');
    expect(fs.existsSync(cbzPath)).toBe(true);
    // 既定の content.cbz は生成されない
    expect(fs.existsSync(path.join(tmpDir, 'content.cbz'))).toBe(false);
    const entries = await listCbzImageNames(cbzPath);
    expect(entries).toEqual(['p001.jpg']);
  });
});
