import React, { useState, useMemo, useEffect } from "react";
import { ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine, ResponsiveContainer } from "recharts";
import { Play, Pause, X, Download } from "lucide-react";
import { DAYS, FAULT_DAY, FLAG_MSG, CITIES, makePins } from "./data.js";
import { r1, compute, surge } from "./thermal.js";

const INDEX = { wbgt: { label: "WBGT", warn: 31, danger: 33 }, utci: { label: "UTCI (approx.)", warn: 38, danger: 46 }, hi: { label: "Heat Index", warn: 41, danger: 46 } };
const RISK = {
  Low: { c: "#6fbf73", hi: "कम" }, Moderate: { c: "#f4c430", hi: "मध्यम" }, High: { c: "#ff8a3d", hi: "अधिक" },
  Extreme: { c: "#d7263d", hi: "अत्यधिक" }, Flagged: { c: "#9a9d90", hi: "" },
};
const PIN = { cool: ["#1769aa", "C", "Cooling centre"], hosp: ["#16190f", "H", "Hospital"], grid: ["#6b3fa0", "P", "Substation"] };
const STATE_NAMES = [...new Set(Object.values(CITIES).map((c) => c.state))].sort();
const ROLES = [["officer", "Municipal officer"], ["health", "Health admin"], ["resident", "Resident"]];
const ACTIONS = {
  Low: ["Keep centres on standby.", "Normal work. Offer water every 30 minutes.", "Normal load expected.", "Routine"],
  Moderate: ["Prepare to open centres.", "45 minutes work, 15 minutes shaded rest.", "Evening peak may rise about 5%.", "Stock ORS and IV fluids"],
  High: ["Open centres now.", "30 minutes work, 30 minutes rest. Avoid 12 to 3 pm.", "Expect about 12% more load. Keep a standby crew.", "Add heat-stroke beds"],
  Extreme: ["Open centres and extend hours.", "Stop non-essential outdoor work from 11 am to 4 pm.", "Expect about 20% more load. Protect hospital feeders.", "Start surge protocol"],
};
const Tag = ({ cat }) => <span className="tag" style={{ background: RISK[cat].c, color: cat === "Extreme" ? "#fff" : "#16190f" }}>{cat === "Flagged" ? "Data flagged" : cat}</span>;
const Seg = ({ items, value, onChange }) => <span className="seg">{items.map(([k, l]) => <button key={k} className={value === k ? "on" : ""} aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}</span>;

// Schematic ward polygons: clip the city outline to the area nearest each ward centre.
function wardPolygon(outline, w, all) {
  let poly = outline;
  all.forEach((o) => {
    if (o.id === w.id) return;
    const side = ([x, y]) => (x - (w.lx + o.lx) / 2) * (o.lx - w.lx) + (y - (w.ly + o.ly) / 2) * (o.ly - w.ly);
    const next = [];
    poly.forEach((a, i) => {
      const b = poly[(i + 1) % poly.length], fa = side(a), fb = side(b);
      if (fa <= 0) next.push(a);
      if (fa * fb < 0) { const k = fa / (fa - fb); next.push([a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])]); }
    });
    poly = next;
  });
  return poly.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ");
}
const STAGES = [
  ["COLLECT", "NCMRWF-style forecast fields for 7 wards ingested (simulated)."],
  ["CHECK", "Range, completeness and timestamp checks."],
  ["COMPUTE", "WBGT, UTCI proxy and Heat Index computed per ward."],
  ["PREDICT", "Count-model style risk multiplier and interval."],
  ["RESPOND", "Triggers and advisories prepared for officer review."],
];
const ARCH = [
  { in: "Forecast fields (temp, humidity, wind, solar)", out: "Raw ward-level records" },
  { in: "Raw records", out: "Validated or flagged records" },
  { in: "Validated records", out: "WBGT, UTCI proxy, Heat Index" },
  { in: "Indices + vulnerability data", out: "Risk multiplier, interval, category" },
  { in: "Risk category", out: "Triggers, advisories, audit log" },
];
function stageLogs(city, wards, day, log) {
  const rows = [[], [], [], [], []];
  const add = (i, level, text) => rows[i].push({ level, text });
  add(0, "INFO", `${city}: Day ${day} forecast fields requested (simulated feed)`);
  wards.forEach((w) => {
    const m = compute(w, day);
    add(0, "INFO", `${w.short}: T=${m.t} C, RH=${m.rh}%, wind=${m.wind} km/h, solar=${m.solar ?? "NULL"}`);
    if (m.flagged) {
      add(1, "WARN", `${w.short}: ${FLAG_MSG}`);
      add(2, "SKIP", `${w.short}: indices not computed`);
      add(3, "SKIP", `${w.short}: no risk estimate issued`);
      add(4, "HOLD", `${w.short}: triggers and dispatch held for manual review`);
      return;
    }
    add(1, "PASS", `${w.short}: completeness and range checks passed`);
    add(2, "INFO", `${w.short}: WBGT=${m.wbgt}, UTCI*=${m.utci}, HI=${m.hi}`);
    add(3, "INFO", `${w.short}: ${m.rr.toFixed(2)}x baseline (±${m.ci}%) -> ${m.cat}`);
    add(4, "INFO", `${w.short}: ${m.cat === "Low" ? "routine monitoring" : "advisory ready, awaiting officer authorisation"}`);
  });
  log.filter((l) => l.ward.startsWith(city + " ·") && l.ward.endsWith("(D" + day + ")"))
    .forEach((l) => add(4, "SENT", `${l.time} ${l.c} -> ${l.ward}: ${l.status}`));
  return rows;
}
function downloadCsv(log) {
  const rows = [["Timestamp", "Role", "Target ward", "Channel", "Status"], ...log.map((l) => [l.time, l.role, l.ward, l.c, l.status])];
  const csv = rows.map((r) => r.map((v) => `"${v}"`).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
  a.download = "thermowatch_simulated_alert_log.csv";
  a.click();
}


/* Background isotherm lines, centred on the hottest ward */
function Contours({ w }) {
  const cx = 780 + (w.lx - 350) * 0.5, cy = 250 + (w.ly - 250) * 0.4;
  return (
    <svg className="contours" viewBox="0 0 1100 520" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      {Array.from({ length: 11 }, (_, i) => {
        const r = 40 + i * 38;
        const pts = Array.from({ length: 73 }, (_, k) => { const a = (k / 72) * Math.PI * 2, rr = r * (1 + 0.14 * Math.sin(3 * a + i * 0.35) + 0.07 * Math.cos(5 * a)); return `${(cx + rr * 1.35 * Math.cos(a)).toFixed(1)},${(cy + rr * 0.8 * Math.sin(a)).toFixed(1)}`; });
        return <polygon key={i} points={pts.join(" ")} fill="none" stroke="#ff5a1f" strokeWidth={i % 4 === 0 ? 2 : 1} opacity={0.55 - i * 0.04} />;
      })}
    </svg>
  );
}

function WardMap({ city, wards, pins, day, index, sel, setSel, vuln, showPins }) {
  const [tip, setTip] = useState(null);
  const [card, setCard] = useState(null);
  return (
    <div>
      <svg className="map" viewBox="0 0 700 500" role="img" aria-label="Schematic ward risk map">
        <defs><pattern id="hatch" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="10" height="10" fill="#d4d6ca" /><line y2="10" stroke="#16190f" strokeWidth="2" /></pattern></defs>
        {[...wards].sort((a, b) => (a.id === sel) - (b.id === sel)).map((w) => {
          const m = compute(w, day);
          return <polygon key={w.id} points={wardPolygon(city.outline, w, wards)} fill={m.flagged ? "url(#hatch)" : RISK[m.cat].c} tabIndex={0} style={{ cursor: "pointer", transition: "fill .5s" }}
            stroke={w.id === sel ? "#16190f" : "#f7f7f2"} strokeWidth={w.id === sel ? 5 : 3} onClick={() => setSel(w.id)} onKeyDown={(e) => e.key === "Enter" && setSel(w.id)}
            onMouseEnter={() => setTip(w.id)} onMouseLeave={() => setTip(null)} />;
        })}
        <g fill="none" style={{ pointerEvents: "none" }}>
          {city.river && <path d={city.river.d} stroke="#4a9fd8" strokeWidth="11" opacity=".75" />}
          {city.roads.map((d) => <path key={d} d={d} stroke="#16190f" strokeWidth="1.5" opacity=".3" />)}
        </g>
        {city.river && <text x={city.river.x} y={city.river.y} fontSize="11" fill="#16190f">{city.river.name}</text>}
        {wards.map((w) => {
          const m = compute(w, day), light = m.cat === "Extreme" ? "#fff" : "#16190f";
          return (
            <g key={w.id} textAnchor="middle" fill={light} style={{ pointerEvents: "none" }}>
              <text x={w.lx} y={w.ly - 12} fontSize="12" fontWeight="700">{w.name}</text>
              <text x={w.lx} y={w.ly + 14} fontSize="28" fontWeight="800" style={{ fontFamily: "var(--disp)" }}>{m.flagged ? "No data" : m[index] + "°"}</text>
              {vuln && <text x={w.lx} y={w.ly + 28} fontSize="10">{w.elderly}% elderly, {w.outdoor}% outdoor</text>}
            </g>
          );
        })}
        {showPins && pins.map((p) => (
          <g key={p.name} className="pin" tabIndex={0} style={{ cursor: "pointer" }} onClick={() => setCard(p)} onKeyDown={(e) => e.key === "Enter" && setCard(p)}>
            <title>{p.name}</title>
            <circle cx={p.x} cy={p.y + 4} r="9" fill={PIN[p.type][0]} stroke="#fff" strokeWidth="1.5" />
            <text x={p.x} y={p.y + 8} fontSize="10" fontWeight="800" textAnchor="middle" fill="#fff">{PIN[p.type][1]}</text>
          </g>
        ))}
      </svg>
      <div className="legend">
        {Object.keys(RISK).map((k) => <span key={k}><i style={{ background: RISK[k].c }} />{k}</span>)}
        {showPins && Object.values(PIN).map(([c, l, n]) => <span key={l}><b style={{ color: c }}>{l}</b> {n}</span>)}
      </div>
      <p className="small">{tip ? (() => { const w = wards.find((x) => x.id === tip), m = compute(w, day); return m.flagged ? `${w.name}: ${FLAG_MSG}` : `${w.name}: ${m.cat} risk. WBGT ${m.wbgt}°, UTCI ${m.utci}°, Heat Index ${m.hi}°.`; })()
        : "Schematic map with simulated boundaries. Select a ward or marker for details."}</p>
      {showPins && card && pins.some((p) => p.name === card.name) && (
        <div className="alertbox" data-testid="capacity" style={{ borderColor: PIN[card.type][0] }}>
          <button aria-label="Close capacity card" style={{ float: "right" }} onClick={() => setCard(null)}><X size={16} /></button>
          {card.name}<div className="small">{card.info}. {card.occ}% {card.type === "grid" ? "loaded" : "occupied"}.</div>
          <span className="bar"><span style={{ width: card.occ + "%", background: PIN[card.type][0] }} /></span>
        </div>
      )}
    </div>
  );
}

function WardDetail({ w, m, day, pins, role }) {
  const near = pins.filter((p) => p.type === "cool").sort((a, b) => Math.hypot(a.x - w.lx, a.y - w.ly) - Math.hypot(b.x - w.lx, b.y - w.ly)).slice(0, 3);
  return (
    <div>
      <h2 style={{ marginBottom: 8 }}>{w.name}</h2>
      <Tag cat={m.cat} />
      <p className="small" style={{ marginTop: 8 }}>{w.pop.toLocaleString("en-IN")} residents, {w.elderly}% elderly, {w.outdoor}% outdoor workers</p>
      {m.flagged && <div className="alertbox">{FLAG_MSG}</div>}
      {role === "resident" ? (
        <>
          <h3>{m.flagged ? "Today's local reading is unavailable" : { Low: "Normal summer conditions", Moderate: "Take care this afternoon", High: "Limit going out from 12 to 4 pm", Extreme: "Stay indoors if you can" }[m.cat]}</h3>
          <p>Drink water often and use ORS if you sweat heavily. If a doctor has limited your fluids, follow that advice. Wear light clothing and check on elderly neighbours.</p>
          <p><b>Confusion, fainting or very hot skin: call 108 or 112 at once and cool the person.</b></p>
          <h3 style={{ marginTop: 24 }}>Nearby cooling centres</h3>
          {near.map((c) => <p key={c.name}>{c.name}, {100 - c.occ}% space free</p>)}
          <p className="small">Demo locations only.</p>
        </>
      ) : (
        <>
          {!m.flagged && <div style={{ margin: "16px 0" }}>
            <div className="big">{m.rr.toFixed(2)}x</div>
            <p>baseline risk of death and hospital admission. 95% interval ±{m.ci}% ({(m.rr * (1 - m.ci / 100)).toFixed(2)} to {(m.rr * (1 + m.ci / 100)).toFixed(2)}). Estimated 72-hour admission surge: <b>+{surge(w, day)}%</b>.</p>
          </div>}
          <p className="small">Calibrated statistical risk estimate — not a confirmed death count. Prototype coefficients are illustrative, not fitted to real records.</p>
          <dl className="readings">
            {[["Dry-bulb", m.t + " °C"], ["Humidity", m.rh + "%"], ["Wind", m.wind + " km/h"], ["Solar", m.solar == null ? "Missing" : m.solar + " W/m²"],
              ["WBGT", m.wbgt], ["UTCI (approx.)", m.utci], ["Heat Index", m.hi]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v == null ? "No value" : typeof v === "number" ? v + " °C" : v}</dd></div>)}
          </dl>
        </>
      )}
    </div>
  );
}

function Trend({ w, index }) {
  const I = INDEX[index];
  const data = DAYS.map((d) => { const m = compute(w, d), v = m[index], s = 0.5 + d * 0.3; return { day: "Day " + d, temp: m.t, idx: v, band: v == null ? null : [r1(v - s), r1(v + s)] }; });
  return (
    <div style={{ height: 360 }}>
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ top: 8, right: 8, left: -16 }}>
          <CartesianGrid stroke="#c6c8bb" vertical={false} />
          <XAxis dataKey="day" stroke="#5b6052" fontSize={12} />
          <YAxis stroke="#5b6052" fontSize={12} domain={[(v) => Math.floor(Math.min(v, I.warn) - 2), (v) => Math.ceil(Math.max(v, I.danger) + 2)]} />
          <Tooltip /><Legend />
          <Area dataKey="band" name="Uncertainty range" stroke="none" fill="#ff5a1f" fillOpacity={0.18} isAnimationActive={false} />
          <Line dataKey="idx" name={I.label} stroke="#ff5a1f" strokeWidth={4} isAnimationActive={false} />
          <Line dataKey="temp" name="Dry-bulb" stroke="#16190f" strokeWidth={2} isAnimationActive={false} />
          <ReferenceLine y={I.warn} stroke="#b58900" strokeDasharray="5 4" label={{ value: "Watch " + I.warn + "°", fontSize: 11, position: "insideBottomRight" }} />
          <ReferenceLine y={I.danger} stroke="#d7263d" strokeDasharray="5 4" label={{ value: "Danger " + I.danger + "°", fontSize: 11, position: "insideTopRight" }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function Dispatcher({ city, defaultLang, w, m, day, log, addLog, onClose }) {
  const [lang, setLang] = useState(defaultLang);
  const [ch, setCh] = useState({ SMS: true, WhatsApp: true, "CAP API": true });
  const [ok, setOk] = useState(false);
  const chosen = Object.keys(ch).filter((k) => ch[k]);
  const en = `[DEMO – NOT A REAL ALERT] ${m.cat?.toUpperCase()} heat risk in ${w.name}, ${city}, forecast Day ${day}. Avoid sun 12–4 pm, drink water often, check on elderly people. Emergency: 108/112.`;
  const local = {
    Hindi: `[डेमो – वास्तविक चेतावनी नहीं] ${city}, ${w.name} में पूर्वानुमान दिन ${day} को गर्मी का ${RISK[m.cat].hi} जोखिम है। दोपहर 12 से 4 बजे तक धूप से बचें, बार-बार पानी पिएँ और बुज़ुर्गों का ध्यान रखें। आपातकाल: 108/112।`,
    Gujarati: `[ડેમો – સાચી ચેતવણી નથી] ${city}, ${w.name}: આગાહી દિવસ ${day} માટે ગરમીનું જોખમ "${{ Low: "ઓછું", Moderate: "મધ્યમ", High: "વધુ", Extreme: "અત્યંત વધુ", Flagged: "" }[m.cat]}". બપોરે 12 થી 4 વાગ્યા સુધી તડકો ટાળો, વારંવાર પાણી પીવો અને વૃદ્ધોનું ધ્યાન રાખો. ઇમરજન્સી: 108/112.`,
    Tamil: `[மாதிரி – உண்மையான எச்சரிக்கை அல்ல] ${city}, ${w.name} பகுதியில் முன்னறிவிப்பு நாள் ${day}: வெப்ப ஆபத்து நிலை "${{ Low: "குறைவு", Moderate: "மிதமானது", High: "அதிகம்", Extreme: "மிக அதிகம்", Flagged: "" }[m.cat]}". மதியம் 12 முதல் 4 மணி வரை வெயிலைத் தவிர்க்கவும், அடிக்கடி தண்ணீர் குடிக்கவும், முதியவர்களைக் கவனிக்கவும். அவசர உதவி: 108/112.`,
  }[lang];
  const send = () => {
    const time = new Date().toLocaleTimeString("en-IN");
    addLog(chosen.map((c) => ({ id: Date.now() + c, time, role: "Municipal Officer", ward: city + " · " + w.short + " (D" + day + ")", c, status: "Simulated — delivered" })));
    setOk(false);
  };
  return (
    <div className="shade" role="dialog" aria-modal="true">
      <div className="modal">
        <button aria-label="Close" style={{ float: "right" }} onClick={onClose}><X /></button>
        <h3>Send a ward alert (simulation)</h3>
        <p className="small">{w.name}, {city}, Day {day}</p>
        {m.flagged ? <div className="alertbox">{FLAG_MSG}. Dispatch is blocked for this ward and day.</div> : (
          <>
            <Seg items={["Gujarati", "Hindi", "Tamil"].map((l) => [l, l])} value={lang} onChange={setLang} />
            <div className="two"><div><b>English</b><p>{en}</p></div><div><b>{lang}</b><p>{local}</p></div></div>
            {Object.keys(ch).map((k) => <label key={k}><input type="checkbox" checked={ch[k]} onChange={() => setCh({ ...ch, [k]: !ch[k] })} />{k}</label>)}
            <br /><label><input type="checkbox" checked={ok} onChange={() => setOk(!ok)} />I have reviewed the advisory and authorise this simulated dispatch.</label>
          </>
        )}
        <div><button className="cta" disabled={m.flagged || !ok || !chosen.length} onClick={send}>Send simulated alert</button></div>
        <h3 style={{ marginTop: 24 }}>Delivery log</h3>
        {log.length === 0 ? <p className="small">No alerts sent yet.</p> : (
          <>
            <button onClick={() => downloadCsv(log)} className="small"><Download size={13} /> Download CSV</button>
            <div className="scroll"><table><thead><tr>{["Time", "Role", "Ward", "Channel", "Status"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{log.map((l) => <tr key={l.id}><td>{l.time}</td><td>{l.role}</td><td>{l.ward}</td><td>{l.c}</td><td>{l.status}</td></tr>)}</tbody></table></div>
          </>
        )}
      </div>
    </div>
  );
}

export default function ThermoWatch() {
  const [city, setCity] = useState("ahd");
  const [day, setDay] = useState(1);
  const [role, setRole] = useState("officer");
  const [index, setIndex] = useState("wbgt");
  const [sel, setSel] = useState(CITIES.ahd.start);
  const [vuln, setVuln] = useState(false);
  const [showPins, setShowPins] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [modal, setModal] = useState(false);
  const [log, setLog] = useState([]);
  const [stage, setStage] = useState(1);

  const wards = CITIES[city].wards;
  const allPins = useMemo(() => makePins(wards), [wards]);
  const pins = role === "resident" ? allPins.filter((p) => p.type !== "grid") : allPins;
  const w = wards.find((x) => x.id === sel) || wards[0];
  const m = compute(w, day);
  const rows = wards.map((x) => ({ w: x, m: compute(x, day) })).sort((a, b) => (b.m.rr ?? 0) - (a.m.rr ?? 0));
  const valid = rows.filter((r) => !r.m.flagged);
  const hot = valid.filter((r) => r.m.cat === "High" || r.m.cat === "Extreme");
  const top = valid[0];
  const bad = rows.filter((r) => r.m.flagged);
  const logRows = stageLogs(CITIES[city].name, wards, day, log);

  useEffect(() => {
    if (!playing) return;
    if (day >= 5) { setPlaying(false); return; }
    const t = setTimeout(() => setDay(day + 1), 1500);
    return () => clearTimeout(t);
  }, [playing, day]);

  return (
    <>
      <div className="notice">Hackathon prototype with simulated data. Not an official MoES or NCMRWF service or warning.</div>
      <nav><div className="wrap">
        <span className="brand">ThermoWatch</span>
        <a href="#map">Map</a><a href="#wards">Wards</a><a href="#forecast">Forecast</a><a href="#system">System</a>
        <Seg items={ROLES} value={role} onChange={(r) => { setRole(r); setModal(false); }} />
        {role === "officer" && <button className="cta" onClick={() => setModal(true)}>Send alert{log.length ? ` (${log.length} sent)` : ""}</button>}
      </div></nav>

      <header className="hero">
        <Contours w={top.w} />
        <div className="wrap">
          <h1>{top.w.name} faces {top.m.cat.toLowerCase()} heat risk</h1>
          <p style={{ marginTop: 16, fontSize: 17 }}>Day {day} outlook for {CITIES[city].name}. WBGT reaches {top.m.wbgt} °C, with an estimated {top.m.rr.toFixed(2)} times the usual health risk.</p>
          <div className="controls">
            <select aria-label="Select city" value={city} onChange={(e) => { setCity(e.target.value); setSel(CITIES[e.target.value].start); }}>
              {STATE_NAMES.map((st) => <optgroup key={st} label={st}>
                {Object.entries(CITIES).filter(([, c]) => c.state === st).map(([k, c]) => <option key={k} value={k}>{c.name}</option>)}
              </optgroup>)}
            </select>
            <Seg items={DAYS.map((d) => [d, "Day " + d])} value={day} onChange={(d) => { setPlaying(false); setDay(d); }} />
            <span className="seg"><button onClick={() => { if (!playing && day === 5) setDay(1); setPlaying(!playing); }}>{playing ? <Pause size={13} /> : <Play size={13} />} {playing ? "Pause" : "Play forecast"}</button></span>
          </div>
          <p className="small" style={{ marginTop: 12 }}>{Object.keys(CITIES).length} cities available. {CITIES[city].detailed ? "Ward names are real localities; boundaries and values are simulated." : "This city uses generic zones with simulated weather and population."}</p>
          <div className="stats">
            <div><b>{hot.length} of {wards.length}</b><span>wards at high or extreme risk</span></div>
            <div><b>{hot.reduce((a, r) => a + r.w.pop, 0).toLocaleString("en-IN")}</b><span>residents in those wards</span></div>
            <div><b>{Math.max(...valid.map((r) => r.m.t))} °C</b><span>highest air temperature</span></div>
            <div><b>{bad.length}</b><span>{bad.length ? "ward held back by data checks" : "wards held back by data checks"}</span></div>
          </div>
        </div>
      </header>

      <main>
        <section className="block wrap" id="map">
          <div className="split">
            <div>
              <div className="controls" style={{ margin: "0 0 14px" }}>
                <Seg items={Object.entries(INDEX).map(([k, v]) => [k, v.label])} value={index} onChange={setIndex} />
                <label><input type="checkbox" checked={vuln} onChange={() => setVuln(!vuln)} />Vulnerability</label>
                <label><input type="checkbox" checked={showPins} onChange={() => setShowPins(!showPins)} />Infrastructure</label>
              </div>
              <WardMap key={city} city={CITIES[city]} {...{ wards, pins, day, index, sel, setSel, vuln, showPins }} />
            </div>
            <div>
              <select aria-label="Select ward" value={w.id} onChange={(e) => setSel(e.target.value)} style={{ marginBottom: 16 }}>{wards.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
              <WardDetail {...{ w, m, day, pins, role }} />
            </div>
          </div>
        </section>

        {role !== "resident" && <section className="block wrap" id="wards">
          <h2>{role === "health" ? "Hospital readiness, next 72 hours" : "Where to act first"}</h2>
          {role === "health" ? (
            <div className="scroll"><table><thead><tr>{["Ward", "Risk", "Admission surge", "Extra beds", "Extra ICU beds", "Action"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{rows.map(({ w: x, m: v }) => { const s = v.flagged ? null : surge(x, day), beds = s == null ? null : Math.ceil((x.pop / 10000) * 6 * (s / 100)); return (
                <tr key={x.id}><td><button onClick={() => setSel(x.id)}><b>{x.name}</b></button></td><td><Tag cat={v.cat} /></td><td>{s == null ? "No value" : "+" + s + "%"}</td><td>{beds ?? "No value"}</td><td>{beds == null ? "No value" : Math.ceil(beds * 0.15)}</td><td>{v.flagged ? "Verify data" : ACTIONS[v.cat][3]}</td></tr>); })}</tbody></table>
              <p className="small">Bed numbers assume a made-up baseline of 6 admissions per 10,000 people in 72 hours.</p></div>
          ) : (
            <div className="rows">{rows.map(({ w: x, m: v }, i) => (
              <button key={x.id} className={"row" + (x.id === w.id ? " on" : "")} onClick={() => setSel(x.id)}>
                <span className="disp">{v.flagged ? "!" : i + 1}</span><span className="disp">{x.name}</span>
                <span className="bar">{!v.flagged && <span style={{ width: Math.min(100, (v.rr - 1) * 130 + 4) + "%", background: RISK[v.cat].c }} />}</span>
                <span style={{ textAlign: "right" }}>{v.flagged ? "Check data" : <>{v.rr.toFixed(2)}x <Tag cat={v.cat} /></>}</span>
              </button>))}</div>
          )}
          {role === "officer" && <div style={{ marginTop: 56 }}>
            <h3>Actions for {w.name}</h3>
            {m.flagged ? <div className="alertbox">Automatic actions are on hold. The duty officer needs to review this ward.</div> : (
              <div className="trio">{["Cooling centres", "Outdoor work hours", "Power grid"].map((t, i) => (
                <div key={t}><h3>{t}</h3><p>{ACTIONS[m.cat][i]}</p>{i === 0 && pins.filter((p) => p.type === "cool" && p.ward === w.id).map((p) => <p key={p.name} className="small">{p.name}: {p.occ}% of {p.cap} places taken</p>)}</div>))}</div>
            )}
          </div>}
        </section>}

        {role !== "resident" && <section className="block wrap" id="forecast">
          <h2>Five days in {w.name}</h2>
          <Trend w={w} index={index} />
          <p className="small">Thresholds are demo values. Real ones need local health data.</p>
        </section>}

        <section className="block dark" id="system"><div className="wrap">
          <h2>From forecast to alert</h2>
          <div className="flow">{STAGES.map(([n, d], i) => <button key={n} className={stage === i ? "on" : ""} onClick={() => setStage(i)}>{n[0] + n.slice(1).toLowerCase()}<small>{d}</small></button>)}</div>
          <p>{bad.length ? `${valid.length} of ${wards.length} wards passed. ${bad[0].w.name} stopped at the check stage and goes to manual review.` : `All ${wards.length} wards passed the data checks.`}</p>
          <p className="small">Input: {ARCH[stage].in}. Output: {ARCH[stage].out}. Proposed design: forecast feed, validation rules, index engine, risk model, then dashboard and SMS, WhatsApp and CAP API delivery. This prototype runs only in your browser.</p>
          <div className="logs">{logRows[stage].map((r, i) => <div key={i} style={{ color: ["WARN", "SKIP", "HOLD"].includes(r.level) ? "#ffb08a" : undefined }}>{r.level.toLowerCase()}: {r.text}</div>)}</div>
        </div></section>
      </main>

      <footer><div className="wrap">
        <p><b>ThermoWatch, SIH26083.</b> Heat-health early warning concept for MoES and NCMRWF.</p>
        <p className="small">Demo ingestion 08 Dec 2026, 06:00 IST. Status: {bad.length ? "partial, one ward flagged" : "validated"}. Model version v1.2-NegBinom-Calibrated. All values are simulated.</p>
      </div></footer>
      {modal && <Dispatcher city={CITIES[city].name} defaultLang={CITIES[city].lang} {...{ w, m, day, log }} addLog={(e) => setLog((l) => [...e, ...l])} onClose={() => setModal(false)} />}
    </>
  );
}
