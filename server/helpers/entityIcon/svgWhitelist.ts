/**
 * SVG サニタイズのホワイトリスト。
 * ここに無い要素・属性は出力されないので、既知の攻撃ベクタを列挙するのではなく
 * 「描画に必要なものだけ」を足していく運用にする。
 */

// 空白区切りで持つ（1 行 1 要素だと行数規約を圧迫し、かつ分類が見えにくくなるため）
const ELEMENTS = [
  // 構造
  'svg g defs symbol use a switch title desc style',
  // 図形
  'path rect circle ellipse line polyline polygon',
  // テキスト
  'text tspan textPath',
  // 塗り・参照（feImage は外部参照を伴うため除外）
  'linearGradient radialGradient stop pattern clipPath mask marker image filter',
  // フィルタープリミティブ
  'feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting',
  'feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR',
  'feGaussianBlur feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting',
  'feSpotLight feTile feTurbulence'
];

// `on*` はここに無いので自動的に落ちる。href / xlink:href は値の検証が要るので別扱い
const ATTRIBUTES = [
  // 共通・名前空間
  'id class style xmlns xmlns:xlink xmlns:svg xml:space xml:lang version',
  'viewBox preserveAspectRatio transform overflow',
  // ジオメトリ
  'x y width height d points cx cy r rx ry x1 y1 x2 y2 pathLength',
  // プレゼンテーション
  'fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-linecap',
  'stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset opacity color',
  'display visibility clip-path clip-rule mask filter marker-start marker-mid marker-end',
  'paint-order mix-blend-mode isolation shape-rendering image-rendering vector-effect',
  // テキスト
  'font-family font-size font-weight font-style font-variant font-stretch letter-spacing',
  'word-spacing text-anchor text-decoration dominant-baseline alignment-baseline baseline-shift',
  'writing-mode dx dy rotate textLength lengthAdjust startOffset',
  // グラデーション・パターン・マスク・マーカー
  'gradientUnits gradientTransform spreadMethod fx fy offset stop-color stop-opacity',
  'patternUnits patternContentUnits patternTransform maskUnits maskContentUnits clipPathUnits',
  'markerUnits markerWidth markerHeight refX refY orient',
  // フィルター
  'filterUnits primitiveUnits result in in2 type mode operator values stdDeviation radius scale',
  'k1 k2 k3 k4 flood-color flood-opacity baseFrequency numOctaves seed stitchTiles',
  'xChannelSelector yChannelSelector tableValues slope intercept amplitude exponent edgeMode',
  'order kernelMatrix divisor bias targetX targetY preserveAlpha surfaceScale',
  'specularConstant specularExponent diffuseConstant azimuth elevation',
  'pointsAtX pointsAtY pointsAtZ limitingConeAngle z'
];

const toLookup = (groups: string[]) =>
  new Map(groups.flatMap((g) => g.split(' ')).map((name) => [name.toLowerCase(), name]));

// 小文字キー → 正規表記。大文字化による回避（`OnLoad=` / `<SCRIPT>`）を潰しつつ、
// `viewBox` のような大小区別のある SVG 名を正しい表記へ揃える
export const ELEMENT_BY_LOWER = toLookup(ELEMENTS);
export const ATTRIBUTE_BY_LOWER = toLookup(ATTRIBUTES);
