export interface PageSize {
  width: number;
  height: number;
}
export interface DisplayBox {
  width: number;
  height: number;
}

export function computeAddModalLayout(
  pages: readonly PageSize[],
  containerW: number,
  containerH: number,
  gap: number
): DisplayBox[] {
  if (pages.length === 0 || containerW <= 0 || containerH <= 0) return [];
  if (pages.length === 1) {
    const { width: w, height: h } = pages[0];
    const scale = Math.min(containerW / w, containerH / h);
    return [{ width: w * scale, height: h * scale }];
  }
  const ratios = pages.map((p) => p.width / p.height);
  const totalGap = gap * (pages.length - 1);
  const widthAtFullH = ratios.reduce((s, r) => s + r * containerH, 0);
  const displayH =
    widthAtFullH + totalGap <= containerW
      ? containerH
      : (containerW - totalGap) / ratios.reduce((s, r) => s + r, 0);
  return ratios.map((r) => ({ width: r * displayH, height: displayH }));
}
