/** Reference coordinates used to place pickups / drops on the map (lat, lng). */
export const CITIES: Record<string, [number, number]> = {
  Karachi: [24.8607, 67.0011], Lahore: [31.5204, 74.3587], Islamabad: [33.6844, 73.0479], Rawalpindi: [33.5651, 73.0169],
  Faisalabad: [31.4504, 73.135], Multan: [30.1575, 71.5249], Peshawar: [34.0151, 71.5249], Quetta: [30.1798, 66.975],
  Hyderabad: [25.396, 68.3578], Sialkot: [32.4945, 74.5229], Gujranwala: [32.1877, 74.1945], Sukkur: [27.7052, 68.8574],
};
export const DISTRICTS: Record<string, [number, number]> = {
  Bahawalpur: [29.3956, 71.6836], "Rahim Yar Khan": [28.4202, 70.2952], Sahiwal: [30.6682, 73.1114], Okara: [30.8138, 73.4534],
  Sargodha: [32.0836, 72.6711], Jhelum: [32.9405, 73.7276], Sheikhupura: [31.7131, 73.9783], Kasur: [31.1187, 74.4463],
  "Dera Ghazi Khan": [30.0459, 70.6403], Mardan: [34.1986, 72.0404], Abbottabad: [34.1688, 73.2215], Nawabshah: [26.2483, 68.4096],
  Larkana: [27.557, 68.2264], Gwadar: [25.1216, 62.3254], Turbat: [26.0031, 63.0544], Mirpur: [33.1478, 73.7518],
  "Dera Ismail Khan": [31.8314, 70.9019], Chiniot: [31.72, 72.9789], Jhang: [31.2681, 72.3181], Thatta: [24.7461, 67.9235],
};
/** Industrial areas / depots inside cities, used for local (same-city) pickups and drops. */
export const AREAS: Record<string, [number, number]> = {
  "Port Qasim": [24.785, 67.345], "SITE Karachi": [24.905, 66.99], Korangi: [24.83, 67.13], Landhi: [24.855, 67.21],
  "Karachi Port": [24.84, 66.975], "North Karachi": [25.0, 67.06], "Sohrab Goth": [24.945, 67.095],
  "Kot Lakhpat": [31.455, 74.33], "Sundar Estate": [31.325, 74.24], "Ravi Road": [31.59, 74.305], "Lahore Dry Port": [31.505, 74.41],
  "I-9 Industrial": [33.66, 73.05], "Faisalabad Industrial": [31.39, 73.1], "Multan Industrial": [30.23, 71.47],
  "Hayatabad Industrial": [33.98, 71.44], "Hyderabad SITE": [25.37, 68.32], "Sialkot Export Zone": [32.53, 74.49],
};

/** Best-known point for an address: a named area if the address mentions one, else the city / district centre. */
export function resolvePoint(city: string | null | undefined, address?: string | null): [number, number] | null {
  if (address) {
    const area = Object.keys(AREAS).find((name) => address.toLowerCase().includes(name.toLowerCase()));
    if (area) return AREAS[area];
  }
  if (!city) return null;
  return CITIES[city] ?? DISTRICTS[city] ?? AREAS[city] ?? null;
}
