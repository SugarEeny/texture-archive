import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ViewerLayerThumb } from './ViewerLayerThumb';
import { api } from '../../../services/api';

describe('ViewerLayerThumb', () => {
  it('api.getPsdLayerThumbsUrl で組んだ URL を背景に敷く', () => {
    render(
      <ViewerLayerThumb
        contentId={1}
        page={5}
        stamp='stampA'
        thumb={0}
        columns={4}
        size={20}
        alt='表情_笑顔'
      />
    );
    const el = screen.getByRole('img', { name: '表情_笑顔' });
    // jsdom の CSSOM は url() の中身をダブルクォートで正規化するため、値の中身だけを見る
    expect(el.style.backgroundImage).toContain(api.getPsdLayerThumbsUrl(1, 5, 'stampA'));
  });

  it('セル位置を background-position で切り出す（thumb=5, columns=4 → 列1・行1）', () => {
    render(
      <ViewerLayerThumb
        contentId={1}
        page={5}
        stamp='stampA'
        thumb={5}
        columns={4}
        size={20}
        alt='セル5'
      />
    );
    const el = screen.getByRole('img', { name: 'セル5' });
    // col = 5 % 4 = 1, row = floor(5/4) = 1 → -20px -20px
    expect(el.style.backgroundPosition).toBe('-20px -20px');
  });

  it('先頭セル（thumb=0）は background-position が原点', () => {
    render(
      <ViewerLayerThumb
        contentId={1}
        page={5}
        stamp='stampA'
        thumb={0}
        columns={4}
        size={20}
        alt='セル0'
      />
    );
    const el = screen.getByRole('img', { name: 'セル0' });
    // jsdom の CSSOM は -0px を 0px に正規化する（値として等価）
    expect(el.style.backgroundPosition).toBe('0px 0px');
  });

  it('background-size は columns * size を幅にして高さは auto にする（総行数を知らなくても正方形を保つ）', () => {
    render(
      <ViewerLayerThumb
        contentId={1}
        page={5}
        stamp='stampA'
        thumb={0}
        columns={4}
        size={20}
        alt='セル0'
      />
    );
    const el = screen.getByRole('img', { name: 'セル0' });
    // 'auto' は既定値なので jsdom の CSSOM は '80px' へ正規化するが、指定した style 文字列自体は
    // 'columns * size 幅 + auto 高さ' で組んでいる（コンポーネント実装のコメント参照）
    expect(el.style.backgroundSize).toBe('80px');
  });

  it('表示寸法（size）が width/height に反映される', () => {
    render(
      <ViewerLayerThumb
        contentId={1}
        page={5}
        stamp='stampA'
        thumb={0}
        columns={4}
        size={48}
        alt='セル0'
      />
    );
    const el = screen.getByRole('img', { name: 'セル0' });
    expect(el.style.width).toBe('48px');
    expect(el.style.height).toBe('48px');
  });

  it('columns=0 でも 0 除算せず先頭セル扱いにする（防御）', () => {
    render(
      <ViewerLayerThumb
        contentId={1}
        page={5}
        stamp='stampA'
        thumb={3}
        columns={0}
        size={20}
        alt='セル3'
      />
    );
    const el = screen.getByRole('img', { name: 'セル3' });
    // columns を 1 に補正 → col = 3 % 1 = 0, row = floor(3/1) = 3（-0px は jsdom が 0px に正規化）
    expect(el.style.backgroundPosition).toBe('0px -60px');
    expect(el.style.backgroundSize).toBe('20px');
  });
});
