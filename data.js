/* All data here is simulated. Locality names are real; boundaries, populations,
   weather, facilities and capacities are invented for demonstration. */
export const DAYS = [1, 2, 3, 4, 5];
export const DAY_DT = [0, 1.1, 2.3, 3.0, 1.4];
export const DAY_RH = [0, -1, -2, 0, 4];
export const FAULT_DAY = 5;
export const FLAG_MSG = "FLAGGED: Missing Solar Radiation Sensor Data — Cycle Skipped";

// [id, name, x, y, population, elderly %, outdoor %, temp C, RH %, wind km/h, solar W/m2]
const mk = (rows, faultId) => rows.map(([id, name, x, y, pop, elderly, outdoor, t, rh, wind, solar]) =>
  ({ id, name, short: name, lx: x, ly: y, pop, elderly, outdoor, t, rh, wind, solar, fault: id === faultId }));

export const CITIES = {
  ahd: {
    name: "Ahmedabad", lang: "Gujarati", start: "JAM",
    outline: [[150, 30], [430, 15], [640, 60], [680, 250], [650, 460], [430, 485], [180, 450], [60, 300], [80, 130]],
    river: { name: "Sabarmati River", d: "M360 0 C350 100 275 170 270 260 S300 420 250 500", x: 255, y: 450 },
    roads: ["M60 200 C250 190 450 170 690 150", "M200 20 C380 200 460 330 610 480"],
    wards: mk([
      ["SAB", "Sabarmati", 255, 95, 86000, 11, 16, 39.4, 27, 11, 840],
      ["NAR", "Naroda", 530, 110, 112000, 8, 38, 40.9, 25, 9, 880],
      ["NAV", "Navrangpura", 170, 235, 94000, 15, 9, 38.2, 29, 12, 790],
      ["JAM", "Jamalpur", 365, 240, 121000, 14, 29, 41.0, 28, 5, 850],
      ["GOM", "Gomtipur", 535, 260, 108000, 12, 33, 40.6, 28, 7, 855],
      ["MAN", "Maninagar", 385, 385, 118000, 16, 17, 39.6, 29, 8, 830],
      ["VAT", "Vatva", 560, 390, 99000, 7, 43, 41.2, 24, 10, 890],
    ], "VAT"),
  },
  del: {
    name: "New Delhi", lang: "Hindi", start: "CHA",
    outline: [[170, 20], [430, 30], [660, 110], [670, 300], [520, 470], [260, 480], [70, 420], [40, 250], [100, 90]],
    river: { name: "Yamuna River", d: "M440 0 C460 100 520 180 500 290 S540 430 560 500", x: 575, y: 455 },
    roads: ["M40 270 C220 230 420 210 690 230", "M240 10 C310 180 330 330 380 495"],
    wards: mk([
      ["NRL", "Narela", 300, 75, 78000, 7, 37, 40.4, 30, 11, 860],
      ["ROH", "Rohini", 185, 175, 134000, 12, 14, 39.2, 31, 10, 815],
      ["KAR", "Karol Bagh", 300, 265, 102000, 14, 20, 39.8, 33, 7, 820],
      ["CHA", "Chandni Chowk", 420, 195, 115000, 13, 35, 40.5, 34, 4, 825],
      ["SHA", "Shahdara", 580, 215, 126000, 10, 28, 39.7, 38, 7, 810],
      ["DWA", "Dwarka", 170, 370, 119000, 11, 11, 38.4, 29, 14, 835],
      ["SAK", "Saket", 390, 385, 88000, 15, 10, 37.9, 33, 11, 790],
    ], "NRL"),
  },
  cbe: {
    name: "Coimbatore", lang: "Tamil", start: "UKK",
    outline: [[220, 30], [520, 15], [640, 120], [660, 330], [590, 465], [350, 480], [160, 430], [70, 290], [110, 130]],
    river: { name: "Noyyal River", d: "M0 400 C150 450 300 440 400 445 S600 400 700 420", x: 110, y: 415 },
    roads: ["M70 260 C250 250 450 220 690 240", "M290 20 C360 170 340 330 300 495"],
    wards: mk([
      ["SVP", "Saravanampatti", 460, 85, 72000, 8, 22, 35.4, 45, 13, 800],
      ["SBC", "Saibaba Colony", 235, 140, 64000, 17, 9, 34.6, 49, 11, 760],
      ["RSP", "RS Puram", 170, 270, 69000, 18, 8, 34.4, 50, 10, 750],
      ["GAN", "Gandhipuram", 360, 215, 91000, 12, 30, 36.5, 46, 7, 810],
      ["PEE", "Peelamedu", 540, 235, 87000, 10, 17, 35.7, 47, 11, 795],
      ["UKK", "Ukkadam", 315, 365, 83000, 13, 34, 36.4, 50, 5, 805],
      ["SIN", "Singanallur", 505, 375, 76000, 11, 31, 36.0, 48, 8, 815],
    ], "SIN"),
  },
};

export function makePins(wards) {
  const occ = [61, 22, 48, 84, 35, 72, 18];
  const pins = [];
  wards.forEach((w, i) => {
    const cap = 100 + ((i * 70) % 220);
    pins.push({ type: "cool", ward: w.id, x: w.lx - 24, y: w.ly + 40, name: `${w.name} Cooling Centre`, info: `Capacity ${cap} people`, cap, occ: occ[i % 7] });
    if (i % 2 === 1 || i === 0) pins.push({ type: "hosp", ward: w.id, x: w.lx + 24, y: w.ly + 40, name: `${w.name} Emergency Hospital`, info: `${60 + i * 30} beds, ${6 + i * 2} ICU`, cap: 60 + i * 30, occ: 55 + ((i * 11) % 35) });
    if (i === 1 || i === 4 || i === 6) pins.push({ type: "grid", ward: w.id, x: w.lx, y: w.ly - 36, name: `${w.name} Substation`, info: "High-load feeder, rated 100 MVA", cap: 100, occ: 62 + i * 4 });
  });
  return pins;
}

/* Other cities use seven generic zones and an invented climate profile, not real wards or weather. */
// [temp C, RH %, wind km/h, solar W/m2]
const CLIMATE = {
  dry: [41, 24, 10, 880], plain: [39.5, 33, 8, 830], coast: [34, 62, 13, 760], plateau: [37, 34, 11, 840],
  humid: [33.5, 60, 7, 720], hill: [25, 50, 10, 780], island: [31.5, 70, 16, 740],
};
const STATES = {
  "Andhra Pradesh": "Amaravati:plain,Visakhapatnam:coast,Vijayawada:plain,Guntur:plain,Tirupati:plateau,Nellore:coast",
  "Arunachal Pradesh": "Itanagar:humid",
  "Assam": "Dispur:humid,Guwahati:humid,Silchar:humid,Dibrugarh:humid",
  "Bihar": "Patna:plain,Gaya:plain,Bhagalpur:plain,Muzaffarpur:plain",
  "Chhattisgarh": "Raipur:plain,Bhilai:plain,Bilaspur:plain",
  "Goa": "Panaji:coast,Margao:coast",
  "Gujarat": "Gandhinagar:dry,Surat:coast,Vadodara:plain,Rajkot:dry,Bhavnagar:coast",
  "Haryana": "Gurugram:plain,Faridabad:plain,Panipat:plain",
  "Himachal Pradesh": "Shimla:hill,Dharamshala:hill",
  "Jharkhand": "Ranchi:plateau,Jamshedpur:plain,Dhanbad:plain",
  "Karnataka": "Bengaluru:plateau,Mysuru:plateau,Mangaluru:coast,Hubballi:plateau,Belagavi:plateau",
  "Kerala": "Thiruvananthapuram:coast,Kochi:coast,Kozhikode:coast,Thrissur:coast",
  "Madhya Pradesh": "Bhopal:plateau,Indore:plateau,Gwalior:dry,Jabalpur:plain,Ujjain:plateau",
  "Maharashtra": "Mumbai:coast,Pune:plateau,Nagpur:dry,Nashik:plateau,Chhatrapati Sambhajinagar:plateau,Solapur:dry",
  "Manipur": "Imphal:humid",
  "Meghalaya": "Shillong:hill",
  "Mizoram": "Aizawl:hill",
  "Nagaland": "Kohima:hill,Dimapur:humid",
  "Odisha": "Bhubaneswar:coast,Cuttack:coast,Rourkela:plain,Sambalpur:plain",
  "Punjab": "Ludhiana:plain,Amritsar:plain,Jalandhar:plain,Patiala:plain",
  "Rajasthan": "Jaipur:dry,Jodhpur:dry,Udaipur:plateau,Kota:dry,Bikaner:dry",
  "Sikkim": "Gangtok:hill",
  "Tamil Nadu": "Chennai:coast,Madurai:plain,Tiruchirappalli:plain,Salem:plateau,Tirunelveli:plain,Vellore:plain,Erode:plain",
  "Telangana": "Hyderabad:plateau,Warangal:plain,Nizamabad:plain",
  "Tripura": "Agartala:humid",
  "Uttar Pradesh": "Lucknow:plain,Kanpur:plain,Varanasi:plain,Agra:dry,Prayagraj:plain,Meerut:plain,Gorakhpur:plain,Noida:plain",
  "Uttarakhand": "Dehradun:plateau,Haridwar:plain",
  "West Bengal": "Kolkata:humid,Siliguri:humid,Durgapur:plain,Asansol:plain",
  "Andaman and Nicobar Islands": "Sri Vijaya Puram:island",
  "Chandigarh": "Chandigarh:plain",
  "Dadra and Nagar Haveli and Daman and Diu": "Daman:coast,Silvassa:coast",
  "Jammu and Kashmir": "Srinagar:hill,Jammu:plain",
  "Ladakh": "Leh:hill",
  "Lakshadweep": "Kavaratti:island",
  "Puducherry": "Puducherry:coast",
};
const ZONES = [
  // [id, name, x, y, population, elderly %, outdoor %, temp offset, RH offset]
  ["NO", "North zone", 320, 90, 82000, 11, 18, -0.2, 0], ["NE", "North-east zone", 520, 130, 76000, 9, 31, 0.6, -2],
  ["WE", "West zone", 180, 220, 91000, 15, 10, -1.1, 2], ["CE", "Central zone", 360, 240, 118000, 14, 28, 0.8, 1],
  ["EA", "East zone", 530, 275, 97000, 12, 24, 0.3, 0], ["SW", "South-west zone", 240, 380, 69000, 16, 14, -0.7, 3],
  ["SE", "South-east zone", 450, 390, 88000, 8, 37, 0.5, -1],
];
Object.values(CITIES).forEach((c) => { c.detailed = true; });
CITIES.ahd.state = "Gujarat"; CITIES.del.state = "Delhi"; CITIES.cbe.state = "Tamil Nadu";
Object.entries(STATES).forEach(([state, list]) => list.split(",").forEach((entry, n) => {
  const [name, climate] = entry.split(":");
  const [t, rh, wind, solar] = CLIMATE[climate];
  const shift = ((name.length * 7 + n * 3) % 11 - 5) / 10; // small fixed variation between cities
  CITIES[name] = {
    name, state, climate, start: "CE",
    lang: state === "Gujarat" ? "Gujarati" : ["Tamil Nadu", "Puducherry"].includes(state) ? "Tamil" : "Hindi",
    outline: [[180, 25], [480, 20], [650, 110], [670, 320], [540, 470], [250, 480], [80, 370], [60, 180]],
    river: null,
    roads: ["M60 250 C250 220 450 240 680 200", "M300 20 C380 180 340 330 360 495"],
    wards: mk(ZONES.map(([id, zone, x, y, pop, elderly, outdoor, dt, dr], i) =>
      [id, zone, x, y, pop, elderly, outdoor, Math.round((t + dt + shift) * 10) / 10, rh + dr, wind + (i % 3) - 1, solar + i * 4]), "SE"),
  };
}));
