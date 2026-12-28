// epub 展開の組み立て役。spine 順に xhtml を DocBlock 化しグローバル offset を通し、
// 見出しから目次を自動生成、画像 Blob を imageKey で保持する。

import type { ZipEntries } from '../../zipEntry';
import type { DocBlock, DocTocEntry, DocumentModel } from '../documentModel';
import { extractXhtmlBlocks } from './extractXhtmlBlocks';
import { opfPathFromContainer, parseOpf } from './parseOpf';

const CONTAINER_PATH = 'META-INF/container.xml';

/** 章タイトルの既定字下げ（em）。青空と違い epub には字下げ注記が無いため既定値を当てる */
const CHAPTER_TITLE_INDENT_EM = 2;

export async function parseEpub(entries: ZipEntries): Promise<DocumentModel> {
  const containerXml = await entries.getText(CONTAINER_PATH);
  if (!containerXml) throw new Error('container.xml が見つかりません（不正な epub）');
  const opfPath = opfPathFromContainer(containerXml);
  if (!opfPath) throw new Error('OPF パスを解決できません');
  const opfXml = await entries.getText(opfPath);
  if (!opfXml) throw new Error(`OPF が見つかりません: ${opfPath}`);

  const { spinePaths, imagePaths } = parseOpf(opfPath, opfXml);

  // 各エントリの読み出しは相互に独立なので全件を並列発行する（container → opf は依存が
  // あるため上の直列を維持）。zip.js は maxWorkers 超過分を FIFO キューイングするので
  // 並列爆発しない。
  const [texts, imagePairs] = await Promise.all([
    Promise.all(spinePaths.map((p) => entries.getText(p))),
    Promise.all([...imagePaths.keys()].map(async (p) => [p, await entries.getBlob(p)] as const))
  ]);

  const blocks: DocBlock[] = [];
  const toc: DocTocEntry[] = [];
  let offset = 0;
  for (const [i, xhtmlPath] of spinePaths.entries()) {
    const xhtml = texts[i];
    if (!xhtml) continue;
    let isFileHead = true;
    for (const block of extractXhtmlBlocks(xhtml, xhtmlPath, new Map())) {
      block.offset = offset;
      offset += block.text.length + 1;
      // 章の区切り = spine（xhtml ファイル）境界 または level 1 見出しの直前。両方が同位置で
      // 成立しても breakBefore は boolean なので改ページは1回だけ（白紙ページを作らない）。
      // 作品先頭だけは除く（フラグメンテナ先頭の強制改ページは無視されるうえモデル上も意味がない）
      const isChapterHead = isFileHead || (block.type === 'heading' && block.level === 1);
      if (isChapterHead && blocks.length > 0) block.breakBefore = true;
      isFileHead = false;
      if (block.type === 'heading') {
        if (block.level === 1) block.indent = CHAPTER_TITLE_INDENT_EM;
        toc.push({
          level: block.level,
          title: block.text,
          offset: block.offset,
          blockIndex: blocks.length
        });
      }
      blocks.push(block);
    }
  }

  const images = new Map<string, Blob>();
  for (const [path, blob] of imagePairs) {
    if (blob) images.set(path, blob);
  }

  const last = blocks[blocks.length - 1];
  return {
    blocks,
    totalLength: last ? last.offset + last.text.length : 0,
    toc,
    images
  };
}
