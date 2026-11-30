import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Project } from "../api/types";
import { SEMAPHORE_COLORS } from "./charts/palette";
import { STATUS_LABEL_MAP } from "./Semaphore";

const DEFAULT_CENTER: [number, number] = [-90.5069, 14.6349]; // Ciudad de Guatemala
const NEUTRAL_COLOR = "#64748b";

type ProjectFeatureProps = {
  id: string;
  name: string;
  code: string;
  clientName: string;
  status: string;
  progress: number;
  semaphoreColor: string | null;
};

function toGeoJson(projects: Project[]): GeoJSON.FeatureCollection<GeoJSON.Point, ProjectFeatureProps> {
  return {
    type: "FeatureCollection",
    features: projects
      .filter((p) => p.locationLat != null && p.locationLng != null)
      .map((p) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [p.locationLng as number, p.locationLat as number] },
        properties: {
          id: p.id,
          name: p.name,
          code: p.code,
          clientName: p.client?.name ?? "",
          status: p.status,
          progress: Number(p.accumulatedProgressPercent),
          semaphoreColor: p.semaphore?.color ?? null,
        },
      })),
  };
}

export function ProjectsMap({ projects }: { projects: Project[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: "https://tiles.openfreemap.org/styles/positron",
      center: DEFAULT_CENTER,
      zoom: 6,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl(), "top-right");

    // El contenedor vive dentro de una pestaña que se monta bajo demanda; su tamaño
    // final a veces se asienta un instante despues de crear el mapa, dejando el canvas
    // desincronizado. Forzamos un resize en el siguiente frame para evitar un mapa en blanco.
    requestAnimationFrame(() => map.resize());

    map.on("load", () => {
      map.addSource("projects", {
        type: "geojson",
        data: toGeoJson(projects),
        cluster: true,
        clusterMaxZoom: 14,
        clusterRadius: 50,
      });

      map.addLayer({
        id: "clusters",
        type: "circle",
        source: "projects",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": "#d03b3b",
          "circle-radius": ["step", ["get", "point_count"], 18, 10, 24, 30, 30],
          "circle-stroke-width": 3,
          "circle-stroke-color": "#fecaca",
        },
      });

      map.addLayer({
        id: "cluster-count",
        type: "symbol",
        source: "projects",
        filter: ["has", "point_count"],
        layout: {
          "text-field": "{point_count_abbreviated}",
          "text-font": ["Noto Sans Bold"],
          "text-size": 13,
        },
        paint: { "text-color": "#ffffff" },
      });

      map.addLayer({
        id: "unclustered-point",
        type: "circle",
        source: "projects",
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": [
            "match",
            ["get", "semaphoreColor"],
            "GREEN",
            SEMAPHORE_COLORS.GREEN,
            "YELLOW",
            SEMAPHORE_COLORS.YELLOW,
            "RED",
            SEMAPHORE_COLORS.RED,
            NEUTRAL_COLOR,
          ],
          "circle-radius": 10,
          "circle-stroke-width": 3,
          "circle-stroke-color": "#ffffff",
        },
      });

      // Ajustar el zoom para que quepan todos los proyectos, sin importar qué tan lejos estén.
      map.resize();
      const features = toGeoJson(projects).features;
      if (features.length > 0) {
        const bounds = new maplibregl.LngLatBounds();
        features.forEach((f) => bounds.extend(f.geometry.coordinates as [number, number]));
        map.fitBounds(bounds, { padding: 60, maxZoom: 14, duration: 0 });
      }

      map.on("click", "clusters", (e: maplibregl.MapMouseEvent) => {
        const clusterFeatures = map.queryRenderedFeatures(e.point, { layers: ["clusters"] });
        const clusterId = clusterFeatures[0]?.properties?.cluster_id;
        const source = map.getSource("projects") as maplibregl.GeoJSONSource;
        if (clusterId === undefined) return;
        source.getClusterExpansionZoom(clusterId).then((zoom: number) => {
          const coords = (clusterFeatures[0].geometry as GeoJSON.Point).coordinates as [number, number];
          map.easeTo({ center: coords, zoom });
        });
      });

      map.on("click", "unclustered-point", (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
        const feature = e.features?.[0];
        if (!feature) return;
        const props = feature.properties as ProjectFeatureProps;
        const coords = (feature.geometry as GeoJSON.Point).coordinates as [number, number];

        const popupNode = document.createElement("div");
        popupNode.innerHTML = `
          <div style="font-family: system-ui, sans-serif; min-width: 180px;">
            <div style="font-weight:600;font-size:13px;color:#0f172a;margin-bottom:2px;">${escapeHtml(props.name)}</div>
            <div style="font-size:11px;color:#64748b;margin-bottom:6px;">${escapeHtml(props.code)} · ${escapeHtml(props.clientName)}</div>
            <div style="font-size:11px;color:#334155;margin-bottom:8px;">${STATUS_LABEL_MAP[props.status] ?? props.status} · ${props.progress}% de avance</div>
            <button data-project-id="${props.id}" style="width:100%;background:#72a930;color:#fff;border:none;border-radius:6px;padding:6px 10px;font-size:12px;font-weight:600;cursor:pointer;">Ver proyecto</button>
          </div>
        `;
        const button = popupNode.querySelector("button");
        button?.addEventListener("click", () => navigate(`/proyectos/${props.id}`));

        new maplibregl.Popup({ closeButton: true }).setLngLat(coords).setDOMContent(popupNode).addTo(map);
      });

      map.on("mouseenter", "clusters", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "clusters", () => (map.getCanvas().style.cursor = ""));
      map.on("mouseenter", "unclustered-point", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "unclustered-point", () => (map.getCanvas().style.cursor = ""));
    });

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Si cambian los proyectos (filtros, refetch), actualizar la fuente sin recrear el mapa.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const source = map.getSource("projects") as maplibregl.GeoJSONSource | undefined;
    if (source) source.setData(toGeoJson(projects));
  }, [projects]);

  return <div ref={containerRef} style={{ width: "100%", height: "100%" }} />;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
