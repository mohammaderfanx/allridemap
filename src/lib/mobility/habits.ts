import { useEffect, useState } from "react";
import { placeById, type Place } from "./geo";

export type Habit = { destinationId: string; weekday: number; minute: number; count: number };
type HabitState = { enabled: boolean; habits: Habit[] };
const EMPTY: HabitState = { enabled: false, habits: [] };
const CHANGE = "allride-habits-change";

export function predictDestinations(habits: Habit[], now: Date): Place[] {
  const minute = now.getHours() * 60 + now.getMinutes();
  const scores = new Map<string, number>();
  for (const habit of habits) {
    const delta = Math.abs(habit.minute - minute);
    const timeDistance = Math.min(delta, 1440 - delta);
    const score =
      (habit.count * (habit.weekday === now.getDay() ? 3 : 0.5)) / (1 + timeDistance / 30);
    scores.set(habit.destinationId, (scores.get(habit.destinationId) ?? 0) + score);
  }
  return [...scores]
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => placeById(id))
    .filter((p): p is Place => Boolean(p))
    .slice(0, 2);
}

export function learnDestination(habits: Habit[], destinationId: string, now: Date): Habit[] {
  // Only catalogue IDs are retained: never a raw address or coordinate-bearing geo ID.
  if (destinationId.startsWith("geo:") || !placeById(destinationId)) return habits;
  const weekday = now.getDay();
  const minute = Math.floor((now.getHours() * 60 + now.getMinutes()) / 30) * 30;
  const existing = habits.find(
    (h) => h.destinationId === destinationId && h.weekday === weekday && h.minute === minute,
  );
  if (existing)
    return habits.map((h) => (h === existing ? { ...h, count: Math.min(100, h.count + 1) } : h));
  return [...habits, { destinationId, weekday, minute, count: 1 }].slice(-100);
}

async function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("allride-private-habits", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("settings");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("Device storage unavailable"));
  });
}

async function readState(): Promise<HabitState> {
  const db = await openStore();
  try {
    return await new Promise((resolve, reject) => {
      const req = db.transaction("settings").objectStore("settings").get("habits");
      req.onsuccess = () => {
        const raw = req.result as Partial<HabitState> | undefined;
        const habits = Array.isArray(raw?.habits)
          ? raw.habits
              .filter(
                (h) =>
                  h &&
                  typeof h.destinationId === "string" &&
                  !h.destinationId.startsWith("geo:") &&
                  Number.isInteger(h.weekday) &&
                  h.weekday >= 0 &&
                  h.weekday <= 6 &&
                  Number.isFinite(h.minute) &&
                  h.minute >= 0 &&
                  h.minute < 1440 &&
                  Number.isInteger(h.count) &&
                  h.count > 0,
              )
              .slice(-100)
          : [];
        resolve({ enabled: raw?.enabled === true, habits });
      };
      req.onerror = () => reject(new Error("Device storage unavailable"));
    });
  } finally {
    db.close();
  }
}

async function writeState(state: HabitState) {
  const db = await openStore();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("settings", "readwrite");
      tx.objectStore("settings").put(state, "habits");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(new Error("Device storage unavailable"));
      tx.onabort = () => reject(new Error("Device storage unavailable"));
    });
    window.dispatchEvent(new Event(CHANGE));
  } finally {
    db.close();
  }
}

// Serialize mutations so rapid taps cannot drop observations or resurrect erased history.
let queue: Promise<unknown> = Promise.resolve();
function mutate(fn: (s: HabitState) => HabitState) {
  const next = queue.catch(() => {}).then(async () => writeState(fn(await readState())));
  queue = next;
  return next;
}

export function recordDestination(id: string) {
  return mutate((s) =>
    s.enabled ? { ...s, habits: learnDestination(s.habits, id, new Date()) } : s,
  ).catch(() => {});
}

export function useHabits() {
  const [state, setState] = useState(EMPTY);
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let disposed = false;
    const refresh = () =>
      void readState()
        .then((s) => {
          if (!disposed) {
            setState(s);
            setReady(true);
          }
        })
        .catch(() => {
          if (!disposed) {
            setError(true);
            setReady(true);
          }
        });
    refresh();
    window.addEventListener(CHANGE, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      disposed = true;
      window.removeEventListener(CHANGE, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const update = async (enabled: boolean) => {
    try {
      await mutate((s) => (enabled ? { ...s, enabled } : EMPTY));
      setError(false);
    } catch {
      setError(true);
    }
  };
  return {
    ...state,
    ready,
    error,
    update,
    predictions: state.enabled ? predictDestinations(state.habits, new Date()) : [],
  };
}
