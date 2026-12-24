// Imports Indian companies from Wikidata (CC0) into data/companies-wikidata.json for the
// "startups like yours" finder. Facts only: name, industry, city, founding year, closing year,
// one-line description and the Wikidata link as the source.
//   node scripts/import-wikidata.js [--since 1990] [--limit 3000]
const fs = require('fs');
const path = require('path');
const axios = require('axios');

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const SINCE = parseInt(arg('--since', '1990'), 10);
const LIMIT = parseInt(arg('--limit', '3000'), 10);

// Companies (business or enterprise, any subclass) in India, founded since SINCE, with an industry
const QUERY = `
SELECT ?c ?cLabel ?cDescription (SAMPLE(?indLabel) AS ?industry) (SAMPLE(?hqLabel) AS ?city) (MIN(YEAR(?inc)) AS ?founded) (MIN(YEAR(?end)) AS ?closed) WHERE {
  ?c wdt:P31/wdt:P279* wd:Q4830453 ; wdt:P17 wd:Q668 ; wdt:P571 ?inc ; wdt:P452 ?ind .
  FILTER(YEAR(?inc) >= ${SINCE})
  OPTIONAL { ?c wdt:P159 ?hq . }
  OPTIONAL { ?c wdt:P576 ?end . }
  ?ind rdfs:label ?indLabel . FILTER(LANG(?indLabel) = "en")
  OPTIONAL { ?hq rdfs:label ?hqLabel . FILTER(LANG(?hqLabel) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}
GROUP BY ?c ?cLabel ?cDescription
LIMIT ${LIMIT}`;


(async () => {
  const r = await axios.get('https://query.wikidata.org/sparql', {
    params: { query: QUERY, format: 'json' },
    headers: { 'User-Agent': 'ai-business-toolkit-importer/1.0 (open-source; startups-like-yours finder)', Accept: 'application/sparql-results+json' },
    timeout: 120000
  });
  const rows = r.data.results.bindings;
  const companies = rows
    .filter(b => b.cLabel?.value && !/^Q\d+$/.test(b.cLabel.value))
    .map(b => {
      const industry = b.industry?.value || '';
      const desc = b.cDescription?.value || '';
      return {
        id: `wd-${b.c.value.split('/').pop()}`,
        name: b.cLabel.value,
        sector: industry.replace(/^./, ch => ch.toUpperCase()),
        city: b.city?.value || '',
        founded: b.founded ? Number(b.founded.value) : null,
        outcome: b.closed ? 'shut down' : 'unknown',
        description: desc,
        tags: [industry, ...desc.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 3)].slice(0, 12),
        sources: [b.c.value]
      };
    });
  const out = { about: `Imported from Wikidata (CC0) on ${new Date().toISOString().slice(0, 10)}: Indian companies founded since ${SINCE} with an industry. Facts only; see each source link.`, companies };
  fs.writeFileSync(path.join(__dirname, '..', 'data', 'companies-wikidata.json'), JSON.stringify(out, null, 1));
  const shut = companies.filter(c => c.outcome === 'shut down').length;
  console.log(`Imported ${companies.length} companies (${shut} closed).`);
})().catch(e => { console.error('Import failed:', e.response?.status || e.code || e.message); process.exit(1); });
