import "@muniee/ui/tokens.css";
import "@muniee/ui/components.css";
import "./landing.css";

import { mountShell } from "@muniee/ui/shell";
import { mountLiveCells } from "./live.ts";

mountShell({
  current: "landing",
  legacyThemeKey: "muniee-theme",
});

mountLiveCells();
