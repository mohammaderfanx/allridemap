import { describe, expect, it } from "vitest";
import {
  canShareRide,
  canWave,
  departurePlan,
  heartbeatInterval,
  visibleDemoPosition,
} from "./squad";
import { positionOnPath } from "@/components/map/squadOverlay";

const point = { lat: 48.7784, lng: 9.1794 };
describe("Phase 8 privacy", () => {
  it("ghost mode never returns a location", () => {
    expect(visibleDemoPosition(point, point, "ghost", 120_000, 1)).toBeNull();
  });
  it("automatically hides an expired share including at the expiry instant", () => {
    expect(visibleDemoPosition(point, point, "precise", 120_000, 120_000)).toBeNull();
  });
  it("frozen mode does not follow a moving position", () => {
    expect(visibleDemoPosition({ lat: 49, lng: 10 }, point, "frozen", 120_000, 1)).toEqual(point);
  });
  it("neighborhood mode does not expose precise coordinates", () => {
    expect(visibleDemoPosition(point, point, "approximate", 120_000, 1)).not.toEqual(point);
  });
});
describe("Squad coordination", () => {
  it("staggered departures land within the required three-minute window", () => {
    const target = 1_800_000;
    const arrivals = [8, 14, 22].map(
      (minutes) => departurePlan(minutes, target, 0).leaveAt + minutes * 60_000,
    );
    expect(Math.max(...arrivals) - Math.min(...arrivals)).toBeLessThanOrEqual(3 * 60_000);
    expect(departurePlan(14, target, 0).waitMin).toBe(16);
  });
  it("reports lateness instead of claiming an impossible synchronized arrival", () => {
    expect(departurePlan(20, 600_000, 0).lateMin).toBe(10);
  });
  it("only matches a shared taxi within 300 m and for the same destination", () => {
    expect(canShareRide(point, { ...point, lat: point.lat + 0.002 }, "arena", "arena")).toBe(true);
    expect(canShareRide(point, { ...point, lat: point.lat + 0.003 }, "arena", "arena")).toBe(false);
    expect(canShareRide(point, point, "arena", "hbf")).toBe(false);
  });
  it("only offers waves within 100 m", () => {
    expect(canWave(point, { ...point, lat: point.lat + 0.0008 })).toBe(true);
    expect(canWave(point, { ...point, lat: point.lat + 0.001 })).toBe(false);
  });
  it("uses 3-second heartbeats above 10 km/h and 30 seconds when stationary", () => {
    expect(heartbeatInterval(11)).toBe(3000);
    expect(heartbeatInterval(0)).toBe(30000);
    expect(heartbeatInterval(10)).toBe(30000);
  });
  it("keeps interpolated movement on the street segments instead of corner-cutting", () => {
    const path = [
      point,
      { lat: point.lat, lng: point.lng + 0.002 },
      { lat: point.lat + 0.002, lng: point.lng + 0.002 },
    ];
    const interpolated = positionOnPath(path, 0.25, point);
    expect(interpolated.lat).toBe(point.lat);
    expect(interpolated.lng).toBeGreaterThan(point.lng);
    expect(interpolated.lng).toBeLessThan(point.lng + 0.002);
  });
});
