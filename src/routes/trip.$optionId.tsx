import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CAR_BASELINE_G_PER_KM,
  ledgerTotals,
  recordSaving,
  savingsFor,
  useCarbonLedger,
} from "@/lib/mobility/carbon";

const formatGrams = (g: number) =>
  g >= 1000 ? `${(g / 1000).toFixed(g >= 10000 ? 0 : 1)} kg` : `${g} g`;
import { ArrowLeft, Leaf, Navigation, Star, X } from "lucide-react";
import { CityMap } from "@/components/map/CityMap";
import { ModeIcon, ProviderBadge } from "@/components/trip/ProviderBadge";
import { LiveTripSheet } from "@/components/trip/LiveTripSheet";
import { useTripOptions } from "@/lib/mobility/tripOptions";
import { applyAlerts, formatDuration, type Segment } from "@/lib/mobility/engine";
import { computeProgress, useLiveClock } from "@/lib/mobility/liveTrip";
import { useServiceAlerts } from "@/lib/mobility/alerts";
import { placeById, type Place } from "@/lib/mobility/geo";
import { useRoadSegments } from "@/lib/mobility/routing";
import { providerById } from "@/lib/mobility/providers";
import { parseStops, searchSchema, useTick } from "@/lib/mobility/search";
import { createHandoff } from "@/lib/mobility/backend.functions";

export const Route = createFileRoute("/trip/$optionId")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Trip details — AllRide Stuttgart" },
      {
        name: "description",
        content:
          "Step-by-step breakdown of your Stuttgart trip with fare, ETA and provider rating.",
      },
      { property: "og:title", content: "Trip details — AllRide Stuttgart" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        property: "og:description",
        content: "Every leg of your trip, then hand off to the provider app.",
      },
    ],
  }),
  component: TripDetail,
});

function TripDetail() {
  const { optionId } = Route.useParams();
  const search = Route.useSearch();
  const tick = useTick();
  const from = search.from ?? "hbf";
  const alerts = useServiceAlerts();
  const base = useTripOptions(from, search.to, parseStops(search.stops), tick);
  const option = useMemo(
    () => applyAlerts(base, alerts).find((o) => o.id === optionId),
    [base, optionId, alerts],
  );

  const road = useRoadSegments(option?.segments, search.alt ?? 0);
  const [liveSegs, setLiveSegs] = useState<Segment[] | null>(null);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useLiveClock(!!liveSegs, paused);
  const progress = useMemo(() => (liveSegs ? computeProgress(liveSegs, elapsed) : null), [liveSegs, elapsed]);
  const startLive = () => {
    if (!option) return;
    setPaused(false);
    // Street paths from the router, but current (alert-adjusted) timings from the option.
    const paths = road.ready ? road.segments : undefined;
    setLiveSegs(option.segments.map((s, i) => ({ ...s, path: paths?.[i]?.path ?? s.path })));
  };
  const endLive = () => setLiveSegs(null);
  const saving = useMemo(
    () => (option ? savingsFor(option) : { km: 0, saved: 0, points: 0 }),
    [option],
  );
  const totals = ledgerTotals(useCarbonLedger());
  const recordedRef = useRef(false);
  useEffect(() => {
    if (!liveSegs) recordedRef.current = false;
    else if (progress?.done && !recordedRef.current && option) {
      recordedRef.current = true;
      if (saving.saved > 0) recordSaving(option.providerId, saving.saved);
    }
  }, [liveSegs, progress?.done, option, saving.saved]);
  const skipStep = () => {
    if (!liveSegs || !progress) return;
    const until = liveSegs.slice(0, progress.step + 1).reduce((a, s) => a + Math.max(0.5, s.durationMin), 0);
    setElapsed(until + 0.01);
  };
  const stops = parseStops(search.stops)
    .map(placeById)
    .filter((p): p is Place => !!p);
  if (!option) {
    return (
      <main className="flex h-dvh flex-col items-center justify-center gap-3 font-sans">
        <p className="text-muted-foreground">This trip option is no longer available.</p>
        <Link to="/" search={search} className="font-bold text-primary">
          Back to search
        </Link>
      </main>
    );
  }

  const origin = placeById(from);
  const dest = placeById(search.to!);
  const openProvider = async () => {
    if (option.providerId === "walk" || !origin || !dest) return;
    const signed = await createHandoff({
      data: {
        provider: option.providerId,
        olat: origin.lat,
        olng: origin.lng,
        dlat: dest.lat,
        dlng: dest.lng,
        fare: option.price,
      },
    }).catch(() => null);
    if (signed) {
      // Signed single-use link; the server opens the app or falls back to the website.
      window.location.href = signed.url;
      return;
    }
    // Backend unreachable: open the provider directly (untracked).
    // Only fall back to the website if the app didn't open (page stayed visible).
    const web = option.deepLink.web;
    const cancel = () => {
      clearTimeout(t);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", cancel);
    };
    const t = setTimeout(() => {
      cancel();
      if (document.visibilityState === "visible" && document.hasFocus()) window.open(web, "_blank");
    }, 1200);
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", cancel);
    window.location.href = option.deepLink.app;
  };

  return (
    <main className="relative flex h-dvh flex-col bg-background font-sans md:flex-row">
      <CityMap
        className="relative h-[40dvh] md:h-full md:flex-1"
        origin={origin}
        destination={dest}
        stops={stops}
        fleet={[]}
        activeSegments={liveSegs ?? (road.ready ? road.segments : undefined)}
        visibleProviders={[]}
        fitPadding={{ top: 40, bottom: 60, left: 40, right: 40 }}
        you={liveSegs ? progress?.position : undefined}
      />
      <section className="relative -mt-6 flex flex-1 flex-col overflow-y-auto rounded-t-3xl bg-card p-5 shadow-sheet md:mt-0 md:w-[420px] md:flex-none md:rounded-none">
        {liveSegs && progress ? (
          <LiveTripSheet
            segments={liveSegs}
            progress={progress}
            paused={paused}
            onPause={() => setPaused((p) => !p)}
            onSkip={skipStep}
            onEnd={endLive}
            destinationName={dest?.name ?? "your destination"}
            co2SavedG={saving.saved}
            points={saving.points}
          />
        ) : (
          <>
        <Link
          to="/"
          search={search}
          className="mb-4 flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> All options
        </Link>
        <Link
          to="/"
          className="absolute right-4 top-4 z-10 rounded-full bg-muted p-2 text-foreground hover:bg-accent md:right-5"
          aria-label="Close and return to map"
        >
          <X className="h-4 w-4" />
        </Link>
        <div className="flex items-center gap-3">
          <ProviderBadge providerId={option.providerId} mode={option.mode} size={52} />
          <div className="flex-1">
            <h1 className="text-xl font-extrabold tracking-tight text-foreground">
              {option.providerName}
            </h1>
            <p className="text-sm text-muted-foreground">
              {origin?.name} → {dest?.name}
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2">
          <Stat label="Fare" value={option.priceLabel} />
          <Stat label="Arrive in" value={formatDuration(option.durationMin)} />
          <Stat
            label="Rating"
            value={
              <span className="inline-flex items-center gap-1">
                <Star className="h-4 w-4 fill-current text-[color:var(--brand-taxi)]" />
                {option.rating.toFixed(1)}
              </span>
            }
          />
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          {option.availability}
          {option.surge && option.surge > 1.05
            ? ` · ${option.surge.toFixed(2)}× demand pricing`
            : ""}
        </p>

        <ol className="mt-6 space-y-0">
          {option.segments.map((s, i) => (
            <li key={i} className="flex gap-3">
              <div className="flex flex-col items-center">
                <div
                  className="flex h-8 w-8 items-center justify-center rounded-full text-primary-foreground"
                  style={{ background: `var(${providerById(s.providerId).colorVar})` }}
                >
                  <ModeIcon mode={s.mode} className="h-4 w-4" />
                </div>
                {i < option.segments.length - 1 && (
                  <div
                    className={`my-1 w-0.5 flex-1 ${s.mode === "walk" ? "border-l-2 border-dotted border-muted-foreground/40" : "bg-border"}`}
                  />
                )}
              </div>
              <div className="flex-1 pb-5">
                <div className="flex justify-between">
                  <span className="text-sm font-bold text-foreground">{s.label}</span>
                  <span className="text-sm font-medium text-muted-foreground">
                    {s.durationMin} min
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{s.detail}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="rounded-2xl bg-muted p-3">
          <p className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            <Leaf className="h-4 w-4 text-primary" />
            {saving.saved > 0
              ? `Saves ${formatGrams(saving.saved)} CO₂ vs. driving`
              : "Similar CO₂ to driving"}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {option.co2g ? `~${option.co2g} g CO₂` : "Zero emissions"} for{" "}
            {saving.km.toFixed(1)} km · car would emit{" "}
            {formatGrams(Math.round(saving.km * CAR_BASELINE_G_PER_KM))}
            {saving.points > 0 && ` · earn ${saving.points} green points on arrival`}
          </p>
          {totals.trips > 0 && (
            <p className="mt-1 text-xs font-semibold text-primary">
              Your green pass: {formatGrams(totals.saved)} saved · {totals.points} points ·{" "}
              {totals.trips} trips
            </p>
          )}
        </div>

        <div className="mt-auto pt-6">
          {option.providerId === "walk" ? (
            <p className="rounded-2xl bg-muted p-4 text-center text-sm font-semibold text-foreground">
              Enjoy the walk — no app needed.
            </p>
          ) : (
            <>
              <button
                onClick={openProvider}
                className="w-full rounded-2xl bg-primary py-4 text-base font-bold text-primary-foreground shadow-lg transition-transform active:scale-[0.98]"
              >
                Continue with {option.providerName}
              </button>
              <a
                href={option.deepLink.web}
                target="_blank"
                rel="noreferrer"
                className="mt-2 block text-center text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                Open in browser instead
              </a>
            </>
          )}
          <button
            onClick={startLive}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-muted py-3 text-sm font-bold text-foreground hover:bg-accent"
          >
            <Navigation className="h-4 w-4" /> Start live trip
          </button>
        </div>
          </>
        )}
      </section>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-muted p-3">
      <div className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
        {label}
      </div>
      <div className="mt-0.5 text-base font-extrabold text-foreground">{value}</div>
    </div>
  );
}
