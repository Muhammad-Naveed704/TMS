/**
 * Major Pakistani cities and freight hubs, used as suggestions for "From city" / "To city".
 * Users may still type a city that is not in this list.
 */
export const PAKISTAN_CITIES = [
  "Karachi", "Port Qasim", "Lahore", "Faisalabad", "Rawalpindi", "Islamabad", "Multan", "Hyderabad",
  "Gujranwala", "Peshawar", "Quetta", "Sialkot", "Sukkur", "Sahiwal", "Bahawalpur", "Sargodha",
  "D.G. Khan", "D.I. Khan", "Gwadar", "Larkana", "Nawabshah", "Mirpur Khas", "Jacobabad", "Shikarpur",
  "Khairpur", "Thatta", "Hub", "Rahim Yar Khan", "Sadiqabad", "Khanewal", "Vehari", "Okara",
  "Kasur", "Sheikhupura", "Jhang", "Chiniot", "Gujrat", "Jhelum", "Mandi Bahauddin", "Hafizabad",
  "Wazirabad", "Attock", "Taxila", "Wah Cantt", "Chakwal", "Mianwali", "Bhakkar", "Layyah",
  "Muzaffargarh", "Lodhran", "Pakpattan", "Burewala", "Toba Tek Singh", "Kamalia", "Mardan",
  "Nowshera", "Kohat", "Abbottabad", "Mansehra", "Swat", "Chitral", "Gilgit", "Muzaffarabad",
  "Mirpur", "Torkham", "Chaman", "Zhob", "Khuzdar", "Turbat", "Sibi", "Taftan",
] as const;

const keyOf = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const known = new Map<string, string>(PAKISTAN_CITIES.map((city) => [keyOf(city), city]));
// Common alternative spellings.
for (const [alias, city] of [
  ["dgkhan", "D.G. Khan"], ["deraghazikhan", "D.G. Khan"], ["dikhan", "D.I. Khan"], ["deraismailkhan", "D.I. Khan"],
  ["pindi", "Rawalpindi"], ["isb", "Islamabad"], ["khi", "Karachi"], ["lhr", "Lahore"], ["fsd", "Faisalabad"],
  ["ryk", "Rahim Yar Khan"], ["mirpurkhas", "Mirpur Khas"], ["portqasim", "Port Qasim"], ["wah", "Wah Cantt"],
] as const) known.set(alias, city);

/**
 * Cleans a typed city so reports group it correctly: trims, collapses spaces and fixes case
 * ("  lahore " → "Lahore", "dg khan" → "D.G. Khan", "new town" → "New Town").
 */
export function normalizeCity(value: string): string {
  const cleaned = value.trim().replace(/\s+/g, " ");
  if (!cleaned) return cleaned;
  const match = known.get(keyOf(cleaned));
  if (match) return match;
  return cleaned
    .split(" ")
    .map((word) => (word.length ? word[0].toUpperCase() + word.slice(1).toLowerCase() : word))
    .join(" ");
}
