import { ArrowUpRight, ShieldCheck, Trash2, Users, Zap } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { useHabits } from "@/lib/mobility/habits";
import type { Place } from "@/lib/mobility/geo";

export function HabitSuggestions({ onGo }: { onGo: (place: Place) => void }) {
  const habits = useHabits();
  return (
    <div className="space-y-3 border-b border-border px-1 pb-4 pt-1">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
          <Zap className="h-4 w-4 text-primary" /> Your next stop
        </h3>
        <Button asChild variant="secondary" size="sm">
          <Link to="/squad">
            <Users /> Meet your Squad
          </Link>
        </Button>
      </div>
      {habits.enabled ? (
        <>
          {habits.predictions.length > 0 ? (
            habits.predictions.map((place) => (
              <Button
                key={place.id}
                variant="outline"
                className="h-auto w-full justify-between gap-3 py-3 text-left"
                onClick={() => onGo(place)}
              >
                <span className="min-w-0">
                  <span className="block truncate font-bold">{place.name}</span>
                  <span className="block text-xs font-normal text-muted-foreground">
                    Based on your usual trips
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-primary">
                  Go now <ArrowUpRight />
                </span>
              </Button>
            ))
          ) : (
            <p className="text-xs text-muted-foreground">
              No usual trips yet. Your suggestions will appear after you open trip details.
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5" /> Only on this device
            </span>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Turn off suggestions and erase history"
              onClick={() => void habits.update(false)}
            >
              <Trash2 /> Erase & turn off
            </Button>
          </div>
        </>
      ) : (
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs leading-relaxed text-muted-foreground">
            Usual places, ready when you are. No GPS history, no cloud sync.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={!habits.ready || habits.error}
            onClick={() => void habits.update(true)}
          >
            Enable suggestions
          </Button>
        </div>
      )}
      {habits.error && (
        <p role="status" className="text-xs text-destructive">
          This browser cannot save private suggestions.
        </p>
      )}
    </div>
  );
}
