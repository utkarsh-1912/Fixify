// Exchanges, their sessions and holidays, and what is open at a given moment.
import { HOLIDAYS_2027 } from './holidays2027';
import { SHORT_DAYS_2027 } from './shortDays2027';

export const REGIONS = ["All", "Americas", "Europe", "Asia-Pacific", "South Asia", "Middle East", "Africa"];

export const SESSION_COLORS = {
  pre: "#f59e0b",     // Amber
  regular: "#10b981", // Emerald Green
  post: "#8b5cf6",    // Violet
  closed: "#475569",  // Slate Gray
  weekend: "#334155", // Dark Slate
  holiday: "#e11d48", // Rose Red
};

export const TIMEZONE_OPTIONS = [
  { value: "UTC", label: "UTC (Coordinated Universal)" },
  { value: "local", label: "Local Device Time" },
  { value: "America/New_York", label: "EST/EDT (New York - NYSE/NASDAQ)" },
  { value: "America/Chicago", label: "CST/CDT (Chicago)" },
  { value: "America/Los_Angeles", label: "PST/PDT (Los Angeles)" },
  { value: "America/Toronto", label: "EST/EDT (Toronto - TSX)" },
  { value: "America/Sao_Paulo", label: "BRT (São Paulo - B3)" },
  { value: "Europe/London", label: "GMT/BST (London - LSE)" },
  { value: "Europe/Paris", label: "CET/CEST (Paris - Euronext)" },
  { value: "Europe/Berlin", label: "CET/CEST (Frankfurt - XETRA)" },
  { value: "Europe/Moscow", label: "MSK (Moscow - MOEX)" },
  { value: "Asia/Dubai", label: "GST (Dubai - DFM)" },
  { value: "Asia/Riyadh", label: "AST (Riyadh - Tadawul)" },
  { value: "Asia/Kolkata", label: "IST (India - NSE/BSE)" },
  { value: "Asia/Singapore", label: "SGT (Singapore - SGX)" },
  { value: "Asia/Shanghai", label: "CST (Shanghai - SSE)" },
  { value: "Asia/Hong_Kong", label: "HKT (Hong Kong - HKEX)" },
  { value: "Asia/Tokyo", label: "JST (Tokyo - TSE)" },
  { value: "Asia/Seoul", label: "KST (Seoul - KRX)" },
  { value: "Australia/Sydney", label: "AEST/AEDT (Sydney - ASX)" },
  { value: "Pacific/Auckland", label: "NZST/NZDT (Auckland - NZX)" },
];

export const DEFAULT_HOLIDAYS = {
  "01-01": "New Year's Day",
  "04-03": "Good Friday",
  "12-25": "Christmas Day",
};

export const EXCHANGE_HOLIDAYS = {
  nyse: { "01-01": "New Year's Day", "01-19": "MLK Jr. Day", "02-16": "Presidents' Day", "04-03": "Good Friday", "05-25": "Memorial Day", "06-19": "Juneteenth", "07-04": "Independence Day", "09-07": "Labor Day", "11-26": "Thanksgiving", "12-25": "Christmas Day" },
  nasdaq: { "01-01": "New Year's Day", "01-19": "MLK Jr. Day", "02-16": "Presidents' Day", "04-03": "Good Friday", "05-25": "Memorial Day", "06-19": "Juneteenth", "07-04": "Independence Day", "09-07": "Labor Day", "11-26": "Thanksgiving", "12-25": "Christmas Day" },
  tsx: { "01-01": "New Year's Day", "02-16": "Family Day", "04-03": "Good Friday", "05-18": "Victoria Day", "07-01": "Canada Day", "08-03": "Civic Holiday", "09-07": "Labour Day", "09-30": "Truth & Reconciliation Day", "10-12": "Thanksgiving", "12-25": "Christmas Day", "12-26": "Boxing Day" },
  bmv: { "01-01": "New Year's Day", "02-02": "Constitution Day", "03-16": "Juarez Birthday", "04-03": "Good Friday", "05-01": "Labor Day", "09-16": "Independence Day", "11-16": "Revolution Day", "12-25": "Christmas Day" },
  b3: { "01-01": "New Year's Day", "03-03": "Carnival Tuesday", "04-03": "Good Friday", "04-21": "Tiradentes Day", "05-01": "Labor Day", "06-19": "Corpus Christi", "09-07": "Independence Day", "10-12": "Our Lady of Aparecida", "11-02": "All Souls Day", "11-15": "Proclamation of Republic", "11-20": "Black Consciousness Day", "12-25": "Christmas Day" },
  lse: { "01-01": "New Year's Day", "04-03": "Good Friday", "04-06": "Easter Monday", "05-04": "Early May Bank Holiday", "05-25": "Spring Bank Holiday", "08-31": "Summer Bank Holiday", "12-25": "Christmas Day", "12-26": "Boxing Day" },
  euronext: { "01-01": "New Year's Day", "04-03": "Good Friday", "04-06": "Easter Monday", "05-01": "Labour Day", "05-08": "Victory Day", "05-14": "Ascension Day", "07-14": "Bastille Day", "11-11": "Armistice Day", "12-25": "Christmas Day" },
  xetra: { "01-01": "New Year's Day", "04-03": "Good Friday", "04-06": "Easter Monday", "05-01": "Labour Day", "05-14": "Ascension Day", "05-25": "Whit Monday", "10-03": "German Unity Day", "12-25": "Christmas Day", "12-26": "Boxing Day" },
  six: { "01-01": "New Year's Day", "01-02": "Berchtoldstag", "04-03": "Good Friday", "04-06": "Easter Monday", "05-14": "Ascension Day", "05-25": "Whit Monday", "08-01": "Swiss National Day", "12-25": "Christmas Day", "12-26": "Boxing Day" },
  tse: { "01-01": "New Year's Day", "01-12": "Coming of Age Day", "02-11": "National Foundation Day", "02-23": "Emperor's Birthday", "03-20": "Vernal Equinox", "04-29": "Showa Day", "05-03": "Constitution Memorial Day", "05-04": "Greenery Day", "05-05": "Children's Day", "07-20": "Marine Day", "09-21": "Respect for Aged Day", "09-22": "Autumnal Equinox", "10-12": "Sports Day", "11-03": "Culture Day", "11-23": "Labor Thanksgiving Day" },
  sse: { "01-01": "New Year's Day", "01-29": "Chinese New Year", "01-30": "Spring Festival", "04-04": "Qingming Festival", "05-01": "Labour Day", "05-31": "Dragon Boat Festival", "10-01": "National Day Golden Week", "10-06": "Mid-Autumn Festival" },
  szse: { "01-01": "New Year's Day", "01-29": "Chinese New Year", "01-30": "Spring Festival", "04-04": "Qingming Festival", "05-01": "Labour Day", "05-31": "Dragon Boat Festival", "10-01": "National Day Golden Week", "10-06": "Mid-Autumn Festival" },
  hkex: { "01-01": "New Year's Day", "01-29": "Lunar New Year Day 1", "01-30": "Lunar New Year Day 2", "04-03": "Good Friday", "04-04": "Ching Ming Festival", "04-06": "Easter Monday", "05-05": "Buddha's Birthday", "05-31": "Dragon Boat Festival", "07-01": "HKSAR Establishment Day", "10-01": "National Day", "12-25": "Christmas Day", "12-26": "Boxing Day" },
  nse: { "01-26": "Republic Day", "02-26": "Mahashivratri", "03-14": "Holi", "04-03": "Good Friday", "04-14": "Dr. Ambedkar Jayanti", "05-01": "Maharashtra Day", "06-07": "Bakri Id / Eid-ul-Adha", "08-15": "Independence Day", "08-27": "Ganesh Chaturthi", "10-02": "Mahatma Gandhi Jayanti", "10-20": "Diwali Laxmi Pujan", "11-05": "Guru Nanak Jayanti", "12-25": "Christmas Day" },
  asx: { "01-01": "New Year's Day", "01-26": "Australia Day", "04-03": "Good Friday", "04-06": "Easter Monday", "04-25": "ANZAC Day", "06-08": "King's Birthday", "12-25": "Christmas Day", "12-26": "Boxing Day" },
  tadawul: { "02-22": "Saudi Founding Day", "03-20": "Eid al-Fitr Holiday", "06-05": "Arafat Day", "06-06": "Eid al-Adha Holiday", "09-23": "Saudi National Day" },
  dfm: { "01-01": "New Year's Day", "03-20": "Eid al-Fitr Holiday", "06-05": "Arafat Day", "06-06": "Eid al-Adha Holiday", "06-27": "Islamic New Year", "09-05": "Prophet's Birthday", "12-01": "Commemoration Day", "12-02": "UAE National Day" },
  jse: { "01-01": "New Year's Day", "03-21": "Human Rights Day", "04-03": "Good Friday", "04-06": "Family Day", "04-27": "Freedom Day", "05-01": "Workers' Day", "06-16": "Youth Day", "08-09": "National Women's Day", "09-24": "Heritage Day", "12-16": "Day of Reconciliation", "12-25": "Christmas Day", "12-26": "Day of Goodwill" },
};

export const CONTINENTS = [
  // North America
  { name: "North America", pts: [
    [71,-156],[70,-141],[69,-131],[60,-139],[58,-135],[54,-133],[48,-124],[38,-123],[34,-118],[32,-114],[30,-115],[23,-110],[20,-105],[16,-93],[15,-90],[14,-87],[10,-83],[8,-77],[10,-75],[14,-83],[18,-88],[21,-89],[25,-80],[25,-97],[29,-89],[25,-80],[30,-81],[35,-75],[41,-70],[44,-64],[47,-53],[52,-55],[58,-63],[60,-64],[62,-72],[66,-85],[70,-95],[72,-110],[71,-130],[71,-156]
  ]},
  // Greenland
  { name: "Greenland", pts: [
    [78,-69],[82,-42],[81,-12],[76,-19],[68,-26],[60,-43],[65,-53],[72,-56],[78,-69]
  ]},
  // South America
  { name: "South America", pts: [
    [12,-72],[10,-62],[8,-53],[5,-51],[0,-48],[-5,-35],[-8,-35],[-12,-37],[-18,-39],[-23,-42],[-30,-50],[-34,-53],[-42,-64],[-50,-68],[-55,-66],[-54,-71],[-50,-74],[-42,-74],[-33,-71],[-20,-70],[-12,-77],[-5,-81],[0,-80],[5,-77],[10,-75],[12,-72]
  ]},
  // Unified Eurasia (Europe + Asia seamlessly connected)
  { name: "Eurasia", pts: [
    [36,-9],[43,-9],[44,-1],[47,-2],[48,4],[54,8],[58,11],[65,12],[70,20],[71,28],[70,40],[73,80],[75,100],[73,125],[70,140],[60,165],[55,160],[50,140],[45,135],[40,120],[30,121],[22,114],[20,108],[10,104],[1,104],[5,100],[12,99],[22,89],[15,80],[8,77],[20,73],[25,68],[30,62],[25,56],[22,59],[15,53],[12,44],[15,42],[25,36],[30,32],[37,42],[40,26],[38,24],[36,22],[37,15],[40,18],[44,12],[43,6],[38,0],[36,-9]
  ]},
  // British Isles
  { name: "UK & Ireland", pts: [
    [50,-5],[54,-3],[58,-6],[58,-3],[52,1],[50,-5]
  ]},
  // Africa
  { name: "Africa", pts: [
    [35,-6],[35,10],[32,25],[31,32],[28,34],[22,37],[12,43],[11,51],[9,51],[4,48],[1,42],[-5,39],[-11,40],[-16,38],[-25,35],[-33,27],[-34,18],[-30,17],[-22,14],[-15,12],[-5,9],[5,-3],[5,-10],[10,-14],[15,-17],[21,-17],[28,-13],[35,-6]
  ]},
  // Madagascar
  { name: "Madagascar", pts: [
    [-12,49],[-16,50],[-25,47],[-25,44],[-15,46],[-12,49]
  ]},
  // Japan
  { name: "Japan", pts: [
    [31,130],[34,136],[36,139],[40,140],[45,142],[43,144],[38,141],[35,135],[31,130]
  ]},
  // Australia Mainland
  { name: "Australia", pts: [
    [-12,131],[-14,136],[-12,142],[-18,146],[-24,153],[-30,153],[-38,147],[-38,140],[-35,135],[-34,122],[-32,115],[-26,113],[-20,114],[-15,124],[-12,131]
  ]},
  // New Zealand
  { name: "New Zealand", pts: [
    [-34,172],[-38,178],[-41,175],[-46,168],[-46,166],[-41,172],[-37,175],[-34,172]
  ]},
];

export const MARKETS = [
  // Americas
  { id:"nyse", name:"NYSE", fullName:"New York Stock Exchange", region:"Americas", code:"US", lat:40.71, lng:-74.01, timezone:"America/New_York", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{preMarket:{start:4,end:9.5}, regular:{start:9.5,end:16}, postMarket:{start:16,end:20}} },
  { id:"nasdaq", name:"NASDAQ", fullName:"NASDAQ Stock Market", region:"Americas", code:"US", lat:40.72, lng:-73.99, timezone:"America/New_York", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{preMarket:{start:4,end:9.5}, regular:{start:9.5,end:16}, postMarket:{start:16,end:20}} },
  { id:"tsx", name:"TSX", fullName:"Toronto Stock Exchange", region:"Americas", code:"CA", lat:43.65, lng:-79.38, timezone:"America/Toronto", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{preMarket:{start:7,end:9.5}, regular:{start:9.5,end:16}, postMarket:{start:16,end:17}} },
  { id:"bmv", name:"BMV", fullName:"Bolsa Mexicana de Valores", region:"Americas", code:"MX", lat:19.43, lng:-99.13, timezone:"America/Mexico_City", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:8.5,end:15}} },
  { id:"b3", name:"B3", fullName:"B3 - Brasil Bolsa Balcão", region:"Americas", code:"BR", lat:-23.55, lng:-46.63, timezone:"America/Sao_Paulo", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:10,end:17.5}} },
  { id:"bcba", name:"BCBA", fullName:"Buenos Aires Stock Exchange", region:"Americas", code:"AR", lat:-34.60, lng:-58.38, timezone:"America/Argentina/Buenos_Aires", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:11,end:17}} },
  
  // Europe
  { id:"lse", name:"LSE", fullName:"London Stock Exchange", region:"Europe", code:"GB", lat:51.51, lng:-0.13, timezone:"Europe/London", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{preMarket:{start:7,end:8}, regular:{start:8,end:16.5}} },
  { id:"euronext", name:"Euronext", fullName:"Euronext Paris", region:"Europe", code:"FR", lat:48.86, lng:2.35, timezone:"Europe/Paris", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9,end:17.5}} },
  { id:"xetra", name:"XETRA", fullName:"Deutsche Börse XETRA", region:"Europe", code:"DE", lat:50.11, lng:8.68, timezone:"Europe/Berlin", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9,end:17.5}} },
  { id:"six", name:"SIX", fullName:"SIX Swiss Exchange", region:"Europe", code:"CH", lat:47.38, lng:8.54, timezone:"Europe/Zurich", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9,end:17.5}} },
  { id:"bme", name:"BME", fullName:"Bolsas y Mercados Españoles", region:"Europe", code:"ES", lat:40.42, lng:-3.70, timezone:"Europe/Madrid", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9,end:17.5}} },
  { id:"borsa", name:"Borsa Italiana", fullName:"Borsa Italiana (Milan)", region:"Europe", code:"IT", lat:45.46, lng:9.19, timezone:"Europe/Rome", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9,end:17.42}} },
  { id:"omx", name:"OMX", fullName:"Nasdaq Stockholm", region:"Europe", code:"SE", lat:59.33, lng:18.07, timezone:"Europe/Stockholm", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9,end:17.5}} },
  { id:"moex", name:"MOEX", fullName:"Moscow Exchange", region:"Europe", code:"RU", lat:55.76, lng:37.62, timezone:"Europe/Moscow", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{preMarket:{start:7,end:10}, regular:{start:10,end:18.83}} },
  
  // Asia-Pacific
  { id:"tse", name:"TSE", fullName:"Tokyo Stock Exchange", region:"Asia-Pacific", code:"JP", lat:35.68, lng:139.69, timezone:"Asia/Tokyo", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9,end:15.5}} },
  { id:"sse", name:"SSE", fullName:"Shanghai Stock Exchange", region:"Asia-Pacific", code:"CN", lat:31.23, lng:121.47, timezone:"Asia/Shanghai", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9.5,end:15}} },
  { id:"szse", name:"SZSE", fullName:"Shenzhen Stock Exchange", region:"Asia-Pacific", code:"CN", lat:22.54, lng:114.06, timezone:"Asia/Shanghai", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9.5,end:15}} },
  { id:"hkex", name:"HKEX", fullName:"Hong Kong Exchanges", region:"Asia-Pacific", code:"HK", lat:22.32, lng:114.17, timezone:"Asia/Hong_Kong", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{preMarket:{start:9,end:9.5}, regular:{start:9.5,end:16}} },
  { id:"sgx", name:"SGX", fullName:"Singapore Exchange", region:"Asia-Pacific", code:"SG", lat:1.28, lng:103.85, timezone:"Asia/Singapore", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9,end:17}} },
  { id:"asx", name:"ASX", fullName:"Australian Securities Exchange", region:"Asia-Pacific", code:"AU", lat:-33.87, lng:151.21, timezone:"Australia/Sydney", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{preMarket:{start:7,end:10}, regular:{start:10,end:16}} },
  { id:"nzx", name:"NZX", fullName:"New Zealand Exchange", region:"Asia-Pacific", code:"NZ", lat:-41.29, lng:174.78, timezone:"Pacific/Auckland", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:10,end:16.75}} },
  { id:"krx", name:"KRX", fullName:"Korea Exchange", region:"Asia-Pacific", code:"KR", lat:37.57, lng:126.98, timezone:"Asia/Seoul", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9,end:15.5}} },
  
  // South Asia
  { id:"nse", name:"NSE", fullName:"National Stock Exchange of India", region:"South Asia", code:"IN", lat:19.08, lng:72.88, timezone:"Asia/Kolkata", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{preMarket:{start:9,end:9.25}, regular:{start:9.25,end:15.5}} },
  { id:"bse", name:"BSE", fullName:"BSE (Bombay Stock Exchange)", region:"South Asia", code:"IN", lat:18.93, lng:72.83, timezone:"Asia/Kolkata", tier:"major", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{preMarket:{start:9,end:9.25}, regular:{start:9.25,end:15.5}} },
  { id:"psx", name:"PSX", fullName:"Pakistan Stock Exchange", region:"South Asia", code:"PK", lat:24.86, lng:67.01, timezone:"Asia/Karachi", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9.5,end:15.5}} },
  
  // Middle East
  { id:"tadawul", name:"Tadawul", fullName:"Saudi Stock Exchange", region:"Middle East", code:"SA", lat:24.71, lng:46.67, timezone:"Asia/Riyadh", tier:"minor", weekendDays:[5,6], tradingDays:"Sun - Thu", sessions:{regular:{start:10,end:15}} },
  { id:"dfm", name:"DFM", fullName:"Dubai Financial Market", region:"Middle East", code:"AE", lat:25.20, lng:55.27, timezone:"Asia/Dubai", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:10,end:14}} },
  
  // Africa
  { id:"jse", name:"JSE", fullName:"Johannesburg Stock Exchange", region:"Africa", code:"ZA", lat:-26.20, lng:28.04, timezone:"Africa/Johannesburg", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9,end:17}} },
  { id:"nse_ke", name:"NSE Kenya", fullName:"Nairobi Securities Exchange", region:"Africa", code:"KE", lat:-1.29, lng:36.82, timezone:"Africa/Nairobi", tier:"minor", weekendDays:[0,6], tradingDays:"Mon - Fri", sessions:{regular:{start:9.5,end:15}}, changes:[{ from:"2027-01-04", regular:{start:9.5,end:16} }] },
];

export const EXCHANGE_KNOWLEDGEBASE = {
  nyse: { mic:"XNYS", city:"New York, USA", currency:"USD", index:"S&P 500 / DJIA", settlement:"T+1", fixVersion:"FIX 4.2 / FIX 4.4 / FIX 5.0", protocols:"NYSE Pillar / FAST", latency:"< 50 μs", notes:"World's largest exchange by market cap. Operates NYSE Pillar matching engine. Closing Auction takes place at 16:00 EST." },
  nasdaq: { mic:"XNAS", city:"New York, USA", currency:"USD", index:"NASDAQ 100", settlement:"T+1", fixVersion:"FIX 4.2 / FIX 5.0", protocols:"OUCH 5.0 / ITCH 5.0", latency:"< 30 μs", notes:"Pioneer in electronic trading. Features continuous matching with opening (09:30) and closing (16:00) cross auctions." },
  tsx: { mic:"XTSE", city:"Toronto, Canada", currency:"CAD", index:"S&P/TSX Composite", settlement:"T+1", fixVersion:"FIX 4.2", protocols:"TSX QuantumFeed", latency:"< 100 μs", notes:"Senior equities venue of Canada. Key exchange for global mining, energy, and financial service listings." },
  lse: { mic:"XLON", city:"London, UK", currency:"GBP / GBX", index:"FTSE 100", settlement:"T+2", fixVersion:"FIX 4.4 / FIX 5.0 SP2", protocols:"MillenniumIT / MITCH", latency:"< 40 μs", notes:"Premier European exchange. Runs Millennium Exchange engine with intraday uncrossing auction at 12:00 GMT." },
  euronext: { mic:"XPAR", city:"Paris, France", currency:"EUR", index:"CAC 40", settlement:"T+2", fixVersion:"FIX 5.0 SP2", protocols:"Optiq OEG", latency:"< 50 μs", notes:"Pan-European market across Paris, Amsterdam, Brussels, Lisbon, Dublin, Milan, and Oslo powered by Optiq." },
  xetra: { mic:"XETR", city:"Frankfurt, Germany", currency:"EUR", index:"DAX 40", settlement:"T+2", fixVersion:"FIX 5.0 (T7)", protocols:"T7 ETI / ETI FIX / MDI", latency:"< 25 μs", notes:"Operated by Deutsche Börse. T7 architecture delivers ultra-low-latency deterministic matching for European equities." },
  tse: { mic:"XJPX", city:"Tokyo, Japan", currency:"JPY", index:"NIKKEI 225 / TOPIX", settlement:"T+2", fixVersion:"FIX 4.2 / FIX 4.4", protocols:"Arrowhead 4.0", latency:"< 200 μs", notes:"Asia's flagship market. Operates Morning (09:00-11:30) and Afternoon (12:30-15:30) sessions." },
  sse: { mic:"XSHG", city:"Shanghai, China", currency:"CNY", index:"SSE Composite", settlement:"T+1", fixVersion:"FIX 4.4", protocols:"STEP Protocol", latency:"< 1 ms", notes:"Mainland China's primary exchange. Features Stock Connect link to HKEX. Pre-opening auction 09:15-09:25." },
  hkex: { mic:"XHKG", city:"Hong Kong", currency:"HKD", index:"Hang Seng Index", settlement:"T+2", fixVersion:"FIX 4.4", protocols:"HKEX Orion (OTP-C)", latency:"< 100 μs", notes:"International gateway for Chinese capital. Uses Orion Trading Platform with closing auction session (16:00-16:10)." },
  nse: { mic:"XNSE", city:"Mumbai, India", currency:"INR", index:"NIFTY 50", settlement:"T+1", fixVersion:"FIX 4.2 / FIX 4.4", protocols:"NEAT / TAP Binary Interface", latency:"< 50 μs", notes:"World's largest derivatives exchange by volume. Operates T+1 settlement cycle with pre-open session (09:00-09:15)." },
  asx: { mic:"XASX", city:"Sydney, Australia", currency:"AUD", index:"S&P/ASX 200", settlement:"T+2", fixVersion:"FIX 4.4 / FIX 5.0", protocols:"ASX Trade (Nasdaq NFF)", latency:"< 100 μs", notes:"Leading Asia-Pacific venue. Single price opening auction staggered by alphabetic code between 10:00-10:09 AEST." },
};

// ═══════════════════════════════════════════════════════════════════════════
// SVG VECTOR COUNTRY FLAG COMPONENT
// ═══════════════════════════════════════════════════════════════════════════

export function getTimezoneOffset(timezone) {
  try {
    const now = new Date();
    const utcStr = now.toLocaleString("en-US", { timeZone: "UTC" });
    const tzStr = now.toLocaleString("en-US", { timeZone: timezone });
    return (new Date(tzStr) - new Date(utcStr)) / 3600000;
  } catch {
    return 0;
  }
}

export function isDSTActive(timezone) {
  try {
    const year = new Date().getFullYear();
    const jan = new Date(year, 0, 1);
    const jul = new Date(year, 6, 1);
    const getOff = (d) => {
      const utcStr = d.toLocaleString("en-US", { timeZone: "UTC" });
      const tzStr = d.toLocaleString("en-US", { timeZone: timezone });
      return (new Date(tzStr) - new Date(utcStr)) / 3600000;
    };
    const janOff = getOff(jan);
    const julOff = getOff(jul);
    const curOff = getOff(new Date());
    return curOff > Math.min(janOff, julOff);
  } catch {
    return false;
  }
}

export function getUTCDecimalHours(date = new Date()) {
  return date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
}

export function localToUTC(localHour, offset) {
  return ((localHour - offset) % 24 + 24) % 24;
}

export function isInSession(utcNow, startUTC, endUTC) {
  if (startUTC <= endUTC) return utcNow >= startUTC && utcNow < endUTC;
  return utcNow >= startUTC || utcNow < endUTC;
}

export function getSolarSubpoint(date) {
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
  const sunLng = (12 - utcHours) * 15;
  const start = new Date(date.getUTCFullYear(), 0, 0);
  const diff = date - start;
  const dayOfYear = Math.floor(diff / 86400000);
  const sunLat = -23.44 * Math.cos((2 * Math.PI / 365) * (dayOfYear + 10));
  return { sunLat, sunLng };
}

export function isPointInDaylight(lat, lng, sunLat, sunLng) {
  const latR = (lat * Math.PI) / 180;
  const lngR = (lng * Math.PI) / 180;
  const sLatR = (sunLat * Math.PI) / 180;
  const sLngR = (sunLng * Math.PI) / 180;
  return (Math.sin(latR) * Math.sin(sLatR) + Math.cos(latR) * Math.cos(sLatR) * Math.cos(lngR - sLngR)) > 0;
}

/** ISO 10383 market identifier codes, as used in SecurityExchange (207) and LastMkt (30). */
export const MICS = {
  nyse: 'XNYS', nasdaq: 'XNAS', tsx: 'XTSE', bmv: 'XMEX', b3: 'BVMF', bcba: 'XBUE', lse: 'XLON', euronext: 'XPAR', xetra: 'XETR', six: 'XSWX',
  bme: 'XMAD', borsa: 'XMIL', omx: 'XSTO', moex: 'MISX', tse: 'XJPX', sse: 'XSHG', szse: 'XSHE', hkex: 'XHKG', sgx: 'XSES', asx: 'XASX', nzx: 'XNZE',
  krx: 'XKRX', nse: 'XNSE', bse: 'XBOM', psx: 'XKAR', tadawul: 'XSAU', dfm: 'XDFM', jse: 'XJSE', nse_ke: 'XNAI',
};

const SAME_HOLIDAYS = { bse: 'nse' }; // both of India's exchanges publish the same closed days

/** Holidays of one year as { 'MM-DD': name }. Years without a list have none, rather than another year's dates. */
export function getMarketHolidays(id, year) {
  const marketId = SAME_HOLIDAYS[id] || id;
  if (year === 2027) return HOLIDAYS_2027[marketId] || {};
  return year <= 2026 ? EXCHANGE_HOLIDAYS[marketId] || DEFAULT_HOLIDAYS : {};
}

const localDay = (market, date) => date.toLocaleDateString('en-CA', { timeZone: market.timezone }); // YYYY-MM-DD
const shortDays = (market, year) => (year === 2027 && SHORT_DAYS_2027[market.id]) || {};

/** The sessions of a market on the local day 'YYYY-MM-DD', and `shortDay` when it trades shorter hours then. */
export function sessionsOn(market, day) {
  const change = market.changes?.findLast((c) => c.from <= day);
  const sessions = change ? { ...market.sessions, regular: change.regular } : market.sessions;
  const shortDay = shortDays(market, Number(day.slice(0, 4)))[day.slice(5)] || null;
  if (!shortDay) return { sessions, shortDay };
  const regular = { start: shortDay.start ?? sessions.regular.start, end: shortDay.end ?? sessions.regular.end };
  const earlier = sessions.regular.end - regular.end; // trading after the close moves with it
  const post = sessions.postMarket;
  return { shortDay, sessions: { ...sessions, regular, ...(post && { postMarket: { start: post.start - earlier, end: post.end - earlier } }) } };
}

/** The next closed weekdays from `date` on, today included: [{ date: 'YYYY-MM-DD', name }]. */
export const upcomingHolidays = (market, date, count) => upcoming(market, date, (y) => Object.entries(getMarketHolidays(market.id, y)).map(([day, name]) => ({ day, name })), count);

/** The next days with shorter hours: [{ date, name, start?, end?, expected? }]. */
export const upcomingShortDays = (market, date, count) => upcoming(market, date, (y) => Object.entries(shortDays(market, y)).map(([day, d]) => ({ day, ...d })), count);

function upcoming(market, date, listOf, count = 4) {
  const today = localDay(market, date);
  const year = Number(today.slice(0, 4));
  return [year, year + 1]
    .flatMap((y) => listOf(y).map(({ day, ...rest }) => ({ date: `${y}-${day}`, ...rest })))
    .filter((h) => h.date >= today && !(market.weekendDays || [0, 6]).includes(new Date(`${h.date}T00:00:00Z`).getUTCDay()))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, count);
}

/** What a market is doing at a moment, with that day's `sessions` and `shortDay`. */
export function getMarketStatus(market, currentDate = new Date()) {
  const today = sessionsOn(market, localDay(market, currentDate));
  const { regular } = today.sessions;
  const hour = (getUTCDecimalHours(currentDate) + getTimezoneOffset(market.timezone) + 24) % 24;
  // Once the day is over, the countdown runs to the next day's opening.
  const start = hour >= regular.end ? sessionsOn(market, localDay(market, new Date(currentDate.getTime() + 86400000))).sessions.regular.start : regular.start;
  return { ...statusWith({ ...market, sessions: { ...today.sessions, regular: { ...regular, start } } }, currentDate), ...today };
}

function statusWith(market, currentDate) {
  const offset = getTimezoneOffset(market.timezone);
  const utcNow = getUTCDecimalHours(currentDate);

  const tzDateStr = currentDate.toLocaleString("en-US", { timeZone: market.timezone });
  const localDateObj = new Date(tzDateStr);
  const localDayOfWeek = localDateObj.getDay();
  const mmdd = String(localDateObj.getMonth() + 1).padStart(2, "0") + "-" + String(localDateObj.getDate()).padStart(2, "0");

  const holidays = getMarketHolidays(market.id, localDateObj.getFullYear());
  const isDst = isDSTActive(market.timezone);
  const isWeekend = (market.weekendDays || [0, 6]).includes(localDayOfWeek);
  const isHoliday = !!holidays[mmdd];

  if (isWeekend) {
    return { status: "weekend", label: "Weekend Closed", color: SESSION_COLORS.weekend, nextEventLabel: "Opens Next Session", nextEventMin: Infinity, isDst, holidayName: null };
  }

  if (isHoliday) {
    return { status: "holiday", label: "Holiday Closed", color: SESSION_COLORS.holiday, nextEventLabel: "Holiday", nextEventMin: Infinity, isDst, holidayName: holidays[mmdd] };
  }

  const sessions = market.sessions;

  if (sessions.regular) {
    const regStartUTC = localToUTC(sessions.regular.start, offset);
    const regEndUTC = localToUTC(sessions.regular.end, offset);
    if (isInSession(utcNow, regStartUTC, regEndUTC)) {
      const minsLeft = ((regEndUTC - utcNow + 24) % 24) * 60;
      return { status: "regular", label: "In Session", color: SESSION_COLORS.regular, nextEventLabel: "Closes in", nextEventMin: minsLeft, isDst, holidayName: null };
    }
  }

  if (sessions.preMarket) {
    const preStartUTC = localToUTC(sessions.preMarket.start, offset);
    const preEndUTC = localToUTC(sessions.preMarket.end, offset);
    if (isInSession(utcNow, preStartUTC, preEndUTC)) {
      const regStartUTC = sessions.regular ? localToUTC(sessions.regular.start, offset) : preEndUTC;
      const minsToRegOpen = ((regStartUTC - utcNow + 24) % 24) * 60;
      return { status: "pre", label: "Pre-Market", color: SESSION_COLORS.pre, nextEventLabel: "Opens in", nextEventMin: minsToRegOpen, isDst, holidayName: null };
    }
  }

  if (sessions.postMarket) {
    const postStartUTC = localToUTC(sessions.postMarket.start, offset);
    const postEndUTC = localToUTC(sessions.postMarket.end, offset);
    if (isInSession(utcNow, postStartUTC, postEndUTC)) {
      const minsLeft = ((postEndUTC - utcNow + 24) % 24) * 60;
      return { status: "post", label: "Post-Market", color: SESSION_COLORS.post, nextEventLabel: "Post-market ends in", nextEventMin: minsLeft, isDst, holidayName: null };
    }
  }

  let minMinutesToOpen = Infinity;
  let nextLabel = "Opens in";
  
  if (sessions.preMarket) {
    const preStartUTC = localToUTC(sessions.preMarket.start, offset);
    const minsToPre = ((preStartUTC - utcNow + 24) % 24) * 60;
    if (minsToPre > 0 && minsToPre < minMinutesToOpen) {
      minMinutesToOpen = minsToPre;
      nextLabel = "Pre-market in";
    }
  }

  if (sessions.regular) {
    const regStartUTC = localToUTC(sessions.regular.start, offset);
    const minsToReg = ((regStartUTC - utcNow + 24) % 24) * 60;
    if (minsToReg > 0 && minsToReg < minMinutesToOpen) {
      minMinutesToOpen = minsToReg;
      nextLabel = "Opens in";
    }
  }

  return { status: "closed", label: "Closed", color: SESSION_COLORS.closed, nextEventLabel: nextLabel, nextEventMin: minMinutesToOpen, isDst, holidayName: null };
}

export function formatCountdown(minutes) {
  if (!isFinite(minutes) || minutes < 0) return "—";
  const h = Math.floor(minutes / 60);
  const m = Math.floor(minutes % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function formatHourDecimal(dec) {
  if (dec === undefined || dec === null) return "";
  const h = Math.floor(dec);
  const m = Math.round((dec - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatUTCTime(date) {
  return date.toISOString().slice(11, 19) + " UTC";
}

export function formatLocalTime(date) {
  return date.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true });
}

export function projectPoint(lat, lng, centerLng, cx, cy, radius) {
  const latR = (lat * Math.PI) / 180;
  const dlng = ((lng - centerLng) * Math.PI) / 180;
  const cosC = Math.cos(latR) * Math.cos(dlng);
  const x = cx + radius * Math.cos(latR) * Math.sin(dlng);
  const y = cy - radius * Math.sin(latR);
  const edgeOpacity = Math.max(0, Math.min(1, (cosC - 0.05) / 0.3));
  return { x, y, cosC, edgeOpacity, visible: cosC > 0.05 };
}
