// Génère src/data/towns-fr.json : les villes de France d'au moins 1 000 habitants,
// pour nommer hors ligne les villes traversées sur la carte du trajet.
// Source : GeoNames (CC BY 4.0) via le paquet all-the-cities.
// Format compact : [nom, lat·1e3, lon·1e3, population en centaines, …] à plat.
// Usage : node scripts/build-towns.mjs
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
console.log(`${fr.length} villes`);
