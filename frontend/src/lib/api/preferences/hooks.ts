import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { NOTIFICATION_QUERY_KEYS } from "@/lib/api/notifications/keys";
import { PREFERENCE_QUERY_KEYS } from "@/lib/api/preferences/keys";
import { sendSignal } from "@/lib/api/send-signal";
import {
  getPinnedPlaces,
  getPinnedStores,
  updatePinnedPlaces,
  updatePinnedStores,
} from "@/lib/api/preferences/queries";
import {
  BulkPinnedPlaceRequest,
  BulkPinnedStoreRequest,
  PinnedPlaceDto,
  PinnedStoreDto,
} from "@/lib/api/types";

function pinnedStoresQueryOptions() {
  return queryOptions({
    queryKey: PREFERENCE_QUERY_KEYS.pinnedStores,
    queryFn: getPinnedStores,
  });
}

export function useGetPinnedStores({ enabled = true } = {}) {
  return useQuery({ ...pinnedStoresQueryOptions(), enabled });
}

export function useUpdatePinnedStores() {
  const queryClient = useQueryClient();
  return useMutation<PinnedStoreDto[], Error, BulkPinnedStoreRequest>({
    mutationFn: (data) => updatePinnedStores(data, sendSignal()),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: PREFERENCE_QUERY_KEYS.pinnedStores,
      });
      // The bell and the watchlist compare the prices of the pinned shops.
      queryClient.invalidateQueries({ queryKey: NOTIFICATION_QUERY_KEYS.bell });
    },
  });
}

function pinnedPlacesQueryOptions() {
  return queryOptions({
    queryKey: PREFERENCE_QUERY_KEYS.pinnedPlaces,
    queryFn: getPinnedPlaces,
  });
}

export function useGetPinnedPlaces({ enabled = true } = {}) {
  return useQuery({ ...pinnedPlacesQueryOptions(), enabled });
}

export function useUpdatePinnedPlaces() {
  const queryClient = useQueryClient();
  return useMutation<PinnedPlaceDto[], Error, BulkPinnedPlaceRequest>({
    mutationFn: (data) => updatePinnedPlaces(data, sendSignal()),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: PREFERENCE_QUERY_KEYS.pinnedPlaces,
      });
    },
  });
}
