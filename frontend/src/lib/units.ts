/** Every unit is worth `k` of its group's base unit, unless it needs its own formula. */
export interface Unit {
  id: string;
  label: string;
  k?: number;
  to?: (v: number) => number;
  from?: (base: number) => number;
}
export interface UnitGroup {
  id: string;
  label: string;
  /** Shown first: from and to. */
  start: [string, string];
  units: Unit[];
}

const u = (id: string, label: string, k: number): Unit => ({ id, label, k });
const per = (id: string, label: string, k: number): Unit => ({ id, label, to: (v) => k / v, from: (b) => k / b });
const FT = 0.3048;
const LB = 0.45359237;

export const UNIT_GROUPS: UnitGroup[] = [
  {
    id: "length", label: "Length", start: ["cm", "in"],
    units: [u("mm", "Millimetre", 0.001), u("cm", "Centimetre", 0.01), u("m", "Metre", 1), u("km", "Kilometre", 1000), u("in", "Inch", 0.0254), u("ft", "Foot", FT), u("yd", "Yard (gaj)", 0.9144), u("mi", "Mile", 1609.344), u("nmi", "Nautical mile", 1852)],
  },
  {
    id: "weight", label: "Weight", start: ["kg", "lb"],
    units: [u("mg", "Milligram", 1e-6), u("g", "Gram", 0.001), u("kg", "Kilogram", 1), u("q", "Quintal", 100), u("t", "Tonne", 1000), u("oz", "Ounce", LB / 16), u("lb", "Pound", LB), u("st", "Stone", LB * 14), u("ct", "Carat", 0.0002), u("tola", "Tola (11.6638 g)", 0.01166380384), u("tola10", "Tola, jeweller's (10 g)", 0.01)],
  },
  {
    id: "area", label: "Area and land", start: ["ft2", "gaj"],
    units: [u("cm2", "Square centimetre", 1e-4), u("m2", "Square metre", 1), u("km2", "Square kilometre", 1e6), u("in2", "Square inch", 0.0254 ** 2), u("ft2", "Square foot", FT ** 2), u("gaj", "Square yard (gaj)", 0.9144 ** 2), u("cent", "Cent", 435.6 * FT ** 2), u("guntha", "Guntha", 1089 * FT ** 2), u("acre", "Acre", 43560 * FT ** 2), u("ha", "Hectare", 1e4), u("mi2", "Square mile", 1609.344 ** 2)],
  },
  {
    id: "number", label: "Lakh and crore", start: ["lakh", "million"],
    units: [u("one", "Units", 1), u("thousand", "Thousand", 1e3), u("lakh", "Lakh", 1e5), u("million", "Million", 1e6), u("crore", "Crore", 1e7), u("billion", "Billion", 1e9), u("lakhcrore", "Lakh crore", 1e12), u("trillion", "Trillion", 1e12)],
  },
  {
    id: "temperature", label: "Temperature", start: ["c", "f"],
    units: [u("c", "Celsius", 1), { id: "f", label: "Fahrenheit", to: (v) => ((v - 32) * 5) / 9, from: (b) => (b * 9) / 5 + 32 }, { id: "k", label: "Kelvin", to: (v) => v - 273.15, from: (b) => b + 273.15 }],
  },
  {
    id: "volume", label: "Volume", start: ["l", "gal"],
    units: [u("ml", "Millilitre", 0.001), u("l", "Litre", 1), u("m3", "Cubic metre", 1000), u("tsp", "Teaspoon (5 ml)", 0.005), u("tbsp", "Tablespoon (15 ml)", 0.015), u("cup", "Cup, US (237 ml)", 0.2365882365), u("cup250", "Cup, metric (250 ml)", 0.25), u("floz", "Fluid ounce (US)", 0.0295735295625), u("gal", "Gallon (US)", 3.785411784), u("galuk", "Gallon (UK)", 4.54609), u("ft3", "Cubic foot", 28.316846592), u("in3", "Cubic inch", 0.016387064)],
  },
  {
    id: "speed", label: "Speed", start: ["kmh", "mph"],
    units: [u("kmh", "Kilometres per hour", 1 / 3.6), u("ms", "Metres per second", 1), u("mph", "Miles per hour", 0.44704), u("fts", "Feet per second", FT), u("kn", "Knot", 1852 / 3600)],
  },
  {
    id: "fuel", label: "Fuel use", start: ["kml", "mpg"],
    units: [u("kml", "Kilometres per litre", 1), per("l100", "Litres per 100 km", 100), u("mpg", "Miles per gallon (US)", 1.609344 / 3.785411784), u("mpguk", "Miles per gallon (UK)", 1.609344 / 4.54609)],
  },
  {
    id: "data", label: "File size", start: ["mb", "gb"],
    units: [u("b", "Byte", 1), u("bit", "Bit", 0.125), u("kb", "Kilobyte (1000)", 1e3), u("mb", "Megabyte (1000)", 1e6), u("gb", "Gigabyte (1000)", 1e9), u("tb", "Terabyte (1000)", 1e12), u("kib", "Kibibyte (1024)", 1024), u("mib", "Mebibyte (1024)", 1024 ** 2), u("gib", "Gibibyte (1024)", 1024 ** 3), u("tib", "Tebibyte (1024)", 1024 ** 4)],
  },
  {
    id: "time", label: "Time", start: ["h", "min"],
    units: [u("ms", "Millisecond", 0.001), u("s", "Second", 1), u("min", "Minute", 60), u("h", "Hour", 3600), u("d", "Day", 86400), u("w", "Week", 604800), u("y", "Year (365 days)", 31536000)],
  },
  {
    id: "pressure", label: "Pressure", start: ["psi", "bar"],
    units: [u("pa", "Pascal", 1), u("kpa", "Kilopascal", 1000), u("bar", "Bar", 1e5), u("psi", "PSI", 6894.757293168), u("atm", "Atmosphere", 101325), u("mmhg", "mmHg", 133.322387415)],
  },
  {
    id: "energy", label: "Energy", start: ["kcal", "kj"],
    units: [u("j", "Joule", 1), u("kj", "Kilojoule", 1000), u("cal", "Calorie", 4.184), u("kcal", "Kilocalorie (food)", 4184), u("wh", "Watt hour", 3600), u("kwh", "Kilowatt hour (electricity unit)", 3.6e6), u("btu", "BTU", 1055.05585262)],
  },
  {
    id: "power", label: "Power", start: ["hp", "kw"],
    units: [u("w", "Watt", 1), u("kw", "Kilowatt", 1000), u("hp", "Horsepower (metric, PS)", 735.49875), u("bhp", "Horsepower (bhp)", 745.6998715822702), u("ton", "Ton of cooling (AC)", 3516.8528420667)],
  },
];

export function convertUnit(value: number, from: Unit, to: Unit): number {
  const base = from.to ? from.to(value) : value * from.k!;
  return to.from ? to.from(base) : base / to.k!;
}

/** Up to 8 meaningful digits, with commas in the Indian style. */
export function showNumber(n: number): string {
  if (!Number.isFinite(n)) return "-";
  const size = Math.abs(n);
  if (n !== 0 && (size >= 1e15 || size < 1e-6)) return n.toExponential(5).replace(/\.?0+e/, "e");
  return n.toLocaleString("en-IN", { maximumSignificantDigits: size >= 1e8 ? 15 : 8 });
}
