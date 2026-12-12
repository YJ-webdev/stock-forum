// app/api/cron/news/route.ts
import { NextResponse } from "next/server";

import { syncMarketNews } from "@/app/actions/news";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const NEWS_RETENTION_DAYS = 4;
const NEWS_SYNC_INTERVAL_MS = 23 * 60 * 60 * 1000;
const BATCH_SIZE = 3;
const MAX_MARKETS_PER_RUN = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");

  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured." },
      { status: 500 },
    );
  }

  if (authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const now = Date.now();

    const cutoff = new Date(now - NEWS_RETENTION_DAYS * 24 * 60 * 60 * 1000);

    // Remove expired articles.
    const deleted = await prisma.marketNews.deleteMany({
      where: {
        publishedAt: { lt: cutoff },
      },
    });

    // Automatically include all supported markets.
    const markets = await prisma.marketAsset.findMany({
      select: {
        symbol: true,
        newsLastFetchedAt: true,
      },
    });

    // Count recent articles for each market.
    const newsCounts = await prisma.marketNews.groupBy({
      by: ["marketSymbol"],
      where: {
        publishedAt: { gte: cutoff },
      },
      _count: {
        _all: true,
      },
    });

    const countBySymbol = new Map(
      newsCounts.map((item) => [item.marketSymbol, item._count._all]),
    );

    // Preserve the existing 23-hour collection interval.
    const eligible = markets
      .filter((market) => {
        if (!market.newsLastFetchedAt) return true;

        return (
          now - market.newsLastFetchedAt.getTime() >= NEWS_SYNC_INTERVAL_MS
        );
      })
      .sort((a, b) => {
        const countA = countBySymbol.get(a.symbol) ?? 0;
        const countB = countBySymbol.get(b.symbol) ?? 0;

        // Markets with fewer articles receive priority.
        if (countA !== countB) {
          return countA - countB;
        }

        // Prioritize markets fetched least recently.
        const fetchedA = a.newsLastFetchedAt?.getTime() ?? 0;
        const fetchedB = b.newsLastFetchedAt?.getTime() ?? 0;

        return fetchedA - fetchedB || a.symbol.localeCompare(b.symbol);
      });

    // Limit API consumption per cron execution.
    const selected = eligible.slice(0, MAX_MARKETS_PER_RUN);

    const results: Array<{
      symbol: string;
      saved: number;
      error?: string;
    }> = [];

    for (let i = 0; i < selected.length; i += BATCH_SIZE) {
      const batch = selected.slice(i, i + BATCH_SIZE);

      const settled = await Promise.allSettled(
        batch.map((market) => syncMarketNews(market.symbol)),
      );

      settled.forEach((result, index) => {
        const symbol = batch[index].symbol;

        if (result.status === "fulfilled") {
          results.push({
            symbol,
            saved: result.value.length,
          });
        } else {
          console.error(`News cron failed for ${symbol}:`, result.reason);

          results.push({
            symbol,
            saved: 0,
            error: "Sync failed",
          });
        }
      });
    }

    return NextResponse.json({
      ok: true,
      retentionDays: NEWS_RETENTION_DAYS,
      deleted: deleted.count,
      configured: markets.length,
      marketsWithoutNewsBeforeSync: markets.filter(
        (market) => !countBySymbol.get(market.symbol),
      ).length,
      skippedRecentlyFetched: markets.length - eligible.length,
      deferred: eligible.length - selected.length,
      attempted: results.length,
      saved: results.reduce((total, result) => total + result.saved, 0),
      results,
    });
  } catch (error) {
    console.error("News cron failed:", error);

    return NextResponse.json({ error: "News cron failed." }, { status: 500 });
  }
}
