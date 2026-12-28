// 青空文庫 txt のバイト列デコード
// UTF-8 BOM → UTF-8 確定 / BOM なしは UTF-8 (fatal) を試行し、失敗時に Shift_JIS へフォールバック

export function decodeAozoraText(data: Uint8Array): string {
  // NFC 統一必須（プロジェクト教訓: NFD 混入は検索・しおり位置の不一致を生む）
  return decodeBytes(data).replace(/\r\n?/g, '\n').normalize('NFC');
}

function decodeBytes(data: Uint8Array): string {
  if (data.length >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) {
    return new TextDecoder('utf-8').decode(data.subarray(3));
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return new TextDecoder('shift_jis').decode(data);
  }
}
