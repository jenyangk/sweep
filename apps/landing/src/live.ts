import { clear, el, svgEl } from "@muniee/ui/dom";
import { LANDING_STRINGS } from "./strings.ts";

function mountTimeformats(slot: HTMLElement): () => void {
  const s = LANDING_STRINGS.timeformats;
  const readout = el(
    "span",
    { class: "live-unix m-mono", ariaLabel: s.liveAria },
    String(Math.floor(Date.now() / 1000)),
  );

  clear(slot);
  slot.appendChild(
    el("div", { class: "live-tf" }, [
      el("div", { class: "live-tf__top" }, [
        el("span", { class: "live-pill live-pill--blue" }, s.nowBadge),
        el("span", { class: "live-meta m-mono" }, s.unitLabel),
      ]),
      readout,
    ]),
  );

  const timer = window.setInterval(() => {
    readout.textContent = String(Math.floor(Date.now() / 1000));
  }, 1000);

  return () => window.clearInterval(timer);
}

function mountTimezones(slot: HTMLElement): () => void {
  const s = LANDING_STRINGS.timezones;

  const render = (): void => {
    const nowHour = new Date().getHours();
    const cells: HTMLElement[] = [];

    for (let h = 0; h < 24; h++) {
      const isWork = h >= 9 && h <= 17;
      const isNow = h === nowHour;
      const classes = ["tz-cell"];
      if (isNow) classes.push("tz-cell--now");
      else if (isWork) classes.push("tz-cell--work");

      cells.push(
        el("span", {
          class: classes.join(" "),
          title: s.hourAria(h, isNow, isWork),
          ariaHidden: "true",
        }),
      );
    }

    const hh = String(nowHour).padStart(2, "0");

    clear(slot);
    slot.appendChild(
      el("div", { class: "live-tz" }, [
        el("div", { class: "tz-strip", role: "img", ariaLabel: s.gridAria }, cells),
        el("div", { class: "live-legend m-mono" }, [
          el("span", { class: "live-legend__item" }, [
            el("span", { class: "live-swatch live-swatch--yellow", ariaHidden: "true" }),
            s.workLabel,
          ]),
          el("span", { class: "live-legend__item" }, [
            el("span", { class: "live-swatch live-swatch--blue", ariaHidden: "true" }),
            `${s.nowPrefix} ${hh}:00`,
          ]),
        ]),
      ]),
    );
  };

  render();
  const timer = window.setInterval(render, 60_000);
  return () => window.clearInterval(timer);
}

function mountCron(slot: HTMLElement): void {
  const s = LANDING_STRINGS.cron;
  const cells: HTMLElement[] = [];

  for (let m = 0; m < 60; m++) {
    const isRun = m % 15 === 0;
    cells.push(
      el("span", {
        class: isRun ? "cron-cell cron-cell--run" : "cron-cell",
        ariaHidden: "true",
      }),
    );
  }

  clear(slot);
  slot.appendChild(
    el("div", { class: "live-cron" }, [
      el("div", { class: "cron-strip", role: "img", ariaLabel: s.gridAria }, cells),
      el("div", { class: "live-legend m-mono" }, [
        el("span", { class: "live-cron__expr" }, s.expression),
        el("span", { class: "live-legend__item" }, [
          el("span", { class: "live-swatch live-swatch--orange", ariaHidden: "true" }),
          s.cadence,
        ]),
      ]),
    ]),
  );
}

// Build a deterministic 21x21 QR Version 1 finder-pattern matrix (true = ink).
function buildQrMatrix(): boolean[][] {
  const size = 21;
  const grid: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false),
  );
  const reserved: boolean[][] = Array.from({ length: size }, () =>
    Array<boolean>(size).fill(false),
  );

  const stampFinder = (ox: number, oy: number): void => {
    for (let y = -1; y <= 7; y++) {
      for (let x = -1; x <= 7; x++) {
        const gx = ox + x;
        const gy = oy + y;
        if (gx < 0 || gy < 0 || gx >= size || gy >= size) continue;
        reserved[gy][gx] = true;
        if (x === -1 || x === 7 || y === -1 || y === 7) {
          grid[gy][gx] = false;
        } else if (x === 0 || x === 6 || y === 0 || y === 6) {
          grid[gy][gx] = true;
        } else if (x >= 2 && x <= 4 && y >= 2 && y <= 4) {
          grid[gy][gx] = true;
        } else {
          grid[gy][gx] = false;
        }
      }
    }
  };

  stampFinder(0, 0);
  stampFinder(14, 0);
  stampFinder(0, 14);

  // Timing patterns on row 6 and column 6
  for (let i = 8; i <= 12; i++) {
    reserved[6][i] = true;
    reserved[i][6] = true;
    grid[6][i] = i % 2 === 0;
    grid[i][6] = i % 2 === 0;
  }

  // Dark module
  reserved[13][8] = true;
  grid[13][8] = true;

  // Deterministic interior data modules for authentic QR density
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (reserved[y][x]) continue;
      const hash = ((x * 7 + y * 13 + x * y * 3) ^ (x + y * 5)) & 7;
      grid[y][x] = hash === 0 || hash === 2 || hash === 5;
    }
  }

  return grid;
}

function mountSweep(slot: HTMLElement): void {
  const s = LANDING_STRINGS.sweep;
  const matrix = buildQrMatrix();
  const rects: SVGElement[] = [];

  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      if (matrix[y][x]) {
        rects.push(svgEl("rect", { x, y, width: 1, height: 1, fill: "currentColor" }));
      }
    }
  }

  const qrSvg = svgEl(
    "svg",
    {
      viewBox: "0 0 21 21",
      width: 63,
      height: 63,
      "shape-rendering": "crispEdges",
      role: "img",
      "aria-label": s.svgAria,
      class: "qr-motif",
    },
    rects,
  );

  clear(slot);
  slot.appendChild(
    el("div", { class: "live-sweep" }, [
      el("div", { class: "qr-frame" }, qrSvg),
      el("div", { class: "live-sweep__meta m-mono" }, [
        el("span", { class: "live-sweep__label" }, s.label),
        el("span", { class: "live-meta" }, s.note),
      ]),
    ]),
  );
}

export function mountLiveCells(): () => void {
  const cleanups: Array<() => void> = [];

  const tfSlot = document.querySelector<HTMLElement>('[data-live="timeformats"]');
  if (tfSlot) cleanups.push(mountTimeformats(tfSlot));

  const tzSlot = document.querySelector<HTMLElement>('[data-live="timezones"]');
  if (tzSlot) cleanups.push(mountTimezones(tzSlot));

  const cronSlot = document.querySelector<HTMLElement>('[data-live="cron"]');
  if (cronSlot) mountCron(cronSlot);

  const sweepSlot = document.querySelector<HTMLElement>('[data-live="sweep"]');
  if (sweepSlot) mountSweep(sweepSlot);

  return () => {
    for (const fn of cleanups) fn();
  };
}
