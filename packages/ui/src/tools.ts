export type ToolId = "timeformats" | "timezones" | "cron" | "sweep";

export interface ToolInfo {
  id: ToolId;
  name: string;
  url: string;
  host: string;
  description: string;
}

export const TOOLS: readonly ToolInfo[] = [
  {
    id: "timeformats",
    name: "timeformats",
    url: "https://timeformats.muniee.com/",
    host: "timeformats.muniee.com",
    description: "convert a moment across 27 time formats — iso, unix, julian, tai, gps, and windows filetime.",
  },
  {
    id: "timezones",
    name: "timezones",
    url: "https://timezones.muniee.com/",
    host: "timezones.muniee.com",
    description: "compare times across timezones, see offsets, and find working-hour overlap.",
  },
  {
    id: "cron",
    name: "cron",
    url: "https://cron.muniee.com/",
    host: "cron.muniee.com",
    description: "parse and visualize 5- or 6-field cron expressions with next runs and plain-text schedules.",
  },
  {
    id: "sweep",
    name: "sweep",
    url: "https://sweep.muniee.com/",
    host: "sweep.muniee.com",
    description: "scan qr codes in batches via camera, image upload, or base64, all in your browser.",
  },
] as const;
