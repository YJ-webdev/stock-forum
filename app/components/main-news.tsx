"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";

import Link from "next/link";
import { resolveLanguage } from "@/lib/data/languages";
import { TOP_HEADLINES_LABELS } from "@/lib/data/translations";
import type { User } from "@/types/user";

import { getMainNews, type HomeMarketHeadline } from "@/app/actions/news";

import { SideDataLoading } from "./side-data-loading";

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

const NEWS_LIMIT = 10;
const REFRESH_INTERVAL_MS = 10 * 60 * 1000;
const MARQUEE_SPEED = 40;

// -----------------------------------------------------------------------------
// Helpers
// -----------------------------------------------------------------------------

function formatRelativeTime(
  publishedAt: string,
  now: number,
  language: string,
): string {
  const timestamp = new Date(publishedAt).getTime();

  if (!Number.isFinite(timestamp)) return "";

  const minutes = Math.max(0, Math.floor((now - timestamp) / 60_000));
  const formatter = new Intl.RelativeTimeFormat(language, {
    numeric: "auto",
    style: "short",
  });

  if (minutes < 1) return formatter.format(0, "second");
  if (minutes < 60) return formatter.format(-minutes, "minute");

  const hours = Math.floor(minutes / 60);

  if (hours < 24) return formatter.format(-hours, "hour");

  return formatter.format(-Math.floor(hours / 24), "day");
}

function cleanHeadline(title: string): string {
  const cleaned = title
    .replace(/^(?:\s*\[[^\]]*\]\s*)+/, "")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned || title.trim();
}
// -----------------------------------------------------------------------------
// Source icon
// -----------------------------------------------------------------------------

function SourceIcon({ src, source }: { src: string | null; source: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const domain = source
    .trim()
    .toLowerCase()
    .replace(/^www\./, "");

  const customIcons: Record<string, string> = {
    "stockmarketwatch.com": "/favicons/stockmarketwatch.png",
    "thestockmarketwatch.com": "/favicons/stockmarketwatch.png",
  };

  const iconSrc = customIcons[domain] ?? src;

  const showImage = Boolean(iconSrc) && failedSrc !== iconSrc;

  const initial = Array.from(domain)[0]?.toUpperCase() ?? "?";

  return (
    <span
      aria-hidden="true"
      className="
        flex size-3.5 shrink-0 items-center
        justify-center overflow-hidden rounded-[3px]
      "
    >
      {showImage && iconSrc ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={iconSrc}
          alt=""
          width={14}
          height={14}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(iconSrc)}
          className="size-3.5 object-contain"
        />
      ) : (
        <span
          className="
            flex size-full items-center justify-center
            bg-zinc-200 text-[9px] font-medium
            leading-none text-zinc-500
            dark:bg-zinc-700 dark:text-zinc-300
          "
        >
          {initial}
        </span>
      )}
    </span>
  );
}

// -----------------------------------------------------------------------------
// Sliding headline
// -----------------------------------------------------------------------------

function SlidingHeadline({ title }: { title: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  const [overflowDistance, setOverflowDistance] = useState(0);

  useEffect(() => {
    const container = containerRef.current;
    const text = textRef.current;

    if (!container || !text) return;

    function measure() {
      if (!container || !text) return;

      const distance = Math.max(
        0,
        Math.ceil(text.getBoundingClientRect().width - container.clientWidth),
      );

      setOverflowDistance(distance);
    }

    measure();

    const observer = new ResizeObserver(measure);

    observer.observe(container);
    observer.observe(text);

    return () => observer.disconnect();
  }, [title]);

  const hasOverflow = overflowDistance > 0;

  const duration = Math.max(1, overflowDistance / MARQUEE_SPEED);

  return (
    <div
      ref={containerRef}
      className="
        relative w-full min-w-0 overflow-hidden
        text-[15px] font-normal leading-normal
        text-zinc-800 dark:font-light
        dark:text-zinc-100
      "
      style={
        {
          "--headline-distance": `-${overflowDistance}px`,
          "--headline-duration": `${duration}s`,
        } as CSSProperties
      }
    >
      {/* Default title */}
      <span
        className={`
          block truncate
          ${
            hasOverflow
              ? `
                motion-safe:group-hover:invisible
                motion-safe:group-focus-visible:invisible
              `
              : ""
          }
        `}
      >
        {title}
      </span>

      {/* Sliding title */}
      <span
        ref={textRef}
        aria-hidden="true"
        className={`
          pointer-events-none invisible
          absolute left-0 top-0
          w-max whitespace-nowrap
          translate-x-0 transition-none
          ${
            hasOverflow
              ? `
                motion-safe:group-hover:visible
                motion-safe:group-hover:translate-x-(--headline-distance)
                motion-safe:group-hover:transition-transform
                motion-safe:group-hover:duration-(--headline-duration)
                motion-safe:group-hover:ease-linear
                motion-safe:group-hover:delay-500

                motion-safe:group-focus-visible:visible
                motion-safe:group-focus-visible:translate-x-(--headline-distance)
                motion-safe:group-focus-visible:transition-transform
                motion-safe:group-focus-visible:duration-(--headline-duration)
                motion-safe:group-focus-visible:ease-linear
                motion-safe:group-focus-visible:delay-500
              `
              : ""
          }
        `}
      >
        {title}
      </span>
    </div>
  );
}

// -----------------------------------------------------------------------------
// Headline item
// -----------------------------------------------------------------------------

function HeadlineItem({
  item,
  now,
  language,
}: {
  item: HomeMarketHeadline;
  now: number;
  language: string;
}) {
  const relativeTime = formatRelativeTime(item.publishedAt, now, language);

  return (
    <li className="min-w-0">
      <a
        href={item.url}
        target="_blank"
        rel="noopener noreferrer"
        className="
          group flex min-w-0 items-center
          gap-2 rounded-lg px-2 py-3
          transition-colors
          hover:bg-zinc-100
          dark:hover:bg-zinc-800
          focus-visible:outline-none
          focus-visible:ring-2
          focus-visible:ring-inset
          focus-visible:ring-zinc-400
        "
      >
        <div className="min-w-0 flex-1">
          <SlidingHeadline title={cleanHeadline(item.title)} />

          <div
            className="
              mt-1 flex min-w-0 items-center
              gap-1.5 text-[12px] text-zinc-500
            "
          >
            <SourceIcon src={item.sourceIcon} source={item.source} />

            <span className="truncate">{item.source}</span>

            {relativeTime && (
              <>
                <span aria-hidden="true">·</span>

                <time dateTime={item.publishedAt} className="shrink-0">
                  {relativeTime}
                </time>
              </>
            )}
          </div>
        </div>
      </a>
    </li>
  );
}

// -----------------------------------------------------------------------------
// Top headlines
// -----------------------------------------------------------------------------

interface TopHeadlinesProps {
  user: User | null;
}

export function TopHeadlines({ user }: TopHeadlinesProps) {
  const language = resolveLanguage(user?.language);
  const labels = TOP_HEADLINES_LABELS[language];
  const headingId = useId();

  const [items, setItems] = useState<HomeMarketHeadline[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [now, setNow] = useState(0);

  // ---------------------------------------------------------------------------
  // Effects
  // ---------------------------------------------------------------------------

  useEffect(() => {
    let disposed = false;
    let inFlight = false;
    let lastFetchedAt = 0;

    async function loadNews() {
      if (disposed || inFlight || document.hidden) return;

      inFlight = true;

      try {
        const news = await getMainNews(NEWS_LIMIT);

        if (disposed) return;

        lastFetchedAt = Date.now();

        setItems(news);
        setNow(lastFetchedAt);
        setHasError(false);
      } catch (error) {
        if (disposed) return;

        console.error("Failed to load top headlines:", error);

        setHasError(true);
      } finally {
        inFlight = false;

        if (!disposed) {
          setIsLoading(false);
        }
      }
    }

    function refreshIfNeeded() {
      if (document.hidden) return;

      if (Date.now() - lastFetchedAt >= REFRESH_INTERVAL_MS) {
        void loadNews();
      }
    }

    function handleVisibilityChange() {
      if (document.hidden) return;

      setNow(Date.now());
      refreshIfNeeded();
    }

    void loadNews();

    const refreshInterval = window.setInterval(
      refreshIfNeeded,
      REFRESH_INTERVAL_MS,
    );

    const clockInterval = window.setInterval(() => {
      if (!document.hidden) {
        setNow(Date.now());
      }
    }, 60_000);

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      disposed = true;

      window.clearInterval(refreshInterval);
      window.clearInterval(clockInterval);

      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  return (
    <section
      aria-labelledby={headingId}
      className="
      flex h-full min-h-0 w-full flex-col
      overflow-hidden rounded-2xl bg-white pt-3.5
      dark:bg-zinc-900
    "
    >
      <h2 id={headingId} className="sr-only">
        {labels.top_headlines}
      </h2>

      {/* Header */}
      <p
        aria-hidden="true"
        className="
        shrink-0 truncate px-4 pb-2
        text-xs font-normal tracking-wider
        text-muted-foreground/50
      "
      >
        {labels.top_headlines}
      </p>

      {/* Scrollable news list */}
      <div
        aria-busy={isLoading}
        className="
        flex min-h-0 w-full flex-1 flex-col
        overflow-x-hidden overflow-y-auto px-2.25
        scrollbar-gutter-stable
      "
      >
        {isLoading ? (
          <SideDataLoading />
        ) : items.length > 0 ? (
          <ul className="min-w-0 shrink-0">
            {items.map((item) => (
              <HeadlineItem
                key={item.id}
                item={item}
                now={now}
                language={language}
              />
            ))}
          </ul>
        ) : (
          <div
            className="
            flex h-32 shrink-0 items-center
            justify-center text-sm
            text-zinc-400 dark:text-zinc-600
          "
          >
            {hasError ? labels.load_error : labels.empty}
          </div>
        )}
      </div>

      {/* Fixed footer */}
      <div
        className="
        shrink-0 px-4 pt-3 pb-4
        bg-white dark:bg-zinc-900
      "
      >
        <Link
          href="/news"
          className="
          flex w-full items-center justify-center
          rounded-full
          bg-zinc-100 px-4 py-2.5
          text-[13px] font-normal text-zinc-600
          transition-colors
          hover:bg-zinc-200 hover:text-zinc-900
          dark:bg-zinc-800 dark:text-zinc-400
          dark:hover:bg-zinc-700
          dark:hover:text-zinc-100
        "
        >
          {labels.view_all_news}
        </Link>
      </div>
    </section>
  );
}
