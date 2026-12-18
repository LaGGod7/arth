"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as LeafletMap } from "leaflet";

import type { ScoredBranch } from "@/lib/branch-ranking";
import { groupMarkers, markerSize, withinRadius } from "@/lib/branch-map";
import { supportLabels } from "@/lib/scheme-support";

interface BranchMapProps {
  branches: ScoredBranch[];
  radiusKm: number;
  centerLat: number;
  centerLng: number;
  centerLabel?: string;
}

const INR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function scoreColor(score: number): string {
  if (score >= 60) return "#0d9488";
  if (score >= 40) return "#2563eb";
  return "#ea580c";
}

function scoreLabel(score: number): string {
  if (score >= 60) return "Excellent";
  if (score >= 40) return "Good";
  return "Fair";
}

function createPopup(branch: ScoredBranch) {
  const popup = document.createElement("div");
  popup.style.cssText = "font-family:Arial,sans-serif;min-width:220px;line-height:1.5";

  const title = document.createElement("div");
  title.style.cssText = "font-size:15px;font-weight:700;color:#0f172a;margin-bottom:4px";
  title.textContent = branch.name;
  popup.append(title);

  const address = document.createElement("div");
  address.style.cssText = "font-size:12px;color:#64748b;margin-bottom:8px";
  address.textContent = [branch.addressLine, branch.pincode].filter(Boolean).join(" ");
  popup.append(address);
  if (branch.schemeSupport && branch.schemeSupport.status !== "UNKNOWN") {
    const support = document.createElement("p");
    support.textContent = supportLabels[branch.schemeSupport.status];
    popup.append(support);
  }

  if (branch.directorySource) {
    const info = document.createElement("p");
    info.textContent = `${branch.distanceKm} km straight-line distance. Mapped bank; contact branch before travelling.`;
    popup.append(info);
    const directions = document.createElement("a");
    directions.href = `https://www.google.com/maps/dir/?api=1&destination=${branch.latitude},${branch.longitude}`;
    directions.target = "_blank";
    directions.rel = "noopener noreferrer";
    directions.textContent = "Get directions";
    popup.append(directions);
    return popup;
  }

  const details = document.createElement("dl");
  details.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:4px 12px;font-size:12px";
  const rows = [
    ["Distance", `${branch.distanceKm} km`],
    ["Score", `${branch.score.toFixed(1)} — ${scoreLabel(branch.score)}`],
    ["Available funds", branch.availableFundAmount == null ? "N/A" : INR.format(branch.availableFundAmount)],
    ["NPA", branch.npaPercentage == null ? "N/A" : `${branch.npaPercentage.toFixed(1)}%`],
    ["Type", branch.type.replaceAll("_", " ")],
  ];

  for (const [label, value] of rows) {
    const term = document.createElement("dt");
    term.style.color = "#64748b";
    term.textContent = label;
    const description = document.createElement("dd");
    description.style.cssText = "font-weight:600;color:#0f172a;margin:0";
    description.textContent = value;
    details.append(term, description);
  }
  popup.append(details);
  return popup;
}

export function BranchMap({ branches, radiusKm, centerLat, centerLng, centerLabel = "Search center" }: BranchMapProps) {
  const [showAlternatives, setShowAlternatives] = useState(false);
  const nearby = useMemo(() => withinRadius(branches, radiusKm), [branches, radiusKm]);
  const outsideCount = branches.length - nearby.length;
  const visible = showAlternatives ? branches : nearby;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let disposed = false;

    async function initializeMap() {
      if (!containerRef.current) return;
      const L = (await import("leaflet")).default;
      if (disposed || !containerRef.current) return;

      mapRef.current?.remove();
      const map = L.map(containerRef.current, { scrollWheelZoom: true }).setView(
        [centerLat, centerLng],
        13,
      );
      mapRef.current = map;

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        maxZoom: 19,
      }).addTo(map);

      const locationPopup = document.createElement("div");
      locationPopup.style.cssText = "text-align:center;font-weight:600;color:#0f172a";
      locationPopup.textContent = centerLabel;
      L.circleMarker([centerLat, centerLng], {
        radius: 10,
        color: "#dc2626",
        fillColor: "#ef4444",
        fillOpacity: 0.9,
        weight: 2,
      }).addTo(map).bindPopup(locationPopup);

      const bounds = L.latLngBounds([[centerLat, centerLng]]);
      for (const branch of visible) bounds.extend([branch.latitude, branch.longitude]);
      if (visible.length) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 17, animate: false });

      const markers = L.layerGroup().addTo(map);
      function drawMarkers() {
        markers.clearLayers();
        const groups = groupMarkers(visible, b => map.project([b.latitude, b.longitude]));
        for (const group of groups) {
          const branch = group[0];
          const multiple = group.length > 1;
          const color = multiple ? "#0f172a" : branch.directorySource ? "#2563eb" : scoreColor(branch.score);
          const label = multiple ? group.length : branch.directorySource ? "B" : Math.round(branch.score);
          const icon = L.divIcon({
            className: "",
            html: `<div style="display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:${color};color:white;font-weight:700;font-size:13px;box-shadow:0 2px 8px rgba(0,0,0,.25);border:2px solid white">${label}</div>`,
            iconSize: [markerSize, markerSize],
          });
          const title = multiple ? `${group.length} branches` : branch.name;
          L.marker([branch.latitude, branch.longitude], { icon, title }).addTo(markers)
            .bindPopup(() => {
              const content = document.createElement("div");
              for (const item of group) {
                if (content.childElementCount) content.append(document.createElement("hr"));
                content.append(createPopup(item));
              }
              return content;
            }, { maxHeight: 230 });
        }
      }
      drawMarkers();
      map.on("zoomend", drawMarkers);
    }

    void initializeMap().catch(() => setError(true));
    return () => {
      disposed = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [visible, centerLat, centerLng, centerLabel]);

  if (error) {
    return (
      <div className="grid min-h-[420px] place-items-center rounded-2xl border border-red-200 bg-red-50 p-8 text-center text-sm text-red-800">
        Failed to load the map. Please reload the page.
      </div>
    );
  }

  return (
    <>
      {outsideCount > 0 && (
        <label className="flex items-center gap-2 p-2 text-sm">
          <input type="checkbox" checked={showAlternatives} onChange={event => setShowAlternatives(event.target.checked)} />
          Show alternatives beyond {radiusKm} km ({outsideCount})
        </label>
      )}
      <div
        ref={containerRef}
        className="min-h-[420px] w-full rounded-2xl border border-slate-200 shadow-sm"
        style={{ zIndex: 0 }}
      />
    </>
  );
}
