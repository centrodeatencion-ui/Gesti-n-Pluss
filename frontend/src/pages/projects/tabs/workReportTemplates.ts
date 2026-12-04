/**
 * Catálogo de plantillas de informe. La elige el administrador al crear el proyecto y sirve para:
 *  - Precargar el informe general (título, servicio, referencia técnica, trabajos, detalle técnico,
 *    esquema de la solución y conclusiones).
 *  - Guiar a los técnicos en su informe del día (actividades típicas y fotos que deben tomar).
 *  - Proponer las fases del proyecto con su peso.
 *
 * Se arman según los servicios que más se cotizan en Odoo (cableado y certificación, CCTV, control de
 * acceso peatonal y vehicular, fibra, gabinetes, WiFi, Starlink, audio, alarmas, ductería, fuerza).
 *
 * Formato del texto de referencia y conclusiones (lo interpreta el PDF):
 *  - Párrafos separados por una línea en blanco.
 *  - Una línea corta que termina en ":" al inicio de un bloque es un subtítulo.
 *  - Líneas que empiezan con "- " forman una lista.
 * Las normas se citan como referencia técnica; el PDF aclara que no constituyen una certificación.
 * Nada aquí inventa resultados: las mediciones se dejan como campos a llenar en el detalle técnico.
 */

export type PhotoShotCategory = "ANTES" | "DURANTE" | "DESPUES";
export type TemplateOptions = Record<string, boolean>;

export interface TemplateOption {
  key: string;
  label: string;
  description: string;
  default?: boolean;
}

export interface PhotoShot {
  category: PhotoShotCategory;
  label: string;
}

/** Fila del detalle técnico: con `value` se precarga; con `hint` solo se sugiere (vacía no sale en el PDF). */
export interface TechField {
  label: string;
  value?: string;
  hint?: string;
}

export interface ArchNode {
  title: string;
  detail: string;
}

/**
 * Equipo instalado: el técnico o la administración completa marca/modelo y número de serie.
 * `model` precargado es una sugerencia editable; `serial` siempre se llena en sitio.
 */
export interface EquipmentItem {
  name: string;
  brand?: string;
  model?: string;
  serial?: string;
  quantity?: number;
  location?: string;
}

export interface ResolvedTemplate {
  title: string;
  serviceName: string;
  referenceTitle: string;
  referenceText: string;
  worksDone: string;
  conclusions: string;
  technical: TechField[];
  /** Equipos que normalmente se instalan con esta plantilla (filas a completar con modelo y serie). */
  equipment?: EquipmentItem[];
  architecture: ArchNode[][];
  photos: PhotoShot[];
  phases: { name: string; percent: number }[];
}

export interface WorkReportTemplate {
  key: string;
  label: string;
  category: string;
  /** Para qué sirve, en dos o tres frases: se muestra en la búsqueda y en la previsualización. */
  summary: string;
  keywords: string[];
  options?: TemplateOption[];
  build: (o: TemplateOptions) => ResolvedTemplate;
}

// ---------------------------------------------------------------------------
// Utilidades para armar textos condicionales
// ---------------------------------------------------------------------------

/** Une líneas, omitiendo las condicionales que no aplican. */
const lines = (...items: (string | false | undefined)[]) => items.filter(Boolean).join("\n");
/** Une bloques (párrafos) con línea en blanco, omitiendo los que no aplican. */
const blocks = (...items: (string | false | undefined)[]) => items.filter(Boolean).join("\n\n");
const shots = (category: PhotoShotCategory, ...labels: (string | false | undefined)[]): PhotoShot[] =>
  labels.filter(Boolean).map((label) => ({ category, label: label as string }));
const only = <T,>(cond: boolean | undefined, items: T[]): T[] => (cond ? items : []);

/** Fases de una instalación Starlink (con router MikroTik). Deben sumar 100 %. */
export const STARLINK_PHASES = [
  { name: "Visita técnica y análisis de obstrucciones (app Starlink)", percent: 5 },
  { name: "Instalación de soporte o mástil para la antena", percent: 10 },
  { name: "Montaje, nivelación y orientación de la antena", percent: 15 },
  { name: "Tendido, canalización y protección del cable", percent: 15 },
  { name: "Instalación y activación del router Starlink", percent: 10 },
  { name: "Instalación y configuración del router MikroTik", percent: 15 },
  { name: "Configuración de red WiFi / LAN del cliente", percent: 5 },
  { name: "Registro de equipos (modelo y número de serie)", percent: 5 },
  { name: "Pruebas de velocidad, latencia y conectividad", percent: 10 },
  { name: "Entrega del servicio y acta de entrega firmada", percent: 10 },
];

/** Fases Starlink con administración de red Ubiquiti UniFi (UCG). Deben sumar 100 %. */
export const STARLINK_PHASES_UCG = [
  { name: "Visita técnica y análisis de obstrucciones (app Starlink)", percent: 5 },
  { name: "Instalación de soporte o mástil para la antena", percent: 10 },
  { name: "Montaje, nivelación y orientación de la antena", percent: 10 },
  { name: "Tendido, canalización y protección del cable", percent: 10 },
  { name: "Instalación y activación del router Starlink (modo bypass)", percent: 10 },
  { name: "Instalación y configuración del router MikroTik", percent: 10 },
  { name: "Instalación de UniFi Cloud Gateway (WAN, LAN, DHCP e IP pública)", percent: 10 },
  { name: "Configuración de redes LAN/WLAN y VLAN", percent: 10 },
  { name: "Reglas de firewall y políticas de navegación", percent: 5 },
  { name: "Registro de equipos (modelo y número de serie)", percent: 5 },
  { name: "Pruebas de velocidad, latencia y conectividad", percent: 5 },
  { name: "Entrega del servicio y acta de entrega firmada", percent: 10 },
];

// ---------------------------------------------------------------------------
// Catálogo
// ---------------------------------------------------------------------------

export const WORK_REPORT_TEMPLATES: WorkReportTemplate[] = [
  // ======================================================================= STARLINK
  {
    key: "starlink",
    label: "Instalación de servicio de internet satelital Starlink",
    category: "Conectividad",
    summary:
      "Instalación, activación y puesta en marcha de internet satelital Starlink: montaje de antena, canalización, router y pruebas de velocidad. Con la opción UCG agrega la administración de red corporativa Ubiquiti UniFi (gateway, VLAN, firewall e IP pública) y el esquema de la solución. Incluye la lista de equipos con modelo y número de serie (Starlink, MikroTik, UCG).",
    keywords: ["starlink", "satelital", "internet", "antena", "leo", "ubiquiti", "unifi", "ucg", "gateway", "mikrotik", "ip publica", "conectividad", "wan"],
    options: [
      {
        key: "ucg",
        label: "Incluye UniFi Cloud Gateway (UCG) Ubiquiti",
        description: "Agrega IP pública, gateway y controlador UniFi, políticas de navegación, su detalle técnico y el esquema de red corporativa.",
        default: true,
      },
    ],
    build: (o) => {
      const ucg = !!o.ucg;
      return {
        title: ucg ? "Instalación e implementación de solución de conectividad satelital y administración de red corporativa" : "Instalación de servicio de internet satelital Starlink",
        serviceName: ucg ? "Conectividad satelital Starlink + administración de red Ubiquiti UniFi" : "Conectividad satelital Starlink",
        referenceTitle: ucg ? "Conectividad satelital Starlink y administración de red Ubiquiti UniFi" : "Conectividad satelital de órbita baja (LEO) Starlink",
        referenceText: blocks(
          lines(
            "Solución implementada:",
            "- Conectividad satelital Starlink con antena estándar de alto rendimiento, en el plan de servicio indicado en el detalle técnico de la instalación.",
            ucg && "- Administración de red corporativa con Ubiquiti UniFi Cloud Gateway (UCG): gateway, firewall y gestión centralizada."
          ),
          lines(
            "Implementación del servicio de internet satelital Starlink:",
            "Se realizó la instalación, configuración y puesta en funcionamiento de un servicio de conectividad satelital mediante tecnología Starlink. La solución proporciona acceso a internet de alta velocidad mediante infraestructura satelital de órbita baja (LEO), lo que permite disponer de conectividad en ubicaciones donde las alternativas tradicionales de telecomunicaciones pueden presentar limitaciones de cobertura o de infraestructura."
          ),
          "Durante las pruebas de funcionamiento se registraron las velocidades indicadas en el detalle técnico de la instalación. Se documentan como velocidad máxima alcanzada al momento de las pruebas y no como una velocidad garantizada: el desempeño de un enlace satelital varía según la demanda en la zona de cobertura, las condiciones climáticas y las obstrucciones del entorno.",
          "La solución está orientada a garantizar conectividad para operaciones empresariales, plataformas de comunicación, sistemas de videovigilancia, acceso remoto, servicios en la nube y demás recursos que requieren disponibilidad de internet.",
          lines(
            "Buenas prácticas aplicadas en la instalación:",
            "- Verificación previa del cielo visible con la aplicación Starlink para ubicar la antena libre de obstrucciones (árboles, muros, estructuras).",
            "- Fijación de la antena en soporte o mástil firme, nivelado y anclado a la estructura, con el cable asegurado para evitar esfuerzos en el conector.",
            "- Canalización y protección del cable Starlink en su recorrido exterior e interior, respetando el radio de curvatura y sin cortar ni empalmar el cable original.",
            "- Ubicación del router en un punto ventilado, protegido y cercano a los equipos de red."
          ),
          ucg &&
            lines(
              "Dirección IP pública:",
              "Como parte de la solución se contempla la habilitación de una dirección IP pública en el servicio, que permite disponer de un punto de acceso identificable desde internet para la administración remota del gateway. La disponibilidad de una IPv4 pública depende del plan contratado y de su habilitación por el proveedor; una IP pública no es necesariamente una dirección IP estática."
            ),
          ucg &&
            lines(
              "Gateway y controlador de red Ubiquiti UniFi:",
              "Se integró un equipo Ubiquiti UniFi Cloud Gateway (UCG), encargado de la administración, gestión y control centralizado de la infraestructura de red compatible con el ecosistema UniFi. Permite administrar los componentes de la red desde una plataforma centralizada, con visibilidad sobre el estado de la red, los dispositivos conectados y el comportamiento del tráfico."
            ),
          ucg &&
            lines(
              "Funcionalidades principales:",
              "- Administración centralizada de dispositivos Ubiquiti UniFi.",
              "- Gestión y configuración de puntos de acceso inalámbricos (access points).",
              "- Administración de redes LAN y WLAN.",
              "- Segmentación de redes mediante VLAN (IEEE 802.1Q), según las necesidades de la infraestructura.",
              "- Administración de direccionamiento IP y servicios DHCP.",
              "- Configuración de reglas de firewall y políticas de seguridad.",
              "- Gestión del tráfico de navegación y control de acceso.",
              "- Supervisión de dispositivos conectados y consumo de recursos de red.",
              "- Redes corporativas y redes independientes para invitados.",
              "- Administración de la comunicación entre segmentos de red."
            ),
          ucg &&
            lines(
              "Políticas de navegación y seguridad corporativa:",
              "La plataforma permite establecer políticas de navegación y de administración del tráfico de acuerdo con los lineamientos de seguridad de la organización: controles sobre el acceso a internet, administración del tráfico por segmento de red y restricciones para determinados servicios o aplicaciones, según las capacidades del equipo y la configuración implementada. Asimismo, permite aplicar políticas orientadas a reducir accesos no autorizados y mantener un mayor control sobre las comunicaciones."
            ),
          lines(
            "Integración y puesta en funcionamiento:",
            ucg
              ? "Se integraron los componentes de conectividad y administración de red, estableciendo una infraestructura que centraliza la salida a internet, administra los dispositivos conectados y gestiona las comunicaciones de la organización. La plataforma queda preparada para integrar futuros servicios: videovigilancia IP (CCTV), redes inalámbricas corporativas, servidores, control de acceso, telefonía IP y otros recursos tecnológicos."
              : "Se activó el servicio en el plan contratado, se configuró la red del router Starlink y se verificó la navegación de los equipos del cliente. La conexión queda disponible para integrar posteriormente equipos de red administrables, redes inalámbricas corporativas o videovigilancia IP."
          )
        ),
        worksDone: lines(
          "Visita técnica y análisis de obstrucciones con la aplicación Starlink",
          "Instalación y fijación de soporte o mástil para la antena",
          "Montaje, nivelación y orientación de la antena Starlink",
          "Tendido, canalización y protección del cable Starlink",
          "Instalación y activación del router Starlink en el plan contratado",
          !ucg && "Configuración de la red WiFi del router Starlink (SSID y contraseña)",
          ucg && "Configuración del router Starlink en modo bypass hacia el gateway",
          ucg && "Instalación y configuración de UniFi Cloud Gateway (WAN, LAN y DHCP)",
          ucg && "Configuración de redes LAN/WLAN y segmentación por VLAN",
          ucg && "Configuración de reglas de firewall y políticas de navegación",
          "Pruebas de velocidad, latencia y conectividad",
          "Entrega del servicio y orientación al usuario"
        ),
        conclusions: blocks(
          ucg
            ? "Con esta instalación, la organización dispone de una solución de conectividad satelital de alta velocidad complementada con herramientas de administración y control de la red. La implementación fortalece la disponibilidad de conectividad, mejora la gestión de los recursos tecnológicos, centraliza el control del tráfico y establece una base escalable para el crecimiento de los servicios tecnológicos."
            : "Con esta instalación, el sitio dispone de conectividad satelital de alta velocidad, operativa al cierre de los trabajos y lista para integrar equipos de red adicionales.",
          lines(
            "Recomendaciones:",
            "- Mantener el área de la antena libre de nuevas obstrucciones y no cambiar su ubicación sin asesoría técnica.",
            "- Conservar el router y el cable originales; no cortar ni empalmar el cable Starlink.",
            ucg ? "- Cambiar las credenciales de administración entregadas y conservar el respaldo de la configuración UniFi." : "- Cambiar la contraseña de la red WiFi entregada y administrarla desde la aplicación Starlink.",
            "- Reportar cualquier intermitencia para su diagnóstico con las estadísticas de la aplicación Starlink."
          )
        ),
        technical: [
          { label: "Plan de servicio Starlink", hint: "p. ej. Starlink Residencial MAX" },
          { label: "Equipo satelital", value: "Antena Starlink estándar" },
          { label: "Ubicación y montaje de la antena", hint: "p. ej. Techo, mástil de 2 m" },
          { label: "Obstrucciones (aplicación Starlink)", hint: "p. ej. Sin obstrucciones" },
          { label: "Velocidad máxima de descarga en pruebas", hint: "p. ej. 400 Mbps" },
          { label: "Velocidad de subida en pruebas", hint: "p. ej. 30 Mbps" },
          { label: "Latencia en pruebas", hint: "p. ej. 30 ms" },
          // Se copian solas a la hoja de entrega y al Anexo I (con su prefijo, p. ej. /30).
          { label: "Dirección IP pública", hint: "Con su prefijo, p. ej. 190.56.10.22/30 (o «No aplica»)" },
          { label: "Puerta de enlace", hint: "p. ej. 190.56.10.21" },
          ...only(ucg, [
            { label: "Equipo de administración", value: "Ubiquiti UniFi Cloud Gateway (UCG)" },
            { label: "Administración centralizada", value: "UniFi Network" },
            { label: "Redes / VLAN configuradas", hint: "p. ej. Corporativa, Invitados, CCTV" },
            { label: "Políticas de navegación", hint: "Configuradas / Pendientes" },
          ]),
          { label: "Pruebas de conectividad", value: "Realizadas" },
          { label: "Estado del servicio", hint: "Operativo / Pendiente" },
        ],
        equipment: [
          { name: "Kit de antena Starlink", brand: "Starlink", model: "Estándar", quantity: 1, location: "Techo / mástil" },
          { name: "Router Starlink", brand: "Starlink", model: "Gen 3", quantity: 1 },
          { name: "Router MikroTik", brand: "MikroTik", model: "", quantity: 1 },
          ...only(ucg, [{ name: "UniFi Cloud Gateway", brand: "Ubiquiti", model: "UCG-Ultra", quantity: 1 }]),
        ],
        architecture: ucg
          ? [
              [{ title: "Antena satelital Starlink", detail: "Conectividad WAN · plan según contrato" }],
              [{ title: "Router Starlink", detail: "Alimentación del kit · modo bypass" }],
              [{ title: "Ubiquiti UniFi Cloud Gateway", detail: "Gateway · Firewall · Gestión de red" }],
              [
                { title: "Red corporativa", detail: "LAN · VLAN · Switches" },
                { title: "Red inalámbrica", detail: "WiFi · Access points" },
                { title: "Videovigilancia", detail: "CCTV · NVR · Cámaras IP" },
              ],
            ]
          : [
              [{ title: "Antena satelital Starlink", detail: "Conectividad WAN · plan según contrato" }],
              [{ title: "Router Starlink", detail: "WiFi · LAN · Gestión desde la aplicación" }],
              [{ title: "Equipos del cliente", detail: "Computadoras · Teléfonos · Dispositivos de red" }],
            ],
        photos: [
          ...shots("ANTES", "Ubicación propuesta para la antena", "Área de equipos antes de la instalación"),
          ...shots(
            "DURANTE",
            "Soporte o mástil instalado",
            "Antena Starlink montada y nivelada",
            "Recorrido y canalización del cable",
            "Router Starlink instalado",
            ucg && "UniFi Cloud Gateway instalado y conectado",
            ucg && "Panel UniFi Network (dispositivos y redes)",
            "Análisis de obstrucciones en la aplicación Starlink"
          ),
          ...shots("DESPUES", "Prueba de velocidad", "Vista general de la instalación terminada", "Etiqueta con número de serie del kit", "Etiqueta con serie del MikroTik", ucg && "Etiqueta con serie del UniFi Cloud Gateway"),
        ],
        // Una fase por tarea real de la instalación (suman 100 %): el técnico las marca en su reporte
        // del día y el avance del proyecto sube solo.
        phases: ucg ? STARLINK_PHASES_UCG : STARLINK_PHASES,
      };
    },
  },

  // ======================================================================= CABLEADO
  {
    key: "cableado",
    label: "Instalación de cableado estructurado (cobre Cat 6 / 6A)",
    category: "Cableado y redes",
    summary:
      "Puntos de red nuevos: canalización, tendido UTP/F-UTP, terminación en patch panel y faceplates, etiquetado y certificación con analizador de cableado. Incluye referencia ANSI/TIA-568, 569, 606 y 607.",
    keywords: ["cableado", "estructurado", "puntos de red", "utp", "cat6", "cat 6a", "siemon", "panduit", "patch panel", "certificacion", "fluke", "dsx", "faceplate", "jack"],
    options: [{ key: "cat6a", label: "Categoría 6A blindado (F/UTP)", description: "Ajusta la referencia, los trabajos y el detalle técnico a cableado categoría 6A blindado." }],
    build: (o) => {
      const cat = o.cat6a ? "categoría 6A F/UTP" : "categoría 6";
      return {
        title: "Instalación de cableado estructurado",
        serviceName: `Sistema de cableado estructurado ${cat}`,
        referenceTitle: "Sistema de cableado estructurado según ANSI/TIA-568",
        referenceText: blocks(
          "Un sistema de cableado estructurado (SCE) es la infraestructura física de telecomunicaciones que integra cables, conectores, paneles y canalizaciones de un edificio de forma ordenada, modular y normalizada. Permite transportar voz, datos, video y servicios de automatización sobre un mismo medio, con una vida útil de diseño de 15 a 20 años y soporte para varias generaciones de equipos activos.",
          lines(
            "Normas de referencia:",
            "- ANSI/TIA-568.0 y 568.1: requisitos generales y de edificios comerciales (topología en estrella, cableado horizontal y vertical, áreas de trabajo).",
            `- ANSI/TIA-568.2-D: componentes y desempeño del cableado de par trenzado balanceado (${o.cat6a ? "categoría 6A, 500 MHz" : "categoría 6, 250 MHz"}); 90 m de enlace permanente y 100 m de canal.`,
            "- ANSI/TIA-569-E: rutas y espacios (canalizaciones, bandejas, cuartos de telecomunicaciones, ocupación de tuberías y radios de curvatura).",
            "- ANSI/TIA-606-D: administración y etiquetado de puntos, paneles, gabinetes y cables.",
            "- ANSI/TIA-607-D: puesta a tierra y equipotencialidad para telecomunicaciones.",
            "- ANSI/TIA-1152-A: equipos de prueba en campo para certificación (nivel de exactitud III / IIIe / IV).",
            "- ISO/IEC 11801-1 y BICSI TDMM: prácticas internacionales de diseño e instalación."
          ),
          lines(
            "Buenas prácticas aplicadas:",
            "- Terminación de conectores con el mismo esquema de pares (T568A o T568B) en toda la instalación, conservando el trenzado hasta 13 mm del punto de terminación.",
            "- Radio mínimo de curvatura de 4 veces el diámetro exterior del cable y respeto de la tensión máxima de jalado (110 N).",
            "- Separación del cableado de datos respecto de conductores eléctricos y fuentes de interferencia electromagnética.",
            o.cat6a && "- Continuidad del blindaje de extremo a extremo y su unión a la barra de tierra del gabinete.",
            "- Ordenamiento con organizadores horizontales y verticales, amarres de velcro y holgura de servicio en gabinete."
          ),
          lines(
            "Certificación:",
            "La certificación de cada enlace con un analizador de cableado verifica mapa de cableado, longitud, pérdida de inserción, NEXT, PS-NEXT, ACR-F, pérdida de retorno y retardo de propagación, y los compara con los límites de la categoría instalada. El resultado «Aprobado» de cada punto respalda el desempeño del enlace y la garantía del fabricante del sistema."
          )
        ),
        worksDone: lines(
          "Canalización y tendido de cableado horizontal",
          `Tendido de cable ${o.cat6a ? "F/UTP categoría 6A" : "UTP categoría 6"}`,
          "Instalación de gabinete, patch panel y organizadores",
          `Instalación de faceplates y jacks RJ45 ${cat} en áreas de trabajo`,
          "Ponchado de puntos según esquema T568B",
          "Etiquetado de puntos, paneles y cables según ANSI/TIA-606",
          "Certificación de puntos de red con analizador de cableado",
          "Ordenamiento y peinado de cableado en gabinete"
        ),
        conclusions: blocks(
          "Los trabajos de cableado estructurado se ejecutaron conforme al alcance acordado, con las normas ANSI/TIA-568, 569, 606 y 607 como referencia técnica. La infraestructura queda organizada, identificada y lista para la conexión de equipos activos.",
          lines(
            "Recomendaciones:",
            "- Conservar los reportes de certificación junto con este informe.",
            "- Mantener actualizado el etiquetado ante cualquier traslado, adición o cambio.",
            "- Programar un mantenimiento preventivo anual del cuarto de telecomunicaciones."
          )
        ),
        technical: [
          { label: "Cantidad de puntos instalados", hint: "p. ej. 24 puntos (12 dobles)" },
          { label: "Categoría y tipo de cable", value: o.cat6a ? "Categoría 6A F/UTP blindado" : "Categoría 6 UTP" },
          { label: "Marca del sistema", hint: "p. ej. Siemon / Panduit" },
          { label: "Esquema de terminación", value: "T568B" },
          { label: "Patch panel / gabinete", hint: "p. ej. Patch panel 24 puertos, gabinete 9 U" },
          { label: "Equipo de certificación", hint: "p. ej. Fluke Networks DSX-8000" },
          { label: "Resultado de certificación", hint: "p. ej. 24 de 24 enlaces aprobados" },
          { label: "Nomenclatura de etiquetado", hint: "p. ej. N1-R1-P01" },
        ],
        architecture: [],
        photos: [
          ...shots("ANTES", "Área de trabajo antes de la instalación", "Gabinete o cuarto de telecomunicaciones antes"),
          ...shots("DURANTE", "Canalización y ductería instalada", "Tendido de cable", "Ponchado del patch panel", "Faceplates instalados", "Certificación en pantalla del analizador"),
          ...shots("DESPUES", "Gabinete ordenado y peinado", "Etiquetado de puntos y patch panel", "Áreas de trabajo terminadas"),
        ],
        phases: [
          { name: "Canalización y ductería", percent: 25 },
          { name: "Tendido de cable", percent: 25 },
          { name: "Terminación de puntos y gabinete", percent: 25 },
          { name: "Etiquetado y certificación", percent: 15 },
          { name: "Ordenamiento y entrega", percent: 10 },
        ],
      };
    },
  },

  // ======================================================================= PUNTOS DE RED
  {
    key: "puntos-red",
    label: "Reparación de puntos de red",
    category: "Cableado y redes",
    summary: "Mantenimiento correctivo de puntos de red sencillos o dobles: diagnóstico, cambio de jack y faceplate, reponchado, etiquetado y certificación del enlace reparado.",
    keywords: ["reparacion", "punto de red", "jack", "faceplate", "placa", "correctivo", "ponchado", "certificacion"],
    build: () => ({
      title: "Reparación de puntos de red",
      serviceName: "Mantenimiento correctivo de puntos de red",
      referenceTitle: "Importancia de un punto de red en óptimas condiciones",
      referenceText: blocks(
        "Un punto de red en óptimas condiciones garantiza la continuidad del negocio, mejora la seguridad, optimiza el rendimiento y extiende la vida útil de los equipos conectados. Un componente dañado (jack, faceplate o patch cord) genera intermitencias, renegociación de velocidad o pérdida total del enlace, con impacto directo en la productividad.",
        "La reparación se ejecuta con base en ANSI/TIA-568.2-D (terminación y desempeño del cobre), ANSI/TIA-606-D (reetiquetado del punto intervenido) y, para la verificación, ANSI/TIA-1152-A (equipos de prueba en campo).",
        lines(
          "Procedimiento aplicado:",
          "- Identificación del punto afectado y verificación del enlace con equipo de prueba.",
          "- Sustitución de faceplate y/o jack RJ45 de la misma categoría del sistema instalado.",
          "- Reterminación (ponchado) conservando el trenzado de los pares hasta el punto de conexión.",
          "- Etiquetado del punto en el área de trabajo y en el patch panel.",
          "- Certificación del enlace reparado para confirmar que cumple los parámetros de su categoría."
        )
      ),
      worksDone: lines("Identificación y diagnóstico de puntos de red a reparar", "Cambio de faceplate y jack RJ45", "Reponchado de puntos según esquema T568B", "Etiquetado de puntos reparados", "Certificación de los enlaces reparados"),
      conclusions: blocks(
        "Los puntos de red intervenidos quedan reparados, identificados y verificados al cierre de los trabajos.",
        lines("Recomendaciones:", "- Reportar cualquier intermitencia adicional para su diagnóstico con equipo de certificación.", "- Evitar tensionar los patch cords y usar cordones certificados de fábrica.")
      ),
      technical: [
        { label: "Puntos reparados", hint: "p. ej. 6 sencillos y 2 dobles" },
        { label: "Identificación de puntos", hint: "p. ej. R3A-V-111, N8-R1-D127" },
        { label: "Categoría del sistema", value: "Categoría 6" },
        { label: "Equipo de prueba", hint: "p. ej. Fluke Networks DSX-8000" },
        { label: "Resultado de las pruebas", hint: "p. ej. 8 de 8 enlaces aprobados" },
      ],
      architecture: [],
      photos: [
        ...shots("ANTES", "Punto de red dañado", "Prueba con falla"),
        ...shots("DURANTE", "Reponchado del jack"),
        ...shots("DESPUES", "Punto reparado y etiquetado", "Prueba aprobada"),
      ],
      phases: [
        { name: "Diagnóstico", percent: 20 },
        { name: "Reparación de puntos", percent: 50 },
        { name: "Etiquetado y certificación", percent: 30 },
      ],
    }),
  },

  // ======================================================================= FIBRA
  {
    key: "fibra",
    label: "Enlaces de fibra óptica (tendido, fusión y certificación)",
    category: "Cableado y redes",
    summary: "Enlaces de fibra óptica monomodo o multimodo para interconexión de nodos o edificios: tendido, ODF, empalmes por fusión, conectorización, etiquetado y medición de pérdida óptica.",
    keywords: ["fibra", "optica", "fusion", "empalme", "odf", "monomodo", "multimodo", "om3", "backbone", "enlace", "nodo", "otdr"],
    build: () => ({
      title: "Instalación de enlace de fibra óptica",
      serviceName: "Enlace de fibra óptica para interconexión de nodos",
      referenceTitle: "Cableado de fibra óptica según ANSI/TIA-568.3-D",
      referenceText: blocks(
        "La fibra óptica permite enlaces de alta capacidad e inmunes a la interferencia electromagnética para backbone entre edificios o pisos, interconexión de nodos, enlaces de proveedor y conexiones de larga distancia.",
        lines(
          "Normas de referencia:",
          "- ANSI/TIA-568.3-D: componentes de cableado de fibra óptica (tipos de fibra, conectores, polaridad y presupuesto de pérdidas).",
          "- ANSI/TIA-569-E: rutas y espacios para el tendido (radios de curvatura, ductos y bandejas).",
          "- ANSI/TIA-606-D: identificación de cables, bandejas de empalme y distribuidores.",
          "- ANSI/TIA-526-14 (multimodo) y ANSI/TIA-526-7 (monomodo): medición de pérdida óptica con fuente y medidor de potencia (OLTS)."
        ),
        lines(
          "Buenas prácticas aplicadas:",
          "- Respeto del radio mínimo de curvatura y de la tensión máxima de instalación indicada por el fabricante.",
          "- Empalmes por fusión protegidos con mangas termocontráctiles y ordenados en bandeja de empalme.",
          "- Limpieza e inspección de conectores antes de cada conexión.",
          "- Verificación de polaridad y de la pérdida total del enlace frente al presupuesto calculado."
        )
      ),
      worksDone: lines(
        "Tendido de cable de fibra óptica por canalización",
        "Instalación de distribuidor óptico (ODF) o caja de empalme",
        "Preparación de hilos y empalmes por fusión",
        "Conectorización y organización en bandeja",
        "Medición de pérdida óptica de los hilos",
        "Etiquetado de cable y distribuidores"
      ),
      conclusions: blocks(
        "El enlace de fibra óptica queda instalado, organizado e identificado, con las mediciones registradas al cierre de los trabajos.",
        lines("Recomendaciones:", "- Proteger los distribuidores de manipulación no autorizada.", "- Limpiar e inspeccionar los conectores en cada intervención.", "- Conservar los reportes de medición junto con este informe.")
      ),
      technical: [
        { label: "Tipo de fibra", hint: "p. ej. Monomodo OS2 / Multimodo OM3" },
        { label: "Cantidad de hilos", hint: "p. ej. 12 hilos" },
        { label: "Longitud del enlace", hint: "p. ej. 180 m" },
        { label: "Tipo de conector", hint: "p. ej. LC/UPC" },
        { label: "Fusiones realizadas", hint: "p. ej. 24" },
        { label: "Equipo de medición", hint: "p. ej. Fluke Networks DSX-8000 con módulo de fibra" },
        { label: "Resultado de medición", hint: "p. ej. 12 de 12 hilos aprobados" },
      ],
      architecture: [],
      photos: [
        ...shots("ANTES", "Ruta y canalización disponible", "Nodo antes de la instalación"),
        ...shots("DURANTE", "Tendido de la fibra", "Empalme por fusión (pantalla de la fusionadora)", "Bandeja de empalmes organizada"),
        ...shots("DESPUES", "ODF instalado y etiquetado", "Medición de pérdida aprobada"),
      ],
      phases: [
        { name: "Canalización y tendido", percent: 40 },
        { name: "Fusiones y conectorización", percent: 35 },
        { name: "Medición, etiquetado y entrega", percent: 25 },
      ],
    }),
  },

  // ======================================================================= GABINETE / UPS
  {
    key: "gabinete",
    label: "Montaje de gabinete, PDU, UPS y ordenamiento",
    category: "Cableado y redes",
    summary: "Instalación de gabinete de pared o de piso con bandejas, organizadores, PDU y UPS; traslado de equipos, ordenamiento de patch cords y conexión a tierra. Ideal para cuartos de telecomunicaciones nuevos o reordenados.",
    keywords: ["gabinete", "rack", "abatible", "pdu", "ups", "bandeja", "organizador", "nodo", "cuarto de telecomunicaciones", "apc"],
    build: () => ({
      title: "Montaje de gabinete de telecomunicaciones",
      serviceName: "Gabinete de telecomunicaciones, distribución eléctrica y respaldo UPS",
      referenceTitle: "Espacios de telecomunicaciones según ANSI/TIA-569 y EIA/ECA-310",
      referenceText: blocks(
        "El gabinete de telecomunicaciones concentra los equipos activos, los paneles de parcheo y la distribución eléctrica de la red. Un gabinete bien dimensionado, ventilado, con respaldo de energía y ordenado reduce fallas, facilita el mantenimiento y protege la inversión en equipos.",
        lines(
          "Normas de referencia:",
          "- EIA/ECA-310-E: dimensiones de gabinetes y racks de 19 pulgadas y unidades de rack (U).",
          "- ANSI/TIA-569-E: espacios de telecomunicaciones (ubicación, acceso, ventilación y espacio de trabajo frente al gabinete).",
          "- ANSI/TIA-606-D: identificación del gabinete, paneles y equipos.",
          "- ANSI/TIA-607-D: unión del gabinete a la barra de tierra de telecomunicaciones.",
          "- IEC 62040-3: clasificación de desempeño de sistemas UPS (p. ej. línea interactiva o en línea de doble conversión)."
        ),
        lines(
          "Buenas prácticas aplicadas:",
          "- Fijación del gabinete a muro o piso, nivelado, con espacio libre frontal para operación.",
          "- Distribución de unidades: paneles de parcheo con organizador horizontal entre ellos, equipos activos y bandejas en la parte media, UPS en la parte inferior por peso.",
          "- PDU alimentada desde el UPS y cargas balanceadas dentro de su capacidad.",
          "- Patch cords de longitud adecuada, peinados por organizadores y sujetos con velcro."
        )
      ),
      worksDone: lines(
        "Instalación y fijación de gabinete",
        "Instalación de bandejas, organizadores horizontales y PDU",
        "Instalación y configuración de UPS",
        "Traslado y montaje de equipos activos en el gabinete",
        "Conexión del gabinete a tierra",
        "Ordenamiento de patch cords y etiquetado",
        "Pruebas de funcionamiento de equipos y respaldo eléctrico"
      ),
      conclusions: blocks(
        "El gabinete queda instalado, ordenado e identificado, con los equipos alimentados desde el respaldo UPS y operativos al cierre de los trabajos.",
        lines("Recomendaciones:", "- Mantener las puertas del gabinete cerradas y el área libre de polvo y humedad.", "- Revisar la batería del UPS cada año y reemplazarla según indique el fabricante.", "- No conectar cargas ajenas a la red (impresoras, calentadores) a la PDU del gabinete.")
      ),
      technical: [
        { label: "Gabinete", hint: "p. ej. Abatible de pared 9 U, 550 mm de profundidad" },
        { label: "Bandejas y organizadores", hint: "p. ej. 1 bandeja 2 U, 2 organizadores 2 U" },
        { label: "PDU", hint: "p. ej. 10 tomas, 120 VAC, 15 A" },
        { label: "UPS", hint: "p. ej. APC 1000 VA / 600 W" },
        { label: "Autonomía estimada", hint: "Según carga conectada" },
        { label: "Equipos instalados", hint: "p. ej. Switch PoE 24 puertos, NVR" },
      ],
      architecture: [],
      photos: [
        ...shots("ANTES", "Equipos y cableado antes del ordenamiento"),
        ...shots("DURANTE", "Gabinete fijado", "Montaje de equipos, PDU y UPS"),
        ...shots("DESPUES", "Gabinete terminado (vista frontal)", "Etiquetado de equipos y paneles"),
      ],
      phases: [
        { name: "Montaje de gabinete y accesorios", percent: 35 },
        { name: "Instalación de PDU, UPS y equipos", percent: 35 },
        { name: "Ordenamiento, etiquetado y pruebas", percent: 30 },
      ],
    }),
  },

  // ======================================================================= PREVENTIVO RED
  {
    key: "preventivo",
    label: "Mantenimiento preventivo de red y gabinete de telecomunicaciones",
    category: "Mantenimiento",
    summary: "Limpieza y revisión de gabinetes de pared o de piso: retiro de polvo, ordenamiento de patch cords, verificación de etiquetado, alimentación y tierra, y pruebas de comunicación.",
    keywords: ["mantenimiento", "preventivo", "gabinete", "rack", "limpieza", "ordenamiento", "red", "polvo", "nodo"],
    build: () => ({
      title: "Trabajos de mantenimiento preventivo",
      serviceName: "Mantenimiento preventivo de red y entorno tecnológico",
      referenceTitle: "El mantenimiento del cableado estructurado incrementa la eficiencia de la red",
      referenceText: blocks(
        "Un sistema de cableado bien mantenido reduce los costos de todo su ciclo de vida, porque minimiza el tiempo de inactividad y maximiza la disponibilidad. Un gabinete limpio y organizado mejora el flujo de aire, evita puntos calientes y prolonga la vida útil de los equipos activos y de los componentes pasivos.",
        "El mantenimiento se apoya en ANSI/TIA-569-E (espacios y rutas), ANSI/TIA-606-D (administración y etiquetado), ANSI/TIA-607-D (puesta a tierra y equipotencialidad) y en las recomendaciones del fabricante de cada equipo.",
        lines(
          "Tipos de mantenimiento:",
          "- Preventivo: inspección periódica, limpieza de equipos y gabinetes, verificación de cableado, conectores, paneles, etiquetado, puesta a tierra y alimentación, y pruebas de comunicación.",
          "- Correctivo: reparación o reemplazo de componentes dañados, flojos o mal fijados, y redefinición de trayectorias cuando se requiere."
        ),
        lines(
          "Puntos de control:",
          "- Estado físico y limpieza de gabinetes, ventiladores, filtros y PDU.",
          "- Ordenamiento de patch cords, holguras y organizadores; retiro de cableado en desuso.",
          "- Identificación y etiquetado de puertos, paneles y equipos.",
          "- Continuidad de la barra de tierra y de los conductores de equipotencialidad.",
          "- Conectividad y enlaces activos de los equipos de comunicación."
        )
      ),
      worksDone: lines(
        "Identificación de equipos de telecomunicaciones",
        "Identificación y verificación de cableado de red",
        "Limpieza de equipos y gabinete de telecomunicaciones",
        "Ordenamiento y peinado de patch cords",
        "Verificación de alimentación eléctrica y puesta a tierra",
        "Pruebas de red y comunicación"
      ),
      conclusions: blocks(
        "El mantenimiento preventivo se completó según el alcance acordado. El gabinete y los equipos quedan limpios, ordenados e identificados, con los enlaces verificados al cierre de la visita.",
        lines("Recomendaciones:", "- Mantener una frecuencia de mantenimiento semestral o anual según la criticidad del sitio.", "- Atender las observaciones registradas en este informe.")
      ),
      technical: [
        { label: "Gabinetes atendidos", hint: "p. ej. 1 gabinete de pared, 1 de piso" },
        { label: "Equipos revisados", hint: "p. ej. 2 switches, 1 router, 1 UPS" },
        { label: "Estado de la puesta a tierra", hint: "p. ej. Verificada" },
        { label: "Pruebas de comunicación", value: "Realizadas" },
      ],
      architecture: [],
      photos: [
        ...shots("ANTES", "Gabinete antes del mantenimiento (frontal)", "Patch cords antes del ordenamiento"),
        ...shots("DURANTE", "Limpieza de equipos"),
        ...shots("DESPUES", "Gabinete después del mantenimiento (frontal)", "Patch cords ordenados"),
      ],
      phases: [
        { name: "Inspección e identificación", percent: 20 },
        { name: "Limpieza y ordenamiento", percent: 60 },
        { name: "Pruebas y entrega", percent: 20 },
      ],
    }),
  },

  // ======================================================================= WIFI
  {
    key: "wifi",
    label: "Red inalámbrica WiFi (access points)",
    category: "Cableado y redes",
    summary: "Instalación y configuración de access points (UniFi, Huawei u otros): cableado PoE, montaje, SSID corporativo e invitados, seguridad WPA2/WPA3 y verificación de cobertura.",
    keywords: ["wifi", "inalambrica", "access point", "ap", "unifi", "u7", "huawei", "wlan", "cobertura", "ssid", "wpa3", "poe"],
    build: () => ({
      title: "Instalación de red inalámbrica WiFi",
      serviceName: "Red inalámbrica corporativa (WLAN)",
      referenceTitle: "Redes inalámbricas IEEE 802.11 sobre cableado estructurado",
      referenceText: blocks(
        "Una red inalámbrica corporativa ofrece movilidad y conectividad a usuarios y dispositivos. Su desempeño depende de la ubicación de los access points, de la planificación de canales y potencias, de la seguridad configurada y del cableado y la alimentación PoE que los soporta.",
        lines(
          "Normas de referencia:",
          "- IEEE 802.11ax (Wi-Fi 6) / 802.11be (Wi-Fi 7): estándares de la red inalámbrica, según el modelo de access point instalado.",
          "- IEEE 802.3af/at/bt (PoE): alimentación de los access points por el cable de datos.",
          "- ANSI/TIA-568.2-D y TIA TSB-162-A: cableado de par trenzado para access points.",
          "- WPA2/WPA3: mecanismos de seguridad y cifrado de la red inalámbrica."
        ),
        lines(
          "Buenas prácticas aplicadas:",
          "- Ubicación de los access points según el área de cobertura y la densidad de usuarios, evitando obstáculos metálicos.",
          "- Asignación de canales sin traslape y ajuste de potencia para minimizar interferencias entre access points.",
          "- Red corporativa y red de invitados separadas (VLAN), con aislamiento de clientes en invitados.",
          "- Credenciales no predeterminadas y firmware actualizado."
        )
      ),
      worksDone: lines(
        "Tendido de cableado para access points",
        "Montaje y fijación de access points",
        "Adopción de access points en el controlador",
        "Configuración de SSID corporativo y de invitados",
        "Configuración de seguridad WPA2/WPA3 y VLAN",
        "Ajuste de canales y potencia",
        "Pruebas de cobertura y navegación"
      ),
      conclusions: blocks(
        "La red inalámbrica queda instalada y operativa, con las redes configuradas y verificadas en las áreas de cobertura al cierre de los trabajos.",
        lines("Recomendaciones:", "- Cambiar periódicamente la contraseña de la red de invitados.", "- Mantener actualizado el firmware de los access points y del controlador.")
      ),
      technical: [
        { label: "Access points instalados", hint: "p. ej. 4 × UniFi U7 Pro" },
        { label: "Controlador", hint: "p. ej. UniFi Network / Cloud Key" },
        { label: "Redes (SSID)", hint: "p. ej. Corporativa, Invitados" },
        { label: "Seguridad", hint: "p. ej. WPA3 Personal" },
        { label: "Alimentación", hint: "p. ej. Switch PoE 802.3at" },
        { label: "Pruebas de cobertura", hint: "p. ej. Realizadas en todas las áreas" },
      ],
      architecture: [],
      photos: [
        ...shots("ANTES", "Área a cubrir"),
        ...shots("DURANTE", "Cableado al punto del access point", "Access point montado"),
        ...shots("DESPUES", "Panel del controlador con access points en línea", "Prueba de velocidad por WiFi"),
      ],
      phases: [
        { name: "Cableado y montaje", percent: 45 },
        { name: "Configuración", percent: 35 },
        { name: "Pruebas y entrega", percent: 20 },
      ],
    }),
  },

  // ======================================================================= CONFIG RED
  {
    key: "red-config",
    label: "Configuración de equipos de red (switches, router, firewall)",
    category: "Cableado y redes",
    summary: "Instalación y configuración de switches administrables, routers y firewall: VLAN, direccionamiento, DHCP, enlaces troncales, seguridad y respaldo de configuración.",
    keywords: ["configuracion", "switch", "router", "firewall", "vlan", "red", "poe", "huawei", "unifi", "administrable", "dhcp"],
    build: () => ({
      title: "Configuración de equipos de red",
      serviceName: "Equipos activos de red administrables",
      referenceTitle: "Red de área local administrable según IEEE 802.1Q",
      referenceText: blocks(
        "Los equipos activos (switches, routers y firewall) determinan el desempeño, la segmentación y la seguridad de la red. Una configuración documentada y segmentada facilita la administración y reduce el impacto de fallas o incidentes de seguridad.",
        lines(
          "Normas y estándares de referencia:",
          "- IEEE 802.3: Ethernet; IEEE 802.3af/at (PoE) para alimentación de dispositivos.",
          "- IEEE 802.1Q: redes virtuales (VLAN) y enlaces troncales.",
          "- IEEE 802.1w / 802.1s: protocolos de árbol de expansión rápido para evitar lazos."
        ),
        lines(
          "Buenas prácticas aplicadas:",
          "- Segmentación por VLAN según el uso (datos, voz, videovigilancia, invitados, administración).",
          "- Credenciales de administración no predeterminadas y acceso de gestión restringido.",
          "- Firmware actualizado y respaldo de la configuración final.",
          "- Etiquetado de puertos y documentación del direccionamiento."
        )
      ),
      worksDone: lines(
        "Instalación de equipos activos en gabinete",
        "Actualización de firmware",
        "Configuración de VLAN, puertos de acceso y troncales",
        "Configuración de direccionamiento IP y DHCP",
        "Configuración de seguridad y acceso de administración",
        "Pruebas de conectividad entre segmentos",
        "Respaldo de configuración"
      ),
      conclusions: blocks(
        "Los equipos de red quedan instalados, configurados y verificados al cierre de los trabajos, con la configuración final respaldada.",
        lines("Recomendaciones:", "- Resguardar las credenciales entregadas y cambiarlas periódicamente.", "- Documentar cualquier cambio posterior de VLAN o direccionamiento.")
      ),
      technical: [
        { label: "Equipos configurados", hint: "p. ej. 2 × switch PoE 24 puertos, 1 router" },
        { label: "VLAN configuradas", hint: "p. ej. 10 Datos, 20 CCTV, 30 Invitados" },
        { label: "Segmento de administración", hint: "p. ej. 192.168.10.0/24" },
        { label: "Respaldo de configuración", value: "Entregado" },
      ],
      architecture: [],
      photos: [...shots("ANTES", "Equipos antes de la configuración"), ...shots("DURANTE", "Equipos instalados en gabinete"), ...shots("DESPUES", "Panel de administración con equipos en línea", "Prueba de conectividad")],
      phases: [
        { name: "Instalación de equipos", percent: 30 },
        { name: "Configuración", percent: 50 },
        { name: "Pruebas y respaldo", percent: 20 },
      ],
    }),
  },

  // ======================================================================= CCTV
  {
    key: "cctv",
    label: "Sistema de videovigilancia CCTV (IP o analógico)",
    category: "Seguridad electrónica",
    summary: "Instalación de cámaras, grabador (NVR/DVR), discos y monitor: canalización, montaje, configuración de grabación y retención, acceso remoto y pruebas por cámara.",
    keywords: ["cctv", "camaras", "videovigilancia", "nvr", "dvr", "hikvision", "ip", "analogo", "domo", "bala", "disco duro", "monitor", "hikcentral"],
    options: [{ key: "analog", label: "Tecnología analógica HD (DVR)", description: "Cámaras analógicas HD con DVR, video balun y fuente de alimentación, en lugar de cámaras IP con PoE." }],
    build: (o) => {
      const analog = !!o.analog;
      return {
        title: "Instalación de sistema de videovigilancia",
        serviceName: analog ? "Sistema de videovigilancia CCTV analógico HD" : "Sistema de videovigilancia CCTV, tecnología IP",
        referenceTitle: analog ? "Sistema de videovigilancia analógico HD" : "Sistema de videovigilancia IP",
        referenceText: blocks(
          analog
            ? "Un sistema de videovigilancia analógico HD integra cámaras, grabador digital (DVR) y transmisión por cable coaxial o UTP con video balun. Su desempeño depende de la ubicación y configuración de las cámaras, de la calidad del cableado y de la alimentación y el almacenamiento que lo soportan."
            : "Un sistema de videovigilancia IP integra cámaras, grabación (NVR/VMS) y red de datos para la supervisión y el registro de eventos. Su desempeño depende de la ubicación y configuración de las cámaras y de la infraestructura de cableado, alimentación PoE y almacenamiento que lo soporta.",
          lines(
            "Normas y estándares de referencia:",
            "- Serie IEC 62676: sistemas de videovigilancia para aplicaciones de seguridad (incluye guías de aplicación y niveles de detalle de imagen).",
            !analog && "- ONVIF: interoperabilidad entre cámaras y sistemas de grabación.",
            !analog && "- IEEE 802.3af/at/bt (PoE): alimentación de cámaras por el cable de datos.",
            "- ANSI/TIA-568.2-D y ANSI/TIA-862: cableado de par trenzado para dispositivos de edificio."
          ),
          lines(
            "Buenas prácticas aplicadas:",
            "- Campo de visión y altura de montaje según el objetivo de cada cámara (detección, observación o identificación).",
            analog ? "- Fuente de alimentación dimensionada para todas las cámaras y video balun en ambos extremos del UTP." : "- Presupuesto PoE del switch y almacenamiento calculados según resolución, compresión y días de retención.",
            "- Fecha y hora sincronizadas, credenciales no predeterminadas y acceso remoto controlado.",
            "- Pruebas de visualización, grabación y reproducción por cámara."
          )
        ),
        worksDone: lines(
          "Canalización y cableado para cámaras",
          "Instalación y fijación de cámaras",
          analog ? "Instalación de video balun y fuente de alimentación" : "Conexión de cámaras a switch PoE",
          analog ? "Instalación y configuración de grabador DVR" : "Instalación y configuración de grabador NVR",
          "Instalación de disco duro y configuración de grabación y retención",
          "Configuración de acceso remoto (aplicación móvil)",
          "Pruebas de visualización y grabación por cámara",
          "Capacitación básica al usuario"
        ),
        conclusions: blocks(
          "El sistema de videovigilancia queda instalado y operativo, con las cámaras visualizándose y grabando al cierre de los trabajos.",
          lines("Recomendaciones:", "- Revisar periódicamente el estado de la grabación y del disco duro.", "- Cambiar las credenciales de acceso del usuario final.", "- Mantener limpios los domos y lentes de las cámaras exteriores.")
        ),
        technical: [
          { label: "Cámaras instaladas", hint: analog ? "p. ej. 8 × bala 2 MP analógica HD" : "p. ej. 8 × domo IP 4 MP, 4 × bala IP 6 MP" },
          { label: "Grabador", hint: analog ? "p. ej. DVR 16 canales" : "p. ej. NVR 16 canales" },
          { label: "Almacenamiento", hint: "p. ej. Disco 4 TB para videovigilancia" },
          { label: "Retención estimada", hint: "p. ej. 30 días" },
          { label: "Acceso remoto", hint: "p. ej. Hik-Connect configurado" },
          { label: "Monitor", hint: "p. ej. Monitor 43 pulgadas 4K" },
        ],
        architecture: [],
        photos: [
          ...shots("ANTES", "Áreas a cubrir antes de la instalación"),
          ...shots("DURANTE", "Canalización y cableado", "Cámara instalada", analog ? "DVR, balun y fuente instalados" : "NVR y switch PoE instalados"),
          ...shots("DESPUES", "Vista de todas las cámaras en el monitor", "Prueba de reproducción de grabación", "Acceso remoto en el teléfono"),
        ],
        phases: [
          { name: "Canalización y cableado", percent: 35 },
          { name: "Montaje de cámaras", percent: 25 },
          { name: "Instalación y configuración del grabador", percent: 25 },
          { name: "Pruebas y capacitación", percent: 15 },
        ],
      };
    },
  },

  // ======================================================================= MANTENIMIENTO CCTV
  {
    key: "cctv-mant",
    label: "Mantenimiento de sistema de videovigilancia CCTV",
    category: "Mantenimiento",
    summary: "Mantenimiento preventivo o correctivo de CCTV analógico o IP: limpieza de cámaras, revisión de conectores y fuentes, estado de discos, grabación, fecha y hora, y cambio de cámaras dañadas.",
    keywords: ["mantenimiento", "cctv", "camaras", "limpieza", "dvr", "nvr", "cambio de camara", "preventivo", "correctivo", "disco"],
    build: () => ({
      title: "Mantenimiento de sistema de videovigilancia",
      serviceName: "Mantenimiento preventivo y correctivo de CCTV",
      referenceTitle: "Mantenimiento de sistemas de videovigilancia",
      referenceText: blocks(
        "Un sistema de videovigilancia pierde efectividad con el tiempo por polvo en los lentes, conectores oxidados, fuentes degradadas, discos con sectores dañados o cambios de fecha y hora. El mantenimiento periódico asegura que las cámaras graben con la calidad y la retención esperadas cuando se necesita la evidencia.",
        "Se toma como referencia la serie IEC 62676 (sistemas de videovigilancia) en lo relativo a la operación y verificación del sistema, junto con las recomendaciones del fabricante.",
        lines(
          "Puntos de control:",
          "- Limpieza de domos, lentes y carcasas; verificación de enfoque y encuadre.",
          "- Revisión de conectores, video balun, fuentes y cableado.",
          "- Estado del grabador, de los discos duros y de la retención de grabación.",
          "- Fecha y hora del sistema, usuarios y acceso remoto.",
          "- Reemplazo de cámaras o componentes dañados, cuando aplica."
        )
      ),
      worksDone: lines(
        "Revisión del estado de cada cámara",
        "Limpieza de cámaras y ajuste de encuadre",
        "Revisión de conectores, fuentes y cableado",
        "Revisión de grabador, discos y retención",
        "Ajuste de fecha, hora y usuarios",
        "Cambio de cámaras dañadas",
        "Pruebas de visualización y grabación"
      ),
      conclusions: blocks(
        "El mantenimiento del sistema de videovigilancia se completó según el alcance acordado; las cámaras quedan visualizándose y grabando al cierre de la visita.",
        lines("Recomendaciones:", "- Programar mantenimiento preventivo semestral.", "- Atender las cámaras o componentes señalados en las observaciones.")
      ),
      technical: [
        { label: "Cámaras revisadas", hint: "p. ej. 16" },
        { label: "Cámaras reemplazadas", hint: "p. ej. 2" },
        { label: "Grabador", hint: "p. ej. DVR 16 canales" },
        { label: "Estado de discos", hint: "p. ej. Normal" },
        { label: "Retención verificada", hint: "p. ej. 25 días" },
      ],
      architecture: [],
      photos: [
        ...shots("ANTES", "Cámara antes de la limpieza", "Vista del monitor antes"),
        ...shots("DURANTE", "Revisión de conectores y fuente"),
        ...shots("DESPUES", "Cámara después del mantenimiento", "Vista del monitor después"),
      ],
      phases: [
        { name: "Diagnóstico", percent: 25 },
        { name: "Mantenimiento y reemplazos", percent: 55 },
        { name: "Pruebas y entrega", percent: 20 },
      ],
    }),
  },

  // ======================================================================= ACCESO PEATONAL
  {
    key: "acceso-peatonal",
    label: "Control de acceso peatonal (biométrico, chapa electromagnética)",
    category: "Seguridad electrónica",
    summary: "Instalación de control de acceso peatonal: biométrico o lector de proximidad, chapa electromagnética o bolt, botón de salida no touch, sensores y fuente; cableado, programación de usuarios y pruebas de apertura.",
    keywords: ["control de acceso", "acceso peatonal", "biometrico", "huella", "lector", "proximidad", "chapa", "electromagnetica", "bolt", "boton no touch", "t-rex", "zkteco", "hikvision"],
    build: () => ({
      title: "Instalación de control de acceso peatonal",
      serviceName: "Sistema de control de acceso peatonal",
      referenceTitle: "Sistemas electrónicos de control de acceso",
      referenceText: blocks(
        "Un sistema de control de acceso administra quién, cuándo y por dónde ingresa a un área. Combina un medio de identificación (huella, rostro, tarjeta o código), un controlador, un dispositivo de cierre (chapa electromagnética o bolt) y elementos de salida (botón o sensor), con registro de eventos para auditoría.",
        lines(
          "Normas de referencia:",
          "- IEC 60839-11-1: sistemas electrónicos de control de acceso (requisitos del sistema y de sus componentes).",
          "- NFPA 101 (Código de Seguridad Humana): las puertas de rutas de evacuación deben permitir la salida libre; las chapas electromagnéticas se instalan en modo a prueba de fallas (se liberan sin energía).",
          "- NFPA 70: alimentación y protección de los circuitos de baja tensión."
        ),
        lines(
          "Buenas prácticas aplicadas:",
          "- Cableado de lectora, chapa, botón y sensor por ductería independiente del cableado eléctrico.",
          "- Fuente de alimentación dimensionada y, cuando se requiere, con respaldo de batería.",
          "- Diodo de protección o supresor en la chapa para proteger el controlador.",
          "- Programación de usuarios, horarios y registro de eventos; credenciales de administración no predeterminadas."
        )
      ),
      worksDone: lines(
        "Canalización y cableado de acceso peatonal",
        "Montaje de biométrico o lectora de proximidad",
        "Montaje de chapa electromagnética o bolt con su bracket",
        "Instalación de botón de salida no touch y sensor",
        "Instalación de fuente de alimentación",
        "Programación de usuarios, horarios y eventos",
        "Pruebas de apertura, cierre y salida libre"
      ),
      conclusions: blocks(
        "El control de acceso peatonal queda instalado, programado y verificado al cierre de los trabajos.",
        lines("Recomendaciones:", "- Dar de baja de inmediato a los usuarios que ya no deban ingresar.", "- Verificar periódicamente la salida libre de la puerta ante falta de energía.")
      ),
      technical: [
        { label: "Equipo de control", hint: "p. ej. Biométrico Hikvision huella y tarjeta" },
        { label: "Dispositivo de cierre", hint: "p. ej. Chapa electromagnética 600 lb" },
        { label: "Elementos de salida", hint: "p. ej. Botón no touch, sensor T-REX" },
        { label: "Alimentación", hint: "p. ej. Fuente 12 VDC 2.5 A" },
        { label: "Usuarios programados", hint: "p. ej. 25" },
        { label: "Puertas habilitadas", hint: "p. ej. Ingreso principal" },
      ],
      architecture: [],
      photos: [
        ...shots("ANTES", "Puerta antes de la instalación"),
        ...shots("DURANTE", "Cableado y ductería", "Chapa y bracket instalados"),
        ...shots("DESPUES", "Biométrico o lectora instalada", "Botón de salida instalado", "Prueba de apertura"),
      ],
      phases: [
        { name: "Ductería y cableado", percent: 35 },
        { name: "Montaje de dispositivos", percent: 35 },
        { name: "Programación y pruebas", percent: 30 },
      ],
    }),
  },

  // ======================================================================= ACCESO VEHICULAR
  {
    key: "acceso-vehicular",
    label: "Acceso vehicular (barrera y sensores)",
    category: "Seguridad electrónica",
    summary: "Instalación, cambio o mantenimiento de barrera vehicular: anclaje, conexiones, calibración del mecanismo, sensores de detección vehicular, lectoras y programación.",
    keywords: ["acceso vehicular", "barrera", "came", "zkteco", "sensor", "lazo", "talanquera", "parqueo", "garita"],
    options: [{ key: "mantenimiento", label: "Es mantenimiento (no instalación)", description: "Cambia el enfoque a revisión, lubricación, calibración y ajuste de una barrera existente." }],
    build: (o) => {
      const mant = !!o.mantenimiento;
      return {
        title: mant ? "Mantenimiento de acceso vehicular" : "Instalación de acceso vehicular",
        serviceName: mant ? "Mantenimiento preventivo de barrera vehicular" : "Sistema de acceso vehicular con barrera automática",
        referenceTitle: "Automatización de accesos vehiculares",
        referenceText: blocks(
          "Un acceso vehicular automatizado controla el ingreso y la salida de vehículos mediante una barrera motorizada, dispositivos de identificación (lectora, control remoto o tarjeta) y sensores de detección vehicular que evitan que el brazo descienda sobre un vehículo.",
          "Se aplican como referencia las instrucciones de instalación del fabricante, NFPA 70 para la alimentación y protección eléctrica, y los criterios de seguridad de uso de automatismos: detección de presencia, inversión ante obstáculo y señalización del área de maniobra.",
          lines(
            mant ? "Puntos de control del mantenimiento:" : "Buenas prácticas aplicadas:",
            mant ? "- Revisión de anclaje, brazo, resortes de balance y mecanismo." : "- Base de concreto nivelada y anclaje firme del gabinete de la barrera.",
            mant ? "- Lubricación y ajuste del mecanismo según el fabricante." : "- Calibración de finales de carrera, balance del brazo y velocidad.",
            "- Verificación de sensores de detección vehicular y fotoceldas.",
            "- Revisión de conexiones eléctricas, protección y puesta a tierra.",
            "- Pruebas de apertura, cierre y seguridad con vehículo."
          )
        ),
        worksDone: mant
          ? lines("Revisión general de barrera y mecanismo", "Lubricación y ajuste de mecanismo", "Calibración de finales de carrera y balance", "Revisión de sensores y fotoceldas", "Revisión de conexiones eléctricas", "Pruebas de funcionamiento")
          : lines(
              "Desinstalación de barrera existente (si aplica)",
              "Anclaje e instalación de barrera nueva",
              "Cableado de fuerza y control",
              "Instalación de sensor de detección vehicular",
              "Calibración de mecanismo y programación",
              "Pruebas de apertura, cierre y seguridad"
            ),
        conclusions: blocks(
          mant ? "El mantenimiento del acceso vehicular se completó y la barrera queda operando correctamente al cierre de la visita." : "El acceso vehicular queda instalado, calibrado y operativo al cierre de los trabajos.",
          lines("Recomendaciones:", "- No permitir el paso de peatones bajo el brazo de la barrera.", "- Programar mantenimiento preventivo cada seis meses.")
        ),
        technical: [
          { label: "Barrera", hint: "p. ej. CAME GARD GT4, mástil de 4 m" },
          { label: "Sensores", hint: "p. ej. Sensor de detección vehicular ZKTeco VR10 Pro" },
          { label: "Identificación", hint: "p. ej. Lectora de proximidad, controles remotos" },
          { label: "Alimentación", hint: "p. ej. 120 VAC con protección dedicada" },
        ],
        architecture: [],
        photos: [
          ...shots("ANTES", mant ? "Barrera antes del mantenimiento" : "Acceso antes de la instalación"),
          ...shots("DURANTE", mant ? "Mecanismo abierto en revisión" : "Anclaje y cableado de la barrera", "Sensor de detección instalado"),
          ...shots("DESPUES", "Barrera operando (brazo arriba y abajo)", "Prueba con vehículo"),
        ],
        phases: mant
          ? [
              { name: "Revisión", percent: 30 },
              { name: "Mantenimiento y ajustes", percent: 50 },
              { name: "Pruebas", percent: 20 },
            ]
          : [
              { name: "Obra civil y anclaje", percent: 30 },
              { name: "Cableado e instalación", percent: 35 },
              { name: "Calibración, programación y pruebas", percent: 35 },
            ],
      };
    },
  },

  // ======================================================================= AUDIO
  {
    key: "audio",
    label: "Sistema de audio ambiental",
    category: "Sistemas especiales",
    summary: "Audio ambiental para áreas comunes, amenidades, gimnasios o salas de venta: cableado, bocinas, amplificador, zonas, ajuste de niveles y pruebas.",
    keywords: ["audio", "ambiental", "bocinas", "amplificador", "sonido", "zonas", "amenidades", "piscina", "gimnasio", "salon"],
    build: () => ({
      title: "Instalación de sistema de audio ambiental",
      serviceName: "Sistema de audio ambiental por zonas",
      referenceTitle: "Sistemas de audio ambiental distribuido",
      referenceText: blocks(
        "Un sistema de audio ambiental distribuye música o mensajes de forma uniforme en una o varias zonas. Su calidad depende de la ubicación y cantidad de bocinas, de la potencia del amplificador, del tipo de distribución (baja impedancia o línea de 70/100 V) y del cableado.",
        "Se toma como referencia la serie IEC 60268 (equipos de sistemas de sonido) y las recomendaciones del fabricante para la carga del amplificador y la conexión de bocinas.",
        lines(
          "Buenas prácticas aplicadas:",
          "- Potencia total de bocinas por debajo de la capacidad nominal del amplificador.",
          "- Cable de calibre adecuado a la distancia y a la potencia.",
          "- Bocinas para exterior en áreas expuestas a intemperie.",
          "- Ajuste de niveles por zona para una cobertura uniforme sin distorsión."
        )
      ),
      worksDone: lines("Canalización y cableado de bocinas", "Montaje de bocinas", "Instalación de amplificador", "Configuración de zonas y fuentes de audio", "Ajuste de niveles y pruebas por zona"),
      conclusions: blocks("El sistema de audio ambiental queda instalado y operativo en las zonas definidas al cierre de los trabajos.", lines("Recomendaciones:", "- Mantener el amplificador en un lugar ventilado.", "- No exceder el volumen que produce distorsión.")),
      technical: [
        { label: "Zonas", hint: "p. ej. Pérgola, piscina, gimnasio" },
        { label: "Bocinas", hint: "p. ej. 12 bocinas de techo, 4 de exterior" },
        { label: "Amplificador", hint: "p. ej. 240 W, línea de 70 V" },
        { label: "Fuentes de audio", hint: "p. ej. Bluetooth, entrada auxiliar" },
      ],
      architecture: [],
      photos: [...shots("ANTES", "Área antes de la instalación"), ...shots("DURANTE", "Cableado de bocinas", "Bocina instalada"), ...shots("DESPUES", "Amplificador instalado", "Vista general de la zona terminada")],
      phases: [
        { name: "Canalización y cableado", percent: 40 },
        { name: "Montaje de bocinas y amplificador", percent: 40 },
        { name: "Ajustes y pruebas", percent: 20 },
      ],
    }),
  },

  // ======================================================================= ALARMAS
  {
    key: "alarmas",
    label: "Sistema de alarma de intrusión / detección de incendios",
    category: "Seguridad electrónica",
    summary: "Panel de alarma con sensores, botones de pánico, sirenas y teclado; con la opción de incendio agrega detectores y estaciones manuales según NFPA 72. Incluye programación de zonas y pruebas.",
    keywords: ["alarma", "intrusion", "panel", "sensores", "boton de panico", "sirena", "incendio", "detector de humo", "nfpa 72", "inalambrica"],
    options: [{ key: "incendio", label: "Incluye detección de incendios", description: "Agrega detectores de humo/temperatura, estaciones manuales y la referencia NFPA 72." }],
    build: (o) => {
      const fire = !!o.incendio;
      return {
        title: fire ? "Instalación de sistema de alarma y detección de incendios" : "Instalación de sistema de alarma",
        serviceName: fire ? "Sistema de alarma de intrusión y detección de incendios" : "Sistema de alarma de intrusión",
        referenceTitle: fire ? "Sistemas de alarma de intrusión y detección de incendios" : "Sistemas de alarma de intrusión",
        referenceText: blocks(
          "Un sistema de alarma detecta eventos (intrusión, pánico" + (fire ? ", humo o temperatura" : "") + ") mediante sensores conectados a un panel de control, que activa sirenas y notifica a los usuarios o a la central de monitoreo.",
          lines(
            "Normas de referencia:",
            "- Serie EN 50131: sistemas de alarma de intrusión y atraco (grados de seguridad, componentes e instalación).",
            fire && "- NFPA 72: Código Nacional de Alarmas de Incendio y Señalización (ubicación y espaciamiento de detectores, estaciones manuales y pruebas).",
            "- NFPA 70: alimentación y protección de los circuitos."
          ),
          lines(
            "Buenas prácticas aplicadas:",
            "- Zonificación clara y documentada de sensores.",
            "- Batería de respaldo del panel dimensionada para la autonomía requerida.",
            "- Prueba individual de cada sensor, botón y sirena.",
            "- Códigos de usuario personales y código de instalador no predeterminado."
          )
        ),
        worksDone: lines(
          "Cableado de sensores y dispositivos",
          "Instalación de panel de alarma y teclado",
          "Instalación de sensores de movimiento y contactos magnéticos",
          "Instalación de botones de pánico y sirenas",
          fire && "Instalación de detectores de humo y estaciones manuales",
          "Programación de zonas, usuarios y notificaciones",
          "Pruebas de cada zona y dispositivo"
        ),
        conclusions: blocks("El sistema de alarma queda instalado, programado y probado zona por zona al cierre de los trabajos.", lines("Recomendaciones:", "- Probar el sistema una vez al mes.", "- Reemplazar la batería del panel según la vida útil indicada por el fabricante.")),
        technical: [
          { label: "Panel de alarma", hint: "p. ej. Panel 8 zonas ampliable" },
          { label: "Zonas programadas", hint: "p. ej. 8" },
          { label: "Dispositivos", hint: "p. ej. 6 sensores PIR, 4 contactos, 2 botones de pánico" },
          ...only(fire, [{ label: "Detección de incendios", hint: "p. ej. 10 detectores de humo, 2 estaciones manuales" }]),
          { label: "Notificación", hint: "p. ej. Aplicación móvil / central de monitoreo" },
        ],
        architecture: [],
        photos: [...shots("ANTES", "Área a proteger"), ...shots("DURANTE", "Panel de alarma instalado", "Sensor instalado"), ...shots("DESPUES", "Teclado instalado", "Prueba de zona en el panel o la aplicación")],
        phases: [
          { name: "Cableado", percent: 35 },
          { name: "Instalación de panel y dispositivos", percent: 40 },
          { name: "Programación y pruebas", percent: 25 },
        ],
      };
    },
  },

  // ======================================================================= DUCTERIA
  {
    key: "ducteria",
    label: "Canalización y ductería (EMT / PVC)",
    category: "Cableado y redes",
    summary: "Colocación de ductería EMT o PVC, cajas y salidas para cableado estructurado, cámaras, audio y sistemas especiales, con soportería, accesorios y guía para el cableado.",
    keywords: ["ducteria", "canalizacion", "emt", "pvc", "tuberia", "salidas", "cajas", "sistemas especiales", "metro lineal"],
    build: () => ({
      title: "Canalización y ductería para sistemas especiales",
      serviceName: "Canalización EMT / PVC para sistemas de bajo voltaje",
      referenceTitle: "Rutas y espacios para telecomunicaciones según ANSI/TIA-569",
      referenceText: blocks(
        "La canalización protege el cableado de daños mecánicos, lo separa de los circuitos eléctricos y facilita futuras ampliaciones. Una ductería bien dimensionada evita esfuerzos sobre los cables y permite sustituirlos sin obra adicional.",
        lines(
          "Normas de referencia:",
          "- ANSI/TIA-569-E: rutas y espacios (ocupación máxima de tuberías, radios de curvatura, cajas de paso y distancias entre ellas).",
          "- NFPA 70 (NEC), artículo 358: tubería metálica eléctrica (EMT); artículo 352: tubería rígida de PVC.",
          "- ANSI/TIA-607-D: continuidad y unión a tierra de canalizaciones metálicas."
        ),
        lines(
          "Buenas prácticas aplicadas:",
          "- Diámetro de tubería seleccionado para no superar el porcentaje de ocupación recomendado.",
          "- No más de dos curvas de 90° entre cajas de paso.",
          "- Fijación con abrazaderas a intervalos regulares y uniones con coplas y conectores adecuados.",
          "- Guía (alambre o cinta) dejada en cada tramo para el cableado."
        )
      ),
      worksDone: lines("Trazo y replanteo de rutas", "Colocación de ductería EMT / PVC", "Instalación de cajas y salidas", "Fijación con soportería y accesorios", "Colocación de guía para cableado"),
      conclusions: blocks("La canalización queda instalada, fijada y lista para el tendido del cableado al cierre de los trabajos.", lines("Recomendaciones:", "- No utilizar la ductería de bajo voltaje para conductores eléctricos.")),
      technical: [
        { label: "Tipo de tubería", hint: "p. ej. EMT 3/4 y 1 pulgada" },
        { label: "Metros lineales instalados", hint: "p. ej. 120 m" },
        { label: "Salidas y cajas", hint: "p. ej. 18 salidas, cajas 4 × 4" },
        { label: "Sistemas que alimenta", hint: "p. ej. Cableado estructurado, CCTV, audio" },
      ],
      architecture: [],
      photos: [...shots("ANTES", "Ruta antes de la canalización"), ...shots("DURANTE", "Ductería en instalación", "Cajas y salidas instaladas"), ...shots("DESPUES", "Recorrido terminado")],
      phases: [
        { name: "Trazo y replanteo", percent: 15 },
        { name: "Colocación de ductería y cajas", percent: 70 },
        { name: "Revisión y entrega", percent: 15 },
      ],
    }),
  },

  // ======================================================================= ELECTRICO
  {
    key: "electrico",
    label: "Fuerza 120 VAC, iluminación y puesta a tierra",
    category: "Eléctrico",
    summary: "Puntos de fuerza 120 VAC, circuitos dedicados, iluminación y sistema de tierras para telecomunicaciones: cableado, protecciones en tablero, mediciones e identificación de circuitos.",
    keywords: ["electrico", "fuerza", "120vac", "tomacorriente", "iluminacion", "tierra", "tablero", "flip-on", "circuito", "acometida", "pendulo"],
    build: () => ({
      title: "Instalación eléctrica y puesta a tierra",
      serviceName: "Fuerza, iluminación y sistema de tierras",
      referenceTitle: "Alimentación eléctrica y puesta a tierra según NFPA 70 y ANSI/TIA-607",
      referenceText: blocks(
        "La continuidad de los servicios depende de una alimentación eléctrica confiable y de un sistema de puesta a tierra y equipotencialidad adecuado, que protege a las personas y a los equipos ante fallas y descargas.",
        lines(
          "Normas de referencia:",
          "- NFPA 70 (NEC): métodos de alambrado, protección de circuitos y, en su artículo 250, puesta a tierra y unión equipotencial.",
          "- ANSI/TIA-607-D: barra de tierra de telecomunicaciones y equipotencialidad de gabinetes y bandejas.",
          "- NFPA 70E: prácticas de seguridad eléctrica en el lugar de trabajo."
        ),
        lines(
          "Buenas prácticas aplicadas:",
          "- Circuitos dedicados con protección termomagnética de capacidad adecuada al conductor.",
          "- Calibre de conductores según la carga y la longitud del circuito.",
          "- Verificación de polaridad, voltajes y continuidad de tierra en cada salida.",
          "- Identificación de circuitos en el tablero."
        )
      ),
      worksDone: lines(
        "Cableado de fuerza 120 VAC",
        "Instalación de tomacorrientes y péndulos",
        "Instalación de protecciones en tablero",
        "Instalación de luminarias",
        "Instalación de barra de tierra y conductores de unión",
        "Medición de voltajes, polaridad y continuidad de tierra",
        "Identificación de circuitos en tablero"
      ),
      conclusions: blocks("La instalación eléctrica y la puesta a tierra quedan terminadas e identificadas, con las mediciones verificadas al cierre de los trabajos.", lines("Recomendaciones:", "- No conectar cargas ajenas a los circuitos dedicados.", "- Toda intervención en tableros debe hacerse sin energía y por personal calificado.")),
      technical: [
        { label: "Puntos de fuerza", hint: "p. ej. 12 tomacorrientes 120 VAC" },
        { label: "Circuitos y protecciones", hint: "p. ej. 2 circuitos de 20 A" },
        { label: "Conductor", hint: "p. ej. THHN calibre 12" },
        { label: "Mediciones", hint: "p. ej. 120 VAC, polaridad correcta, tierra continua" },
      ],
      architecture: [],
      photos: [...shots("ANTES", "Tablero antes de la intervención"), ...shots("DURANTE", "Cableado de fuerza", "Protecciones instaladas en tablero"), ...shots("DESPUES", "Tomacorriente instalado", "Medición de voltaje", "Tablero identificado")],
      phases: [
        { name: "Canalización y cableado", percent: 45 },
        { name: "Instalación de salidas y protecciones", percent: 35 },
        { name: "Mediciones y entrega", percent: 20 },
      ],
    }),
  },

  // ======================================================================= DESMONTAJE
  {
    key: "desmontaje",
    label: "Desmontaje y retiro de equipos",
    category: "Otros",
    summary: "Desmontaje ordenado de equipos, gabinetes, cámaras o cableado en desuso: inventario previo, desenergización segura, embalaje, entrega al cliente y limpieza del área.",
    keywords: ["desmontaje", "retiro", "desinstalacion", "traslado", "inventario", "mudanza", "movimiento de equipos"],
    build: () => ({
      title: "Desmontaje de equipos de telecomunicaciones",
      serviceName: "Desmontaje y retiro de infraestructura",
      referenceTitle: "Desmontaje ordenado de infraestructura",
      referenceText: blocks(
        "El desmontaje ordenado de la infraestructura protege los equipos que se reutilizarán, evita daños al inmueble y deja el sitio en condiciones seguras para su entrega.",
        "Se aplican como referencia ANSI/TIA-606-D (identificación previa de equipos y cables para su inventario y reinstalación) y NFPA 70E (desenergización segura de circuitos).",
        lines(
          "Procedimiento aplicado:",
          "- Inventario e identificación de equipos y cables antes del retiro.",
          "- Desenergización controlada y desconexión ordenada.",
          "- Retiro, embalaje y traslado de equipos según indicación del cliente.",
          "- Retiro de cableado en desuso y limpieza del área."
        )
      ),
      worksDone: lines("Inventario e identificación de equipos", "Desconexión y desenergización de equipos", "Desmontaje de equipos, gabinete y cableado", "Embalaje y entrega de equipos al cliente", "Limpieza del área de trabajo"),
      conclusions: "El desmontaje se completó según el alcance acordado; los equipos retirados se entregan al cliente según el inventario registrado y el área queda limpia y segura.",
      technical: [
        { label: "Equipos retirados", hint: "p. ej. 1 gabinete, 2 switches, 8 cámaras" },
        { label: "Entregado a", hint: "Nombre de quien recibe" },
      ],
      architecture: [],
      photos: [...shots("ANTES", "Equipos instalados antes del retiro"), ...shots("DURANTE", "Desmontaje en proceso"), ...shots("DESPUES", "Equipos embalados", "Área limpia")],
      phases: [
        { name: "Inventario", percent: 20 },
        { name: "Desmontaje", percent: 60 },
        { name: "Entrega y limpieza", percent: 20 },
      ],
    }),
  },

  // ======================================================================= EN BLANCO
  {
    key: "blanco",
    label: "En blanco",
    category: "Otros",
    summary: "Informe sin contenido precargado, para trabajos que no encajan en ninguna plantilla. Todo se redacta a mano (puede usar «Mejorar con Gemini» al final).",
    keywords: ["blanco", "vacio", "otro", "personalizado"],
    build: () => ({ title: "", serviceName: "", referenceTitle: "", referenceText: "", worksDone: "", conclusions: "", technical: [], architecture: [], photos: [], phases: [] }),
  },
];

// ---------------------------------------------------------------------------
// Consultas
// ---------------------------------------------------------------------------

export function findTemplate(key: string | null | undefined): WorkReportTemplate | undefined {
  return key ? WORK_REPORT_TEMPLATES.find((t) => t.key === key) : undefined;
}

/** Opciones con sus valores por defecto, sobrescritas por las guardadas. */
export function templateOptions(t: WorkReportTemplate, saved?: TemplateOptions | null): TemplateOptions {
  const out: TemplateOptions = {};
  for (const o of t.options ?? []) out[o.key] = saved?.[o.key] ?? !!o.default;
  return out;
}

/**
 * Equipos típicos por plantilla (las que no los definen dentro de su build). Son filas sugeridas:
 * se completan modelo y número de serie en sitio, y se pueden agregar o quitar filas.
 */
const DEFAULT_EQUIPMENT: Record<string, (o: TemplateOptions) => EquipmentItem[]> = {
  cableado: () => [
    { name: "Gabinete / rack", model: "", quantity: 1 },
    { name: "Patch panel", model: "", quantity: 1 },
    { name: "Switch", model: "", quantity: 1 },
  ],
  "puntos-red": () => [{ name: "Switch", model: "", quantity: 1 }],
  fibra: () => [
    { name: "ODF / bandeja de fibra", model: "", quantity: 1 },
    { name: "Transceptor SFP / convertidor de medios", model: "", quantity: 2 },
  ],
  gabinete: () => [
    { name: "Gabinete / rack", model: "", quantity: 1 },
    { name: "Switch", model: "", quantity: 1 },
    { name: "UPS", model: "", quantity: 1 },
    { name: "Regleta / PDU", model: "", quantity: 1 },
  ],
  wifi: () => [
    { name: "Access point", model: "", quantity: 1 },
    { name: "Switch PoE", model: "", quantity: 1 },
    { name: "Controlador / gateway", model: "", quantity: 1 },
  ],
  "red-config": () => [
    { name: "Router / firewall", model: "", quantity: 1 },
    { name: "Switch administrable", model: "", quantity: 1 },
  ],
  cctv: (o) =>
    o.analog
      ? [
          { name: "DVR", model: "", quantity: 1 },
          { name: "Cámara analógica HD", model: "", quantity: 1 },
          { name: "Disco duro de grabación", model: "", quantity: 1 },
          { name: "Fuente de alimentación", model: "", quantity: 1 },
        ]
      : [
          { name: "NVR", model: "", quantity: 1 },
          { name: "Cámara IP", model: "", quantity: 1 },
          { name: "Disco duro de grabación", model: "", quantity: 1 },
          { name: "Switch PoE", model: "", quantity: 1 },
        ],
  "cctv-mant": () => [{ name: "NVR / DVR revisado", model: "", quantity: 1 }],
  "acceso-peatonal": () => [
    { name: "Controlador de acceso", model: "", quantity: 1 },
    { name: "Lector / terminal biométrico", model: "", quantity: 1 },
    { name: "Cerradura electromagnética", model: "", quantity: 1 },
    { name: "Fuente con respaldo", model: "", quantity: 1 },
  ],
  "acceso-vehicular": () => [
    { name: "Barrera vehicular", model: "", quantity: 1 },
    { name: "Lector / control de acceso", model: "", quantity: 1 },
    { name: "Fotocelda / sensor de seguridad", model: "", quantity: 1 },
  ],
  audio: () => [
    { name: "Amplificador", model: "", quantity: 1 },
    { name: "Bocina", model: "", quantity: 1 },
  ],
  alarmas: (o) => [
    { name: "Panel de alarma", model: "", quantity: 1 },
    { name: "Teclado", model: "", quantity: 1 },
    { name: "Sensor de movimiento", model: "", quantity: 1 },
    { name: "Sirena", model: "", quantity: 1 },
    ...only(o.incendio, [{ name: "Detector de humo", model: "", quantity: 1 }]),
  ],
  electrico: () => [
    { name: "Tablero / centro de carga", model: "", quantity: 1 },
    { name: "UPS", model: "", quantity: 1 },
  ],
};

export function resolveTemplate(key: string | null | undefined, saved?: TemplateOptions | null): ResolvedTemplate | null {
  const t = findTemplate(key);
  if (!t) return null;
  const opts = templateOptions(t, saved);
  const r = t.build(opts);
  return { ...r, equipment: r.equipment ?? DEFAULT_EQUIPMENT[t.key]?.(opts) ?? [] };
}

/** Nombre de la plantilla con sus opciones activas, p. ej. "Starlink · con UCG". */
export function templateLabel(key: string | null | undefined, saved?: TemplateOptions | null): string | null {
  const t = findTemplate(key);
  if (!t) return null;
  const opts = templateOptions(t, saved);
  const active = (t.options ?? []).filter((o) => opts[o.key]).map((o) => o.label);
  return active.length ? `${t.label} · ${active.join(" · ")}` : t.label;
}

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Búsqueda sin acentos por nombre, categoría, descripción y palabras clave; todas las palabras deben aparecer. */
export function searchTemplates(query: string): WorkReportTemplate[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return WORK_REPORT_TEMPLATES;
  return WORK_REPORT_TEMPLATES.filter((t) => {
    const hay = fold([t.label, t.category, t.summary, ...t.keywords].join(" "));
    return words.every((w) => hay.includes(w));
  });
}
