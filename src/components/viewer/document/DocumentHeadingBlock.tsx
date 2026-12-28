import type { CSSProperties } from 'react';
import type { DocBlock } from '../../../utils/document/documentModel';
import { DocumentInlineText } from './DocumentInlineText';

type HeadingBlock = Extract<DocBlock, { type: 'heading' }>;

interface DocumentHeadingBlockProps {
  block: HeadingBlock;
  showRuby: boolean;
  /** 1ページ（カラム1枚 / 1画面）の block 方向サイズ（px）。フルページ見出しが占有する */
  pageBlockSize?: number;
  /** false のとき data-doc-offset を出さない（オフセット空間に参加しない複製） */
  offsetAttr?: number;
  /** 強制改ページ（block.breakBefore の CSS 値） */
  breakBefore?: 'column';
}

const HEADING_TAGS = { 1: 'h2', 2: 'h3', 3: 'h4' } as const;
const HEADING_CLASSES = {
  1: 'text-[1.6em] font-bold [margin-block:2em_1em]',
  2: 'text-[1.3em] font-bold [margin-block:1.6em_0.8em]',
  3: 'text-[1.15em] font-bold [margin-block:1.2em_0.6em]'
} as const;

/**
 * フルページ見出し（青空の大見出し）: block/inline 両軸で中央寄せ。論理プロパティなので
 * 縦書き（vertical-rl）でもそのまま効く。block-size がカラム1枚ぴったりなのでマージンは 0 必須
 * （マージンぶん溢れると見出しが2カラムに分断される）。break-inside:avoid はその保険。
 */
const FULL_PAGE_HEADING_CLASS =
  'flex items-center justify-center text-center [break-inside:avoid] text-[1.6em] font-bold [margin-block:0]';

/** 見出しブロックを描画する。通常見出しと「1ページまるごと中央表示」の2形態を持つ */
export function DocumentHeadingBlock({
  block,
  showRuby,
  pageBlockSize,
  offsetAttr,
  breakBefore
}: DocumentHeadingBlockProps) {
  const Tag = HEADING_TAGS[block.level];

  if (block.fullPage) {
    return (
      <Tag
        data-doc-offset={offsetAttr}
        className={FULL_PAGE_HEADING_CLASS}
        style={{ breakBefore, blockSize: pageBlockSize }}
      >
        {/* flex の子を1個に畳む: DocumentInlineText はルビ/傍点ごとに span を分けるため、
            直下に置くと span 1個ずつが flex アイテムになり折り返さなくなる */}
        <span className='block'>
          <DocumentInlineText block={block} showRuby={showRuby} />
        </span>
      </Tag>
    );
  }

  const style: CSSProperties = {
    breakBefore,
    // 強制改ページ直後のマージンは仕様上トリムされない（トリムは自然分断のときだけ）ため、
    // ページ頭に来る見出しだけ block-start マージンを潰す。block-end 側は本文との間隔として残す
    marginBlockStart: block.breakBefore ? 0 : undefined,
    marginInlineStart: block.indent ? `${block.indent}em` : undefined
  };
  return (
    <Tag data-doc-offset={offsetAttr} className={HEADING_CLASSES[block.level]} style={style}>
      <DocumentInlineText block={block} showRuby={showRuby} />
    </Tag>
  );
}
