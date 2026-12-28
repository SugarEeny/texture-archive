import { describe, expect, it } from 'vitest';
import { pickCreatorHeaderImages } from './creatorHeaderImages';

const master = {
  id: 7,
  iconPath: 'creator-icons/7/icon-aaaaaaaaaaaa.png',
  coverPath: 'creator-covers/7/cover-bbbbbbbbbbbb.webp'
};
const received = {
  iconUrl: '/api/inbox/creator-profiles/3/icon?v=icon-cccccccccccc.png',
  coverUrl: '/api/inbox/creator-profiles/3/cover?v=cover-dddddddddddd.webp'
};

describe('pickCreatorHeaderImages', () => {
  it('マスタに画像があればマスタを出す（URL は版付きの配信口）', () => {
    expect(pickCreatorHeaderImages({ master, received })).toEqual({
      icon: { url: '/api/media/creators/7/icon?v=icon-aaaaaaaaaaaa.png', source: 'master' },
      cover: {
        url: expect.stringContaining('/api/media/creators/7/cover'),
        source: 'master'
      }
    });
  });

  it('マスタに無ければ届いた画像を出す', () => {
    const empty = { id: 7, iconPath: null, coverPath: null };
    expect(pickCreatorHeaderImages({ master: empty, received })).toEqual({
      icon: { url: received.iconUrl, source: 'received' },
      cover: { url: received.coverUrl, source: 'received' }
    });
  });

  it('アイコンとカバーは別々に決める（出所が混ざってよい）', () => {
    const onlyCover = { id: 7, iconPath: null, coverPath: master.coverPath };
    const result = pickCreatorHeaderImages({ master: onlyCover, received });
    expect(result.icon).toEqual({ url: received.iconUrl, source: 'received' });
    expect(result.cover?.source).toBe('master');
  });

  it('対応が無い（マスタが null）なら届いた画像だけで決める', () => {
    expect(pickCreatorHeaderImages({ master: null, received }).icon?.source).toBe('received');
  });

  it('どちらにも無ければ null', () => {
    expect(
      pickCreatorHeaderImages({ master: null, received: { iconUrl: null, coverUrl: null } })
    ).toEqual({ icon: null, cover: null });
    expect(pickCreatorHeaderImages({ master: null, received: null })).toEqual({
      icon: null,
      cover: null
    });
  });
});
