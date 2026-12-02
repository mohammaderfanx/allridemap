import { distanceM, type LatLng } from "./geo";

export type SharingMode = "precise" | "approximate" | "frozen" | "ghost";

/** All positions passed here are synthetic. Never use this store for real GPS. */
export function visibleDemoPosition(
  position: LatLng,
  frozen: LatLng,
  mode: SharingMode,
  expiresAt: number,
  now: number,
): LatLng | null {
  if (mode === "ghost" || expiresAt <= now) return null;
  if (mode === "frozen") return frozen;
  if (mode === "approximate") {
    return {
      lat: Math.round(position.lat / 0.009) * 0.009,
      lng: Math.round(position.lng / 0.014) * 0.014,
    };
  }
  return position;
}

export function departurePlan(durationMin: number, targetAt: number, now: number) {
  const leaveAt = targetAt - durationMin * 60_000;
  const waitMin = Math.max(0, Math.ceil((leaveAt - now) / 60_000));
  return {
    leaveAt,
    waitMin,
    lateMin: Math.max(0, Math.ceil((now + durationMin * 60_000 - targetAt) / 60_000)),
  };
}

export function canShareRide(a: LatLng, b: LatLng, destinationA: string, destinationB: string) {
  return destinationA === destinationB && distanceM(a, b) <= 300;
}

export function canWave(a: LatLng, b: LatLng) {
  return distanceM(a, b) <= 100;
}
export function heartbeatInterval(speedKmh: number) {
  return speedKmh > 10 ? 3_000 : 30_000;
}

export type SquadMapPerson = {
  id: string;
  name: string;
  initials: string;
  tone: "primary" | "mint" | "rose";
  position: LatLng;
  path: LatLng[];
  status: string;
  approximate: boolean;
};
