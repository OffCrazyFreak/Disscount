"use client";

import { usePathname, useRouter } from "@/i18n/navigation";
import { useCallback } from "react";
import { useSearchParams } from "next/navigation";

import { writeAddressParams } from "@/utils/browser/address-params";

export interface IUseSearchNavigationResult {
  routeQuery: string;
  /** True when submitting this query would leave the page exactly as it is */
  isUnchanged: (query: string) => boolean;

  search: (query: string) => void;
  syncQuery: (query: string) => void;
  openResult: (value: string) => void;
}

export interface IUseSearchNavigationOptions {
  /** Rewrites `q` through the History API: no server render, and the hash (the map's view) survives. */
  shallow?: boolean;
  /** Hears of a submitted search as its page starts opening, with the address it opens at */
  onSearch?: (address: URLSearchParams) => void;
}

function normalizePath(path: string): string {
  return path.replace(/\/$/, "");
}

export function useSearchNavigation(
  searchRoute: string,
  { shallow = false, onSearch }: IUseSearchNavigationOptions = {},
): IUseSearchNavigationResult {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const isOnRoute = normalizePath(pathname) === normalizePath(searchRoute);
  const routeQuery = isOnRoute ? (searchParams.get("q") ?? "") : "";

  // Existing query params survive a search from the route itself; from elsewhere it starts clean.
  const buildSearchParams = useCallback(
    (query: string) => {
      const params = new URLSearchParams(
        isOnRoute ? searchParams.toString() : "",
      );

      if (query) {
        params.set("q", query);
      } else {
        params.delete("q");
      }

      return params;
    },
    [isOnRoute, searchParams],
  );

  const navigate = useCallback(
    (params: URLSearchParams, mode: "push" | "replace") => {
      if (shallow && isOnRoute) {
        writeAddressParams(params, mode);
        return;
      }

      const queryString = params.toString();
      router[mode](queryString ? `${searchRoute}?${queryString}` : searchRoute);
    },
    [shallow, isOnRoute, router, searchRoute],
  );

  const search = useCallback(
    (query: string) => {
      const params = buildSearchParams(query);

      onSearch?.(params);
      navigate(params, "push");
    },
    [navigate, buildSearchParams, onSearch],
  );

  const syncQuery = useCallback(
    (query: string) => {
      // Navigating re-runs the caller's effect, so bail once the URL already matches.
      if (isOnRoute && routeQuery === query) return;

      navigate(buildSearchParams(query), query ? "replace" : "push");
    },
    [isOnRoute, routeQuery, buildSearchParams, navigate],
  );

  // Filters write to the URL themselves; an empty field is unchanged, as the clear button drops the query.
  const isUnchanged = useCallback(
    (query: string) => {
      const trimmed = query.trim();

      return !trimmed || trimmed === routeQuery;
    },
    [routeQuery],
  );

  const openResult = useCallback(
    (value: string) =>
      router.push(`${searchRoute}/${encodeURIComponent(value)}`),
    [router, searchRoute],
  );

  return { routeQuery, isUnchanged, search, syncQuery, openResult };
}
