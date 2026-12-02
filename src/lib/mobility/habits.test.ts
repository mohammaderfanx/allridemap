import { describe, expect, it } from "vitest";
import { learnDestination, predictDestinations } from "./habits";

describe("device-only habits", () => {
  it("never retains raw address or GPS IDs", () => {
    expect(learnDestination([], "geo:48.7,9.1,Home", new Date(2026, 11, 2, 8, 15))).toEqual([]);
  });
  it("retains weekday/time aggregates, not a detailed location timeline", () => {
    const learned = learnDestination([], "uni", new Date(2026, 11, 2, 8, 15));
    expect(learned).toEqual([{ destinationId: "uni", weekday: 3, minute: 480, count: 1 }]);
  });
  it("returns at most the top two recurring destinations", () => {
    const now = new Date(2026, 11, 2, 8, 15);
    const habits = [
      { destinationId: "uni", weekday: 3, minute: 480, count: 8 },
      { destinationId: "hbf", weekday: 3, minute: 480, count: 5 },
      { destinationId: "arena", weekday: 5, minute: 1170, count: 2 },
    ];
    expect(predictDestinations(habits, now).map((p) => p.id)).toEqual(["uni", "hbf"]);
  });
});
