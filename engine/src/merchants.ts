// Engine-side merchant directory. This is not card data: it maps what the user types or the
// checkout link they share to a merchant, its categories and (where known) its MCC.
// Names in `aliases` are compared with the catalogue's merchant rule values after
// normalising both (lowercase, parentheses removed), so catalogue strings like
// "Swiggy (food only)" or "Amazon.in" land on the right merchant.

export interface Merchant {
  id: string;
  name: string;
  aliases: string[];
  domains: string[];
  categories: string[];
  mcc?: string;
  channel?: 'online' | 'in_store';
  international?: boolean;
  /** Payment platform/app this merchant is, e.g. the Scapia app or HDFC SmartBuy. */
  via?: string;
  /** Only these cards can be used here. */
  onlyCards?: string[];
  /** Foreign company that bills Indian cards in rupees (cards add a DCC / cross-border fee). */
  foreignBilledInInr?: boolean;
}

export const MERCHANTS: Merchant[] = [
  // General e-commerce
  { id: 'amazon', name: 'Amazon', aliases: ['amazon', 'amazon.in', 'amazon india'], domains: ['amazon.in', 'amzn.in', 'amzn.to', 'a.co'], categories: [] },
  { id: 'flipkart', name: 'Flipkart', aliases: ['flipkart'], domains: ['flipkart.com', 'dl.flipkart.com', 'fkrt.it', 'fkrt.co'], categories: [] },
  { id: 'shopsy', name: 'Shopsy', aliases: ['shopsy'], domains: ['shopsy.in'], categories: [] },
  { id: 'tata-cliq', name: 'Tata CLiQ', aliases: ['tata cliq', 'tatacliq'], domains: ['tatacliq.com'], categories: ['apparel', 'electronics'] },
  { id: 'tata-neu', name: 'Tata Neu', aliases: ['tata neu', 'tata neu app', 'tataneu'], domains: ['tataneu.com'], categories: [] },
  { id: 'myntra', name: 'Myntra', aliases: ['myntra'], domains: ['myntra.com', 'myntr.it'], categories: ['apparel'] },
  { id: 'ajio', name: 'Ajio', aliases: ['ajio'], domains: ['ajio.com'], categories: ['apparel'] },
  { id: 'nykaa', name: 'Nykaa', aliases: ['nykaa'], domains: ['nykaa.com', 'nykaafashion.com'], categories: ['personal care'] },
  { id: 'westside', name: 'Westside', aliases: ['westside'], domains: ['westside.com'], categories: ['apparel'] },
  { id: 'marks-spencer', name: 'Marks & Spencer', aliases: ['marks & spencer', 'marks and spencer', 'm&s'], domains: ['marksandspencer.in'], categories: ['apparel', 'department stores'] },
  { id: 'croma', name: 'Croma', aliases: ['croma'], domains: ['croma.com'], categories: ['electronics'] },
  { id: 'reliance-digital', name: 'Reliance Digital', aliases: ['reliance digital'], domains: ['reliancedigital.in'], categories: ['electronics'] },
  { id: 'igp', name: 'IGP', aliases: ['igp', 'indian gifts portal'], domains: ['igp.com'], categories: [] },

  // Grocery and food
  { id: 'bigbasket', name: 'BigBasket', aliases: ['bigbasket', 'big basket'], domains: ['bigbasket.com'], categories: ['grocery'] },
  { id: 'blinkit', name: 'Blinkit', aliases: ['blinkit'], domains: ['blinkit.com'], categories: ['grocery'] },
  { id: 'instamart', name: 'Instamart', aliases: ['instamart', 'swiggy instamart'], domains: [], categories: ['grocery'] },
  { id: 'zepto', name: 'Zepto', aliases: ['zepto'], domains: ['zeptonow.com'], categories: ['grocery'] },
  { id: 'reliance-smart', name: 'Reliance Smart Bazaar', aliases: ['reliance smart superstore', 'reliance smart bazaar', 'reliance smart'], domains: ['jiomart.com'], categories: ['grocery'] },
  { id: 'swiggy', name: 'Swiggy', aliases: ['swiggy', 'swiggy food'], domains: ['swiggy.com'], categories: ['food delivery'] },
  { id: 'genie', name: 'Swiggy Genie', aliases: ['genie', 'swiggy genie'], domains: [], categories: [] },
  { id: 'zomato', name: 'Zomato', aliases: ['zomato'], domains: ['zomato.com', 'zoma.to'], categories: ['food delivery'] },
  { id: 'dineout', name: 'Dineout', aliases: ['dineout'], domains: ['dineout.co.in'], categories: ['dining'] },
  { id: 'dominos', name: "Domino's", aliases: ["domino's", 'dominos'], domains: ['dominos.co.in'], categories: ['dining', 'food delivery'] },

  // Entertainment
  { id: 'bookmyshow', name: 'BookMyShow', aliases: ['bookmyshow', 'bms'], domains: ['in.bookmyshow.com', 'bookmyshow.com'], categories: ['movies', 'entertainment'] },
  { id: 'district', name: 'District', aliases: ['district', 'district by zomato', 'district dining'], domains: ['district.in'], categories: ['movies', 'entertainment'] },
  { id: 'pvr', name: 'PVR INOX', aliases: ['pvr', 'pvr inox', 'inox'], domains: ['pvrcinemas.com'], categories: ['movies', 'entertainment'] },
  { id: 'sony-liv', name: 'Sony LIV', aliases: ['sony liv', 'sonyliv'], domains: ['sonyliv.com'], categories: ['entertainment'] },
  { id: 'urban-company', name: 'Urban Company', aliases: ['urban company', 'urbanclap'], domains: ['urbancompany.com'], categories: [] },
  { id: 'dmart', name: 'DMart', aliases: ['dmart', 'd mart', 'avenue supermarts'], domains: ['dmart.in'], categories: ['grocery'], channel: 'in_store' },
  { id: 'cult-fit', name: 'Cult.fit', aliases: ['cult.fit', 'cultfit', 'cult'], domains: ['cult.fit'], categories: [] },

  // Health
  { id: 'apollo-247', name: 'Apollo 24|7', aliases: ['apollo 24|7', 'apollo 247', 'apollo'], domains: ['apollo247.com'], categories: ['pharmacies', 'healthcare'] },
  { id: 'tata-1mg', name: 'Tata 1mg', aliases: ['tata 1mg', '1mg'], domains: ['1mg.com'], categories: ['pharmacies'] },
  { id: 'netmeds', name: 'Netmeds', aliases: ['netmeds'], domains: ['netmeds.com'], categories: ['pharmacies'] },

  // Travel and transport
  { id: 'scapia', name: 'Scapia app', aliases: ['scapia', 'scapia app'], domains: ['scapia.cards'], categories: ['travel'], via: 'Scapia app', onlyCards: ['federal-scapia'] },
  { id: 'smartbuy', name: 'HDFC SmartBuy', aliases: ['smartbuy', 'hdfc smartbuy'], domains: ['offers.smartbuy.hdfcbank.com', 'smartbuy.hdfcbank.com'], categories: ['travel'], via: 'HDFC SmartBuy' },
  { id: 'makemytrip', name: 'MakeMyTrip', aliases: ['makemytrip', 'mmt', 'makemytrip flights/bus/cab', 'makemytrip hotels'], domains: ['makemytrip.com'], categories: ['travel'] },
  { id: 'cleartrip', name: 'Cleartrip', aliases: ['cleartrip'], domains: ['cleartrip.com'], categories: ['travel'] },
  { id: 'easemytrip', name: 'EaseMyTrip', aliases: ['easemytrip'], domains: ['easemytrip.com'], categories: ['travel'] },
  { id: 'yatra', name: 'Yatra', aliases: ['yatra'], domains: ['yatra.com'], categories: ['travel'] },
  { id: 'goibibo', name: 'Goibibo', aliases: ['goibibo'], domains: ['goibibo.com'], categories: ['travel'] },
  { id: 'air-india', name: 'Air India', aliases: ['air india'], domains: ['airindia.com'], categories: ['airlines', 'travel'] },
  { id: 'indigo', name: 'IndiGo', aliases: ['indigo'], domains: ['goindigo.in'], categories: ['airlines', 'travel'] },
  { id: 'taj', name: 'Taj (IHCL)', aliases: ['taj', 'ihcl', 'taj (ihcl)'], domains: ['tajhotels.com'], categories: ['hotels', 'travel'] },
  { id: 'irctc', name: 'IRCTC', aliases: ['irctc'], domains: ['irctc.co.in'], categories: ['railways', 'travel', 'transport'], mcc: '4112' },
  { id: 'uber', name: 'Uber', aliases: ['uber', 'uber moto', 'uber auto'], domains: ['uber.com'], categories: ['local cabs', 'transport'] },
  { id: 'ola', name: 'Ola', aliases: ['ola'], domains: ['olacabs.com'], categories: ['local cabs', 'transport'] },

  // Fuel
  { id: 'hpcl', name: 'HPCL', aliases: ['hpcl', 'hp petrol pump', 'hpcl outlets', 'hp pay'], domains: [], categories: ['fuel'], mcc: '5541', channel: 'in_store' },
  { id: 'bpcl', name: 'BPCL', aliases: ['bpcl', 'bpcl fuel outlets', 'bharat petroleum'], domains: [], categories: ['fuel'], mcc: '5541', channel: 'in_store' },
  { id: 'iocl', name: 'IndianOil', aliases: ['indianoil', 'indian oil', 'iocl', 'indianoil (iocl) outlets', 'indianoil outlets'], domains: [], categories: ['fuel'], mcc: '5541', channel: 'in_store' },
  { id: 'petrol-pump', name: 'Petrol pump', aliases: ['petrol pump', 'fuel', 'petrol', 'diesel'], domains: [], categories: ['fuel'], mcc: '5541', channel: 'in_store' },

  // Bills, insurance, rent, education
  { id: 'electricity', name: 'Electricity bill', aliases: ['electricity', 'electricity bill', 'bescom', 'tata power', 'adani electricity', 'msedcl'], domains: [], categories: ['utilities'], mcc: '4900', channel: 'online' },
  { id: 'bharatgas', name: 'Bharatgas', aliases: ['bharatgas', 'bharat gas', 'lpg'], domains: [], categories: ['utilities'], mcc: '4900', channel: 'online' },
  { id: 'mobile-bill', name: 'Mobile / broadband bill', aliases: ['mobile bill', 'broadband', 'broadband bill', 'recharge', 'jio', 'vi', 'bsnl'], domains: ['jio.com'], categories: ['telecom'], mcc: '4814', channel: 'online' },
  { id: 'airtel', name: 'Airtel Thanks app', aliases: ['airtel', 'airtel thanks app', 'airtel thanks app (utilities)'], domains: ['airtel.in'], categories: ['telecom'], mcc: '4814', channel: 'online' },
  { id: 'lic', name: 'LIC', aliases: ['lic', 'lic india', 'life insurance corporation', 'lic premium'], domains: ['licindia.in', 'ebiz.licindia.in'], categories: ['insurance'], mcc: '6300', channel: 'online' },
  { id: 'insurance', name: 'Insurance premium', aliases: ['insurance', 'insurance premium', 'policybazaar', 'life insurance', 'health insurance'], domains: ['policybazaar.com'], categories: ['insurance'], mcc: '6300', channel: 'online' },
  { id: 'fastag', name: 'FASTag top-up', aliases: ['fastag', 'fastag recharge', 'toll'], domains: [], categories: ['tolls'], mcc: '4784', channel: 'online' },
  { id: 'government', name: 'Government payment', aliases: ['ghmc', 'property tax', 'government', 'challan', 'passport fee'], domains: ['ghmc.gov.in'], categories: ['government'], mcc: '9311', channel: 'online' },
  { id: 'rent', name: 'Rent', aliases: ['rent', 'house rent', 'nobroker'], domains: ['nobroker.in'], categories: ['rent'], mcc: '6513', channel: 'online' },
  { id: 'education', name: 'School / college fees', aliases: ['education', 'school fees', 'college fees', 'tuition'], domains: [], categories: ['education'], mcc: '8299', channel: 'online' },
  { id: 'wallet-load', name: 'Wallet load', aliases: ['wallet load', 'wallet', 'paytm wallet', 'amazon pay balance'], domains: [], categories: ['wallet load'], mcc: '6540', channel: 'online' },

  // Foreign companies that bill Indian cards in rupees (DCC / cross-border fee applies)
  { id: 'anthropic', name: 'Claude (Anthropic)', aliases: ['claude', 'anthropic', 'claude pro', 'claude subscription', 'claude.ai'], domains: ['claude.ai', 'anthropic.com'], categories: ['software'], channel: 'online', international: true, foreignBilledInInr: true },
  { id: 'openai', name: 'ChatGPT (OpenAI)', aliases: ['chatgpt', 'openai', 'chatgpt plus'], domains: ['openai.com', 'chatgpt.com'], categories: ['software'], channel: 'online', international: true, foreignBilledInInr: true },
  { id: 'google-workspace', name: 'Google Workspace / Cloud', aliases: ['google workspace', 'google cloud'], domains: ['workspace.google.com', 'cloud.google.com'], categories: ['software'], channel: 'online', international: true, foreignBilledInInr: true },

  // Foreign
  { id: 'amazon-us', name: 'Amazon.com (US)', aliases: ['amazon.com', 'amazon us'], domains: ['amazon.com'], categories: [], international: true },
  { id: 'aliexpress', name: 'AliExpress', aliases: ['aliexpress'], domains: ['aliexpress.com'], categories: [], international: true },
];

export function normName(s: string): string {
  return s
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ')
    .replace(/[’']/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/** Parenthetical part of a catalogue value, e.g. "food only" from "Swiggy (food only)". */
export function parenNote(s: string): string | undefined {
  const m = s.match(/\((.*?)\)/);
  return m ? m[1] : undefined;
}

export function findMerchant(nameOrId: string): Merchant | undefined {
  const n = normName(nameOrId);
  return (
    MERCHANTS.find((m) => m.id === n) ??
    MERCHANTS.find((m) => normName(m.name) === n || m.aliases.some((a) => normName(a) === n)) ??
    MERCHANTS.find((m) => m.aliases.some((a) => a.toLowerCase() === nameOrId.toLowerCase().trim()))
  );
}

/** Does a catalogue merchant value (e.g. "Swiggy (food only)") refer to this merchant? */
export function merchantMatches(m: Merchant, catalogueValue: string): boolean {
  const raw = catalogueValue.toLowerCase().trim();
  const n = normName(catalogueValue);
  const names = [m.id, m.name, ...m.aliases];
  return names.some((a) => a.toLowerCase() === raw || normName(a) === n);
}

export function merchantFromLink(link: string): Merchant | undefined {
  let host: string;
  try {
    host = new URL(link.includes('://') ? link : `https://${link}`).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  host = host.replace(/^(www|m)\./, '');
  let best: Merchant | undefined;
  let bestLen = 0;
  for (const m of MERCHANTS) {
    for (const d of m.domains) {
      if ((host === d || host.endsWith(`.${d}`)) && d.length > bestLen) {
        best = m;
        bestLen = d.length;
      }
    }
  }
  return best;
}
