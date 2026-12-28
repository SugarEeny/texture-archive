// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  getInternalModel,
  resetPsdLayerModelCacheForTest,
  _modelCacheSizeForTest
} from './psdLayerModelCache';
import { getPsdLayerTree, resetPsdLayerStoreForTest } from './psdLayerStore';
import { resetRenderedImageStoreForTest } from '../renderedImage/renderedImageStore';
import { resetRenderSemaphoreForTest } from '../renderedImage/renderSemaphore';

const FIXTURE_A = path.resolve(__dirname, '../../test/fixtures/psd-zoo/group/empty_group.psd');
const FIXTURE_B = path.resolve(__dirname, '../../test/fixtures/psd-zoo/group/siblings.psd');

let tmpDir: string;

beforeEach(async () => {
  resetPsdLayerModelCacheForTest();
  resetPsdLayerStoreForTest();
  resetRenderedImageStoreForTest();
  resetRenderSemaphoreForTest();
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-psdlayermodelcache-test-'));
});

afterEach(async () => {
  resetPsdLayerModelCacheForTest();
  resetPsdLayerStoreForTest();
  resetRenderedImageStoreForTest();
  resetRenderSemaphoreForTest();
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('getInternalModel（内部モデルの LRU、既定1件）', () => {
  it('2つ目のファイルを読むと1つ目は LRU から追い出される（同時に2件持たない）', async () => {
    const pathA = path.join(tmpDir, 'a.psd');
    const pathB = path.join(tmpDir, 'b.psd');
    await fs.copyFile(FIXTURE_A, pathA);
    await fs.copyFile(FIXTURE_B, pathB);

    const layersA = await getPsdLayerTree(pathA);
    const modelA = await getInternalModel(layersA);
    expect(_modelCacheSizeForTest()).toBe(1);

    const layersB = await getPsdLayerTree(pathB);
    await getInternalModel(layersB);
    // 上限1件のため、2件目を載せたら1件目は追い出される
    expect(_modelCacheSizeForTest()).toBe(1);

    // 1件目を再取得すると（LRU から消えているので）decode し直しになる。
    // 内容が壊れていない（同じ木を再構築できる）ことを確認する
    const modelAAgain = await getInternalModel(layersA);
    expect(modelAAgain.nodes.length).toBe(modelA.nodes.length);
    expect(modelAAgain).not.toBe(modelA); // 参照は別物（再構築された証拠）
  });

  it('同じファイルを2回取得すると同じ参照を返す（キャッシュヒット）', async () => {
    const absPath = path.join(tmpDir, 'a.psd');
    await fs.copyFile(FIXTURE_A, absPath);
    const layers = await getPsdLayerTree(absPath);

    const first = await getInternalModel(layers);
    const second = await getInternalModel(layers);
    expect(second).toBe(first);
    expect(_modelCacheSizeForTest()).toBe(1);
  });
});
