import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useMyBookings } from '@/features/bookings/queries';
import { hostTasks, localToday, type HostTask } from '@/features/host/tasks';
import { useMyListings } from '@/features/listings/queries';
import { useMyIdentity, useMyListingCases } from '@/features/verification/queries';
import { supabase } from '@/lib/supabase';

const hostKeys = {
  buildings: (userId: string) => ['host', 'buildings', userId] as const,
  saves: (userId: string) => ['host', 'saves', userId] as const,
};

/**
 * The landlord's buildings and which listing is in which. Two private tables;
 * see the migration for why this is not a column on the public listing.
 */
export function useBuildings(userId: string) {
  return useQuery({
    queryKey: hostKeys.buildings(userId),
    enabled: !!userId,
    queryFn: async () => {
      const [buildings, links] = await Promise.all([
        supabase.from('buildings').select('id, name').order('name'),
        supabase.from('listing_buildings').select('listing_id, building_id'),
      ]);
      if (buildings.error) throw buildings.error;
      if (links.error) throw links.error;
      return { buildings: buildings.data, links: links.data };
    },
  });
}

/** Files a listing under a building: an existing one, a new name, or none. */
export function useSetBuilding(userId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      listingId: string;
      to: { id: string } | { name: string } | null;
    }) => {
      if (input.to === null) {
        const { error } = await supabase
          .from('listing_buildings')
          .delete()
          .eq('listing_id', input.listingId);
        if (error) throw error;
        return;
      }
      let buildingId: string;
      if ('id' in input.to) {
        buildingId = input.to.id;
      } else {
        const { data, error } = await supabase
          .from('buildings')
          // Upsert: a retry after the second write failed finds the same one.
          .upsert({ owner_id: userId, name: input.to.name.trim() }, { onConflict: 'owner_id,name' })
          .select('id')
          .single();
        if (error) throw error;
        buildingId = data.id;
      }
      const { error } = await supabase
        .from('listing_buildings')
        .upsert(
          { listing_id: input.listingId, building_id: buildingId },
          { onConflict: 'listing_id' },
        );
      if (error) throw error;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: hostKeys.buildings(userId) }),
  });
}

/** Saves per listing: a count, never who. */
export function useListingSaves(userId: string) {
  return useQuery({
    queryKey: hostKeys.saves(userId),
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_listing_saves');
      if (error) throw error;
      return new Map(data.map((r) => [r.listing_id, r.saves]));
    },
  });
}

/** What is waiting for the host. Pass null to skip it (a renter who never hosts). */
export function useHostTasks(userId: string | null) {
  const id = userId ?? '';
  const listings = useMyListings(id);
  const bookings = useMyBookings(userId);
  const cases = useMyListingCases(id);
  const identity = useMyIdentity(id);
  // A clock read during render is not allowed to move; pulling to refresh
  // moves it instead.
  const [now, setNow] = useState(() => Date.now());

  const queries = [listings, bookings, cases, identity];
  const tasks: HostTask[] | null =
    listings.data && bookings.data && cases.data && identity.data && userId
      ? hostTasks({
          userId,
          listings: listings.data,
          bookings: bookings.data,
          cases: cases.data,
          needsIdentity:
            !identity.data.badge && identity.data.latestCase?.status !== 'submitted',
          now,
          today: localToday(new Date(now)),
        })
      : null;

  return {
    tasks,
    bookings: bookings.data ?? [],
    error: queries.find((q) => q.isError)?.error ?? null,
    refreshing: queries.some((q) => q.isRefetching),
    refresh: () => {
      setNow(Date.now());
      for (const q of queries) void q.refetch();
    },
  };
}
