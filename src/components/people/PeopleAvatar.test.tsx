import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PeopleAvatar } from './PeopleAvatar';

describe('PeopleAvatar', () => {
  it('iconPath がある場合、対応する media URL の img を表示する（creator）', () => {
    render(<PeopleAvatar kind='creator' id={12} name='ゆうき' iconPath='creators/12/icon.webp' />);
    const img = screen.getByRole('img', { name: 'ゆうき' });
    expect(img).toHaveAttribute('src', '/api/media/creators/12/icon?v=icon.webp');
  });

  it('iconPath がある場合、publisher は publishers の media URL になる', () => {
    render(
      <PeopleAvatar
        kind='publisher'
        id={5}
        name='サンプル出版A'
        iconPath='publishers/5/icon.webp'
      />
    );
    const img = screen.getByRole('img', { name: 'サンプル出版A' });
    expect(img).toHaveAttribute('src', '/api/media/publishers/5/icon?v=icon.webp');
  });

  it('iconPath が null の場合、名前の頭文字を表示する', () => {
    render(<PeopleAvatar kind='creator' id={1} name='ゆうき' iconPath={null} />);
    expect(screen.getByText('ゆ')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('imageUrl を指定した場合、その URL の img を表示する', () => {
    render(
      <PeopleAvatar
        kind='series'
        id={7}
        name='サンプルシリーズ'
        imageUrl='/api/media/3/thumbnail'
      />
    );
    const img = screen.getByRole('img', { name: 'サンプルシリーズ' });
    expect(img).toHaveAttribute('src', '/api/media/3/thumbnail');
  });

  it('imageUrl と iconPath が両方ある場合、imageUrl を優先する', () => {
    render(
      <PeopleAvatar
        kind='creator'
        id={12}
        name='ゆうき'
        iconPath='creators/12/icon.webp'
        imageUrl='/api/media/3/thumbnail'
      />
    );
    const img = screen.getByRole('img', { name: 'ゆうき' });
    expect(img).toHaveAttribute('src', '/api/media/3/thumbnail');
  });

  it('imageUrl が null で iconPath がある場合、従来どおり導出 URL を使う', () => {
    render(
      <PeopleAvatar
        kind='creator'
        id={12}
        name='ゆうき'
        iconPath='creators/12/icon.webp'
        imageUrl={null}
      />
    );
    const img = screen.getByRole('img', { name: 'ゆうき' });
    expect(img).toHaveAttribute('src', '/api/media/creators/12/icon?v=icon.webp');
  });

  it('imageUrl も iconPath も無い場合、名前の頭文字を表示する', () => {
    render(
      <PeopleAvatar kind='series' id={7} name='サンプルシリーズ' iconPath={null} imageUrl={null} />
    );
    expect(screen.getByText('サ')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('iconPath（ファイル名）が変わると img の src も変わる（差し替えでキャッシュを掴まない）', () => {
    const { rerender } = render(
      <PeopleAvatar
        kind='creator'
        id={12}
        name='ゆうき'
        iconPath='creators/12/icon-aaaaaaaaaaaa.png'
      />
    );
    const before = screen.getByRole('img', { name: 'ゆうき' }).getAttribute('src');
    rerender(
      <PeopleAvatar
        kind='creator'
        id={12}
        name='ゆうき'
        iconPath='creators/12/icon-bbbbbbbbbbbb.png'
      />
    );
    const after = screen.getByRole('img', { name: 'ゆうき' }).getAttribute('src');
    expect(before).toBe('/api/media/creators/12/icon?v=icon-aaaaaaaaaaaa.png');
    expect(after).toBe('/api/media/creators/12/icon?v=icon-bbbbbbbbbbbb.png');
  });

  it('series はアイコンの概念を持たないので、iconPath があっても画像を出さず頭文字にする', () => {
    render(
      <PeopleAvatar kind='series' id={7} name='サンプルシリーズ' iconPath='series/7/icon.png' />
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('サ')).toBeInTheDocument();
  });
});
