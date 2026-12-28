/**
 * Photoshop の合成モード（レイヤーパネルで選べる「描画モード」）の画素式。
 * ISO 32000-1（PDF 1.7）Annex の blend mode 仕様に、Photoshop 独自拡張
 * （linear burn/dodge・vivid/linear/pin light・hard mix・darker/lighter color・
 * subtract・divide）を加えたもの。ここでは色だけを扱い、不透明度・マスクによる
 * 合成（Co = ... の alpha 合成式）は `psdPixelOps.ts`（手順5）が担う。
 *
 * 分離型（各チャンネルを独立に計算できる）と非分離型（hue/saturation/color/
 * luminosity と darker/lighter color — 3チャンネルまとめて1つの値を決める）を分ける。
 * soft light は「Photoshop の」正確な式（PDF 仕様と同一。世間の実装でよく見る
 * 簡略版 GIMP 式とは異なる — cb<=0.25 の D(x) 分岐が本物との差）
 *
 * **公開 API は3段**（`psdPixelOps.ts` のホットループが画素ごとにオブジェクトを
 * 確保しないための形。式そのものはこのファイルの private 関数に1か所だけ持ち、
 * 3つとも同じ式を呼ぶだけにする）:
 * - `getSeparableChannelFn(id)` … 分離型（20種）だけ、1チャンネル分の数値関数
 *   （`(cb:number,cs:number)=>number`）を直接返す。r/g/b を3回呼んでも画素ごとの
 *   確保はゼロ。非分離型には null を返す
 * - `blendNonSeparableInto(id, cb, cs, out)` … 非分離型（6種）を計算し `out`
 *   （呼び出し側が使い回す `RgbColor`）に書き込む。分離型の id を渡すと throw する
 * - `blendPixel(id, cb, cs)` … 上の2つを薄くラップして `RgbColor` を新規に返す
 *   （画素数が少ない場面・テスト用。ホットループでは使わない）
 */

export interface RgbColor {
  /** 各チャンネル 0..1（straight、事前乗算しない）*/
  r: number;
  g: number;
  b: number;
}

/**
 * 画素式を持つ合成モード。ag-psd の 'pass through' はグループの合成トポロジ
 * （手順6の合成器が扱う）で画素式を持たないため含まない
 */
export type BlendModeId =
  | 'normal'
  | 'darken'
  | 'multiply'
  | 'colorBurn'
  | 'linearBurn'
  | 'darkerColor'
  | 'lighten'
  | 'screen'
  | 'colorDodge'
  | 'linearDodge'
  | 'lighterColor'
  | 'overlay'
  | 'softLight'
  | 'hardLight'
  | 'vividLight'
  | 'linearLight'
  | 'pinLight'
  | 'hardMix'
  | 'difference'
  | 'exclusion'
  | 'subtract'
  | 'divide'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';

/** ag-psd の BlendMode 文字列 → このモジュールの id。'pass through' は含まない（上記参照） */
const BLEND_MODE_BY_PSD_NAME: Readonly<Record<string, BlendModeId>> = {
  normal: 'normal',
  darken: 'darken',
  multiply: 'multiply',
  'color burn': 'colorBurn',
  'linear burn': 'linearBurn',
  'darker color': 'darkerColor',
  lighten: 'lighten',
  screen: 'screen',
  'color dodge': 'colorDodge',
  'linear dodge': 'linearDodge',
  'lighter color': 'lighterColor',
  overlay: 'overlay',
  'soft light': 'softLight',
  'hard light': 'hardLight',
  'vivid light': 'vividLight',
  'linear light': 'linearLight',
  'pin light': 'pinLight',
  'hard mix': 'hardMix',
  difference: 'difference',
  exclusion: 'exclusion',
  subtract: 'subtract',
  divide: 'divide',
  hue: 'hue',
  saturation: 'saturation',
  color: 'color',
  luminosity: 'luminosity'
};

export interface ResolvedBlendMode {
  id: BlendModeId;
  /** false = ag-psd の文字列が未知（'dissolve'・'linear height'・将来の拡張等）で normal にフォールバックした印 */
  known: boolean;
}

/** psd の blendMode 文字列を解決する。未知のモードは normal として扱い、known:false の印を付ける */
export function resolveBlendModeId(psdBlendMode: string | undefined): ResolvedBlendMode {
  const id = psdBlendMode ? BLEND_MODE_BY_PSD_NAME[psdBlendMode] : undefined;
  return id ? { id, known: true } : { id: 'normal', known: false };
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

// ── 分離型（1チャンネル分の式。r/g/b にそのまま適用する） ──────────────
function multiplyC(cb: number, cs: number): number {
  return cb * cs;
}
function screenC(cb: number, cs: number): number {
  return cb + cs - cb * cs;
}
function colorBurnC(cb: number, cs: number): number {
  if (cb >= 1) return 1;
  if (cs <= 0) return 0;
  return 1 - Math.min(1, (1 - cb) / cs);
}
function colorDodgeC(cb: number, cs: number): number {
  if (cb <= 0) return 0;
  if (cs >= 1) return 1;
  return Math.min(1, cb / (1 - cs));
}
function linearBurnC(cb: number, cs: number): number {
  return Math.max(0, cb + cs - 1);
}
function linearDodgeC(cb: number, cs: number): number {
  return Math.min(1, cb + cs);
}
function overlayC(cb: number, cs: number): number {
  return cb <= 0.5 ? 2 * cb * cs : 1 - 2 * (1 - cb) * (1 - cs);
}
/** Photoshop の正確な式（PDF 仕様の D(x) 分岐そのもの） */
function softLightC(cb: number, cs: number): number {
  if (cs <= 0.5) return cb - (1 - 2 * cs) * cb * (1 - cb);
  const d = cb <= 0.25 ? ((16 * cb - 12) * cb + 4) * cb : Math.sqrt(cb);
  return cb + (2 * cs - 1) * (d - cb);
}
function hardLightC(cb: number, cs: number): number {
  return cs <= 0.5 ? 2 * cb * cs : 1 - 2 * (1 - cb) * (1 - cs);
}
function vividLightC(cb: number, cs: number): number {
  return cs <= 0.5 ? colorBurnC(cb, 2 * cs) : colorDodgeC(cb, 2 * cs - 1);
}
function linearLightC(cb: number, cs: number): number {
  return clamp01(cb + 2 * cs - 1);
}
function pinLightC(cb: number, cs: number): number {
  return cs <= 0.5 ? Math.min(cb, 2 * cs) : Math.max(cb, 2 * cs - 1);
}
function hardMixC(cb: number, cs: number): number {
  return vividLightC(cb, cs) < 0.5 ? 0 : 1;
}
function divideC(cb: number, cs: number): number {
  if (cs <= 0) return cb <= 0 ? 0 : 1;
  return clamp01(cb / cs);
}
function differenceC(cb: number, cs: number): number {
  return Math.abs(cb - cs);
}
function exclusionC(cb: number, cs: number): number {
  return cb + cs - 2 * cb * cs;
}
function subtractC(cb: number, cs: number): number {
  return Math.max(0, cb - cs);
}
function normalC(_cb: number, cs: number): number {
  return cs;
}

export type SeparableChannelFn = (cb: number, cs: number) => number;

/**
 * 分離型（20種）だけ、1チャンネル分の式を直接返す（画素ごとの `RgbColor` 確保を
 * 避けるホットパス用）。非分離型（hue/saturation/color/luminosity/darkerColor/
 * lighterColor）は null を返す — 呼び出し側は {@link blendNonSeparableInto} を使う
 */
export function getSeparableChannelFn(id: BlendModeId): SeparableChannelFn | null {
  switch (id) {
    case 'normal':
      return normalC;
    case 'darken':
      return Math.min;
    case 'multiply':
      return multiplyC;
    case 'colorBurn':
      return colorBurnC;
    case 'linearBurn':
      return linearBurnC;
    case 'lighten':
      return Math.max;
    case 'screen':
      return screenC;
    case 'colorDodge':
      return colorDodgeC;
    case 'linearDodge':
      return linearDodgeC;
    case 'overlay':
      return overlayC;
    case 'softLight':
      return softLightC;
    case 'hardLight':
      return hardLightC;
    case 'vividLight':
      return vividLightC;
    case 'linearLight':
      return linearLightC;
    case 'pinLight':
      return pinLightC;
    case 'hardMix':
      return hardMixC;
    case 'difference':
      return differenceC;
    case 'exclusion':
      return exclusionC;
    case 'subtract':
      return subtractC;
    case 'divide':
      return divideC;
    case 'darkerColor':
    case 'lighterColor':
    case 'hue':
    case 'saturation':
    case 'color':
    case 'luminosity':
      return null;
  }
}

// ── 非分離型（3チャンネルまとめて1つの結果を決める。ISO 32000-1 Annex の
//    Lum/ClipColor/SetLum/Sat/SetSat をそのまま実装。すべて primitive 引数 +
//    `out`（呼び出し側が使い回す RgbColor）へ書き込む形にして画素ごとの確保を避ける ──
function lum(r: number, g: number, b: number): number {
  return 0.3 * r + 0.59 * g + 0.11 * b;
}

function sat(r: number, g: number, b: number): number {
  return Math.max(r, g, b) - Math.min(r, g, b);
}

/**
 * ClipColor。`l` は呼び出し側が既に知っている lum(r,g,b) を渡す（{@link setLumInto} は
 * 平行移動しか行わないので `lum(r,g,b) === l` が数学的に保証され、再計算しなくてよい）。
 * n/x は元の r/g/b から一度だけ求め、n<0 補正後の値を x>1 補正に渡す（仕様の逐次代入どおり）。
 * **各分岐は3チャンネル共通の係数 `scale` を1回だけ除算で求め、チャンネルごとの除算は
 * しない**（元は `((c-l)*l)/(l-n)` を r/g/b で3回除算していたが、`l/(l-n)` は3チャンネル
 * とも同じ値なので `(c-l)*scale` の乗算に落とせる。浮動小数の演算順序が変わるため、
 * 結果は元の実装と bit-for-bit 一致しない場合がある — 呼び出し側のテストは
 * `toBeCloseTo` で比較する）
 */
function clipColorInto(r: number, g: number, b: number, l: number, out: RgbColor): void {
  const n = Math.min(r, g, b);
  const x = Math.max(r, g, b);
  let rr = r;
  let gg = g;
  let bb = b;
  if (n < 0) {
    const scale = l / (l - n);
    rr = l + (rr - l) * scale;
    gg = l + (gg - l) * scale;
    bb = l + (bb - l) * scale;
  }
  if (x > 1) {
    const scale = (1 - l) / (x - l);
    rr = l + (rr - l) * scale;
    gg = l + (gg - l) * scale;
    bb = l + (bb - l) * scale;
  }
  out.r = rr;
  out.g = gg;
  out.b = bb;
}

function setLumInto(r: number, g: number, b: number, l: number, out: RgbColor): void {
  const d = l - lum(r, g, b);
  clipColorInto(r + d, g + d, b + d, l, out);
}

/**
 * min→0・max→s・mid→線形補間、を全チャンネルへ同じ式 `(channel-minV)*scale` で
 * 適用する（PDF 仕様は min/mid/max を名指しで代入するが、この式は3チャンネルとも
 * それと同じ値になるため、どのチャンネルが min/mid/max かを配列で求めずに済む）
 */
function setSatInto(r: number, g: number, b: number, s: number, out: RgbColor): void {
  const minV = Math.min(r, g, b);
  const maxV = Math.max(r, g, b);
  if (maxV > minV) {
    const scale = s / (maxV - minV);
    out.r = (r - minV) * scale;
    out.g = (g - minV) * scale;
    out.b = (b - minV) * scale;
  } else {
    out.r = 0;
    out.g = 0;
    out.b = 0;
  }
}

function hueInto(
  cbR: number,
  cbG: number,
  cbB: number,
  csR: number,
  csG: number,
  csB: number,
  out: RgbColor
): void {
  setSatInto(csR, csG, csB, sat(cbR, cbG, cbB), out);
  const r = out.r;
  const g = out.g;
  const b = out.b;
  setLumInto(r, g, b, lum(cbR, cbG, cbB), out);
}
function saturationInto(
  cbR: number,
  cbG: number,
  cbB: number,
  csR: number,
  csG: number,
  csB: number,
  out: RgbColor
): void {
  setSatInto(cbR, cbG, cbB, sat(csR, csG, csB), out);
  const r = out.r;
  const g = out.g;
  const b = out.b;
  setLumInto(r, g, b, lum(cbR, cbG, cbB), out);
}
function colorInto(
  cbR: number,
  cbG: number,
  cbB: number,
  csR: number,
  csG: number,
  csB: number,
  out: RgbColor
): void {
  setLumInto(csR, csG, csB, lum(cbR, cbG, cbB), out);
}
function luminosityInto(
  cbR: number,
  cbG: number,
  cbB: number,
  csR: number,
  csG: number,
  csB: number,
  out: RgbColor
): void {
  setLumInto(cbR, cbG, cbB, lum(csR, csG, csB), out);
}
/** Photoshop 拡張。全チャンネルまとめて明るさを比較し、どちらかの画素をそのまま採る */
function darkerColorInto(
  cbR: number,
  cbG: number,
  cbB: number,
  csR: number,
  csG: number,
  csB: number,
  out: RgbColor
): void {
  const useCb = lum(cbR, cbG, cbB) <= lum(csR, csG, csB);
  out.r = useCb ? cbR : csR;
  out.g = useCb ? cbG : csG;
  out.b = useCb ? cbB : csB;
}
function lighterColorInto(
  cbR: number,
  cbG: number,
  cbB: number,
  csR: number,
  csG: number,
  csB: number,
  out: RgbColor
): void {
  const useCb = lum(cbR, cbG, cbB) >= lum(csR, csG, csB);
  out.r = useCb ? cbR : csR;
  out.g = useCb ? cbG : csG;
  out.b = useCb ? cbB : csB;
}

/**
 * 非分離型（6種）を計算し、結果を `out`（呼び出し側が使い回す `RgbColor`）に書き込む。
 * 分離型の id を渡すと throw する（呼び出し側は {@link getSeparableChannelFn} で
 * 先に分岐すること）
 */
export function blendNonSeparableInto(
  id: BlendModeId,
  cb: RgbColor,
  cs: RgbColor,
  out: RgbColor
): void {
  switch (id) {
    case 'darkerColor':
      darkerColorInto(cb.r, cb.g, cb.b, cs.r, cs.g, cs.b, out);
      return;
    case 'lighterColor':
      lighterColorInto(cb.r, cb.g, cb.b, cs.r, cs.g, cs.b, out);
      return;
    case 'hue':
      hueInto(cb.r, cb.g, cb.b, cs.r, cs.g, cs.b, out);
      return;
    case 'saturation':
      saturationInto(cb.r, cb.g, cb.b, cs.r, cs.g, cs.b, out);
      return;
    case 'color':
      colorInto(cb.r, cb.g, cb.b, cs.r, cs.g, cs.b, out);
      return;
    case 'luminosity':
      luminosityInto(cb.r, cb.g, cb.b, cs.r, cs.g, cs.b, out);
      return;
    default:
      throw new Error(`blendNonSeparableInto: 分離型のモードには使えません: ${id}`);
  }
}

/**
 * 合成モード id と背景色 cb・上のレイヤーの色 cs から、混色済みの色 Cr を新しい
 * `RgbColor` として返す。{@link getSeparableChannelFn} / {@link blendNonSeparableInto}
 * の薄いラッパー（画素数が少ない場面・テスト用。ホットループでは呼び出し側であの2つを直接使う）
 */
export function blendPixel(id: BlendModeId, cb: RgbColor, cs: RgbColor): RgbColor {
  const channelFn = getSeparableChannelFn(id);
  if (channelFn) {
    return { r: channelFn(cb.r, cs.r), g: channelFn(cb.g, cs.g), b: channelFn(cb.b, cs.b) };
  }
  const out: RgbColor = { r: 0, g: 0, b: 0 };
  blendNonSeparableInto(id, cb, cs, out);
  return out;
}
