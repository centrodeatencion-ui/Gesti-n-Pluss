/**
 * Interpreta lo que alguien pegue como ubicación: coordenadas sueltas
 * ("14.6349, -90.5069") o un enlace largo de Google Maps que ya contenga
 * las coordenadas (@lat,lng / ?q=lat,lng / ?ll=lat,lng). Los enlaces cortos
 * (maps.app.goo.gl) no se pueden resolver desde el navegador — en ese caso
 * se le pide al usuario abrir el enlace y copiar las coordenadas en su lugar.
 */
export function parseCoordinatesInput(raw: string): { lat: number; lng: number } | null {
  const text = raw.trim();
  if (!text) return null;

  const patterns = [
    /^(-?\d+\.?\d*)\s*,\s*(-?\d+\.?\d*)$/,
    /@(-?\d+\.?\d*),(-?\d+\.?\d*)/,
    /[?&]q=(-?\d+\.?\d*),(-?\d+\.?\d*)/,
    /[?&]ll=(-?\d+\.?\d*),(-?\d+\.?\d*)/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (isValidCoordinate(lat, lng)) return { lat, lng };
    }
  }
  return null;
}

export function isValidCoordinate(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function googleMapsDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
}

export function wazeUrl(lat: number, lng: number): string {
  return `https://waze.com/ul?ll=${lat}%2C${lng}&navigate=yes`;
}
