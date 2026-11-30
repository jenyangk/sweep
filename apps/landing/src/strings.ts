export const LANDING_STRINGS = {
  timeformats: {
    nowBadge: "now",
    unitLabel: "unix s",
    liveAria: "current unix timestamp in seconds",
  },
  timezones: {
    workLabel: "09–17 work",
    nowPrefix: "now",
    hourAria: (hour: number, isNow: boolean, isWork: boolean): string => {
      const hh = String(hour).padStart(2, "0");
      const parts = [`${hh}:00`];
      if (isNow) parts.push("current hour");
      if (isWork) parts.push("working hours");
      return parts.join(", ");
    },
    gridAria: "24 hours of your local day",
  },
  cron: {
    expression: "*/15 * * * *",
    cadence: "every 15 min",
    gridAria: "60 minutes in an hour, highlighted at minutes 0, 15, 30, and 45",
  },
  sweep: {
    label: "21×21 qr",
    note: "client-side",
    svgAria: "21 by 21 qr finder pattern motif",
  },
} as const;
