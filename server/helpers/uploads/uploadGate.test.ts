// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { evaluateUploadCreate } from './uploadGate';
import { writeAppSettings, defaultAppSettings } from '../appSettings';

const GiB = 1024 * 1024 * 1024;
const tmpDirs: string[] = [];

function makeTmpDataDir(): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-upload-gate-'));
  tmpDirs.push(d);
  return d;
}

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('evaluateUploadCreate', () => {
  it('settings.json が無ければ既定値（50 GiB / 予約 1 GiB）で判定する', async () => {
    const dataDir = makeTmpDataDir();
    const result = await evaluateUploadCreate(dataDir, 60 * GiB, {
      getFreeBytes: async () => 1000 * GiB
    });
    expect(result).toEqual({
      ok: false,
      status: 413,
      message: 'ファイルが大きすぎます（上限 50.0 GB）'
    });
  });

  it('settings.json の uploads を読んで判定に使う（admin が変更した上限が効く）', async () => {
    const dataDir = makeTmpDataDir();
    await writeAppSettings(dataDir, {
      ...defaultAppSettings,
      uploads: { ...defaultAppSettings.uploads, maxFileBytes: 5 * GiB, diskReserveBytes: 1 * GiB }
    });

    const okResult = await evaluateUploadCreate(dataDir, 4 * GiB, {
      getFreeBytes: async () => 1000 * GiB
    });
    expect(okResult).toEqual({ ok: true });

    const ngResult = await evaluateUploadCreate(dataDir, 6 * GiB, {
      getFreeBytes: async () => 1000 * GiB
    });
    expect(ngResult).toEqual({
      ok: false,
      status: 413,
      message: 'ファイルが大きすぎます（上限 5.0 GB）'
    });
  });

  it('getFreeBytes を注入しなければ実際の diskFreeBytes（本物の statfs）が使われる', async () => {
    const dataDir = makeTmpDataDir();
    // 実ディスクの空きは通常このテストの上限を大きく下回らないため ok になるはず。
    // 注入しないことそのもの（＝本物の statfs 経路が例外を投げずに完走すること）を確かめる
    const result = await evaluateUploadCreate(dataDir, 1024);
    expect(result.ok).toBe(true);
  });

  it('ディスクの空きが足りなければ 507（settings のディスク予約も反映される）', async () => {
    const dataDir = makeTmpDataDir();
    await writeAppSettings(dataDir, {
      ...defaultAppSettings,
      uploads: { ...defaultAppSettings.uploads, maxFileBytes: 50 * GiB, diskReserveBytes: 2 * GiB }
    });

    const result = await evaluateUploadCreate(dataDir, 5 * GiB, {
      getFreeBytes: async () => 6 * GiB // 使える = 6 - 2 = 4 GiB < 5 GiB
    });
    expect(result).toEqual({
      ok: false,
      status: 507,
      message: 'ディスクの空きが足りません（空き 6.0 GB / 必要 7.0 GB）'
    });
  });
});
