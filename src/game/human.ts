/**
 * THE PRESIDENCY — the human layer of a President Simulator.
 *
 * You are already President. There is no race to win here; there is a
 * country to govern. Everything in this file exists so governing sounds
 * like people, not a dashboard: a small cast of clearly fictional
 * Kenyans around you — chief of staff, driver, journalist, cabinet,
 * governors and citizens — a sense of place for all 47 counties, and
 * the noise governing makes: baraza applause, radio call-ins, newspaper
 * headlines, social posts and consequences that read like stories
 * instead of "+2 approval".
 *
 * Rules kept throughout:
 *  - Every named character is fictional (see `fictional: true`). Real
 *    county leaders live in the data files; nobody here is them.
 *  - Neutral and respectful. No party, no real politician, no ethnic
 *    stereotypes — quirks belong to the person, never to a community.
 *  - Kenyan English with a little everyday Kiswahili, glossed by context.
 *
 * Variety is "deterministic-ish": picks are seeded by place/action and
 * advanced by a session counter, so Kisumu does not sound like Garissa,
 * and the same baraza twice in a row does not repeat itself word for
 * word, while a given sequence of play stays reproducible.
 *
 * Compatibility: helper names from the earlier build (managerLine,
 * voterFor, VOTERS, DEBATE_QUESTIONS, and the old action keys) are kept
 * as aliases, but everything they return is governing, presidential
 * content. Exports named for the old framing are gone.
 */


/* ------------------------------------------------------------------ */
/* Deterministic-ish variety                                           */
/* ------------------------------------------------------------------ */

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

let varietyCounter = 0;

/** Same seed, same pick, every time. Good for stable per-county detail. */
export function seededPick<T>(items: readonly T[], seed: string): T {
  return items[hashString(seed) % items.length];
}

/**
 * Seeded by `seed` but advances each call, so repeated visits to the
 * same place rotate through the pool instead of freezing on one line.
 */
export function variedPick<T>(items: readonly T[], seed: string): T {
  const pick = items[(hashString(seed) + varietyCounter) % items.length];
  varietyCounter += 1;
  return pick;
}

function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => vars[key] ?? '');
}

/* ------------------------------------------------------------------ */
/* The cast — all fictional, all around the President                   */
/* ------------------------------------------------------------------ */

export type CharacterRole =
  | 'chief-of-staff'
  | 'driver'
  | 'journalist'
  | 'citizen'
  | 'cabinet'
  | 'governor';

export interface FictionalCharacter {
  id: string;
  name: string;
  role: CharacterRole;
  /** What they actually do around the presidency. */
  job: string;
  home: string;
  personality: string;
  quirk: string;
  catchphrase: string;
  /** Always true — nobody in this file is a real person. */
  fictional: true;
}

export const CHIEF_OF_STAFF: FictionalCharacter = {
  id: 'neema-barasa',
  name: 'Neema Barasa',
  role: 'chief-of-staff',
  job: 'Chief of staff — keeper of the diary, the directives and the spare phone charger',
  home: 'Bungoma',
  personality:
    'Warm, unflappable and quietly funny. Believes every crisis is smaller after tea and a written list.',
  quirk:
    'Carries a battered notebook labelled "Directives we actually issued" and reads it back before every county tour.',
  catchphrase: 'Pole pole, Rais, but the diary is full.',
  fictional: true,
};

export const DRIVER: FictionalCharacter = {
  id: 'peter-njoroge',
  name: 'Peter Njoroge',
  role: 'driver',
  job: 'Presidential driver — twenty years on Kenyan roads, knows every shortcut and every good tea stop',
  home: 'Nakuru',
  personality:
    'Calm under pressure, dry sense of humour, treats the official car like a member of the family.',
  quirk:
    'Checks the mirrors, the tyres and the playlist before every trip, in that order. The thermos is non-negotiable.',
  catchphrase: 'Sawa sawa, Rais. We shall reach.',
  fictional: true,
};

export const JOURNALIST: FictionalCharacter = {
  id: 'zawadi-muthoni',
  name: 'Zawadi Muthoni',
  role: 'journalist',
  job: 'TV journalist — at every press briefing, asking what citizens at home are shouting at the screen',
  home: 'Nairobi',
  personality:
    'Fair, prepared and impossible to dodge. Smiles sweetly right before the follow-up question nobody wanted.',
  quirk:
    'Keeps a stopwatch on the desk and taps it, once, when an answer starts wandering.',
  catchphrase: 'That is noted, Rais. Now, the actual question…',
  fictional: true,
};

export const CITIZENS: readonly FictionalCharacter[] = [
  {
    id: 'beatrice-auma',
    name: 'Beatrice Auma',
    role: 'citizen',
    job: 'Market trader — sells tomatoes and onions, extends credit to neighbours she trusts',
    home: 'Kisumu',
    personality: 'Direct, generous, and judges leaders by whether they greet traders before cameras.',
    quirk: 'Keeps a small radio under the stall counter, tuned to the news all day.',
    catchphrase: 'Karibu sana, Rais. Now tell me about water.',
    fictional: true,
  },
  {
    id: 'brian-otieno',
    name: 'Brian Otieno',
    role: 'citizen',
    job: 'Boda boda rider — knows which roads flood first and which clinic runs out of medicine',
    home: 'Siaya',
    personality: 'Cheerful, sceptical of big announcements, loyal to anyone who fixes the road to the stage.',
    quirk: 'Names every pothole on his route and reports new ones like weather.',
    catchphrase: 'Rais, that road has a name now.',
    fictional: true,
  },
  {
    id: 'halima-aden',
    name: 'Halima Aden',
    role: 'citizen',
    job: 'Primary school teacher — runs the school garden and the parents’ savings group',
    home: 'Garissa',
    personality: 'Patient, precise, and asks every visiting official the same question about classrooms and clean water.',
    quirk: 'Marks government circulars in red pen and returns them with corrections.',
    catchphrase: 'Show me the plan, then the budget.',
    fictional: true,
  },
  {
    id: 'joseph-mwenda',
    name: 'Joseph Mwenda',
    role: 'citizen',
    job: 'Small-scale farmer — bananas, avocados and one very opinionated dairy cow',
    home: 'Meru',
    personality: 'Soft-spoken, funny in a dry way, measures every directive in fertiliser prices.',
    quirk: 'Checks the sky before he checks his phone, every single morning.',
    catchphrase: 'The rain does not attend barazas.',
    fictional: true,
  },
  {
    id: 'grace-chebet',
    name: 'Grace Chebet',
    role: 'citizen',
    job: 'Nurse at a county hospital — night shifts, steady hands, zero patience for empty shelves',
    home: 'Kericho',
    personality: 'Kind, tired and blunt about what clinics need: medicine, staff and working lights.',
    quirk: 'Keeps a handwritten list of every stock-out, dated, just in case anyone asks.',
    catchphrase: 'We manage. But we should not have to.',
    fictional: true,
  },
  {
    id: 'fatuma-said',
    name: 'Fatuma Said',
    role: 'citizen',
    job: 'Fishmonger and mother of four — up before dawn at the landing site',
    home: 'Mombasa',
    personality: 'Warm, sharp with numbers, and unimpressed by speeches that start late.',
    quirk: 'Can price a whole basket of fish, and a government promise, at a glance.',
    catchphrase: 'Asante for coming, Rais. Now, the cold storage?',
    fictional: true,
  },
  {
    id: 'kevin-mutua',
    name: 'Kevin Mutua',
    role: 'citizen',
    job: 'Phone repair technician and part-time football coach for the estate team',
    home: 'Machakos',
    personality: 'Optimistic, tech-savvy, wants jobs and affordable data more than slogans.',
    quirk: 'Once fixed the press pool’s radio mid-briefing, then refused payment.',
    catchphrase: 'Give youth tools, not just talk.',
    fictional: true,
  },
  {
    id: 'mary-wafula',
    name: 'Mary Wafula',
    role: 'citizen',
    job: 'Retired headteacher — still runs the village library from her front room',
    home: 'Kakamega',
    personality: 'Gentle, formidable, and remembers every directive ever announced in her county.',
    quirk: 'Writes the date of each presidential visit in the library register.',
    catchphrase: 'We are listening. We are also remembering.',
    fictional: true,
  },
];

/** Compatibility alias — these are citizens now, met while governing. */
export const VOTERS = CITIZENS;

export const CABINET: readonly FictionalCharacter[] = [
  {
    id: 'miriam-odhiambo',
    name: 'Dr Miriam Odhiambo',
    role: 'cabinet',
    job: 'Cabinet Secretary for Health — a former county medical officer who still does ward rounds unannounced',
    home: 'Homa Bay',
    personality: 'Calm, clinical and allergic to vague timelines.',
    quirk: 'Carries a stethoscope to cabinet meetings, "just in case the budget needs listening to".',
    catchphrase: 'Medicine on shelves, Rais. Everything else is commentary.',
    fictional: true,
  },
  {
    id: 'samuel-karanja',
    name: 'Samuel Karanja',
    role: 'cabinet',
    job: 'Cabinet Secretary for Roads and Transport — an engineer who measures progress in completed kilometres',
    home: 'Nyeri',
    personality: 'Methodical, dry-humoured, and happiest standing on fresh tarmac.',
    quirk: 'Photographs every stalled project he inherits and pins the dates on his office wall.',
    catchphrase: 'Finish the old roads before we launch new ones.',
    fictional: true,
  },
  {
    id: 'agnes-cherono',
    name: 'Agnes Cherono',
    role: 'cabinet',
    job: 'Cabinet Secretary for Agriculture — grew up on a dairy farm and still checks rainfall data before email',
    home: 'Bomet',
    personality: 'Practical, warm, and fierce about farmers being paid on time.',
    quirk: 'Keeps a rain gauge outside her office and reports it at cabinet like a colleague.',
    catchphrase: 'Feed the country first, Rais. Speeches after.',
    fictional: true,
  },
  {
    id: 'david-mwangi',
    name: 'David Mwangi',
    role: 'cabinet',
    job: 'Cabinet Secretary for the National Treasury — the person who says "and who pays for it?" so nobody else has to',
    home: 'Kiambu',
    personality: 'Quiet, precise, and funnier than his spreadsheets suggest.',
    quirk: 'Balances the national budget and his own chama books with the same red pen.',
    catchphrase: 'A good idea with no budget is just a rumour.',
    fictional: true,
  },
];

/**
 * Fictional governor characters who speak for county governments in
 * meetings. They are not any real governor; real leaders are in the data.
 */
export const GOVERNORS: readonly FictionalCharacter[] = [
  {
    id: 'amina-yusuf',
    name: 'Governor Amina Yusuf',
    role: 'governor',
    job: 'County governor (fictional) — speaks for coastal counties on water and the blue economy',
    home: 'Coast region',
    personality: 'Gracious, firm, and impossible to rush past a water question.',
    quirk: 'Brings a bottle of her county’s tap water to every meeting with national government.',
    catchphrase: 'Devolution works when the money arrives on time, Rais.',
    fictional: true,
  },
  {
    id: 'samuel-kibet',
    name: 'Governor Samuel Kibet',
    role: 'governor',
    job: 'County governor (fictional) — speaks for Rift Valley counties on roads and farm incomes',
    home: 'Rift Valley region',
    personality: 'Soft-spoken, stubborn on behalf of farmers, and excellent company over tea.',
    quirk: 'Keeps a sample bag of fertiliser in his office to show visiting officials the price tag.',
    catchphrase: 'My farmers are patient, Rais. The rains are not.',
    fictional: true,
  },
  {
    id: 'agnes-nyambura',
    name: 'Governor Agnes Nyambura',
    role: 'governor',
    job: 'County governor (fictional) — speaks for Central counties on hospitals and county revenue',
    home: 'Central region',
    personality: 'Organised, warm, and armed with colour-coded county data.',
    quirk: 'Arrives at governors’ meetings with printed charts for everyone, including the President.',
    catchphrase: 'Counties deliver when national government trusts us.',
    fictional: true,
  },
];

export const ALL_CHARACTERS: readonly FictionalCharacter[] = [
  CHIEF_OF_STAFF,
  DRIVER,
  JOURNALIST,
  ...CITIZENS,
  ...CABINET,
  ...GOVERNORS,
];

/** A citizen to meet in this place — rotates so repeat visits meet new faces. */
export function citizenFor(place: string): FictionalCharacter {
  return variedPick(CITIZENS, `citizen:${place}`);
}

/** Compatibility alias for citizenFor. */
export const voterFor = citizenFor;


/* ------------------------------------------------------------------ */
/* Presidential actions and character lines                            */
/* ------------------------------------------------------------------ */

/** The four things a President does in this game. */
export type GoverningAction = 'baraza' | 'press' | 'market' | 'governors';

/** Old action keys from the earlier build, mapped to governing actions. */
const ACTION_ALIASES: Record<string, GoverningAction> = {
  rally: 'baraza',
  debate: 'press',
  coalition: 'governors',
};

export function normaliseAction(action: string): GoverningAction {
  if (action === 'baraza' || action === 'press' || action === 'market' || action === 'governors') {
    return action;
  }
  return ACTION_ALIASES[action] ?? 'baraza';
}

const CHIEF_LINES: Record<GoverningAction, readonly string[]> = {
  baraza: [
    'Neema checks her notebook: “Greet people properly, then speak. The baraza can tell the difference.”',
    'Neema, over the noise: “Let them finish their questions, Rais. Listening is the speech.”',
    'Neema grins: “They came early for you. Do not keep them waiting in this sun.”',
  ],
  market: [
    'Neema, quietly: “No speeches here, Rais. Greet, listen, ask prices. That is the whole briefing.”',
    'Neema hands you a shopping list: “Tomatoes, onions, and every trader’s honest opinion on the cost of living.”',
  ],
  press: [
    'Neema mouths from the front row: “Answer the question that was asked. Zawadi is watching.”',
    'Neema’s last note, underlined twice: “Short answers. Real numbers. Dates people can check.”',
  ],
  governors: [
    'Neema, before you sit down: “Listen more than you talk, Rais. Governors remember how a meeting felt.”',
    'Neema slides you the notebook: “Directives we actually issued — page one. Stay inside the budget.”',
  ],
};

const DRIVER_LINES: readonly string[] = [
  'Peter pats the dashboard: “She carried us here, Rais. Let us make the trip worth it.”',
  'Peter, thermos in hand: “Tea first, then governing. That order has never failed me.”',
  'Peter checks the mirrors: “Crowd is friendly, road home is clear. Sawa sawa.”',
  'Peter laughs: “Even the motorcade is listening. Do not embarrass her.”',
];

export function chiefOfStaffLine(action: string, place: string): string {
  const key = normaliseAction(action);
  return variedPick(CHIEF_LINES[key], `chief:${key}:${place}`);
}

/** Compatibility alias — Neema is chief of staff now. */
export const managerLine = chiefOfStaffLine;

export function driverLine(place: string): string {
  return variedPick(DRIVER_LINES, `driver:${place}`);
}

const JOURNALIST_LINES: readonly string[] = [
  'Zawadi checks her notebook: “Good morning, Rais. Citizens have questions. So do I.”',
  'Zawadi, smiling sweetly: “We have thirty minutes and about ninety questions. Shall we begin?”',
  'Zawadi taps her stopwatch once: “Short answers today, Rais. The country is listening.”',
];

export function journalistLine(): string {
  return variedPick(JOURNALIST_LINES, 'journalist:press');
}


/* ------------------------------------------------------------------ */
/* County flavour — a sense of place for all 47 counties               */
/* ------------------------------------------------------------------ */

export interface CountyFlavour {
  county: string;
  region: string;
  /** One vivid sentence that puts the player there. */
  scene: string;
  food: string;
  market: string;
  transport: string;
  weather: string;
  landmark: string;
  /** The thing people here keep raising with you. */
  localIssue: string;
}

/** Region for every county, so fallback flavour is never geographically wrong. */
export const COUNTY_REGION: Record<string, string> = {
  Mombasa: 'Coast', Kwale: 'Coast', Kilifi: 'Coast', 'Tana River': 'Coast',
  Lamu: 'Coast', 'Taita-Taveta': 'Coast',
  Garissa: 'North Eastern', Wajir: 'North Eastern', Mandera: 'North Eastern',
  Marsabit: 'Eastern', Isiolo: 'Eastern', Meru: 'Eastern',
  'Tharaka-Nithi': 'Eastern', Embu: 'Eastern', Kitui: 'Eastern',
  Machakos: 'Eastern', Makueni: 'Eastern',
  Nyandarua: 'Central', Nyeri: 'Central', Kirinyaga: 'Central',
  "Murang'a": 'Central', Kiambu: 'Central',
  Turkana: 'Rift Valley', 'West Pokot': 'Rift Valley', Samburu: 'Rift Valley',
  'Trans Nzoia': 'Rift Valley', 'Uasin Gishu': 'Rift Valley',
  'Elgeyo-Marakwet': 'Rift Valley', Nandi: 'Rift Valley', Baringo: 'Rift Valley',
  Laikipia: 'Rift Valley', Nakuru: 'Rift Valley', Narok: 'Rift Valley',
  Kajiado: 'Rift Valley', Kericho: 'Rift Valley', Bomet: 'Rift Valley',
  Kakamega: 'Western', Vihiga: 'Western', Bungoma: 'Western', Busia: 'Western',
  Siaya: 'Nyanza', Kisumu: 'Nyanza', 'Homa Bay': 'Nyanza', Migori: 'Nyanza',
  Kisii: 'Nyanza', Nyamira: 'Nyanza',
  Nairobi: 'Nairobi',
};

type FlavourParts = Omit<CountyFlavour, 'county' | 'region'>;

/** Hand-written flavour for the counties players will visit most. */
const NAMED_COUNTIES: Record<string, FlavourParts> = {
  Nairobi: {
    scene: 'Matatus hoot their way round the CBD, hawkers weave between cars, and somebody is always selling you a phone cover you did not ask for.',
    food: 'a smokie pasua and a cold soda from a street cart',
    market: 'the stalls around Gikomba, piled high with second-hand clothes',
    transport: 'matatus calling out routes faster than anyone can follow',
    weather: 'that Nairobi mix of morning chill and afternoon sun',
    landmark: 'the KICC tower watching over Uhuru Park',
    localIssue: 'rent, traffic and the price of getting to work',
  },
  Mombasa: {
    scene: 'The air smells of salt and spices, tuk-tuks buzz past whitewashed walls, and the ferry queue is already a small town of its own.',
    food: 'biriani and mahamri with mbaazi, eaten slowly in the shade',
    market: 'Marikiti market, loud with traders and the smell of fresh fish',
    transport: 'tuk-tuks and the Likoni ferry, patient as ever',
    weather: 'coastal heat that makes everyone walk pole pole',
    landmark: 'Fort Jesus standing over the old harbour',
    localIssue: 'water, jobs for youth and the cost of living',
  },
  Kisumu: {
    scene: 'Boda bodas hum along the lakefront, fishing boats come in at Dunga, and the evening breeze off Lake Victoria makes the whole town slow down and talk.',
    food: 'fresh tilapia with ugali, the way the lakeside insists it should be',
    market: 'Kibuye market, sprawling, colourful and impossible to rush',
    transport: 'boda bodas and tuk-tuks threading through town',
    weather: 'warm lake air with a promise of evening rain',
    landmark: 'the Lake Victoria shoreline at sunset',
    localIssue: 'clean water, the lake economy and jobs',
  },
  Nakuru: {
    scene: 'The town is busy and businesslike, flamingos pink the lake in the distance, and every second shop seems to be selling farm inputs.',
    food: 'nyama choma with kachumbari at a roadside joint',
    market: 'the main market, where potatoes and onions move by the sack',
    transport: 'matatus up and down the highway, always in a hurry',
    weather: 'bright Rift Valley sun with a cool evening coming',
    landmark: 'Lake Nakuru and its famous flamingos',
    localIssue: 'farm prices, water and town roads',
  },
  'Uasin Gishu': {
    scene: 'Eldoret is up early — runners on the road before dawn, wheat and maize country rolling out in every direction.',
    food: 'mursik and a proper farm breakfast after a morning run',
    market: 'Eldoret’s market, stacked with produce from the farms around',
    transport: 'matatus and pickups loaded for the shamba',
    weather: 'highland air, crisp in the morning, kind by midday',
    landmark: 'the red-earth training tracks outside Eldoret',
    localIssue: 'fertiliser prices and a fair price for maize',
  },
  Kakamega: {
    scene: 'Green everywhere you look, sugarcane along the road, and the forest breathing cool air over the town.',
    food: 'kienyeji chicken with ugali, cooked the slow way',
    market: 'the town market, busy from first light',
    transport: 'boda bodas carrying everything from milk cans to mattresses',
    weather: 'soft western rain that arrives without asking permission',
    landmark: 'Kakamega Forest, the last of the old rainforest',
    localIssue: 'sugarcane payments and rural roads',
  },
  Meru: {
    scene: 'Banana groves and avocado trees line the road, Mount Kenya sits on the horizon, and every homestead seems to have a cow with an opinion.',
    food: 'mukimo with avocado straight off the tree',
    market: 'the banana market, where bunches change hands by the lorry-load',
    transport: 'pickups and matatus climbing the green hills',
    weather: 'cool mountain air under a wide sky',
    landmark: 'Mount Kenya watching over the farmland',
    localIssue: 'farm-gate prices and water for irrigation',
  },
  Nyeri: {
    scene: 'Tea bushes roll towards the Aberdares, the air is clean and cold, and the town takes its time over morning tea.',
    food: 'a hot plate of githeri with avocado',
    market: 'the town market, orderly and full of highland produce',
    transport: 'matatus winding through tea country',
    weather: 'Aberdare chill that demands a proper jacket',
    landmark: 'the Aberdare ranges, green and misty',
    localIssue: 'tea and coffee earnings, and youth jobs',
  },
  Kiambu: {
    scene: 'Coffee and tea farms sit next to new estates, Nairobi glitters down the road, and everyone is commuting somewhere.',
    food: 'nyama choma at a garden joint off the highway',
    market: 'roadside stalls of pineapples, avocados and flowers',
    transport: 'matatus racing the Nairobi traffic, as always',
    weather: 'mild highland weather, rain never far away',
    landmark: 'the tea fields rolling towards the city',
    localIssue: 'land, traffic and the cost of housing',
  },
  Garissa: {
    scene: 'The Tana River slides past, camel bells sound in the distance, and tea is poured strong and sweet for every visitor.',
    food: 'spiced tea and anjero shared under a thorn tree',
    market: 'the livestock market, where a handshake still seals a price',
    transport: 'pickups and lorries crossing the long dry roads',
    weather: 'dry northern heat and a big, honest sky',
    landmark: 'the bridge over the Tana River',
    localIssue: 'water, drought and roads that reach everyone',
  },
  Turkana: {
    scene: 'The land is wide, dry and beautiful, Lake Turkana flashes turquoise in the distance, and shade is a place people gather properly.',
    food: 'fresh lake fish grilled by the shore',
    market: 'the town market, small, busy and full of news',
    transport: 'lorries and motorbikes on long, dusty roads',
    weather: 'desert sun by day, stars doing the talking by night',
    landmark: 'Lake Turkana, the jade sea',
    localIssue: 'water, food security and distance to services',
  },
  Narok: {
    scene: 'Wheat fields and grazing land stretch towards the Mara, and the town fills with visitors heading for the reserve.',
    food: 'nyama choma eaten with your hands, as it should be',
    market: 'the livestock market, busy and good-humoured',
    transport: 'safari vans and matatus sharing the same road',
    weather: 'open-sky Rift Valley weather, wind included',
    landmark: 'the Maasai Mara, just down the road',
    localIssue: 'tourism income reaching local families, and water',
  },
  Kilifi: {
    scene: 'Coconut palms lean over the creek, boats bob at the landing, and nobody here believes in rushing a greeting.',
    food: 'coconut rice with fresh fish from the creek',
    market: 'the market by the bridge, full of cassava and mangoes',
    transport: 'tuk-tuks, boda bodas and boats across the creek',
    weather: 'sea breeze doing its best against the coastal sun',
    landmark: 'Kilifi Creek and its long bridge',
    localIssue: 'water, fishing livelihoods and youth work',
  },
  Machakos: {
    scene: 'Hills roll in every direction, the town is neat and growing, and Nairobi feels close but the air feels cleaner.',
    food: 'muthokoi with a squeeze of lemon',
    market: 'the main market, famous for produce from the hills',
    transport: 'matatus down the highway, boda bodas up the hills',
    weather: 'warm days and evenings made for sitting outside',
    landmark: 'the Machakos hills at golden hour',
    localIssue: 'water storage and jobs for young people',
  },
  Kisii: {
    scene: 'Green hills, banana groves and soapstone carvers at work — Kisii town is busy, hilly and proud of it.',
    food: 'matoke with avocado, Kisii style',
    market: 'Daraja Mbili market, one of the busiest around',
    transport: 'matatus and boda bodas negotiating the hills',
    weather: 'highland rain that keeps everything this green',
    landmark: 'the soapstone workshops of Tabaka',
    localIssue: 'farm prices, roads and hospital services',
  },
  Bungoma: {
    scene: 'Mount Elgon watches from the border, sugarcane and maize fill the fields, and the town market starts before the sun does.',
    food: 'a generous plate of ugali, greens and chicken',
    market: 'the town market, loud, friendly and full of produce',
    transport: 'boda bodas and matatus on the highway west',
    weather: 'warm western days with afternoon showers',
    landmark: 'Mount Elgon on the horizon',
    localIssue: 'sugarcane money arriving on time, and rural roads',
  },
  Lamu: {
    scene: 'No cars, no hurry — donkeys carry the loads, dhows carry the people, and the old town’s carved doors carry the history.',
    food: 'seafood and tamarind juice by the seafront',
    market: 'the seafront stalls as the boats come in',
    transport: 'dhows, donkeys and your own two feet',
    weather: 'island breeze and salt in the air',
    landmark: 'Lamu Old Town, centuries young',
    localIssue: 'water, fishing and protecting the old town',
  },
  Isiolo: {
    scene: 'Isiolo sits where the tarmac meets the north — lorries, herders and traders all passing through one busy crossroads.',
    food: 'nyama choma and strong tea at a truck-stop joint',
    market: 'the market where north and south trade news and goods',
    transport: 'lorries heading north, matatus heading back south',
    weather: 'dry heat with a wind that carries dust and stories',
    landmark: 'the great northern road rolling out of town',
    localIssue: 'water, security and services for a growing town',
  },
  Laikipia: {
    scene: 'Ranch land and conservancies stretch to the horizon, Nanyuki is busy with visitors, and Mount Kenya fills the sky.',
    food: 'a farm breakfast with a view of the mountain',
    market: 'Nanyuki market, produce and curios side by side',
    transport: 'pickups, matatus and the occasional safari vehicle',
    weather: 'high, dry and bright, cold after dark',
    landmark: 'Mount Kenya from the Laikipia plains',
    localIssue: 'water sharing and jobs beyond tourism',
  },
  Kitui: {
    scene: 'Rocky hills, baobabs and red earth — Kitui is dry, determined and famous for people who make much from little rain.',
    food: 'muthokoi and mbaazi, cooked with patience',
    market: 'the town market, baskets and produce in bright piles',
    transport: 'matatus and boda bodas on the long roads east',
    weather: 'dry Ukambani sun, rain welcomed like a guest',
    landmark: 'the great rocks and baobabs around town',
    localIssue: 'water harvesting and drought resilience',
  },
};

/** Regional pools for every county without a hand-written entry. */
const REGION_POOLS: Record<string, Record<keyof FlavourParts, readonly string[]>> = {
  Coast: {
    scene: [
      'Palm trees, salt in the air and a greeting that takes its proper time — the Coast does not do hurry.',
      'The sea breeze reaches town before you do, and the market is already arguing happily about fish prices.',
    ],
    food: ['coconut rice with fresh fish', 'mahamri and mbaazi with spiced tea', 'cassava in coconut sauce'],
    market: ['the market by the landing site', 'stalls of mangoes, cassava and fresh catch'],
    transport: ['tuk-tuks and boda bodas', 'matatus and boats, depending on the tide'],
    weather: ['coastal heat softened by a sea breeze', 'humid air and a sky threatening a shower'],
    landmark: ['the Indian Ocean, doing its daily show', 'old stone buildings with carved doors'],
    localIssue: ['water, fishing livelihoods and youth jobs', 'the cost of living and clean water'],
  },
  'North Eastern': {
    scene: [
      'Wide dry land, a big sky, and tea poured for you before anyone asks why you came.',
      'The town gathers where there is shade and water, and news travels faster than the lorries.',
    ],
    food: ['spiced tea with anjero', 'camel milk tea, strong and sweet', 'nyama choma shared under a tree'],
    market: ['the livestock market, handshakes sealing prices', 'stalls trading goods and news in equal measure'],
    transport: ['pickups and lorries on long dry roads', 'motorbikes raising dust between towns'],
    weather: ['dry northern heat under an honest sky', 'hot days and clear, starry nights'],
    landmark: ['the river and the bridge everyone depends on', 'endless rangeland to the horizon'],
    localIssue: ['water, drought and roads that reach everyone', 'distance to hospitals and schools'],
  },
  Eastern: {
    scene: [
      'Red earth, green hills in the distance, and roadside stalls selling whatever the season gave.',
      'The town is busy and practical — people here measure promises against the rains.',
    ],
    food: ['muthokoi with mbaazi', 'githeri with avocado', 'roasted maize by the roadside'],
    market: ['the main market, produce in bright piles', 'roadside stalls of fruit and vegetables'],
    transport: ['matatus and boda bodas', 'pickups loaded for market day'],
    weather: ['warm sun with rain always hoped for', 'dry air and a wide sky'],
    landmark: ['the hills that watch over town', 'baobabs and rocky outcrops'],
    localIssue: ['water storage and farm prices', 'roads, water and youth jobs'],
  },
  Central: {
    scene: [
      'Tea and coffee country, cool air, and a town that takes morning tea seriously.',
      'Green hills, neat farms and matatus threading between them — everything here is cultivated, including opinions.',
    ],
    food: ['githeri with avocado', 'mukimo with a rich stew', 'hot tea and mandazi, properly done'],
    market: ['the town market, full of highland produce', 'stalls of potatoes, greens and fruit'],
    transport: ['matatus winding through the hills', 'boda bodas carrying milk cans to the dairy'],
    weather: ['highland chill in the morning, kind sun by noon', 'mist on the hills and rain in the air'],
    landmark: ['Mount Kenya or the Aberdares on the horizon', 'tea fields rolling over the hills'],
    localIssue: ['tea and coffee earnings and youth jobs', 'farm prices and good roads'],
  },
  'Rift Valley': {
    scene: [
      'Big land, big sky — farms, grazing country and a town that serves them both.',
      'The road runs straight, the fields run wide, and everyone has an opinion about the price of maize.',
    ],
    food: ['nyama choma with kachumbari', 'mursik and a farm breakfast', 'ugali with sukuma wiki and beef'],
    market: ['the main market, sacks of produce everywhere', 'the livestock market on its busy day'],
    transport: ['matatus and pickups on the highway', 'boda bodas between farms and town'],
    weather: ['bright highland sun and cool evenings', 'open-sky weather, wind included'],
    landmark: ['the Rift Valley escarpment in the distance', 'lakes and hills on the horizon'],
    localIssue: ['fertiliser prices and a fair price for produce', 'water, roads and farm incomes'],
  },
  Western: {
    scene: [
      'Green, green and greener — sugarcane and maize along the road, and a market that starts before dawn.',
      'Rain-washed hills, busy boda bodas and a welcome that insists you sit and eat first.',
    ],
    food: ['kienyeji chicken with ugali', 'ugali, greens and a generous stew', 'sweet potatoes and strong tea'],
    market: ['the town market, loud and friendly', 'stalls of bananas, greens and fish from the lake'],
    transport: ['boda bodas carrying improbable loads', 'matatus on the highway west'],
    weather: ['soft rain that arrives without an appointment', 'warm days, green everything'],
    landmark: ['the green hills rolling to the border', 'sugarcane fields under a wide sky'],
    localIssue: ['cane payments on time and rural roads', 'jobs, water and hospital services'],
  },
  Nyanza: {
    scene: [
      'Lake air, busy markets and boda bodas everywhere — the welcome here is warm and the questions are direct.',
      'Fishing boats, green hills and a town that discusses politics the way it discusses football: passionately.',
    ],
    food: ['tilapia with ugali, lakeside style', 'omena with ugali and greens', 'matoke with avocado'],
    market: ['the main market, sprawling and colourful', 'stalls by the landing site as boats come in'],
    transport: ['boda bodas and tuk-tuks', 'matatus and boats, depending where you are headed'],
    weather: ['warm lake air with evening rain possible', 'highland cool in the hills, warm by the lake'],
    landmark: ['Lake Victoria shining in the distance', 'the green hills above the lake'],
    localIssue: ['clean water, fishing livelihoods and jobs', 'roads, water and youth work'],
  },
  Nairobi: {
    scene: [
      'Matatus, hawkers, traffic and ambition — Nairobi never waits, so neither can you.',
      'The city is already awake, already arguing, already selling you something.',
    ],
    food: ['a smokie pasua from a street cart', 'chips mwitu with plenty of sauce'],
    market: ['stalls and hawkers in every direction', 'the market crowds at full volume'],
    transport: ['matatus calling routes at speed', 'boda bodas weaving through traffic'],
    weather: ['morning chill, afternoon sun, evening jam', 'that unpredictable Nairobi sky'],
    landmark: ['the city skyline over Uhuru Park', 'the KICC tower above the CBD'],
    localIssue: ['rent, traffic and the cost of living', 'jobs and the price of getting to work'],
  },
};

/**
 * Flavour for a county: hand-written for major counties, composed from
 * regional pools (seeded, rotating) for the rest. Never generic, never
 * geographically wrong.
 */
export function countyFlavour(countyName: string, region?: string): CountyFlavour {
  const resolvedRegion = region ?? COUNTY_REGION[countyName] ?? 'Rift Valley';
  const named = NAMED_COUNTIES[countyName];
  if (named) return { county: countyName, region: resolvedRegion, ...named };
  const pool = REGION_POOLS[resolvedRegion] ?? REGION_POOLS['Rift Valley'];
  const pick = (key: keyof FlavourParts) =>
    variedPick(pool[key], `flavour:${countyName}:${key}`);
  return {
    county: countyName,
    region: resolvedRegion,
    scene: pick('scene'),
    food: pick('food'),
    market: pick('market'),
    transport: pick('transport'),
    weather: pick('weather'),
    landmark: pick('landmark'),
    localIssue: pick('localIssue'),
  };
}

/** Flavour for a whole region (governors' meetings happen region by region). */
export function regionFlavour(region: string): CountyFlavour {
  const pool = REGION_POOLS[region] ?? REGION_POOLS['Rift Valley'];
  const pick = (key: keyof FlavourParts) =>
    variedPick(pool[key], `flavour:region:${region}:${key}`);
  return {
    county: region,
    region,
    scene: pick('scene'),
    food: pick('food'),
    market: pick('market'),
    transport: pick('transport'),
    weather: pick('weather'),
    landmark: pick('landmark'),
    localIssue: pick('localIssue'),
  };
}

/* ------------------------------------------------------------------ */
/* The noise a presidency makes                                        */
/* ------------------------------------------------------------------ */

export const CROWD_CHANTS: readonly string[] = [
  'Karibu Rais! Karibu Rais!',
  'Tuko pamoja! Tuko pamoja!',
  'Maji na barabara! Maji na barabara!',
  'Kazi iendelee! Kazi iendelee!',
  '{place}! {place}! {place}!',
  'Asante, asante sana!',
];

export function chantFor(place: string): string {
  return fill(variedPick(CROWD_CHANTS, `chant:${place}`), { place });
}

const HEADLINES: Record<string, readonly string[]> = {
  great: [
    '“{place} came, questioned, and went home heard” — morning paper',
    'President spends a day in {place} — and takes notes',
    '{place} gives State House a day to remember',
  ],
  good: [
    'Warm reception in {place}, hard questions included',
    '{place} listens — and takes notes',
    'A good working day for the President in {place}',
  ],
  mixed: [
    '{place} unconvinced, but the door is open',
    'Polite applause, pointed questions in {place}',
    'State House learns {place} is not easily impressed',
  ],
  poor: [
    'Quiet day in {place} as State House regroups',
    '{place} asks the President: “Is that all?”',
    'A tough outing in {place} — tea, then a rethink',
  ],
};

const RADIO_LINES: readonly string[] = [
  'Radio caller: “I was at the baraza. The President actually listened. That is new.”',
  'Radio caller: “Tell State House to come back and finish that road talk.”',
  'Radio host: “The phones have not stopped since {place}. Let us hear you.”',
  'Radio caller: “My grandmother has already decided what she thinks. The rest of us are still watching.”',
];

const SOCIAL_POSTS: readonly string[] = [
  'Posted from {place}: “The baraza could be heard three streets away.”',
  'Posted from {place}: “Came to hear the President, stayed because somebody finally talked about water.”',
  'Posted from {place}: “The motorcade, the crowd, the dust, the questions. Governing is not quiet.”',
  'Posted from {place}: “Asked my question at the baraza. Got an answer and a date. Screenshot attached.”',
];

export type OutcomeTier = 'great' | 'good' | 'mixed' | 'poor';

export function tierFor(score: number): OutcomeTier {
  if (score >= 0.85) return 'great';
  if (score >= 0.6) return 'good';
  if (score >= 0.4) return 'mixed';
  return 'poor';
}

export function headlineFor(place: string, score: number): string {
  return fill(variedPick(HEADLINES[tierFor(score)], `headline:${place}`), { place });
}

export function radioLine(place: string): string {
  return fill(variedPick(RADIO_LINES, `radio:${place}`), { place });
}

export function socialPost(place: string): string {
  return fill(variedPick(SOCIAL_POSTS, `social:${place}`), { place });
}


/* ------------------------------------------------------------------ */
/* Consequences as stories, not arithmetic                             */
/* ------------------------------------------------------------------ */

const CONSEQUENCES: Record<GoverningAction, Record<OutcomeTier, readonly string[]>> = {
  baraza: {
    great: [
      'By evening, {place} is retelling your best line at the tea kiosks — slightly improved each time. Neema’s follow-up team already has names and phone numbers.',
      'The directive you announced in {place} is written in Neema’s notebook, dated, with a county officer assigned before the motorcade even leaves.',
      'Peter drives out slowly. Half of {place} seems to be waving the President goodbye.',
    ],
    good: [
      'People in {place} go home talking — mostly kindly, with a list of dates to hold State House to.',
      'A trader in {place} tells the radio: “Not bad. Let us see if the water project actually starts.”',
    ],
    mixed: [
      'The applause in {place} was polite. Neema writes one word in the notebook: “Return — with progress.”',
      'Some in {place} were reassured; others are waiting to see if the directive survives the budget.',
    ],
    poor: [
      'The baraza in {place} thinned early. Peter says nothing and pours you tea. That says enough.',
      '{place} was not convinced today. The good news: they told you exactly why, in detail.',
    ],
  },
  market: {
    great: [
      'You leave {place} market with tomatoes, three phone numbers and a standing invitation — plus a prices list Neema will take to cabinet.',
      'Traders in {place} are already telling the next stall: “The President greeted us properly and asked the price of unga.”',
    ],
    good: [
      'A few honest conversations in {place} market tell you more than a briefing paper ever could.',
      'You are remembered in {place} market — for listening, and for paying full price.',
    ],
    mixed: [
      'Some traders in {place} warmed to you; others kept one eye on their scales and the other on your cost-of-living plans.',
      'Neema’s verdict on {place} market: “A start. They said come back when prices fall, not just when cameras do.”',
    ],
    poor: [
      'The market in {place} has heard announcements before. You will have to earn a second visit with results.',
      'You left {place} market with more questions than answers — which, Neema says, is at least honest governing.',
    ],
  },
  press: {
    great: [
      'By midnight, clips of your clearest answer are everywhere, and Zawadi is telling viewers it was “a briefing with actual dates in it”.',
      'Zawadi closes her notebook with a small nod. From her, that is a standing ovation.',
    ],
    good: [
      'The morning shows call it a solid briefing. The questions were hard; the answers mostly held.',
      'Callers agree on one thing: the President answered the questions that were actually asked.',
    ],
    mixed: [
      'You survived the briefing. Zawadi’s stopwatch, however, has seen things.',
      'Some answers landed, some wandered. Citizens at home are still arguing about it — which beats being ignored.',
    ],
    poor: [
      'A rough briefing. Neema is already rewriting your answers on the drive back to State House, kindly but firmly.',
      'Zawadi was gracious afterwards, which somehow makes it worse. Tea, sleep, regroup.',
    ],
  },
  governors: {
    great: [
      'Hands are shaken, tea is poured, and the {place} governors start speaking of “our plan” instead of “your directive”.',
      'The agreement with {place} is sealed the proper way: witnesses, laughter, a shared meal and a funding schedule.',
    ],
    good: [
      'The {place} governors are with you — cautiously, conditionally, but genuinely. Neema underlines the conditions twice.',
      'A warm handshake in {place}, and a promise to meet again once the first funds land.',
    ],
    mixed: [
      'Talks with the {place} governors end with “let us consult our counties” — not a no, and everyone knows it.',
      'You leave {place} with respect, a few conditions, and homework for the Treasury.',
    ],
    poor: [
      'No agreement in {place} today. The tea was still poured, though. Devolution is a long marriage.',
      'The {place} governors listened, asked hard questions about money, and asked for time. Neema: “That is governing. We return.”',
    ],
  },
};

export function consequenceFor(action: string, place: string, score: number): string {
  const key = normaliseAction(action);
  return fill(variedPick(CONSEQUENCES[key][tierFor(score)], `consequence:${key}:${place}`), {
    place,
  });
}

/* ------------------------------------------------------------------ */
/* Result labels — what the player reads when an action ends           */
/* ------------------------------------------------------------------ */

const RESULT_LABELS: Record<GoverningAction, Record<OutcomeTier, readonly string[]>> = {
  baraza: {
    great: [
      '{place} roared — the chant followed the motorcade out of town',
      'A baraza {place} will be retelling all week',
    ],
    good: ['{place} warmed to you, questions and all', 'A strong, honest baraza in {place}'],
    mixed: ['{place} listened, politely unconvinced — for now', 'A quiet baraza in {place}; homework noted'],
    poor: ['{place} was not won over today. Neema says: return with progress', 'A tough baraza in {place} — tea and a rethink'],
  },
  market: {
    great: ['{place} market adopted you — tomatoes and all', 'Every stall in {place} knows the President now'],
    good: ['A warm market welcome in {place}', '{place} traders: “That one listens”'],
    mixed: ['A few good handshakes in {place} market', '{place} market is still deciding about you'],
    poor: ['{place} market has heard announcements before', 'A quiet walk through {place} market'],
  },
  press: {
    great: ['The briefing was yours — even Zawadi nodded', 'Clear answers, real dates. The country noticed'],
    good: ['A strong briefing — the answers held', 'You answered the actual questions'],
    mixed: ['You held your own under Zawadi’s stopwatch', 'An even briefing; the argument continues at home'],
    poor: ['A rough briefing — regroup and return', 'Zawadi took the day. The next briefing awaits'],
  },
  governors: {
    great: ['Agreement sealed with {place} — tea, witnesses, laughter', '{place} governors are speaking of “our plan” now'],
    good: ['A warm handshake in {place}, conditions noted', '{place} governors are with you, cautiously and genuinely'],
    mixed: ['Tense but honest talks in {place}', '{place} governors need time — not a no'],
    poor: ['No agreement in {place} yet. The door stays open', '{place} governors asked for time. We return'],
  },
};

export function resultLabelFor(action: string, place: string, score: number): string {
  const key = normaliseAction(action);
  return fill(variedPick(RESULT_LABELS[key][tierFor(score)], `label:${key}:${place}`), { place });
}

/** Short, punchy in-the-moment feedback, in a human voice. */
const MOMENT_LINES: Record<OutcomeTier, readonly string[]> = {
  great: ['The baraza erupts!', 'Tuko pamoja!', 'That is the moment!', 'Neema is grinning!'],
  good: ['The crowd warms up', 'Karibu! They feel it', 'Sawa sawa — keep going', 'Heads are nodding'],
  mixed: ['Polite applause…', 'They are still deciding', 'A murmur, not a chant'],
  poor: ['A cough from the back…', 'Peter winces, kindly', 'That one fell flat'],
};

export function momentLine(score: number, seed: string): string {
  return variedPick(MOMENT_LINES[tierFor(score)], `moment:${seed}`);
}

/** Trader greetings for the market visit — named people, not "stall 4". */
const TRADER_GREETINGS: readonly string[] = [
  '{name} laughs: “Karibu sana, Rais!”',
  '{name}: “Asante for stopping.”',
  '{name} nods: “Now, about water…”',
  '{name}: “You greeted us first. Noted.”',
  '{name} grins: “Buy tomatoes, hear the truth.”',
  '{name}: “We are listening, Rais.”',
  '{name}: “Come back when prices fall too.”',
  '{name} waves you over: “Karibu, karibu!”',
];

export function traderGreeting(place: string, index: number): string {
  const citizen = CITIZENS[(hashString(`trader:${place}`) + index) % CITIZENS.length];
  return fill(TRADER_GREETINGS[index % TRADER_GREETINGS.length], {
    name: citizen.name.split(' ')[0],
  });
}


/* ------------------------------------------------------------------ */
/* Press briefing questions — Zawadi asks what citizens are shouting   */
/* ------------------------------------------------------------------ */

export interface HumanDebateQuestion {
  /** The citizen concern behind the question, shown as context. */
  context: string;
  question: string;
  choices: Array<{ text: string; quality: number }>;
}

/** A press-briefing question; same shape as before for compatibility. */
export type PressQuestion = HumanDebateQuestion;

export const PRESS_QUESTIONS: readonly HumanDebateQuestion[] = [
  {
    context: 'A caller from Nakuru: “Unga, cooking oil, fare — everything is up except my pay.”',
    question: 'Zawadi: “Rais, the cost of living. What is your government doing this quarter, with dates?”',
    choices: [
      { text: 'Cut farm and transport costs so food gets cheaper honestly', quality: 1 },
      { text: 'Promise prices will fall by Friday, somehow', quality: 0.25 },
      { text: 'Blame the previous administration and move on', quality: 0.4 },
    ],
  },
  {
    context: 'Brian, a boda boda rider: “The road to our stage has named potholes now.”',
    question: 'Zawadi: “Roads, water, hospitals — everything is urgent. What does your government finish first?”',
    choices: [
      { text: 'Finish stalled projects before launching new ones', quality: 1 },
      { text: 'Announce everything, everywhere, all at once', quality: 0.3 },
      { text: 'Start with whichever county shouts loudest', quality: 0.2 },
    ],
  },
  {
    context: 'Grace, a nurse: “We manage with empty shelves. We should not have to.”',
    question: 'Zawadi: “Clinics without medicine, Rais. Money problem or management problem?”',
    choices: [
      { text: 'Both — fund it, track every delivery, publish the stock lists', quality: 1 },
      { text: 'Form a committee to study the shelves', quality: 0.4 },
      { text: 'Tell patients to be patient', quality: 0.1 },
    ],
  },
  {
    context: 'Kevin, who repairs phones: “Give youth tools, not just talk.”',
    question: 'Zawadi: “Young people need work. Your government’s plan, without slogans?”',
    choices: [
      { text: 'Skills, affordable credit and contracts for local businesses', quality: 1 },
      { text: 'Announce a million jobs by Friday, details later', quality: 0.25 },
      { text: 'Tell them to be more patient', quality: 0.15 },
    ],
  },
  {
    context: 'Halima, a teacher: “Show me the plan, then the budget.”',
    question: 'Zawadi: “Corruption in public procurement. What has actually changed under you?”',
    choices: [
      { text: 'Every contract published, thieves prosecuted, whoever they are', quality: 1 },
      { text: 'Attack the question instead of answering it', quality: 0.15 },
      { text: 'Appoint another taskforce and hope', quality: 0.4 },
    ],
  },
  {
    context: 'Joseph, a farmer: “The rain does not attend barazas. Fertiliser prices do.”',
    question: 'Zawadi: “Farmers say inputs cost too much and produce earns too little. Your answer, Rais?”',
    choices: [
      { text: 'Cheaper inputs, honest weighing and prompt payment for produce', quality: 1 },
      { text: 'Tell farmers the market will sort itself out', quality: 0.3 },
      { text: 'Promise record harvests regardless of rain', quality: 0.2 },
    ],
  },
  {
    context: 'Beatrice, a market trader: “Karibu sana, Rais. Now tell me about water.”',
    question: 'Zawadi: “Taps that run dry for days. What is your government fixing, and where?”',
    choices: [
      { text: 'Fix leaks, finish stalled water projects, publish repair schedules', quality: 1 },
      { text: 'Promise water in every home by next month', quality: 0.25 },
      { text: 'Suggest shorter showers', quality: 0.1 },
    ],
  },
  {
    context: 'Mary, a retired headteacher: “We are listening. We are also remembering.”',
    question: 'Zawadi: “Directives are announced, then forgotten. Why should citizens trust this one?”',
    choices: [
      { text: 'Fewer directives, written down, reported on every year', quality: 1 },
      { text: 'Bigger ceremonies and louder music', quality: 0.2 },
      { text: 'Ask them to forget the last announcement', quality: 0.15 },
    ],
  },
];

/** Compatibility alias — these are press-briefing questions now. */
export const DEBATE_QUESTIONS = PRESS_QUESTIONS;
