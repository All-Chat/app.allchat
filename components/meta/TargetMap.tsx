"use client";

/**
 * Map for ad locations (Leaflet; Google map when Google search is on, else OpenStreetMap), loaded only in the browser (next/dynamic in the page).
 * Plain Leaflet with our own setup/cleanup, so React's double mount in development can't break it.
 * - Every chosen place with a position gets a circle: green = included, red = excluded.
 *   Cities use their radius; PIN codes show an approximate area; states / countries a marker.
 * - "Drop a pin" mode: click the map to add a custom circle; drag its centre to move it.
 */
import "leaflet/dist/leaflet.css";
import { useEffect, useRef, useState } from "react";
import L from "leaflet";

export type MapLoc = {
  key: string;
  type: string;
  name: string;
  label?: string;
  radius?: number;
  exclude?: boolean;
  lat?: number;
  lng?: number;
};

const TILE_URL = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION = process.env.NEXT_PUBLIC_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>';

const pinIcon = (color: string) =>
  L.divIcon({
    className: "",
    iconSize: [22, 22],
    iconAnchor: [11, 11],
    html: `<div style="width:22px;height:22px;border-radius:9999px;background:${color};border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,.35);cursor:grab"></div>`,
  });
const dotIcon = (color: string) =>
  L.divIcon({
    className: "",
    iconSize: [14, 14],
    iconAnchor: [7, 7],
    html: `<div style="width:14px;height:14px;border-radius:9999px;background:${color};border:2px solid white;box-shadow:0 1px 4px rgba(0,0,0,.3)"></div>`,
  });

/** Size to draw when Meta targets a whole area without a radius. */
function drawRadiusKm(l: MapLoc) {
  if (l.type === "city" || l.type === "custom") return Number(l.radius) || (l.type === "city" ? 25 : 5);
  if (l.type === "zip") return 3;
  if (l.type === "neighborhood" || l.type === "subcity") return 2;
  return 0; // region / country: marker only
}

const placed = (l: MapLoc) => Number.isFinite(l.lat) && Number.isFinite(l.lng);
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export default function TargetMap({
  locations,
  pinMode,
  onPin,
  onMove,
  google,
  height = 340,
}: {
  locations: MapLoc[];
  pinMode: boolean;
  onPin: (lat: number, lng: number) => void;
  onMove: (index: number, lat: number, lng: number) => void;
  /** Show Google's map. undefined = not known yet */
  google?: boolean;
  height?: number;
}) {
  const [credit, setCredit] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  // Latest props for Leaflet event handlers
  const pinModeRef = useRef(pinMode);
  const onPinRef = useRef(onPin);
  const onMoveRef = useRef(onMove);
  useEffect(() => {
    pinModeRef.current = pinMode;
    onPinRef.current = onPin;
    onMoveRef.current = onMove;
  });

  // Create the map once; remove it on unmount
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const map = L.map(el, { center: [22.5, 79], zoom: 4, worldCopyJump: true, scrollWheelZoom: true });
    // Hide the "Leaflet" label; the map data credit stays (OpenStreetMap's licence requires it)
    map.attributionControl.setPrefix(false);
    layerRef.current = L.layerGroup().addTo(map);
    map.on("click", (e: L.LeafletMouseEvent) => {
      if (pinModeRef.current) onPinRef.current(e.latlng.lat, e.latlng.lng);
    });
    mapRef.current = map;
    // The box may get its size after first paint (inside a wizard step)
    const t = setTimeout(() => map.invalidateSize(), 150);
    return () => {
      clearTimeout(t);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Map pictures, and the copyright line that belongs to them
  useEffect(() => {
    const map = mapRef.current;
    if (!map || google === undefined) return;
    const tiles = google
      ? L.tileLayer("/api/meta/ads/map?type=tile&z={z}&x={x}&y={y}", { maxZoom: 20 })
      : L.tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 18 });
    tiles.addTo(map);
    if (!google) return () => void tiles.remove();
    let last = 0;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const id = ++last;
        const b = map.getBounds();
        const lng = (v: number) => Math.max(-180, Math.min(180, v)).toFixed(5);
        const lat = (v: number) => Math.max(-85, Math.min(85, v)).toFixed(5);
        const area = `zoom=${map.getZoom()}&north=${lat(b.getNorth())}&south=${lat(b.getSouth())}&east=${lng(b.getEast())}&west=${lng(b.getWest())}`;
        const d = await fetch(`/api/meta/ads/map?type=credit&${area}`).then((r) => r.json()).catch(() => null);
        if (id === last && d?.copyright) setCredit(d.copyright);
      }, 400);
    };
    map.on("moveend", refresh);
    refresh();
    return () => {
      last = -1;
      clearTimeout(timer);
      map.off("moveend", refresh);
      tiles.remove();
    };
  }, [google]);

  // Crosshair cursor while dropping a pin
  useEffect(() => {
    const el = mapRef.current?.getContainer();
    if (el) el.style.cursor = pinMode ? "crosshair" : "";
  }, [pinMode]);

  // Draw circles and markers
  useEffect(() => {
    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();
    locations.forEach((l, i) => {
      if (!placed(l)) return;
      const color = l.exclude ? "#e11d48" : "#059669";
      const km = drawRadiusKm(l);
      const pos = L.latLng(l.lat!, l.lng!);
      const circle =
        km > 0
          ? L.circle(pos, {
              radius: km * 1000,
              color,
              weight: 2,
              fillColor: color,
              fillOpacity: l.exclude ? 0.12 : 0.15,
              dashArray: l.type === "zip" || l.type === "neighborhood" || l.type === "subcity" ? "6 6" : undefined,
            }).addTo(group)
          : null;
      const label = `${l.label || l.name}${km && (l.type === "city" || l.type === "custom") ? ` · ${km} km` : ""}${l.exclude ? " · excluded" : ""}`;
      const marker = L.marker(pos, { icon: l.type === "custom" ? pinIcon(color) : dotIcon(color), draggable: l.type === "custom" })
        .bindTooltip(escapeHtml(label), { direction: "top", offset: [0, -8] })
        .addTo(group);
      if (l.type === "custom") {
        marker.on("drag", () => circle?.setLatLng(marker.getLatLng()));
        marker.on("dragend", () => {
          const p = marker.getLatLng();
          onMoveRef.current(i, p.lat, p.lng);
        });
      }
    });
  }, [locations]);

  // Zoom to the places when one is added or removed (not while dragging)
  const fitKey = locations
    .filter(placed)
    .map((l) => `${l.type}:${l.key}`)
    .join("|");
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const pts = locations.filter(placed);
    if (!pts.length) return;
    const bounds = L.latLngBounds([]);
    for (const l of pts) {
      const km = drawRadiusKm(l);
      const ll = L.latLng(l.lat!, l.lng!);
      if (km > 0) bounds.extend(ll.toBounds(km * 2000));
      else bounds.extend(ll);
    }
    map.fitBounds(bounds.pad(0.15), { maxZoom: 12, animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitKey]);

  const hasPlaces = locations.some(placed);
  return (
    <div
      className="relative isolate z-0 overflow-hidden rounded-2xl border border-slate-200 [&_.leaflet-control-attribution]:!bg-white/60 [&_.leaflet-control-attribution]:!px-1.5 [&_.leaflet-control-attribution]:!text-[9px] [&_.leaflet-control-attribution]:!text-slate-400 [&_.leaflet-control-attribution_a]:!text-slate-400"
      style={{ height }}
    >
      <div ref={boxRef} className="h-full w-full" />
      {google && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-[450] flex items-end justify-between gap-3 px-2 pb-1 text-slate-700">
          <span translate="no" className="text-sm font-semibold [text-shadow:0_0_3px_#fff,0_0_3px_#fff]">Google Maps</span>
          {credit && <span className="bg-white/80 px-1 text-[10px]">{credit}</span>}
        </div>
      )}
      {pinMode && (
        <div className="pointer-events-none absolute left-1/2 top-3 z-[500] -translate-x-1/2 rounded-full bg-slate-900/85 px-3 py-1.5 text-xs font-semibold text-white shadow">
          Click anywhere on the map to drop a pin
        </div>
      )}
      {!hasPlaces && !pinMode && (
        <div className="pointer-events-none absolute inset-x-0 bottom-8 z-[500] mx-auto w-fit rounded-full bg-white/90 px-3 py-1.5 text-xs text-slate-600 shadow">
          Places you add appear here. Use “Drop a pin” to target an exact area.
        </div>
      )}
    </div>
  );
}
