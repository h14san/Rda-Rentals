import type { ListingWithImages } from '@/features/listings/types';
import {
  bookingBucket,
  groupByBuilding,
  hostTasks,
  pausesAt,
  stayEnds,
  unfinishedSections,
} from '@/features/host/tasks';

const NOW = Date.parse('2027-03-01T08:00:00Z');

const listing = (over: Partial<ListingWithImages>) =>
  ({
    id: 'l1',
    title: 'Place',
    status: 'published',
    created_at: '2027-02-28T00:00:00Z',
    availability_confirmed_at: '2027-02-28T00:00:00Z',
    listing_images: [1, 2, 3],
    bedrooms: 2,
    bathrooms: 1,
    deposit_rwf: 0,
    amenities: ['parking'],
    description: 'A quiet compound close to the market and the bus.',
    district: 'Gasabo',
    sector: 'Remera',
    ...over,
  }) as unknown as ListingWithImages;

type Booking = Parameters<typeof hostTasks>[0]['bookings'][number];
const booking = (over: Partial<Booking>) =>
  ({
    id: 'b1',
    listing_id: 'l1',
    landlord_id: 'me',
    renter_id: 'them',
    status: 'requested',
    move_in_date: '2027-04-01',
    duration_months: 6,
    expires_at: '2027-03-01T18:00:00Z',
    renter: null,
    ...over,
  }) as Booking;

const run = (over: Partial<Parameters<typeof hostTasks>[0]>) =>
  hostTasks({
    userId: 'me',
    listings: [],
    bookings: [],
    cases: new Map(),
    needsIdentity: false,
    now: NOW,
    today: '2027-03-01',
    ...over,
  });

describe('what needs the host today', () => {
  it('is empty when nothing is waiting', () => {
    expect(run({ listings: [listing({})] })).toEqual([]);
  });

  it('puts the request expiring soonest first', () => {
    const tasks = run({
      bookings: [
        booking({ id: 'later', expires_at: '2027-03-03T08:00:00Z' }),
        booking({ id: 'soon', expires_at: '2027-03-01T10:00:00Z' }),
      ],
    });
    expect(tasks.map((t) => t.id)).toEqual(['soon', 'later']);
  });

  it('ignores expired requests and bookings where they are the renter', () => {
    expect(
      run({
        bookings: [
          booking({ expires_at: '2027-03-01T07:00:00Z' }),
          booking({ landlord_id: 'them', renter_id: 'me' }),
        ],
      }),
    ).toEqual([]);
  });

  it('asks for a move-in only on or after the day', () => {
    const at = (move_in_date: string) =>
      run({ bookings: [booking({ status: 'confirmed', move_in_date })] }).length;
    expect([at('2027-03-02'), at('2027-03-01'), at('2027-02-01')]).toEqual([0, 1, 1]);
  });

  it('asks for the ID only once there is a listing it holds back', () => {
    expect(run({ needsIdentity: true })).toEqual([]);
    expect(run({ needsIdentity: true, listings: [listing({})] })[0].kind).toBe('identity');
  });

  it('counts down to the pause, and never from before the rule existed', () => {
    const old = listing({ availability_confirmed_at: '2026-01-01T00:00:00Z' });
    expect(new Date(pausesAt(old)).toISOString().slice(0, 10)).toBe('2026-12-23');
    const due = run({ listings: [listing({ availability_confirmed_at: '2027-02-08T08:00:00Z' })] });
    expect(due).toMatchObject([{ kind: 'confirm', daysLeft: 9 }]);
  });

  it('shows the reviewer’s note only while changes are asked for', () => {
    const l = listing({ status: 'pending_review' });
    const at = (status: 'changes_requested' | 'submitted') =>
      run({ listings: [l], cases: new Map([['l1', { status, decision_note: 'Too dark' }]]) });
    expect(at('changes_requested')).toMatchObject([{ kind: 'changes', note: 'Too dark' }]);
    expect(at('submitted')).toEqual([]);
  });
});

describe('host bookings', () => {
  it('ends a stay on a real day', () => {
    expect(stayEnds({ move_in_date: '2027-01-31', duration_months: 1 })).toBe('2027-02-28');
    expect(stayEnds({ move_in_date: '2027-08-01', duration_months: 6 })).toBe('2028-02-01');
  });

  it('sorts every status into one place', () => {
    const at = (status: Booking['status'], today = '2027-05-01') =>
      bookingBucket(booking({ status }), today);
    expect(at('requested')).toBe('requests');
    expect([at('accepted'), at('confirmed')]).toEqual(['upcoming', 'upcoming']);
    expect([at('completed'), at('completed', '2027-10-01')]).toEqual(['current', 'past']);
    expect([at('declined'), at('expired'), at('cancelled')]).toEqual(['past', 'past', 'past']);
  });
});

describe('listing workspace', () => {
  it('has nothing left to do on a full listing', () => {
    expect(unfinishedSections(listing({}))).toEqual([]);
  });

  it('counts a stated deposit of zero as stated', () => {
    expect(unfinishedSections(listing({ deposit_rwf: null }))).toEqual(['terms']);
  });
});

describe('buildings', () => {
  it('groups by name and keeps unfiled listings last, losing none', () => {
    const groups = groupByBuilding(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
      [
        { id: '2', name: 'Zed' },
        { id: '1', name: 'Alpha' },
        { id: '3', name: 'Empty' },
      ],
      [
        { listing_id: 'a', building_id: '2' },
        { listing_id: 'b', building_id: '1' },
        { listing_id: 'c', building_id: 'gone' },
      ],
    );
    expect(groups.map((g) => [g.name, g.items.map((i) => i.id).join('')])).toEqual([
      ['Alpha', 'b'],
      ['Zed', 'a'],
      [null, 'cd'],
    ]);
  });
});
