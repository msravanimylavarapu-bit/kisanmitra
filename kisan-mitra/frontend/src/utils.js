// Eligibility check: compares the farmer's profile with a scheme's rules (from schemes.json).
export function evalScheme(s, p) {
  const r = s.rules, why = [];
  let ok = true;
  const acres = parseFloat(p.land) || 0, age = parseInt(p.age) || 0;
  const bad = m => { ok = false; why.push(m); };
  const occ = r.occ || [];
  if (r.occ && !occ.includes(p.occ)) bad("Occupation: " + occ.join("/"));
  if (r.state && p.state !== r.state) bad("State: " + r.state);
  if (r.minAcres && acres < r.minAcres && !(occ.includes("tenant") && p.occ === "tenant")) bad("Needs land in your name");
  if (r.maxAcres && acres > r.maxAcres) bad("Land above " + r.maxAcres + " acres");
  if (r.minAge && age < r.minAge) bad("Age below " + r.minAge);
  if (r.maxAge && age > r.maxAge) bad("Age above " + r.maxAge);
  if (r.noTax && p.tax === "yes") bad("Income-tax payers excluded");
  if (r.noGovt && p.govt === "yes") bad("Govt employee in family excluded");
  return { ok, why };
}

export const detailsText = (p, includeBank = false) =>
  `Name: ${p.name || ""}\nPhone: ${p.phone || ""}\nState: ${p.state || ""}\nDistrict: ${p.district || ""}\nVillage: ${p.village || ""}\nOccupation: ${p.occ || ""}\nLand (acres): ${p.land || ""}\nLand document: ${p.landdoc || ""}\nAge: ${p.age || ""}\nYearly income: ${p.inc || ""}${includeBank && p.bank ? `\nBank account: ${p.bank}` : ""}`;
