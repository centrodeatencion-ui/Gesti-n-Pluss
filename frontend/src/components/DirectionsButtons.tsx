import { googleMapsDirectionsUrl, wazeUrl } from "../utils/mapLinks";

export function DirectionsButtons({ lat, lng, className }: { lat?: number | null; lng?: number | null; className?: string }) {
  if (lat == null || lng == null) return null;
  return (
    <div className={`flex gap-2 ${className ?? ""}`}>
      <a
        href={googleMapsDirectionsUrl(lat, lng)}
        target="_blank"
        rel="noreferrer"
        className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-blue-700"
      >
        🗺️ Google Maps
      </a>
      <a
        href={wazeUrl(lat, lng)}
        target="_blank"
        rel="noreferrer"
        className="flex-1 rounded-lg bg-sky-500 px-3 py-2 text-center text-xs font-semibold text-white hover:bg-sky-600"
      >
        🚗 Waze
      </a>
    </div>
  );
}
