/* Approximate thermal indices and an illustrative (not fitted) log-linear risk model. */
import { DAY_DT, DAY_RH, FAULT_DAY } from "./data.js";

export const r1 = (x) => Math.round(x * 10) / 10;
function wetBulb(t, rh) { // Stull (2011)
  return t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(t + rh) - Math.atan(rh - 1.676331)
    + 0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) - 4.686035;
}
function heatIndex(t, rh) { // NWS Rothfusz regression
  if (t < 27) return t; // the regression is only valid in warm conditions
  const F = t * 9 / 5 + 32;
  let h = -42.379 + 2.04901523 * F + 10.14333127 * rh - 0.22475541 * F * rh - 0.00683783 * F * F
    - 0.05481717 * rh * rh + 0.00122874 * F * F * rh + 0.00085282 * F * rh * rh - 0.00000199 * F * F * rh * rh;
  if (rh < 13 && F >= 80 && F <= 112) h -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(F - 95)) / 17);
  return (h - 32) * 5 / 9;
}
export function validate({ t, rh, wind, solar }) {
  const within = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  return within(t, -10, 55) && within(rh, 1, 100) && within(wind, 0, 150) && within(solar, 0, 1400);
}
export function compute(w, day) {
  const t = r1(w.t + DAY_DT[day - 1]);
  const rh = Math.round(w.rh + DAY_RH[day - 1]);
  const wind = w.wind;
  // Sensor fault is injected for one ward on Day 5; validation catches the missing value.
  const reading = w.fault && day === FAULT_DAY ? null : Math.round(w.solar + (day - 3) * 6);
  const flagged = !validate({ t, rh, wind, solar: reading });
  if (flagged) return { t, rh, wind, solar: null, flagged, cat: "Flagged", wbgt: null, utci: null, hi: null, rr: null };
  const solar = reading;
  const v = wind / 3.6;
  const globe = t + 0.012 * solar - 0.6 * v;                       // simplified globe temperature
  const wbgt = 0.7 * wetBulb(t, rh) + 0.2 * globe + 0.1 * t;
  const vp = (rh / 100) * 6.105 * Math.exp((17.27 * t) / (237.7 + t));
  const utci = t + 0.33 * vp - 0.7 * v - 4 + 0.006 * solar;        // proxy, not the full UTCI polynomial
  const hi = heatIndex(t, rh);
  // Log-linear (count-model style) link with illustrative coefficients
  const rr = Math.exp(0.065 * Math.max(0, wbgt - 29) + 0.006 * Math.max(0, w.elderly - 10) + 0.002 * Math.max(0, w.outdoor - 15));
  const cat = rr < 1.12 ? "Low" : rr < 1.28 ? "Moderate" : rr < 1.5 ? "High" : "Extreme";
  const ci = 8 + day * 2;
  return { t, rh, wind, solar, flagged, cat, wbgt: r1(wbgt), utci: r1(utci), hi: r1(hi), rr, ci };
}
export const surge = (w, day) => {
  const vals = [day, day + 1, day + 2].filter((d) => d <= 5).map((d) => compute(w, d)).filter((m) => !m.flagged);
  return vals.length ? Math.round((vals.reduce((a, m) => a + m.rr - 1, 0) / vals.length) * 60) : null;
};

