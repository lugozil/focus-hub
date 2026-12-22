"use client";

import { useState } from "react";
import { BADGE_LABELS, kpiValue, type Availability, type Badge, type GalleryItem, type Totals } from "@/lib/metrics.ts";
import { marketMeta } from "@/config/markets.ts";
import type { Format } from "./format";
import { Empty, Icon, MarketDot } from "./ui";

// Datos secundarios de cada pieza, en una línea de texto.
const SECONDARY: { show: (av: Availability) => boolean; text: (t: Totals, fmt: Format, av: Availability) => string }[] = [
  { show: (av) => av.hasAds, text: (t, fmt) => `${fmt.money(t.spend)} invertidos` },
  { show: (av) => av.hasAds, text: (t, fmt, av) => `${fmt.pct(kpiValue("ctr", t, av))} de clics` },
  { show: (av) => av.hasQuality, text: (t, fmt) => `${fmt.int(t.mql)} ${t.mql === 1 ? "calificado" : "calificados"}` },
];

export function Thumb({ src, name, className = "" }: { src: string | null; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    const initials = name
      .replace(/[^\p{L}\p{N} ]/gu, " ")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("");
    return (
      <div className={`flex items-center justify-center bg-gradient-to-br from-silver-200 to-silver-300 ${className}`} title="Miniatura no disponible">
        <span className="text-[22px] font-semibold tracking-tight text-ink-muted">{initials || "Ad"}</span>
      </div>
    );
  }
  return (
    // Miniaturas firmadas de Meta (fbcdn): <img> simple, sin optimizador ni referer.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={`object-cover ${className}`} />
  );
}

export function BadgePill({ badge }: { badge: Badge }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-[10.5px] font-semibold text-white shadow-sm">
      <Icon name="check" size={10} stroke={3} />
      {BADGE_LABELS[badge]}
    </span>
  );
}

export function TopCreatives({ items, badges, fmt, av }: { items: GalleryItem[]; badges: ReadonlyMap<string, Badge[]>; fmt: Format; av: Availability }) {
  if (!items.length) return <Empty>No hay anuncios con inversión o leads en este período y filtro.</Empty>;
  return (
    <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {items.map(({ stats: s, rank }) => {
        const b = badges.get(s.ad.id) ?? [];
        return (
          <li key={s.ad.id} className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-silver-200 bg-white">
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-silver-100">
              <Thumb src={s.ad.thumbnailUrl} name={s.ad.name} className="h-full w-full" />
              <span className="absolute left-3 top-3 flex h-7 min-w-7 items-center justify-center rounded-full bg-white px-1.5 text-[12px] font-bold text-ink shadow-sm" title={`Puesto ${rank} del ranking`}>
                {rank}
              </span>
              {b.length > 0 && (
                <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
                  {b.map((x) => (
                    <BadgePill key={x} badge={x} />
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-1 flex-col p-4">
              <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-ink" title={s.ad.name}>
                {s.ad.name}
              </p>
              <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] text-ink-faint">
                <MarketDot market={s.ad.market} />
                <span className="shrink-0">{marketMeta(s.ad.market).label}</span>
                <span aria-hidden="true">·</span>
                <span className="truncate" title={s.ad.campaignName}>
                  {s.ad.campaignName}
                </span>
              </p>
              <div className="mt-auto border-t border-silver-100 pt-3">
                <dl className="flex items-end gap-6">
                  <div>
                    <dt className="text-[11.5px] text-ink-muted">Leads</dt>
                    <dd className="text-[22px] font-bold leading-tight tabular-nums text-ink">{fmt.int(s.totals.leads)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11.5px] text-ink-muted">Costo por lead</dt>
                    <dd className="text-[22px] font-bold leading-tight tabular-nums text-ink">{fmt.money(kpiValue("cpl", s.totals, av))}</dd>
                  </div>
                </dl>
                <p className="mt-1.5 text-[12px] text-ink-muted">
                  {SECONDARY.filter((m) => m.show(av))
                    .map((m) => m.text(s.totals, fmt, av))
                    .join(" · ")}
                </p>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
