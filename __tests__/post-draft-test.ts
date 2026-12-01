import {
  EMPTY_DRAFT,
  POST_STEPS,
  firstProblem,
  parseDraft,
  priceOf,
  problemWith,
  unsentImages,
  type PostDraft,
} from '@/features/listings/post-draft';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({}));

const full: PostDraft = {
  ...EMPTY_DRAFT,
  type: 'house',
  images: [{ uri: 'file://a.jpg', width: 10, height: 10 }],
  price: '250,000',
  title: 'A house',
};

describe('a listing being written', () => {
  it('survives being saved and read back', () => {
    expect(parseDraft(JSON.stringify({ ...full, step: 'words' }))).toEqual({
      ...full,
      step: 'words',
    });
  });

  it('keeps the rest when one field no longer fits', () => {
    const d = parseDraft(JSON.stringify({ ...full, type: 'castle', step: 'old-step' }));
    expect(d).toMatchObject({ type: null, step: 'type', title: 'A house', price: '250,000' });
  });

  it('treats nothing, or rubbish, as no draft', () => {
    expect([parseDraft(null), parseDraft('{not json'), parseDraft('[]')]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('reads the price however it was typed', () => {
    expect([priceOf({ price: '250,000' }), priceOf({ price: '' })]).toEqual([250000, 0]);
  });

  it('can be sent with only the five required answers', () => {
    expect(firstProblem(full)).toBeNull();
  });

  it('sends the landlord to the first thing missing', () => {
    expect(firstProblem(EMPTY_DRAFT)).toBe('type');
    expect(firstProblem({ ...full, images: [] })).toBe('photos');
    expect(firstProblem({ ...full, price: '0' })).toBe('price');
    expect(firstProblem({ ...full, title: ' a ' })).toBe('words');
    expect(firstProblem({ ...full, size_sqm: 2 })).toBe('rooms');
  });

  it('retries only the photos that did not arrive', () => {
    const images = ['a', 'b', 'c'].map((uri) => ({ uri, width: 1, height: 1 }));
    expect(unsentImages({ images, sent: ['a', 'b'] }).map((i) => i.uri)).toEqual(['c']);
    expect(unsentImages({ images, sent: [] })).toHaveLength(3);
  });

  it('never refuses an optional step', () => {
    const required = ['type', 'photos', 'price', 'words'];
    for (const s of POST_STEPS.filter((x) => !required.includes(x))) {
      expect(problemWith(EMPTY_DRAFT, s)).toBeNull();
    }
  });
});
