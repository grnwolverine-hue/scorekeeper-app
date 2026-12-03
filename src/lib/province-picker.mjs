// Scorekeeper: "Province" step in front of the City -> Ball park -> Field # pickers
// (League create, League home field, Game settings).
//
// The park list in the app (_o) only covers BC and Alberta cities today. Province is NOT stored as a new
// field: it is worked out from the city (PROVINCE_OF), so saved games, leagues and teams keep their
// existing shape and old records get a province for free. Picking a province narrows the City list;
// changing province clears the city (and the handlers that clear park/field when the city changes).
// A city missing from PROVINCE_OF is shown under every province rather than disappearing.

export const PROVINCES = [
  { code: "BC", name: "British Columbia" },
  { code: "AB", name: "Alberta" },
];

export const PROVINCE_OF = {
  Abbotsford: "BC", Burnaby: "BC", "Campbell River": "BC", Chilliwack: "BC", Comox: "BC", Coquitlam: "BC",
  Courtenay: "BC", Cranbrook: "BC", "Dawson Creek": "BC", "Fort St. John": "BC", Kamloops: "BC", Kelowna: "BC",
  Langley: "BC", "Maple Ridge": "BC", Nanaimo: "BC", Penticton: "BC", "Port Coquitlam": "BC",
  "Prince George": "BC", Quesnel: "BC", Richmond: "BC", Surrey: "BC", Vancouver: "BC", Vernon: "BC",
  "Williams Lake": "BC",
  Airdrie: "AB", Calgary: "AB", Camrose: "AB", Edmonton: "AB", "Fort McMurray": "AB", "Grande Prairie": "AB",
  Leduc: "AB", Lethbridge: "AB", "Medicine Hat": "AB", Okotoks: "AB", "Red Deer": "AB", "Sherwood Park": "AB",
  "Spruce Grove": "AB", "St. Albert": "AB",
};

export const provinceOf = (city) => PROVINCE_OF[city] || "";

export function citiesIn(code, cities) {
  if (!code) return [];
  return (cities || []).filter((c) => !PROVINCE_OF[c] || PROVINCE_OF[c] === code);
}

export function makeCityProvinceSelect(getDeps) {
  let deps;
  return function CityProvinceSelect({ value, onChange, cities, style, className, dimColor }) {
    deps = deps || getDeps();
    const { useState, jsx, jsxs, Fragment } = deps;
    const [picked, setPicked] = useState("");
    const shown = provinceOf(value) || picked; // a chosen city's province wins (e.g. a saved game loading)
    const list = citiesIn(shown, cities);
    const dim = { color: dimColor, opacity: 0.5 };
    return jsxs(Fragment, {
      children: [
        jsxs("select", {
          "data-testid": "province-select", "aria-label": "Province", value: shown, style, className,
          onChange: (e) => {
            const next = e.target.value;
            setPicked(next);
            if (value && provinceOf(value) !== next) onChange({ target: { value: "" } });
          },
          children: [jsx("option", { value: "", children: "Province" }, "p"),
            ...PROVINCES.filter((p) => (cities || []).some((c) => !PROVINCE_OF[c] || PROVINCE_OF[c] === p.code))
              .map((p) => jsx("option", { value: p.code, children: p.name }, p.code))],
        }, "ps"),
        jsxs("select", {
          "data-testid": "city-select", "aria-label": "City", value: value || "", disabled: !shown, onChange,
          style: shown ? style : { ...(style || {}), ...dim }, className,
          children: [jsx("option", { value: "", children: "City" }, "c"), ...list.map((c) => jsx("option", { value: c, children: c }, c))],
        }, "cs"),
      ],
    });
  };
}
