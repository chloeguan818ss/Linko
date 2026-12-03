"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { SaveCard } from "@/components/save-card";
import { EmptyState, ErrorState, ListLoading } from "@/components/states";
import { loadGoogleMaps, SAN_DIEGO } from "@/lib/google-maps";
import { CARD_COLUMNS, type SaveCardData } from "@/lib/saves";
import { createClient } from "@/lib/supabase/client";

/** One place of a save (item_places), with the save it belongs to. A save with several places gets several pins. */
export type MapPlace = {
  id: string;
  name: string;
  activity: string | null;
  when_text: string | null;
  latitude: number | null;
  longitude: number | null;
  location_confirmed: boolean;
  item: SaveCardData;
};

type PlaceRow = Omit<MapPlace, "item"> & { saved_item_id: string };

export function mapData(items: SaveCardData[], places: PlaceRow[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const all: MapPlace[] = [];
  for (const p of places) {
    const item = byId.get(p.saved_item_id);
    if (item) all.push({ id: p.id, name: p.name, activity: p.activity, when_text: p.when_text, latitude: p.latitude, longitude: p.longitude, location_confirmed: p.location_confirmed, item });
  }
  const pinned = all.filter((p) => p.location_confirmed && p.latitude !== null && p.longitude !== null);
  // Saves with a place still to confirm or find, or a place save with no place at all.
  const withPlaces = new Set(all.map((p) => p.item.id));
  const needsLocation = items.filter((i) => all.some((p) => p.item.id === i.id && !p.location_confirmed) || (i.category === "place" && !withPlaces.has(i.id)));
  return { pinned, needsLocation };
}

export function MapScreen({ apiKey, mapId }: { apiKey: string | null; mapId: string }) {
  const [data, setData] = useState<{ pinned: MapPlace[]; needsLocation: SaveCardData[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<MapPlace | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const db = createClient();
    const [items, places] = await Promise.all([
      db.from("saved_items_view").select(CARD_COLUMNS).order("saved_at", { ascending: false }),
      db.from("item_places").select("id, saved_item_id, name, activity, when_text, latitude, longitude, location_confirmed").order("position"),
    ]);
    if (items.error || places.error) return setError("Could not load your places.");
    const list = ((items.data ?? []) as SaveCardData[]).filter((i) => i.plan_status !== "dismissed");
    setData(mapData(list, places.data ?? []));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load
    void load();
  }, [load]);

  const pinned = data?.pinned ?? [];
  const needsLocation = data?.needsLocation ?? [];

  return (
    <div>
      <h1 className="sr-only">Map</h1>
      {error ? (
        <ErrorState message={error} onRetry={load} />
      ) : data === null ? (
        <ListLoading rows={1} label="Loading places" />
      ) : (
        <>
          {needsLocation.length > 0 ? (
            <section aria-labelledby="needs-location" className="mb-3">
              <h2 id="needs-location" className="text-sm font-semibold text-neutral-700">
                Needs a location ({needsLocation.length})
              </h2>
              <ul className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-1">
                {needsLocation.map((p) => (
                  <li key={p.id} className="shrink-0">
                    <Link href={`/items/${p.id}`} className="flex min-h-11 max-w-56 items-center rounded-full border border-neutral-300 px-4 text-sm">
                      <span className="truncate">{p.place_name ?? p.summary ?? p.title ?? "Place"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {apiKey ? (
            <GoogleMap apiKey={apiKey} mapId={mapId} pins={pinned} onSelect={setSelected} />
          ) : (
            <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-700" role="note">
              The map is not available right now. Your confirmed places are listed below.
            </div>
          )}

          {selected ? (
            <div className="mt-3">
              <PlaceLine place={selected} />
              <SaveCard item={selected.item} />
            </div>
          ) : null}

          {pinned.length === 0 ? (
            <div className="mt-3">
              <EmptyState title="No places on the map yet" body="Confirm a place's location from its save to pin it here." />
            </div>
          ) : !apiKey ? (
            <ul className="mt-3 space-y-3">
              {pinned.map((p) => (
                <li key={p.id}>
                  <PlaceLine place={p} />
                  <SaveCard item={p.item} />
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </div>
  );
}

function PlaceLine({ place }: { place: MapPlace }) {
  return (
    <p className="mb-1 text-sm font-medium text-neutral-800">
      {place.activity ? `${place.activity} at ${place.name}` : place.name}
      {place.when_text ? <span className="font-normal text-neutral-600"> · {place.when_text}</span> : null}
    </p>
  );
}

function GoogleMap({ apiKey, mapId, pins, onSelect }: { apiKey: string; mapId: string; pins: MapPlace[]; onSelect: (p: MapPlace) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const markers: google.maps.marker.AdvancedMarkerElement[] = [];
    (async () => {
      try {
        await loadGoogleMaps(apiKey);
        const [{ Map }, { AdvancedMarkerElement }, { LatLngBounds }] = await Promise.all([
          google.maps.importLibrary("maps") as Promise<google.maps.MapsLibrary>,
          google.maps.importLibrary("marker") as Promise<google.maps.MarkerLibrary>,
          google.maps.importLibrary("core") as Promise<google.maps.CoreLibrary>,
        ]);
        if (cancelled || !box.current) return;
        const map = new Map(box.current, { center: SAN_DIEGO, zoom: 11, mapId, disableDefaultUI: true, zoomControl: true, gestureHandling: "greedy" });
        const bounds = new LatLngBounds();
        for (const p of pins) {
          const position = { lat: p.latitude!, lng: p.longitude! };
          const marker = new AdvancedMarkerElement({ map, position, title: p.activity ? `${p.activity} at ${p.name}` : p.name, gmpClickable: true });
          marker.addListener("gmp-click", () => onSelect(p));
          markers.push(marker);
          bounds.extend(position);
        }
        if (pins.length === 1) {
          map.setCenter(bounds.getCenter());
          map.setZoom(15);
        } else if (pins.length > 1) {
          map.fitBounds(bounds, 48);
        }
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      for (const m of markers) m.map = null;
    };
  }, [apiKey, mapId, pins, onSelect]);

  if (failed) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-700" role="alert">
        The map could not load. Check your connection and try again.
      </div>
    );
  }
  return <div ref={box} className="h-[60dvh] min-h-80 w-full overflow-hidden rounded-2xl border border-neutral-200 bg-neutral-100" aria-label="Map of your places" />;
}
