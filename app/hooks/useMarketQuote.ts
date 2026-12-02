"use client";

import { useEffect, useState } from "react";

import {
  buildMarketQuote,
  type InitialMarketQuote,
  type MarketCandlesData,
} from "@/lib/utils/build-market-quote";

export type AssetType = "index" | "stock" | "crypto" | "currency" | "commodity";

export type ChartRange =
  | "1D"
  | "5D"
  | "1M"
  | "3M"
  | "6M"
  | "YTD"
  | "1Y"
  | "5Y"
  | "MAX";

export type SelectedRange = ChartRange;

export type ChartInterval =
  | "1m"
  | "2m"
  | "5m"
  | "15m"
  | "30m"
  | "60m"
  | "90m"
  | "1h"
  | "1d"
  | "5d"
  | "1wk"
  | "1mo"
  | "3mo";

export interface ChartPoint {
  timestampMs: number;
  price: number;
  open?: number;
  high?: number;
  low?: number;
  close?: number;
}

export interface MarketItem {
  id: string;
  name: string;
  displaySymbol?: string;
  value: string;
  change: string;
  percent: string;
  isPositive: boolean;
  history: ChartPoint[];
  rawPrice: number;
  previousClose?: number;
  referencePrice?: number;
  referenceType?: "previousClose" | "24hAgo";
  rangeBasePrice?: number;
  updatedAt?: number | string;
  exchangeTimezone?: string;
  isClosed: boolean;
  marketOpenMs?: number | null;
  marketCloseMs?: number | null;
  lunchStartMs?: number | null;
  lunchEndMs?: number | null;
}

interface QuoteState {
  data: MarketItem | null;
  loading: boolean;
  error: string | null;
}

const INTRADAY_REFRESH_MS = 60_000;
const HISTORICAL_REFRESH_MS = 300_000;
const CLOSED_REFRESH_MS = 300_000;
const CLOSE_GRACE_MS = 30 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;

function getRefreshInterval(range: ChartRange, requestedInterval: number) {
  const minimumInterval =
    range === "1D" ? INTRADAY_REFRESH_MS : HISTORICAL_REFRESH_MS;

  const requested =
    Number.isFinite(requestedInterval) && requestedInterval > 0
      ? requestedInterval
      : minimumInterval;

  return Math.max(minimumInterval, requested);
}

function getNextRefreshInterval(
  data: MarketItem | null,
  assetType: AssetType,
  baseInterval: number,
) {
  if (!data || !data.isClosed) {
    return baseInterval;
  }

  if (assetType === "crypto" || assetType === "commodity") {
    return baseInterval;
  }

  if (assetType === "currency") {
    return Math.max(baseInterval, CLOSED_REFRESH_MS);
  }

  const closeMs = data.marketCloseMs;

  if (
    typeof closeMs === "number" &&
    Number.isFinite(closeMs) &&
    Date.now() >= closeMs + CLOSE_GRACE_MS
  ) {
    return Math.max(baseInterval, CLOSED_REFRESH_MS);
  }

  return baseInterval;
}

function areChartPointsEqual(previous: ChartPoint[], next: ChartPoint[]) {
  if (previous === next) return true;

  if (previous.length !== next.length) return false;

  return previous.every((point, index) => {
    const other = next[index];

    return (
      point.timestampMs === other.timestampMs &&
      point.price === other.price &&
      point.open === other.open &&
      point.high === other.high &&
      point.low === other.low &&
      point.close === other.close
    );
  });
}

function areMarketItemsEqual(previous: MarketItem, next: MarketItem) {
  return (
    previous.id === next.id &&
    previous.name === next.name &&
    previous.displaySymbol === next.displaySymbol &&
    previous.value === next.value &&
    previous.change === next.change &&
    previous.percent === next.percent &&
    previous.isPositive === next.isPositive &&
    previous.rawPrice === next.rawPrice &&
    previous.previousClose === next.previousClose &&
    previous.referencePrice === next.referencePrice &&
    previous.referenceType === next.referenceType &&
    previous.rangeBasePrice === next.rangeBasePrice &&
    previous.updatedAt === next.updatedAt &&
    previous.exchangeTimezone === next.exchangeTimezone &&
    previous.isClosed === next.isClosed &&
    previous.marketOpenMs === next.marketOpenMs &&
    previous.marketCloseMs === next.marketCloseMs &&
    previous.lunchStartMs === next.lunchStartMs &&
    previous.lunchEndMs === next.lunchEndMs &&
    areChartPointsEqual(previous.history, next.history)
  );
}

export function useMarketQuote(
  symbol: string,
  name: string,
  range: ChartRange = "1D",
  displaySymbol: string = symbol,
  assetType: AssetType = "index",
  pollingInterval = 60_000,
  chartInterval?: ChartInterval,
  enabled = true,
  initialQuote?: InitialMarketQuote | null,
) {
  const [state, setState] = useState<QuoteState>(() => ({
    data:
      range === "1D" && initialQuote?.data.id === symbol
        ? initialQuote.data
        : null,
    loading: false,
    error: null,
  }));

  useEffect(() => {
    if (!enabled) return;

    let disposed = false;
    let inFlight = false;

    let controller: AbortController | null = null;
    let timer: number | null = null;

    let latestData: MarketItem | null = null;

    const baseInterval = getRefreshInterval(range, pollingInterval);

    function clearTimer() {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    }

    function scheduleNext() {
      clearTimer();

      if (disposed || document.hidden || !navigator.onLine) {
        return;
      }

      const delay = getNextRefreshInterval(latestData, assetType, baseInterval);

      timer = window.setTimeout(() => {
        timer = null;
        void refresh();
      }, delay);
    }

    async function refresh() {
      if (disposed || inFlight || document.hidden || !navigator.onLine) {
        return;
      }

      clearTimer();

      inFlight = true;

      const currentController = new AbortController();
      controller = currentController;

      let timedOut = false;

      const timeout = window.setTimeout(() => {
        timedOut = true;
        currentController.abort();
      }, REQUEST_TIMEOUT_MS);

      setState((previous) => {
        const loading = previous.data === null;

        if (previous.loading === loading && previous.error === null) {
          return previous;
        }

        return {
          ...previous,
          loading,
          error: null,
        };
      });

      try {
        const params = new URLSearchParams({
          symbol,
          range,
        });

        if (chartInterval) {
          params.set("interval", chartInterval);
        }

        const response = await fetch(`/api/candles?${params.toString()}`, {
          cache: "no-store",
          signal: currentController.signal,
        });

        if (!response.ok) {
          throw new Error(`Market request failed (${response.status})`);
        }

        const candles = (await response.json()) as MarketCandlesData;

        const nextData = buildMarketQuote({
          candles,
          symbol,
          name,
          displaySymbol,
          assetType,
          range,
        });

        if (disposed || currentController.signal.aborted) {
          return;
        }

        latestData = nextData;

        setState((previous) => {
          if (
            previous.data &&
            !previous.loading &&
            previous.error === null &&
            areMarketItemsEqual(previous.data, nextData)
          ) {
            return previous;
          }

          return {
            data: nextData,
            loading: false,
            error: null,
          };
        });
      } catch (error) {
        if (disposed || (currentController.signal.aborted && !timedOut)) {
          return;
        }

        const message = timedOut
          ? "Market request timed out"
          : error instanceof Error
            ? error.message
            : "Failed to load market data";

        setState((previous) => {
          if (!previous.loading && previous.error === message) {
            return previous;
          }

          return {
            ...previous,
            loading: false,
            error: message,
          };
        });
      } finally {
        window.clearTimeout(timeout);

        if (controller === currentController) {
          controller = null;
        }

        inFlight = false;

        if (!disposed) {
          scheduleNext();
        }
      }
    }

    function handleVisibilityChange() {
      if (document.hidden) {
        clearTimer();
        return;
      }

      void refresh();
    }

    function handleOnline() {
      void refresh();
    }

    function handleOffline() {
      clearTimer();
    }

    void refresh();

    document.addEventListener("visibilitychange", handleVisibilityChange);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      disposed = true;

      clearTimer();
      controller?.abort();

      document.removeEventListener("visibilitychange", handleVisibilityChange);

      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [
    symbol,
    name,
    range,
    displaySymbol,
    assetType,
    pollingInterval,
    chartInterval,
    enabled,
  ]);

  return state;
}
