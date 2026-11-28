/** Pakistani-style amount in words: 1,85,000.50 → "One Lakh Eighty-Five Thousand Rupees and Fifty Paisa Only". */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function belowHundred(n: number) {
  return n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`;
}
function belowThousand(n: number) {
  const hundreds = Math.floor(n / 100), rest = n % 100;
  return [hundreds ? `${ONES[hundreds]} Hundred` : "", rest ? belowHundred(rest) : ""].filter(Boolean).join(" ");
}

export function rupeesInWords(amount: number) {
  const value = Math.max(0, Math.round(Number(amount) * 100) / 100);
  let rupees = Math.floor(value);
  const paisa = Math.round((value - rupees) * 100);
  if (rupees === 0 && paisa === 0) return "Zero Rupees Only";
  const parts: string[] = [];
  const crore = Math.floor(rupees / 10_000_000); rupees %= 10_000_000;
  const lakh = Math.floor(rupees / 100_000); rupees %= 100_000;
  const thousand = Math.floor(rupees / 1000); rupees %= 1000;
  if (crore) parts.push(`${crore >= 1000 ? rupeesInWords(crore).replace(/ Rupees Only$/, "") : belowThousand(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (rupees) parts.push(belowThousand(rupees));
  const rupeeText = parts.length ? `${parts.join(" ")} Rupees` : "";
  const paisaText = paisa ? `${belowHundred(paisa)} Paisa` : "";
  return `${[rupeeText, paisaText].filter(Boolean).join(" and ")} Only`;
}
