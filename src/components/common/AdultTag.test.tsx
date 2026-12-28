import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AdultTag } from './AdultTag';

describe('AdultTag', () => {
  it('「R18」を意味色（destructive）の文字で出す', () => {
    render(<AdultTag />);
    const tag = screen.getByText('R18');
    expect(tag.className).toContain('text-destructive');
    expect(tag.className).toContain('shrink-0');
  });

  it('className を足せる（帯の上の on-art 用など）', () => {
    render(<AdultTag className='@2xl:bg-on-art-scrim' />);
    expect(screen.getByText('R18').className).toContain('@2xl:bg-on-art-scrim');
  });
});
