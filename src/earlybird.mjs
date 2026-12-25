// Early bird pricing — single source of truth for the client UI.
// The SERVER (functions/index.js, EARLY_BIRD) is the authority that actually
// applies the discount at checkout; keep the numbers and date in sync there.
// Terms: percent off the FIRST payment only, through the end of EARLY_BIRD_ENDS
// (Pacific time). After that, standard prices apply automatically.
export const EARLY_BIRD_ENDS = "2027-03-15"; // last day, inclusive (America/Vancouver)
export const EARLY_BIRD_PERCENT = {
  player_core_annual: 50,
  coach_tourny_pass: 30,
  coach_monthly: 30,
  coach_yearly: 30,
  coach_pro_monthly: 30, // Coach Pro (Dec 16): $31.50 first month
  coach_pro_yearly: 30, // $105 first year
};
export const LIST_PRICE = {
  player_core_annual: 20,
  coach_tourny_pass: 20,
  coach_monthly: 30,
  coach_yearly: 100,
  coach_pro_monthly: 45,
  coach_pro_yearly: 150,
};

function pacificToday(now) {
  // en-CA gives YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Vancouver", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
export function earlyBirdOn(now = new Date()) {
  return pacificToday(now) <= EARLY_BIRD_ENDS;
}
// → { pct, list, sale } when this plan has an active early bird price, else null.
export function earlyBird(key, now = new Date()) {
  const pct = EARLY_BIRD_PERCENT[key];
  if (!pct || !earlyBirdOn(now)) return null;
  const list = LIST_PRICE[key];
  const sale = Math.round(list * (100 - pct)) / 100;
  return { pct, list, sale };
}
// Jamie, Dec 24: no start-date rule (a league or tournament doesn't have to start by a set date), but the copy
// should read as this coming season only, not events years ahead.
export const EARLY_BIRD_SEASON = "2027 season";
export function earlyBirdEndsLabel() {
  return "Mar 15";
}
export const fmtPrice = (n) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
