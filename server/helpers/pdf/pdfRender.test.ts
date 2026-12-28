// @vitest-environment node
import { describe, it, expect } from 'vitest';
import path from 'path';
import { renderPdfPage } from './pdfRender';

const FIXTURE_PDF = path.resolve(__dirname, '../../test/fixtures/sample.pdf');

const PNG_MAGIC = '89504e47'; // PNG ファイルのマジックバイト

describe('renderPdfPage', () => {
  it('指定ページを PNG Buffer として返す', async () => {
    const buf = await renderPdfPage(FIXTURE_PDF, 1, 256);
    expect(buf.slice(0, 4).toString('hex')).toBe(PNG_MAGIC);
    expect(buf.byteLength).toBeGreaterThan(100);
  });

  it('2ページ目もレンダリングできる', async () => {
    const buf = await renderPdfPage(FIXTURE_PDF, 2, 256);
    expect(buf.slice(0, 4).toString('hex')).toBe(PNG_MAGIC);
    expect(buf.byteLength).toBeGreaterThan(100);
  });

  it('longEdge 128 で縮小レンダリングする（256 より小さい）', async () => {
    const large = await renderPdfPage(FIXTURE_PDF, 1, 256);
    const small = await renderPdfPage(FIXTURE_PDF, 1, 128);
    expect(small.byteLength).toBeLessThan(large.byteLength);
  });

  it('ページ範囲外は Error を throw する', async () => {
    await expect(renderPdfPage(FIXTURE_PDF, 0, 256)).rejects.toThrow();
    await expect(renderPdfPage(FIXTURE_PDF, 99, 256)).rejects.toThrow();
  });
});
