import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Project } from "./types";
export function SampleMap({
  projects,
  go,
}: {
  projects: Project[];
  go: (s: string) => void;
}) {
  const host = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!host.current) return;
    const map = L.map(host.current, {
      crs: L.CRS.Simple,
      attributionControl: false,
      minZoom: -2,
      maxZoom: 3,
    }).setView([50, 50], 0);
    L.rectangle(
      [
        [0, 0],
        [100, 100],
      ],
      { color: "#98aeb3", weight: 1, fillColor: "#ebf1ef", fillOpacity: 1 },
    ).addTo(map);
    projects.forEach((p, i) => {
      const y = 20 + ((i * 31) % 65),
        x = 20 + ((i * 23) % 65);
      const marker = L.circleMarker([y, x], {
        radius: 8,
        color: "#fff",
        weight: 2,
        fillColor: "#087e78",
        fillOpacity: 1,
      }).addTo(map);
      const label = document.createElement("span");
      label.textContent = p.district;
      marker.bindTooltip(label, { permanent: true, direction: "right" });
      marker.on("click", () => go("/projects/" + p.id + "/Overview"));
    });
    map.fitBounds(
      [
        [0, 0],
        [100, 100],
      ],
      { padding: [15, 15] },
    );
    return () => {
      map.remove();
    };
  }, [projects, go]);
  return (
    <section className="panel">
      <h2>Sample site map</h2>
      <p className="muted">
        Offline schematic positions only — not geographic coordinates. Select a
        site or use the project table.
      </p>
      <div
        ref={host}
        className="map"
        aria-label="Schematic map of fictional projects"
      />
    </section>
  );
}
