// ag-psd は `useImageData: true` で読んでも、内部の `createImageData`（既定実装は
// `createCanvas(1,1)` を呼んでからキャンバス経由で ImageData を作る）を経由するため、
// `initializeCanvas` を呼ばないと「Canvas not initialized」で例外になる。
// このプロジェクトはサーバー（Node）側でキャンバス実装を持たないため、
// createImageData だけを「幅×高さ×4 の Uint8ClampedArray を持つプレーンオブジェクト」を
// 返すスタブへ差し替え、createCanvas 側は使わない前提で「呼ばれたら throw する」スタブにする。
//
// この初期化はモジュール読み込み時に 1 回だけ行う（Node のモジュールキャッシュにより、
// 他のファイルがこのモジュールを何度 import しても再実行されない）。
// 第2段で追加予定の `psdLayers.ts`（レイヤー読み込み）もこの初期化を共有する想定。
import { initializeCanvas, readPsd, decodeLayerPixels } from 'ag-psd';

let createCanvasCallCount = 0;

function createCanvasStub(_width: number, _height: number): never {
  createCanvasCallCount += 1;
  throw new Error(
    'ag-psd: createCanvas は使わない構成です（統合画像は useImageData 経由で取得すること）'
  );
}

function createImageDataStub(width: number, height: number) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

initializeCanvas(createCanvasStub, createImageDataStub);

/** テスト専用: createCanvas スタブが呼ばれた回数（意図せず canvas 経路に入っていないかの確認用） */
export function _createCanvasCallCountForTest(): number {
  return createCanvasCallCount;
}

/** テスト専用: 呼び出し回数カウンタをリセットする */
export function _resetCreateCanvasCallCountForTest(): void {
  createCanvasCallCount = 0;
}

// decodeLayerPixels は layer.rawData（未 decode の圧縮チャンネル）を消費して
// layer.imageData/layer.mask.imageData に書き込み、rawData を delete する（ag-psd の
// 実装、psdLayerExtract.ts の JSDoc・手順6a の完了報告で実測確認済み）。1レイヤーずつ
// 呼んで使い終わったら imageData への参照を切ることで、複数レイヤーの画素を同時に
// メモリ上に持たないようにする（手順7bのメモリ方針）
export { readPsd, decodeLayerPixels };
