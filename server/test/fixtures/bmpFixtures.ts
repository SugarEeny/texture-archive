/** 単色の 24bit BMP（下から上の行順・各行 4 バイト境界）を組み立てる。sharp はこの形式を読めない */
export const makeBmp24 = (w: number, h: number): Buffer => {
  const rowSize = Math.ceil((w * 3) / 4) * 4;
  const buf = Buffer.alloc(54 + rowSize * h);
  buf.write('BM', 0, 'ascii');
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(w, 18);
  buf.writeInt32LE(h, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(24, 28);
  buf.writeUInt32LE(rowSize * h, 34);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = 54 + y * rowSize + x * 3;
      buf[o] = 200; // B
      buf[o + 1] = 100; // G
      buf[o + 2] = 50; // R
    }
  }
  return buf;
};
