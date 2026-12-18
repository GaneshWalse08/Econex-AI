/** Finds the ECONEX companies and business types a question is about. Plain rules: no AI, no guessing between two matches. */
const words = (s) => s.split(/\s+/).filter(Boolean);
const GENERIC = new Set(words(`limited ltd company corporation corp india indian industries enterprises enterprise technologies technology services solutions
  laboratories products systems financial finance the of and motors paints cements tyres healthcare institute international`));
/** First words that are ordinary words or shared by a whole group: never enough on their own. */
const COMMON = new Set(words(`power oil state life page bank container united bharat hindustan national info premier max sun general shree steel coal punjab persistent
  eternal oracle au pi rec hero torrent divis federal tata bajaj adani hdfc icici sbi jsw godrej apollo mahindra tech avenue larsen great indus inter interglobe hotels central the dr`));
const EXTRA = {
  SBIN: ['sbi', 'state bank'], LT: ['l&t', 'larsen', 'larsen and toubro', 'larsen & toubro'], 'M&M': ['m&m', 'mahindra', 'mahindra and mahindra'],
  HINDUNILVR: ['hul', 'hindustan unilever'], BHARTIARTL: ['airtel', 'bharti airtel'], KOTAKBANK: ['kotak', 'kotak bank'], INDIGO: ['indigo', 'interglobe'],
  ETERNAL: ['zomato', 'blinkit'], DMART: ['d-mart', 'dmart', 'avenue supermarts'], HDFCBANK: ['hdfc', 'hdfc bank'], ICICIBANK: ['icici', 'icici bank'],
  HEROMOTOCO: ['hero motocorp', 'hero moto'], LICI: ['lic'], TMPV: ['tata motors', 'tata motor'], ADANIPORTS: ['adani ports', 'adani port'], ADANIGREEN: ['adani green'],
  TRENT: ['zudio', 'westside'], IOC: ['indian oil', 'iocl'], HINDPETRO: ['hpcl', 'hindustan petroleum'], BPCL: ['bharat petroleum'], MARUTI: ['maruti', 'maruti suzuki'],
  DRREDDY: ['dr reddy', 'dr reddys', "dr reddy's", 'dr. reddy', "dr. reddy's", 'dr. reddys'], COLPAL: ['colgate'], NAUKRI: ['naukri', 'info edge'], EICHERMOT: ['royal enfield', 'eicher'],
  MOTHERSON: ['motherson'], INDHOTEL: ['taj hotels', 'indian hotels'], PERSISTENT: ['persistent systems'], SUNPHARMA: ['sun pharma'], TECHM: ['tech mahindra'],
  POWERGRID: ['power grid', 'powergrid'], APOLLOHOSP: ['apollo hospital', 'apollo hospitals'], TATACONSUM: ['tata consumer'], SHRIRAMFIN: ['shriram finance', 'shriram'],
  JIOFIN: ['jio financial', 'jio finance', 'jio'], UNITDSPR: ['united spirits'], BERGEPAINT: ['berger paints', 'berger'], AMBUJACEM: ['ambuja', 'ambuja cement'],
  ULTRACEMCO: ['ultratech', 'ultratech cement'], SHREECEM: ['shree cement'], DIVISLAB: ['divis lab', "divi's", 'divis'], CHOLAFIN: ['chola', 'cholamandalam'],
  TORNTPHARM: ['torrent pharma'], FEDERALBNK: ['federal bank'], PNB: ['punjab national bank'], PREMIERENE: ['premier energies'], RECLTD: ['rec limited', 'rec ltd'],
  RELIANCE: ['ril', 'reliance'], SBILIFE: ['sbi life', 'sbi life insurance'], HDFCLIFE: ['hdfc life', 'hdfc life insurance'], ICICIPRULI: ['icici prudential', 'icici life'], ICICIGI: ['icici lombard'],
  HDFCAMC: ['hdfc amc', 'hdfc asset management', 'hdfc mutual fund'], JSWENERGY: ['jsw energy'], GODREJPROP: ['godrej properties'], GODREJCP: ['godrej consumer'], ADANIENT: ['adani enterprises'], ADANIPOWER: ['adani power'], IDFCFIRSTB: ['idfc'], BANKBARODA: ['bob'],
};
/** Symbols that are also ordinary words: only when typed in capitals. */
const WORD_SYMBOLS = new Set(['LT', 'BEL', 'HAL', 'ACC', 'SAIL', 'ETERNAL', 'PERSISTENT']);

export const SECTORS = {
  'Information Technology': ['information technology', 'it sector', 'it companies', 'it company', 'it stocks', 'it shares', 'it industry', 'it firms', 'software', 'tech'],
  Banking: ['banking', 'banks', 'bank'],
  'Financial Services': ['financial services', 'lenders', 'lender', 'nbfc', 'nbfcs', 'finance companies', 'finance sector', 'financial sector'],
  Insurance: ['insurance', 'insurers', 'insurer'],
  Automobile: ['automobile', 'automobiles', 'auto', 'car', 'cars', 'vehicle', 'vehicles', 'two wheeler', 'bike', 'carmaker', 'carmakers', 'automaker', 'automakers'],
  Pharmaceuticals: ['pharmaceuticals', 'pharmaceutical', 'pharma', 'drug makers', 'drug maker', 'drugmaker', 'drugmakers', 'medicine'],
  Healthcare: ['healthcare', 'hospital', 'hospitals'],
  FMCG: ['fmcg', 'consumer goods', 'food companies'],
  'Consumer Durables': ['consumer durables', 'durables', 'paint companies'],
  'Consumer Services': ['consumer services', 'retail', 'hotels'],
  'Construction Materials': ['construction materials', 'cement'],
  'Metals & Mining': ['metals and mining', 'metals & mining', 'metal', 'metals', 'mining', 'miner', 'miners', 'steel', 'steelmaker', 'steelmakers'],
  'Oil, Gas & Consumable Fuels': ['oil and gas', 'oil & gas', 'oil', 'gas', 'fuel', 'petroleum'],
  Power: ['power sector', 'power companies', 'power stocks', 'power company', 'power producers', 'electricity', 'utilities', 'utility'],
  'Renewable Energy': ['renewable energy companies', 'renewable energy sector', 'renewable energy stocks', 'solar companies', 'wind companies', 'solar stocks'],
  'Capital Goods': ['capital goods', 'engineering companies'],
  Chemicals: ['chemicals', 'chemical companies', 'chemical sector', 'chemical stocks'],
  Infrastructure: ['infrastructure', 'infra'],
  Realty: ['realty', 'real estate', 'property'],
  Telecom: ['telecom', 'telecommunication'],
};

/** " lower case words " with a space at both ends, so ` word ` finds whole words only. */
export const norm = (s) => ` ${s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘]/g, "'").replace(/'s\b/g, '').replace(/[^a-z0-9&'/.-]+/g, ' ')
  .replace(/[.'-]+(?=\s|$)/g, '').trim().replace(/\s+/g, ' ')} `;

/** [{alias, symbol}] sorted longest first. An alias that fits two companies is dropped. */
export function buildAliases(companies) {
  const map = new Map();
  const add = (alias, symbol) => {
    const a = norm(alias).trim();
    if (a.length < 2) return;
    if (!map.has(a)) map.set(a, symbol);
    else if (map.get(a) !== symbol) map.set(a, null);
  };
  const known = new Set(companies.map((c) => c.symbol));
  for (const { symbol, name } of companies) {
    const full = norm((name ?? symbol).replace(/\(india\)/i, '')).trim().split(' ');
    while (full.length > 1 && ['limited', 'ltd', 'company', 'india'].includes(full.at(-1))) full.pop();
    if (full.length > 1 && full[0] === 'the') full.shift();
    add(full.join(' '), symbol);
    const short = [...full];
    while (short.length > 1 && GENERIC.has(short.at(-1))) short.pop();
    if (short.length > 1) add(short.join(' '), symbol);
    if (short[0].length > 2 && !COMMON.has(short[0])) add(short[0], symbol);
  }
  for (const { symbol } of companies) if (!WORD_SYMBOLS.has(symbol)) map.set(symbol.toLowerCase(), symbol);
  for (const [symbol, names] of Object.entries(EXTRA)) if (known.has(symbol)) names.forEach((n) => map.set(norm(n).trim(), symbol));
  // A word symbol is listed as "=ACC": it never matches typed text, it only says that the company exists.
  return [...map].filter(([, s]) => s).map(([a, symbol]) => ({ alias: WORD_SYMBOLS.has(a.toUpperCase()) ? `=${symbol}` : a, symbol })).sort((a, b) => b.alias.length - a.alias.length);
}

/** One typing mistake: a letter wrong, missing, extra, or two swapped. */
export function oneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const ra = a.slice(i);
  const rb = b.slice(i);
  return ra.slice(1) === rb.slice(1) || ra.slice(1) === rb || ra === rb.slice(1)
    || (ra.length > 1 && ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
}

/** {symbols in the order they are named, rest = the question without the names, phrased = with "the company" instead, corrected = [{from, symbol}]} */
export function findCompanies(question, aliases) {
  let text = norm(question);
  const hits = [];
  const take = (alias, symbol) => {
    const at = text.indexOf(` ${alias} `);
    if (at < 0) return;
    hits.push({ symbol, at });
    text = text.split(` ${alias} `).join(` ${'#'.repeat(alias.length)} `);
  };
  // "BEL" is a company, "bel" is not; a question typed entirely in capitals says nothing either way.
  if (/[a-z]/.test(question)) {
    const listed = new Set(aliases.map((a) => a.symbol));
    for (const [word] of question.matchAll(/(?<![\w&-])[A-Z]+(?![\w&-])/g)) if (WORD_SYMBOLS.has(word) && listed.has(word)) take(word.toLowerCase(), word);
  }
  aliases.forEach(({ alias, symbol }) => take(alias, symbol));
  const corrected = [];
  if (!hits.length) {
    for (const symbol of WORD_SYMBOLS) { // "Did Eternal…": a capital letter inside the sentence
      if (symbol.length > 4 && new RegExp(`(?<=[a-z'’] )${symbol[0]}${symbol.slice(1).toLowerCase()}\\b`).test(question) && aliases.some((a) => a.symbol === symbol)) take(symbol.toLowerCase(), symbol);
    }
  }
  if (!hits.length) {
    const singles = aliases.filter(({ alias }) => alias.length >= 6 && !alias.includes(' '));
    const pairs = aliases.filter(({ alias }) => alias.length >= 8 && alias.split(' ').length === 2);
    const typed = words(text);
    for (let i = 0; i + 1 < typed.length && !hits.length; i += 1) {
      const two = `${typed[i]} ${typed[i + 1]}`;
      const found = two.length >= 8 ? [...new Set(pairs.filter(({ alias }) => oneEdit(two, alias)).map((a) => a.symbol))] : [];
      if (found.length === 1) { take(two, found[0]); corrected.push({ from: two, symbol: found[0] }); }
    }
    if (!hits.length) for (const w of words(text).filter((x) => x.length >= 6)) {
      const found = [...new Set(singles.filter(({ alias }) => oneEdit(w, alias)).map((a) => a.symbol))];
      if (found.length === 1) { take(w, found[0]); corrected.push({ from: w, symbol: found[0] }); }
    }
  }
  const symbols = [...new Set(hits.sort((a, b) => a.at - b.at).map((h) => h.symbol))];
  const without = (to) => text.replace(/#+/g, to).trim().replace(/\s+/g, ' ');
  return { symbols, rest: ` ${without(' ')} `, phrased: without('the company'), corrected };
}

const SECTOR_ALIASES = Object.entries(SECTORS).flatMap(([sector, names]) => names.map((alias) => ({ alias, sector }))).sort((a, b) => b.alias.length - a.alias.length);

export function findSectors(question, rest = norm(question)) {
  let text = /[a-z]/.test(question) && /\bIT\b/.test(question) ? rest.replace(/ it /, ' information technology ') : rest;
  const out = [];
  for (const { alias, sector } of SECTOR_ALIASES) {
    if (!text.includes(` ${alias} `)) continue;
    text = text.split(` ${alias} `).join(' # ');
    if (!out.includes(sector)) out.push(sector);
  }
  return out;
}
