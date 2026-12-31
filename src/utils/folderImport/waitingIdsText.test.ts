import { expect, it } from 'vitest';
import { waitingIdsText } from './waitingIdsText';

it('1 行に 1 件。URL が分からないものは ID だけにする', () => {
  expect(
    waitingIdsText([
      { externalId: '1', url: 'https://example.com/works/1' },
      { externalId: '2', url: null }
    ])
  ).toBe('1\thttps://example.com/works/1\n2\n');
  expect(waitingIdsText([])).toBe('');
});
