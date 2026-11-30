// Generates src/data/towns-fr.json: French towns with at least 1,000 inhabitants,
// used to name, offline, the towns passed through on the trip map.
// Source: GeoNames (CC BY 4.0) via the all-the-cities package.
// Compact flat format: [name, lat·1e3, lon·1e3, population in hundreds, …].
// Usage: node scripts/build-towns.mjs
import { writeFileSync } from 'node:fs';
import cities from 'all-the-cities';

const out = [];
const fr = cities
  .filter((c) => c.country === 'FR' && c.population >= 1000 && c.featureCode !== 'PPLX')
  .sort((a, b) => b.population - a.population);
for (const c of fr) {
  const [lon, lat] = c.loc.coordinates;
  out.push(c.name, Math.round(lat * 1e3), Math.round(lon * 1e3), Math.round(c.population / 100));
}
writeFileSync(new URL('../src/data/towns-fr.json', import.meta.url), JSON.stringify(out));
console.log(`${fr.length} towns`);
