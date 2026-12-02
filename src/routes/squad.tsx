import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  Clock3,
  Copy,
  Ghost,
  MapPin,
  Pause,
  Play,
  ShieldCheck,
  Users,
  Hand,
  Car,
  CalendarDays,
  ArrowUpRight,
} from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { CityMap } from "@/components/map/CityMap";
import { ModeIcon } from "@/components/trip/ProviderBadge";
import { PLACES, placeById, type LatLng } from "@/lib/mobility/geo";
import { useTripOptions } from "@/lib/mobility/tripOptions";
import { fetchRoutes } from "@/lib/mobility/routing";
import {
  canShareRide,
  canWave,
  departurePlan,
  visibleDemoPosition,
  type SharingMode,
  type SquadMapPerson,
} from "@/lib/mobility/squad";
import { hapticDoublePulse, hapticTick } from "@/lib/mobility/haptics";
import type { Mode } from "@/lib/mobility/providers";

const schema = z.object({
  to: z.string().max(200).optional().catch(undefined),
  arrive: z.coerce.number().int().min(0).max(8_640_000_000_000_000).optional().catch(undefined),
});
export const Route = createFileRoute("/squad")({
  validateSearch: schema,
  head: () => ({
    meta: [
      { title: "Squad meetup planner — AllRide Stuttgart" },
      {
        name: "description",
        content:
          "Plan a shared Stuttgart destination and compare departure times with simulated friends. No live location is collected.",
      },
      { property: "og:title", content: "Meet your Squad — AllRide" },
      {
        property: "og:description",
        content:
          "One meetup pin, a plan for every friend. Preview private group mobility in Stuttgart.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Squad,
});

function useStreetPath(fromId: string, toId: string, mode: Mode) {
  const [state, setState] = useState<{ key: string; path: LatLng[] } | null>(null);
  const key = `${fromId}|${toId}|${mode}`;
  useEffect(() => {
    let alive = true;
    const from = placeById(fromId);
    const to = placeById(toId);
    if (!from || !to || from.id === to.id) {
      setState({ key, path: [] });
      return;
    }
    void fetchRoutes([from, to], mode).then((routes) => {
      if (alive) setState({ key, path: routes[0]?.path ?? [] });
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return state?.key === key ? state.path : [];
}

function localDateValue(epoch: number) {
  if (!epoch) return "";
  const date = new Date(epoch);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function Squad() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/squad" });
  const destination = placeById(search.to ?? "schlossplatz") ?? PLACES[1];
  const [now, setNow] = useState(0);
  const [defaultArrival, setDefaultArrival] = useState(0);
  const [expiresAt, setExpiresAt] = useState(0);
  const [mode, setMode] = useState<SharingMode>("ghost");
  const [transport, setTransport] = useState<Mode>("scooter");
  const [duration, setDuration] = useState("120");
  const [playing, setPlaying] = useState(false);
  const [focused, setFocused] = useState("you");
  const [copied, setCopied] = useState(false);
  const [notice, setNotice] = useState("");
  const [waved, setWaved] = useState(false);
  useEffect(() => {
    const current = Date.now();
    setNow(current);
    setDefaultArrival(current + 30 * 60_000);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (expiresAt > 0 && now >= expiresAt) {
      setMode("ghost");
      setExpiresAt(0);
    }
  }, [now, expiresAt]);
  const to = destination?.id ?? "schlossplatz";
  const yourOptions = useTripOptions("hbf", to, [], 0);
  const alexOptions = useTripOptions("hbf", to, [], 0);
  const minaOptions = useTripOptions("feuersee", to, [], 0);
  const yours = yourOptions.find((option) => option.mode === transport);
  const alex =
    alexOptions.find((option) => option.providerId === "uber") ??
    alexOptions.find((option) => option.mode === "ride");
  const mina = minaOptions.find((option) => option.mode === "bike");
  const yourPath = useStreetPath("hbf", to, transport);
  const alexPath = useStreetPath("hbf", to, "ride");
  const minaPath = useStreetPath("feuersee", to, "bike");
  const hbf = placeById("hbf");
  const feuersee = placeById("feuersee");
  const arrival = search.arrive ?? defaultArrival;
  const youPosition = hbf ? visibleDemoPosition(hbf, hbf, mode, expiresAt, now) : null;
  const people: SquadMapPerson[] = useMemo(() => {
    const result: SquadMapPerson[] = [];
    if (hbf)
      result.push({
        id: "alex",
        name: "Alex",
        initials: "AL",
        tone: "mint",
        position: { lat: hbf.lat + 0.0004, lng: hbf.lng },
        path: alexPath,
        status: "Taxi",
        approximate: false,
      });
    if (feuersee)
      result.push({
        id: "mina",
        name: "Mina",
        initials: "MI",
        tone: "rose",
        position: feuersee,
        path: minaPath,
        status: "Bike",
        approximate: false,
      });
    if (youPosition)
      result.push({
        id: "you",
        name: "You",
        initials: "YO",
        tone: "primary",
        position: youPosition,
        path: mode === "precise" ? yourPath : [],
        status:
          mode === "approximate"
            ? "Neighborhood"
            : mode === "frozen"
              ? "Frozen"
              : transport === "ride"
                ? "Taxi"
                : transport,
        approximate: mode === "approximate",
      });
    return result;
  }, [
    hbf,
    feuersee,
    alexPath,
    minaPath,
    yourPath,
    mode,
    transport,
    youPosition?.lat,
    youPosition?.lng,
  ]);
  const members = [
    {
      id: "you",
      name: "You",
      initials: "YO",
      tone: "primary",
      option: yours,
      mode: transport,
      start: "Hauptbahnhof",
    },
    {
      id: "alex",
      name: "Alex",
      initials: "AL",
      tone: "mint",
      option: alex,
      mode: "ride" as Mode,
      start: "Hauptbahnhof",
    },
    {
      id: "mina",
      name: "Mina",
      initials: "MI",
      tone: "rose",
      option: mina,
      mode: "bike" as Mode,
      start: "Feuersee",
    },
  ];
  const sharedRide = hbf && canShareRide(hbf, { lat: hbf.lat + 0.0004, lng: hbf.lng }, to, to);
  const waveAvailable =
    hbf && mode === "precise" && canWave(hbf, { lat: hbf.lat + 0.0004, lng: hbf.lng });
  const changeVisibility = (value: string) => {
    const next = value as SharingMode;
    setMode(next);
    setExpiresAt(next === "ghost" ? 0 : Date.now() + Number(duration) * 60_000);
    hapticTick();
  };
  const share = async () => {
    if (!arrival) return;
    const url = new URL("/squad", window.location.origin);
    url.searchParams.set("to", to);
    url.searchParams.set("arrive", String(arrival));
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setNotice("Meetup plan copied. Friend positions are not shared.");
    } catch {
      setNotice("Could not copy. Copy the meetup plan from the address bar instead.");
      void navigate({ search: { to, arrive: arrival }, replace: true });
    }
  };
  if (!destination) return null;
  return (
    <main className="relative h-dvh overflow-hidden bg-background font-sans">
      <CityMap
        className="absolute inset-0"
        fleet={[]}
        visibleProviders={[]}
        destination={destination}
        squadPeople={people}
        squadPlaying={playing}
        onPickFriend={setFocused}
        cinematic={false}
      />
      <header className="absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-2 rounded-2xl border border-border/60 bg-frost px-3 py-2 shadow-float backdrop-blur-xl md:right-auto md:w-[380px]">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon">
            <Link to="/" aria-label="Back to main map">
              <ArrowLeft />
            </Link>
          </Button>
          <div>
            <h1 className="text-base font-extrabold text-foreground">
              AllRide <span className="text-primary">Squad</span>
            </h1>
            <p className="text-[11px] text-muted-foreground">Meet there. Get there your way.</p>
          </div>
        </div>
        <span className="rounded-full border border-border bg-card px-2 py-1 text-[10px] font-bold text-muted-foreground">
          SIMULATED FRIENDS
        </span>
      </header>
      <div className="absolute left-3 top-24 z-10 hidden max-w-[280px] rounded-xl border border-border bg-frost px-3 py-2 shadow-float backdrop-blur-xl md:block">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <ShieldCheck className="h-4 w-4 text-primary" /> No live GPS collected
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          All friends and movement here are a demo.
        </p>
      </div>
      <section
        aria-label="Squad meetup planner"
        className="absolute inset-x-0 bottom-0 z-10 max-h-[65dvh] overflow-y-auto overscroll-contain rounded-t-3xl border border-border/60 bg-frost shadow-sheet backdrop-blur-xl md:inset-x-auto md:bottom-3 md:right-3 md:top-3 md:max-h-none md:w-[380px] md:rounded-2xl"
      >
        <div className="space-y-5 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-1 text-[11px] font-bold uppercase text-primary">
                <Users className="h-3.5 w-3.5" /> 3 in the Squad · demo
              </div>
              <h2 className="mt-1 text-xl font-extrabold text-foreground">One pin. Everyone in.</h2>
            </div>
            <Button
              variant="outline"
              size="icon"
              onClick={() => void share()}
              aria-label="Copy meetup plan"
              disabled={!now}
              title="Copy meetup plan"
            >
              {copied ? <Check /> : <Copy />}
            </Button>
          </div>
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-muted-foreground">
              Meetup destination
            </label>
            <Select
              value={to}
              onValueChange={(value) => {
                setCopied(false);
                setPlaying(false);
                void navigate({ search: (s) => ({ ...s, to: value }), replace: true });
              }}
            >
              <SelectTrigger aria-label="Meetup destination" className="h-11 bg-card">
                <MapPin />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PLACES.map((place) => (
                  <SelectItem key={place.id} value={place.id}>
                    {place.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <label
              className="block text-xs font-semibold text-muted-foreground"
              htmlFor="squad-arrival"
            >
              Arrive together · your local time
            </label>
            <input
              id="squad-arrival"
              type="datetime-local"
              value={localDateValue(arrival)}
              onChange={(e) => {
                const value = new Date(e.target.value).getTime();
                if (Number.isFinite(value)) {
                  setCopied(false);
                  void navigate({ search: (s) => ({ ...s, arrive: value }), replace: true });
                }
              }}
              className="h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-sm text-foreground"
            />
          </div>
          <div className="border-t border-border pt-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground">Everyone’s departure</h3>
              <span className="text-[10px] text-muted-foreground">Same arrival target</span>
            </div>
            <div className="space-y-2">
              {members.map((member) => {
                const plan = departurePlan(member.option?.durationMin ?? 0, arrival, now);
                return (
                  <div
                    key={member.id}
                    className={`rounded-lg border p-3 ${focused === member.id ? "border-primary bg-primary/5" : "border-border bg-card"}`}
                  >
                    <Button
                      variant="ghost"
                      className="h-auto w-full justify-start p-0 hover:bg-transparent"
                      onClick={() => setFocused(member.id)}
                    >
                      <span className={`squad-member-face squad-member-${member.tone}`}>
                        {member.initials}
                      </span>
                      <span className="min-w-0 flex-1 text-left">
                        <span className="block text-sm font-bold">
                          {member.name}{" "}
                          {member.id === "you" && mode === "ghost" && (
                            <Ghost className="ml-1 inline h-3.5 w-3.5 text-muted-foreground" />
                          )}
                        </span>
                        <span className="block text-[11px] font-normal text-muted-foreground">
                          {member.start}
                        </span>
                      </span>
                      <span className="flex items-center gap-1 text-xs">
                        <ModeIcon mode={member.mode} />{" "}
                        {member.option ? `${member.option.durationMin} min` : "Loading…"}
                      </span>
                    </Button>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-border pt-2 text-xs">
                      <span
                        className={`flex items-center gap-1 ${plan.lateMin > 0 ? "text-destructive" : "text-primary"}`}
                      >
                        <Clock3 className="h-3.5 w-3.5" />
                        {!member.option || !now
                          ? "Planning…"
                          : plan.lateMin > 0
                            ? `${plan.lateMin} min late if leaving now`
                            : plan.waitMin > 0
                              ? `Leave in ${plan.waitMin} min`
                              : "Leave now"}
                      </span>
                      <span className="text-muted-foreground">{member.option?.priceLabel}</span>
                    </div>
                    {member.id === "you" && focused === "you" && (
                      <Select
                        value={transport}
                        onValueChange={(value) => {
                          setTransport(value as Mode);
                          setPlaying(false);
                        }}
                      >
                        <SelectTrigger aria-label="Your transport" className="mt-3 h-8 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="scooter">Scooter</SelectItem>
                          <SelectItem value="bike">Bike</SelectItem>
                          <SelectItem value="ride">Taxi</SelectItem>
                          <SelectItem value="walk">Walk</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div className="space-y-3 border-t border-border pt-4">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
              <ShieldCheck className="h-4 w-4 text-primary" /> Your demo visibility
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <Select value={mode} onValueChange={changeVisibility}>
                <SelectTrigger aria-label="Location visibility" className="bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ghost">Ghost mode</SelectItem>
                  <SelectItem value="precise">Precise live</SelectItem>
                  <SelectItem value="approximate">Neighborhood</SelectItem>
                  <SelectItem value="frozen">Frozen</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={duration}
                onValueChange={(value) => {
                  setDuration(value);
                  if (mode !== "ghost") setExpiresAt(Date.now() + Number(value) * 60_000);
                }}
              >
                <SelectTrigger aria-label="Sharing duration" className="bg-card">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15 minutes</SelectItem>
                  <SelectItem value="120">2 hours</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              {mode === "ghost"
                ? "Your demo avatar is hidden."
                : mode === "approximate"
                  ? "Neighborhood only. Your route is hidden."
                  : mode === "frozen"
                    ? "Your demo avatar stays at the starting point."
                    : "Your demo avatar follows the street route."}
              {mode !== "ghost" &&
                ` Auto-hide in ${Math.max(0, Math.ceil((expiresAt - now) / 60_000))} min.`}
            </p>
          </div>
          {waveAvailable && (
            <Button
              variant="secondary"
              className="w-full"
              disabled={waved}
              onClick={() => {
                setWaved(true);
                hapticDoublePulse();
                setNotice("Demo wave sent to Alex 👋");
              }}
            >
              <Hand />
              {waved ? "Waved to Alex" : "Alex is nearby · Wave"}
            </Button>
          )}
          {sharedRide && alex?.price != null && (
            <div className="rounded-lg border border-border bg-card p-3">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                <Car className="h-4 w-4 text-primary" /> Better together?
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                You and Alex start within 300 m. Taxi estimate: €{alex.price.toFixed(2)} · €
                {(alex.price / 2).toFixed(2)} each.
              </p>
              <Button asChild variant="link" className="mt-1 h-8 px-0">
                <Link
                  to="/trip/$optionId"
                  params={{ optionId: alex.id }}
                  search={{ from: "hbf", to }}
                >
                  View taxi option <ArrowUpRight />
                </Link>
              </Button>
              <p className="text-[10px] text-muted-foreground">
                Estimate only. Split payment and group booking are not connected.
              </p>
            </div>
          )}
          {to === "arena" && (
            <div className="rounded-lg border border-border bg-card p-3">
              <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                <CalendarDays className="h-4 w-4 text-primary" /> Beat the crowd · sample event
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Arena exit surge preview. Compare a departure from Neckarpark, around 400 m away.
              </p>
              <Button asChild variant="link" className="mt-1 h-8 px-0">
                <Link to="/" search={{ from: "geo:48.7959,9.2342,Neckarpark%20meetup", to: "hbf" }}>
                  Plan from outside the crowd <ArrowUpRight />
                </Link>
              </Button>
            </div>
          )}
          <Button
            className="w-full"
            variant={playing ? "secondary" : "default"}
            onClick={() => setPlaying((v) => !v)}
            disabled={!alexPath.length && !minaPath.length}
          >
            {playing ? <Pause /> : <Play />}
            {playing ? "Pause movement preview" : "Preview friend movement"}
          </Button>
          {notice && (
            <p role="status" className="text-xs text-primary">
              {notice}
            </p>
          )}
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Demo friends, fares and ETAs. The copied link includes only the destination and arrival
            time, not a live session.
          </p>
        </div>
      </section>
    </main>
  );
}
