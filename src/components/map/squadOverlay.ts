import type { Map as MLMap, Marker, GeoJSONSource } from "maplibre-gl";
import { distanceM, type LatLng } from "@/lib/mobility/geo";
import type { SquadMapPerson } from "@/lib/mobility/squad";

/** Street-linear distance interpolation avoids cutting across buildings at corners. */
export function positionOnPath(path: LatLng[], fraction: number, fallback: LatLng): LatLng {
  const lengths = path.slice(1).map((b, i) => {
    const a = path[i];
    return a ? distanceM(a, b) : 0;
  });
  let remaining = lengths.reduce((s, d) => s + d, 0) * Math.max(0, Math.min(1, fraction));
  for (let i = 0; i < lengths.length; i++) {
    const length = lengths[i] ?? 0;
    const a = path[i];
    const b = path[i + 1];
    if (!a || !b) continue;
    if (remaining <= length) {
      const t = length > 0 ? remaining / length : 0;
      return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
    }
    remaining -= length;
  }
  return path.at(-1) ?? fallback;
}

export function makeSquadOverlay(
  map: MLMap,
  MarkerClass: typeof Marker,
  onPick: (id: string) => void,
) {
  const markers = new Map<
    string,
    { marker: Marker; label: HTMLSpanElement; element: HTMLButtonElement }
  >();
  let routeKey = "";
  let elapsed = 0;
  let previousNow = 0;
  let previousPlaying = false;
  let previousPeople: SquadMapPerson[] | null = null;
  let previousTheme = "";
  let pendingData: {
    type: "FeatureCollection";
    features: {
      type: "Feature";
      properties: { color: string };
      geometry: { type: "LineString"; coordinates: number[][] };
    }[];
  } | null = null;
  return {
    update(people: SquadMapPerson[], playing: boolean, now: number) {
      const theme = document.documentElement.className;
      if (people !== previousPeople || theme !== previousTheme) {
        const nextKey = JSON.stringify(people.map((p) => [p.id, p.path, p.approximate]));
        if (nextKey !== routeKey) {
          routeKey = nextKey;
          elapsed = 0;
        }
        const colors = getComputedStyle(document.documentElement);
        const features = people
          .filter((p) => p.path.length > 1 && !p.approximate)
          .map((p) => ({
            type: "Feature" as const,
            properties: {
              color: colors
                .getPropertyValue(
                  p.tone === "primary"
                    ? "--squad-blue"
                    : p.tone === "mint"
                      ? "--squad-mint"
                      : "--squad-rose",
                )
                .trim(),
            },
            geometry: {
              type: "LineString" as const,
              coordinates: p.path.map((point) => [point.lng, point.lat]),
            },
          }));
        pendingData = { type: "FeatureCollection", features };
        previousPeople = people;
        previousTheme = theme;
      }
      if (playing && previousPlaying && previousNow > 0)
        elapsed += Math.min(100, now - previousNow);
      previousNow = now;
      previousPlaying = playing;
      const progress = Math.min(1, elapsed / 90_000);
      if (pendingData && map.isStyleLoaded()) {
        const data = pendingData;
        const source = map.getSource("squad-routes") as GeoJSONSource | undefined;
        // Source updates only when the routes or theme change, not at animation frequency.
        if (source) source.setData(data);
        else {
          map.addSource("squad-routes", { type: "geojson", data });
          map.addLayer({
            id: "squad-routes",
            type: "line",
            source: "squad-routes",
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": ["get", "color"], "line-width": 5, "line-opacity": 0.8 },
          });
        }
        pendingData = null;
      }
      for (const [id, item] of markers)
        if (!people.some((p) => p.id === id)) {
          item.marker.remove();
          markers.delete(id);
        }
      people.forEach((person) => {
        let item = markers.get(person.id);
        if (!item) {
          const element = document.createElement("button");
          element.type = "button";
          element.className = `squad-avatar squad-avatar-${person.tone}`;
          element.setAttribute("aria-label", `View ${person.name}'s meetup plan`);
          const face = document.createElement("span");
          face.className = "squad-avatar-face";
          face.textContent = person.initials;
          const label = document.createElement("span");
          label.className = "squad-avatar-label";
          element.append(face, label);
          element.addEventListener("click", (e) => {
            e.stopPropagation();
            onPick(person.id);
          });
          item = {
            element,
            label,
            marker: new MarkerClass({ element, anchor: "bottom" })
              .setLngLat([person.position.lng, person.position.lat])
              .addTo(map),
          };
          markers.set(person.id, item);
        }
        item.label.textContent = `${person.name} · ${person.status}`;
        item.element.classList.toggle("squad-avatar-approximate", person.approximate);
        const position = person.path.length
          ? positionOnPath(person.path, progress, person.position)
          : person.position;
        item.marker.setLngLat([position.lng, position.lat]);
      });
    },
    remove() {
      markers.forEach((item) => item.marker.remove());
      markers.clear();
    },
  };
}
