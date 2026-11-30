import "@muniee/ui/tokens.css";
import "@muniee/ui/components.css";
import "./styles/timezones.css";

import { mountShell } from "@muniee/ui/shell";
import { initApp } from "./app.ts";

mountShell({ current: "timezones", legacyThemeKey: "timezones-theme" });
initApp();
