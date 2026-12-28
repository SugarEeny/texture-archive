import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ComicInfoStateRow } from './ComicInfoStateRow';

describe('ComicInfoStateRow', () => {
  it('未書き込みなら「まだ cbz に書き込んでいません」を枠無しで出す', () => {
    render(
      <ComicInfoStateRow
        existing='none'
        currentHash={'a'.repeat(64)}
        writtenHash={null}
        writtenAt={null}
      />
    );
    expect(screen.getByText('まだ cbz に書き込んでいません')).not.toHaveClass('border-warning');
  });

  it('ハッシュが一致し既存 ComicInfo もあるなら「適用済み（日付 に書き込み）」を枠無しで出す', () => {
    render(
      <ComicInfoStateRow
        existing='mdc'
        currentHash={'a'.repeat(64)}
        writtenHash={'a'.repeat(64)}
        writtenAt='2024-03-08T00:00:00.000Z'
      />
    );
    const el = screen.getByText('適用済み（2024/03/08 に書き込み）');
    expect(el).toBeInTheDocument();
    expect(el).not.toHaveClass('border-warning');
  });

  it('ハッシュが不一致なら「未適用: 書き込んだ後に内容が変わっています」を警告枠で出す', () => {
    render(
      <ComicInfoStateRow
        existing='mdc'
        currentHash={'b'.repeat(64)}
        writtenHash={'a'.repeat(64)}
        writtenAt='2024-03-08T00:00:00.000Z'
      />
    );
    expect(screen.getByText('未適用: 書き込んだ後に内容が変わっています')).toHaveClass(
      'border-warning'
    );
  });

  it('existing が foreign なら「他のツールが作った ComicInfo.xml」の注記を警告枠で出す', () => {
    render(
      <ComicInfoStateRow
        existing='foreign'
        currentHash={'a'.repeat(64)}
        writtenHash={null}
        writtenAt={null}
      />
    );
    expect(
      screen.getByText(
        'この cbz には他のツールが作った ComicInfo.xml があります。書き込むと置き換わります'
      )
    ).toHaveClass('border-warning');
  });

  it('ハッシュ一致だが existing が none なら「記録はあるが cbz に無い」を警告枠で出す', () => {
    render(
      <ComicInfoStateRow
        existing='none'
        currentHash={'a'.repeat(64)}
        writtenHash={'a'.repeat(64)}
        writtenAt='2024-03-08T00:00:00.000Z'
      />
    );
    expect(
      screen.getByText('書き込みの記録はありますが、cbz に ComicInfo.xml がありません')
    ).toHaveClass('border-warning');
  });

  it('未適用かつ foreign なら両方の警告枠を出す', () => {
    render(
      <ComicInfoStateRow
        existing='foreign'
        currentHash={'b'.repeat(64)}
        writtenHash={'a'.repeat(64)}
        writtenAt='2024-03-08T00:00:00.000Z'
      />
    );
    expect(screen.getByText('未適用: 書き込んだ後に内容が変わっています')).toHaveClass(
      'border-warning'
    );
    expect(
      screen.getByText(
        'この cbz には他のツールが作った ComicInfo.xml があります。書き込むと置き換わります'
      )
    ).toHaveClass('border-warning');
  });
});
