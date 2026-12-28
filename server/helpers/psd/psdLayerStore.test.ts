// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  getPsdLayerTree,
  getPsdLayerThumbsPath,
  resetPsdLayerStoreForTest,
  LAYERS_VERSION
} from './psdLayerStore';
import {
  getRenderedImageMaster,
  resetRenderedImageStoreForTest
} from '../renderedImage/renderedImageStore';
import { withRenderSemaphore, resetRenderSemaphoreForTest } from '../renderedImage/renderSemaphore';
import { RenderedImageError } from '../renderedImage/renderedImageError';
import { patchColorMode } from '../../test/fixtures/psdFixtures';

const FIXTURE_PSD = path.resolve(__dirname, '../../test/fixtures/psd-zoo/group/empty_group.psd');

let tmpDir: string;
let absPath: string;

beforeEach(async () => {
  resetPsdLayerStoreForTest();
  resetRenderedImageStoreForTest();
  resetRenderSemaphoreForTest();
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-psdlayerstore-test-'));
  absPath = path.join(tmpDir, 'sample.psd');
  await fs.copyFile(FIXTURE_PSD, absPath);
});

afterEach(async () => {
  // vi.spyOn(fs, 'readFile') を毎回 restore しないと、次のテストで再度 spyOn した時に
  // 「spy が spy を包む」入れ子になり、呼び出し回数が水増しされる（実測で確認済み）
  vi.restoreAllMocks();
  resetPsdLayerStoreForTest();
  resetRenderedImageStoreForTest();
  resetRenderSemaphoreForTest();
  await fs.rm(tmpDir, { recursive: true, force: true });
});

/** absPath への fs.readFile 呼び出し回数だけを数える（他パス向けの読み込みは無視する） */
function countAbsPathReads(spy: ReturnType<typeof vi.spyOn>): number {
  return spy.mock.calls.filter((args: unknown[]) => args[0] === absPath).length;
}

describe('getPsdLayerTree', () => {
  it('初回は抽出して保存し、2回目はソースを読み直さない', async () => {
    const readFileSpy = vi.spyOn(fs, 'readFile');
    const first = await getPsdLayerTree(absPath);
    expect(countAbsPathReads(readFileSpy)).toBeGreaterThan(0);
    expect(first.nodes.length).toBeGreaterThan(0);

    readFileSpy.mockClear();
    const second = await getPsdLayerTree(absPath);
    expect(countAbsPathReads(readFileSpy)).toBe(0);
    expect(second.layersDir).toBe(first.layersDir);
    expect(second.nodes).toEqual(first.nodes);
  });

  it('抽出前に統合画像マスタを確定させる（layers-v<N>/ が消える経路に入らない）', async () => {
    await getPsdLayerTree(absPath);
    // 抽出後に呼んでも即座に返る（＝マスタが既に存在する）ことを、
    // 素の getRenderedImageMaster 経由で確認する
    const master = await getRenderedImageMaster(absPath);
    await expect(fs.access(master.absPath)).resolves.toBeUndefined();
  });

  it('同時の2要求で抽出は1回だけ', async () => {
    // マスタを先に確定させ、計測をレイヤー抽出だけに絞る
    await getRenderedImageMaster(absPath);
    const readFileSpy = vi.spyOn(fs, 'readFile');
    const [a, b] = await Promise.all([getPsdLayerTree(absPath), getPsdLayerTree(absPath)]);
    // 抽出が1回だけなら absPath への読み込みは2回（extractPsdLayers 自身の readPsd 用と、
    // 統合画像 PS を作る decodePsdComposite 用）。抽出が2回走れば4回になる
    expect(countAbsPathReads(readFileSpy)).toBe(2);
    expect(a.layersDir).toBe(b.layersDir);
  });

  it('ファイルが変わる（スタンプが変わる）と作り直す', async () => {
    const first = await getPsdLayerTree(absPath);
    const future = new Date(Date.now() + 60_000);
    await fs.utimes(absPath, future, future);
    const second = await getPsdLayerTree(absPath);
    expect(second.layersDir).not.toBe(first.layersDir);
  });

  it('形式が原因の失敗を記録し、以後は再抽出せず即座に同じ失敗を返す', async () => {
    const buffer = await fs.readFile(absPath);
    await fs.writeFile(absPath, patchColorMode(buffer, 4)); // CMYK（見出しだけ書き換え）

    await expect(getPsdLayerTree(absPath)).rejects.toBeInstanceOf(RenderedImageError);
    await expect(getPsdLayerTree(absPath)).rejects.toMatchObject({ reason: 'unsupported' });

    const readFileSpy = vi.spyOn(fs, 'readFile');
    await expect(getPsdLayerTree(absPath)).rejects.toBeInstanceOf(RenderedImageError);
    // 記録済みの失敗を即座に返すだけで、ソースを再度読まない
    expect(countAbsPathReads(readFileSpy)).toBe(0);
  });

  it('待ち行列にいる間に signal が中断されると抽出を実行しない', async () => {
    // マスタを先に確定させ、セマフォの争いをレイヤー抽出側だけにする
    await getRenderedImageMaster(absPath);

    let releaseBlocker: () => void = () => {};
    const blocker = new Promise<void>((resolve) => {
      releaseBlocker = resolve;
    });
    // 同時1本のセマフォを埋めておく（以降の呼び出しは待ち行列に入る）
    const occupying = withRenderSemaphore(() => blocker);

    const readFileSpy = vi.spyOn(fs, 'readFile');
    const controller = new AbortController();
    const promise = getPsdLayerTree(absPath, { signal: controller.signal });
    controller.abort();

    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(countAbsPathReads(readFileSpy)).toBe(0);

    releaseBlocker();
    await occupying;
  });
});

describe('getPsdLayerThumbsPath', () => {
  it(`layers-v${LAYERS_VERSION}/thumbs.webp の絶対パスを返す`, async () => {
    const thumbsPath = await getPsdLayerThumbsPath(absPath);
    expect(thumbsPath.endsWith(`layers-v${LAYERS_VERSION}${path.sep}thumbs.webp`)).toBe(true);
    await expect(fs.access(thumbsPath)).resolves.toBeUndefined();
  });
});
