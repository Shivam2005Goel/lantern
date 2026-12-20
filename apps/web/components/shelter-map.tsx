"use client";

import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { STATUS_COLORS } from "@/components/status-chip";
import type { Placed, Position } from "@/lib/nearby";

// MapLibre finds its worker next to its own file, which after bundling is a Next chunk; point it at the real file.
maplibregl.setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);

const KEY = process.env.NEXT_PUBLIC_LOCATION_API_KEY ?? "";
// Spec 04: dark style, India's official borders. Only tiles are billed.
const STYLE = `https://maps.geo.ap-south-1.amazonaws.com/v2/styles/Standard/descriptor?key=${KEY}&color-scheme=Dark&political-view=IND`;
// Cost control: the map can't leave Delhi or zoom out far enough to pull tiles for the country.
const DELHI: [[number, number], [number, number]] = [[76.8, 28.38], [77.4, 28.9]];
const DELHI_CENTRE: [number, number] = [77.21, 28.63];

/** A polygon approximating a circle of `km` around a point, for the radius ring. */
function ring(at: Position, km: number) {
  const points = Array.from({ length: 65 }, (_, i) => {
    const a = (i / 64) * 2 * Math.PI;
    return [at.lng + (km / (111.32 * Math.cos((at.lat * Math.PI) / 180))) * Math.cos(a), at.lat + (km / 110.57) * Math.sin(a)];
  });
  return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [points] } };
}

export default function ShelterMap({
  shelters,
  position,
  radiusKm,
  onSelect,
  route,
  stops,
}: {
  shelters: Placed[];
  position: Position | null;
  radiusKm: number | null;
  onSelect: (shelterId: string) => void;
  route: [number, number][] | null;
  stops?: { n: number; lat: number; lng: number; kind: "hotspot" | "shelter" }[] | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const pins = useRef(new Map<string, { marker: maplibregl.Marker; el: HTMLButtonElement; face: HTMLSpanElement }>());
  const me = useRef<maplibregl.Marker | null>(null);
  const [ready, setReady] = useState(false);
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);

  // Create the map once.
  useEffect(() => {
    if (!box.current) return;
    const m = new maplibregl.Map({
      container: box.current,
      style: STYLE,
      center: DELHI_CENTRE,
      zoom: 12,
      minZoom: 10,
      maxZoom: 17,
      maxBounds: DELHI,
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    m.on("load", () => {
      m.addSource("radius", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "radius-fill", type: "fill", source: "radius", paint: { "fill-color": "#60a5fa", "fill-opacity": 0.08 } });
      m.addLayer({ id: "radius-line", type: "line", source: "radius", paint: { "line-color": "#60a5fa", "line-width": 1.5 } });
      m.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      m.addLayer({ id: "route-line", type: "line", source: "route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#22d3ee", "line-width": 5 } });
      setReady(true);
    });
    map.current = m;
    const current = pins.current;
    return () => {
      m.remove();
      map.current = null;
      current.clear();
      me.current = null;
    };
  }, []);

  // Shelter pins: created once, then recoloured in place on each refresh (no tile reload).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const seen = new Set<string>();
    for (const s of shelters) {
      seen.add(s.shelterId);
      let pin = pins.current.get(s.shelterId);
      if (!pin) {
        const el = document.createElement("button");
        el.type = "button";
        el.dataset.shelterPin = s.shelterId;
        el.style.zIndex = "1"; // above the volunteer's dot when standing at a shelter
        const face = document.createElement("span"); // MapLibre owns the marker element's classes, so style a child
        el.append(face);
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          select.current(s.shelterId);
        });
        pin = { el, face, marker: new maplibregl.Marker({ element: el }).setLngLat([s.lng, s.lat]).addTo(m) };
        pins.current.set(s.shelterId, pin);
      }
      const beds = s.shown === "beds_free" || s.shown === "few_left" ? String(s.availableBeds ?? "") : "–";
      pin.face.className = `flex size-11 items-center justify-center rounded-full border-2 border-black text-base font-bold shadow-lg ${STATUS_COLORS[s.shown]}`;
      pin.face.textContent = beds;
      pin.el.setAttribute("aria-label", `${s.name}: ${beds}`);
    }
    for (const [id, pin] of pins.current) {
      if (!seen.has(id)) {
        pin.marker.remove();
        pins.current.delete(id);
      }
    }
  }, [shelters]);

  // The volunteer's dot and radius ring.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    {
      if (position) {
        if (!me.current) {
          const dot = document.createElement("div");
          dot.dataset.volunteerDot = "";
          dot.className = "size-5 rounded-full border-2 border-white bg-blue-500 shadow-lg";
          me.current = new maplibregl.Marker({ element: dot }).setLngLat([position.lng, position.lat]).addTo(m);
          m.jumpTo({ center: [position.lng, position.lat], zoom: 13 });
        } else me.current.setLngLat([position.lng, position.lat]);
      }
      const src = m.getSource("radius") as maplibregl.GeoJSONSource | undefined;
      src?.setData({ type: "FeatureCollection", features: position && radiusKm ? [ring(position, radiusKm)] : [] });
    }
  }, [position, radiusKm, ready]);

  // Spec 07: numbered patrol stops; shelters get a small number beside their pin, outreach points a purple dot.
  const stopMarkers = useRef<maplibregl.Marker[]>([]);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    for (const mk of stopMarkers.current) mk.remove();
    stopMarkers.current = (stops ?? []).map((s) => {
      const el = document.createElement("div");
      el.dataset.patrolStop = String(s.n);
      el.style.zIndex = "2";
      el.className = `flex items-center justify-center rounded-full border-2 border-black font-bold shadow-lg ${s.kind === "hotspot" ? "size-8 bg-violet-500 text-white" : "size-6 bg-white text-sm text-black"}`;
      el.textContent = String(s.n);
      return new maplibregl.Marker({ element: el, offset: s.kind === "shelter" ? [18, -18] : [0, 0] }).setLngLat([s.lng, s.lat]).addTo(m);
    });
  }, [stops]);

  // Spec 05: the route to the held shelter, fitted into view.
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    (m.getSource("route") as maplibregl.GeoJSONSource | undefined)?.setData({
      type: "FeatureCollection",
      features: route?.length ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route } }] : [],
    });
    if (route && route.length > 1) {
      const b = route.reduce((acc, p) => acc.extend(p), new maplibregl.LngLatBounds(route[0], route[0]));
      m.fitBounds(b, { padding: 48, maxZoom: 16, duration: 0 });
      box.current?.scrollIntoView({ block: "end" }); // the hold card and filters push the map below the fold on a phone
    }
  }, [route, ready]);

  return <div ref={box} data-route-points={route?.length ?? 0} className="h-[60vh] min-h-80 w-full overflow-hidden rounded-3xl border border-white/12 shadow-[0_18px_48px_-12px_rgba(0,0,0,0.75)] lg:h-[72vh]" />;
}
