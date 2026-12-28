import type { DocDecoration, DocRuby } from './documentModel';

/** レンダラが text をルビ/装飾単位に分割して描画するためのセグメント */
export interface InlineSegment {
  start: number;
  end: number;
  ruby: string | null;
  emphasisDots: boolean;
  bold: boolean;
}

/**
 * text をルビ・装飾の境界で分割する。
 * ルビ基底は <ruby> 1要素として描画する必要があるため装飾境界では分割せず、
 * 範囲が一部でも重なる装飾はルビセグメント全体へ適用する。
 */
export function segmentInline(
  text: string,
  rubies: DocRuby[],
  decorations: DocDecoration[]
): InlineSegment[] {
  if (text.length === 0) return [];

  const cuts = new Set<number>([0, text.length]);
  for (const r of rubies) {
    cuts.add(r.start);
    cuts.add(r.end);
  }
  for (const d of decorations) {
    cuts.add(d.start);
    cuts.add(d.end);
  }
  const points = [...cuts].filter(p => p >= 0 && p <= text.length).sort((a, b) => a - b);

  const atoms: InlineSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const [start, end] = [points[i], points[i + 1]];
    const ruby = rubies.find(r => r.start <= start && end <= r.end);
    atoms.push({
      start: ruby ? ruby.start : start,
      end: ruby ? ruby.end : end,
      ruby: ruby?.ruby ?? null,
      emphasisDots: overlaps(decorations, 'emphasisDots', start, end),
      bold: overlaps(decorations, 'bold', start, end)
    });
  }

  // ルビ内部の装飾境界で生まれた同一ルビ atom をマージ（装飾は OR で波及）
  const merged: InlineSegment[] = [];
  for (const atom of atoms) {
    const prev = merged[merged.length - 1];
    if (prev && prev.ruby !== null && prev.start === atom.start && prev.end === atom.end) {
      prev.emphasisDots ||= atom.emphasisDots;
      prev.bold ||= atom.bold;
    } else {
      merged.push(atom);
    }
  }
  return merged;
}

function overlaps(
  decorations: DocDecoration[],
  kind: DocDecoration['kind'],
  start: number,
  end: number
): boolean {
  return decorations.some(d => d.kind === kind && d.start < end && d.end > start);
}
