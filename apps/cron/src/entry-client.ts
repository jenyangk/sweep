import "@muniee/ui/tokens.css";
import "@muniee/ui/components.css";
import "./styles/cron.css";

import { mountShell } from "@muniee/ui/shell";
import { initApp } from "./app.ts";

mountShell({
  current: "cron",
  legacyThemeKey: "cron-theme",
});

initApp();
