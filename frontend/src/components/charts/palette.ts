// Paleta validada (ver skill de dataviz): orden categórico fijo, nunca ciclado.
export const CATEGORICAL = {
  blue: "#2a78d6",
  orange: "#eb6834",
  aqua: "#1baf7a",
  yellow: "#eda100",
  magenta: "#e87ba4",
  green: "#008300",
  violet: "#4a3aa7",
  red: "#e34948",
};

// Colores de estado (reservados, nunca reutilizados como "serie 4").
export const STATUS = {
  good: "#0ca30c",
  warning: "#fab219",
  serious: "#ec835a",
  critical: "#d03b3b",
};

// Tono único de marca, para series individuales (una sola magnitud, sin necesidad de identidad categórica).
export const BRAND = {
  main: "#72a930",
  light: "#a9d977",
};

export const CHROME = {
  grid: "#e1e0d9",
  axis: "#c3c2b7",
  mutedText: "#898781",
  secondaryText: "#52514e",
};

export const PROJECT_STATUS_COLORS: Record<string, string> = {
  DRAFT: "#94a3b8",
  PLANNED: CATEGORICAL.blue,
  ACTIVE: STATUS.good,
  PAUSED: "#64748b",
  ON_HOLD: STATUS.warning,
  FINISHED: CATEGORICAL.violet,
  CANCELLED: STATUS.critical,
};

export const PROJECT_STATUS_LABELS: Record<string, string> = {
  DRAFT: "Borrador",
  PLANNED: "Planificado",
  ACTIVE: "Activo",
  PAUSED: "Pausado",
  ON_HOLD: "En espera",
  FINISHED: "Finalizado",
  CANCELLED: "Cancelado",
};

export const SEMAPHORE_COLORS: Record<string, string> = {
  GREEN: STATUS.good,
  YELLOW: STATUS.warning,
  RED: STATUS.critical,
};

export const VEHICLE_STATUS_COLORS: Record<string, string> = {
  ACTIVE: STATUS.good,
  MAINTENANCE: STATUS.warning,
  INACTIVE: "#94a3b8",
};
