// The "Matcha Hall of Fame": the people who shaped matcha, in order of when they lived (the last two entries are living founders).
// Every fact below was checked against the sources listed for that person. Where the record rests on
// tradition or the sources disagree, the text says so. Japanese names follow the usual order
// (family name first).

export type Era = "china" | "japan" | "west" | "today";
export const ERAS: Era[] = ["china", "japan", "west", "today"];

// A place in a person's story, for the map on their page. "view" groups places into the parts of the world the map can jump to.
export type PersonPlace = { name: string; tag: string; text: string; lat: number; lng: number; view: string };

export type Person = {
  slug: string;
  name: string;
  banner: string; // short name for the banner in the rafters
  bannerYears?: string; // shown on the banner when "years" is too long for it
  native?: string;
  years: string;
  era: Era;
  title: string; // one line: what they are known for
  bio: string;
  contributions: string[];
  note?: string; // a caution about the record
  facts?: { label: string; value: string }[]; // "at a glance" tiles
  timeline?: { when: string; text: string }[];
  places?: PersonPlace[];
  sources: { label: string; url: string }[];
};

export const PEOPLE: Person[] = [
  {
    slug: "lu-yu",
    banner: "Lu Yu",
    bannerYears: "733–804",
    name: "Lu Yu",
    native: "陸羽",
    years: "733–804",
    era: "china",
    title: "Wrote the first great book on tea",
    bio: "Lu Yu was a Tang-dynasty scholar from Tianmen in what is now Hubei. After finishing his studies around 752 he stayed in Jingling, where he wrote The Classic of Tea (Cha Jing). It is described as the first definitive work on growing, making and drinking tea.",
    contributions: [
      "Set out tea's origins, cultivation, preparation and the tools for drinking it in a single work",
      "Helped turn tea drinking into a cultured pastime in Tang China",
      "Became a legend: tea sellers of the era reportedly made pottery figures of him and honoured him as the tea god",
    ],
    note: "Tang-era tea was prepared differently from modern matcha. He is here because the later tradition of tea writing, and of whisked tea in the Song dynasty, grew from the culture he documented.",
    sources: [{ label: "Lu Yu (Wikipedia)", url: "https://en.wikipedia.org/wiki/Lu_Yu" }],
  },
  {
    slug: "emperor-huizong",
    banner: "Huizong",
    bannerYears: "1082–1135",
    name: "Emperor Huizong of Song",
    native: "宋徽宗",
    years: "1082–1135",
    era: "china",
    title: "The emperor who wrote the Song tea treatise",
    bio: "Huizong was an emperor of the Northern Song dynasty and a famous art patron. He was also a great tea enthusiast, and he is credited with The Treatise on Tea, described as the most detailed and masterful account of the Song dynasty's sophisticated style of tea ceremony.",
    contributions: [
      "Left one of the fullest surviving accounts of how the Song court prepared and judged tea",
      "Lent the weight of the throne to a refined tea culture that Japanese Zen monks visiting China later studied",
    ],
    note: "Song tea was powdered tea whisked in a bowl, the direct ancestor of Japanese matcha. That link is why Japanese monks who trained in China carried the practice home.",
    sources: [{ label: "Emperor Huizong of Song (Wikipedia)", url: "https://en.wikipedia.org/wiki/Emperor_Huizong_of_Song" }],
  },
  {
    slug: "eisai",
    banner: "Eisai",
    bannerYears: "1141–1215",
    name: "Eisai",
    native: "栄西",
    years: "1141–1215",
    era: "japan",
    title: "Brought tea seeds and the tea habit from China",
    bio: "Eisai was a Zen monk born in Bitchū Province. After a second trip to China (1187–1191) he returned to Japan in 1191 with Zen scriptures and green tea seeds, and founded Shōfuku-ji in Kyūshū.",
    contributions: [
      "Returned from China in 1191 with tea seeds, a founding moment in Japanese tea history",
      "Wrote Kissa Yōjōki (“Drinking Tea for Health”), arguing that tea supplies the bitter taste the Japanese diet lacked and protects the heart",
      "Tradition says he planted seeds at Seburiyama in Hizen, and that he passed some on to the monk Myōe",
    ],
    note: "The planting stories are tradition rather than documented fact, and sources vary on details.",
    sources: [
      { label: "Eisai (Wikipedia)", url: "https://en.wikipedia.org/wiki/Eisai" },
      { label: "History of tea in Japan (Wikipedia)", url: "https://en.wikipedia.org/wiki/History_of_tea_in_Japan" },
    ],
  },
  {
    slug: "myoe",
    banner: "Myōe",
    name: "Myōe",
    native: "明恵",
    years: "1173–1232",
    era: "japan",
    title: "Planted the tea that became Uji",
    bio: "Myōe was a Buddhist monk who studied Zen under Eisai by about the age of twenty. In the traditional account Eisai gave him tea seeds, which he planted at Toganoo (Kōzan-ji, near Kyoto), and from there tea spread to nearby Uji.",
    contributions: [
      "By tradition, started the tea fields at Toganoo, whose tea was known as honcha, “true tea”",
      "His plantings are credited as the start of tea growing around Kyoto, the region that later made Uji synonymous with matcha",
    ],
    note: "Sources differ on whether he planted at Kōzan-ji itself, nearby, or in Uji, and on when Uji tea overtook Toganoo's (by the 15th century in some accounts, the late 1500s in others). Treat the story as tradition, not proven history.",
    sources: [
      { label: "Myōe (Wikipedia)", url: "https://en.wikipedia.org/wiki/My%C5%8De" },
      { label: "Uji tea (Wikipedia)", url: "https://en.wikipedia.org/wiki/Uji_tea" },
      { label: "History of tea in Japan (Wikipedia)", url: "https://en.wikipedia.org/wiki/History_of_tea_in_Japan" },
    ],
  },
  {
    slug: "murata-juko",
    banner: "Jukō",
    name: "Murata Jukō",
    native: "村田珠光",
    years: "1423–1502",
    era: "japan",
    title: "Made tea a spiritual practice",
    bio: "Born in Nara, Murata Jukō studied Zen under the priest Ikkyū Sōjun, whose teaching that the Buddha's law is also found in the Way of Tea inspired him. He is counted among the first developers of wabi-cha, the plain, humble style of tea.",
    contributions: [
      "Helped create wabi-cha, using native Japanese tea utensils",
      "Developed the four-and-a-half-mat tearoom, later the standard under Sen no Rikyū",
      "Taught four values: humble reverence, respect, purity and calm",
      "Set out his ideas in Kokoro no fumi (“Letter of the Heart”), written around 1488",
    ],
    sources: [{ label: "Murata Jukō (Wikipedia)", url: "https://en.wikipedia.org/wiki/Murata_Juk%C5%8D" }],
  },
  {
    slug: "takeno-joo",
    banner: "Jōō",
    name: "Takeno Jōō",
    native: "武野紹鷗",
    years: "1502–1555",
    era: "japan",
    title: "Carried wabi-cha from Jukō to Rikyū",
    bio: "A wealthy merchant of Sakai whose family dealt in leather goods for warriors, Takeno Jōō followed Murata Jukō as an early champion of wabi-cha. He was the foremost tea master in Sakai, and his circle was shaped by poetry and Zen.",
    contributions: [
      "Carried Jukō's wabi-cha forward and made Sakai a centre of tea",
      "Developed a tea style suited to Sakai's customs rather than Kyoto's",
      "Taught Sen no Rikyū, the most important tea master in history",
    ],
    sources: [{ label: "Takeno Jōō (Wikipedia)", url: "https://en.wikipedia.org/wiki/Takeno_J%C5%8D%C5%8D" }],
  },
  {
    slug: "sen-no-rikyu",
    banner: "Rikyū",
    name: "Sen no Rikyū",
    native: "千利休",
    years: "1522–1591",
    era: "japan",
    title: "Perfected the Japanese tea ceremony",
    bio: "Born in Sakai, Sen no Rikyū is regarded as the most influential figure in the Japanese tea ceremony, especially wabi-cha, which stresses rustic simplicity, directness and honesty. He became tea master to Oda Nobunaga in 1579 and to Toyotomi Hideyoshi after Nobunaga's death in 1582.",
    contributions: [
      "Distilled wabi-cha into the form still practised today",
      "Played a central role in Hideyoshi's Grand Kitano Tea Ceremony of 1587",
      "His descendants founded the three schools that carry on his lineage: Omotesenke, Urasenke and Mushakōjisenke",
      "Ordered by Hideyoshi to take his own life in 1591; the exact reasons remain uncertain",
    ],
    sources: [{ label: "Sen no Rikyū (Wikipedia)", url: "https://en.wikipedia.org/wiki/Sen_no_Riky%C5%AB" }],
  },
  {
    slug: "okakura-kakuzo",
    banner: "Okakura",
    name: "Okakura Kakuzō",
    native: "岡倉覚三",
    years: "1863–1913",
    era: "west",
    title: "Explained tea to the English-speaking world",
    bio: "Born in Yokohama, Okakura was an art scholar who wrote The Book of Tea in English, published by Putnam's in New York in 1906. In 1906 William Sturgis Bigelow invited him to the Museum of Fine Arts, Boston, where he became curator of the Department of Japanese and Chinese Art in 1910.",
    contributions: [
      "Wrote The Book of Tea (1906), still one of the best-known introductions to tea and Japanese aesthetics for Western readers",
      "Argued that tea is more than a way of drinking: a philosophy of beauty and simplicity",
      "Brought Asian art and ideas to an American museum audience as a curator in Boston",
    ],
    sources: [{ label: "Okakura Kakuzō (Wikipedia)", url: "https://en.wikipedia.org/wiki/Okakura_Kakuz%C5%8D" }],
  },
  {
    slug: "sosei-shizuye-matsumoto",
    banner: "Matsumoto",
    bannerYears: "1951",
    name: "Sosei Shizuye Matsumoto",
    years: "active from 1951",
    era: "west",
    title: "Started tea ceremony classes in America",
    bio: "Born in Honolulu, Matsumoto began tea training in 1941 and spent six years in Kyoto under the 14th and 15th Urasenke grand masters. In 1951 she started teaching Urasenke tea in Los Angeles, holding the first tea ceremony classes in the United States.",
    contributions: [
      "Opened the first Urasenke tea classes in the United States (Los Angeles, 1951)",
      "Served tea over four days to more than 3,000 officials at the San Francisco signing of the U.S.–Japan peace treaty in 1951",
      "Introduced chado to American television audiences on CBS and NBC in the 1950s",
      "Presented the tea ceremony at the 1968 Olympic Arts Festival in Mexico City; named a National Heritage Fellow by the National Endowment for the Arts in 1994",
    ],
    sources: [
      { label: "National Endowment for the Arts: Sosei Shizuye Matsumoto", url: "https://www.arts.gov/honors/heritage/sosei-shizuye-matsumoto" },
      { label: "Library of Congress: Japanese tea ceremony", url: "https://blogs.loc.gov/folklife/2017/05/japanese-tea-ceremony/" },
    ],
  },
  {
    slug: "sen-genshitsu",
    banner: "Genshitsu",
    bannerYears: "1923–2025",
    name: "Sen Genshitsu (Sen Sōshitsu XV)",
    native: "千玄室",
    years: "1923–2025",
    era: "west",
    title: "Took “peace through a bowl of tea” around the world",
    bio: "The 15th grand master of the Urasenke school (from 1964 until he handed the role to his son in 2002) travelled to the United States in 1951 to introduce the tea ceremony, and spent decades promoting tea as a path to peace. He died in Kyoto on August 14, 2025, aged 102.",
    contributions: [
      "Introduced the Urasenke tea ceremony to America in 1951 and spent decades promoting it abroad",
      "Used tea as a message of peace, including serving tea at the USS Arizona Memorial in Hawaii in 2011",
      "Trained teachers such as Sosei Shizuye Matsumoto, who studied under him in Kyoto",
    ],
    note: "A claim that he served as a UNESCO goodwill ambassador appears in only one source we found, so it is left out.",
    sources: [
      { label: "Sen Sōshitsu XV (Wikipedia)", url: "https://en.wikipedia.org/wiki/Sen_S%C5%8Dshitsu_XV" },
      { label: "AP obituary, via The Week", url: "https://www.theweek.in/wire-updates/international/2025/08/14/fes32-japan-obit-sen.html" },
    ],
  },
  {
    slug: "andrew-weil-andre-fasciola",
    name: "Andrew Weil & André Fasciola",
    banner: "Weil & Fasciola",
    bannerYears: "2017",
    years: "Matcha Kari, from 2017",
    era: "today",
    title: "The founders of Matcha.com",
    bio: "Dr. Andrew Weil is a physician and botanist (A.B. in botany from Harvard, 1964; M.D. from Harvard Medical School, 1968) who says he first learned about Japanese tea while living with families in Tokyo and Kobe in 1959. With his longtime friend André Fasciola, now the chief executive, he founded Matcha Kari, the company behind Matcha.com. It opened quietly in early 2017, and Weil announced himself as a founder in January 2019.",
    contributions: [
      "Founded Matcha Kari, which sells Japanese matcha straight to drinkers at Matcha.com",
      "Weil is the author of 15 books and the founder of the Andrew Weil Center for Integrative Medicine at the University of Arizona; his name brought matcha to readers who knew him from that work",
      "Fasciola, who has trained in Aikido for more than 25 years, came to matcha through Japanese culture and runs the company",
      "The company says it works directly with tea-farming families in regions including Uji, Wazuka and Kawane, and publishes how it tests its tea",
    ],
    note: "These details come from the company's own pages and its 2019 announcement. Both founders are living. The entry is about their part in matcha's story and is not a rating of the company's products.",
    facts: [
      { label: "Company", value: "Matcha Kari, selling at Matcha.com" },
      { label: "Opened", value: "Early 2017" },
      { label: "Based in", value: "Tucson, Arizona" },
      { label: "Roles", value: "Fasciola: co-founder and chief executive. Weil: co-founder" },
      { label: "Tea from", value: "Uji, Wazuka and Kawane, among other regions" },
      { label: "First taste of matcha", value: "Weil, 1959, in Japan" },
    ],
    timeline: [
      { when: "1959", text: "Weil lives with families in Tokyo and Kobe, where he says he first learned about Japanese tea and had his first taste of matcha." },
      { when: "1964", text: "Weil earns an A.B. in botany from Harvard." },
      { when: "1968", text: "Weil earns an M.D. from Harvard Medical School." },
      { when: "1970s", text: "Studying medicinal plants and travelling through Japan, Weil begins the friendships with tea-farming families that the company says it is built on." },
      { when: "Early 2017", text: "Weil and his longtime friend André Fasciola open Matcha Kari quietly online." },
      { when: "January 2019", text: "Weil announces himself publicly as a founder of the company." },
      { when: "Today", text: "The company sells at Matcha.com from Tucson, Arizona, with Fasciola as chief executive." },
    ],
    places: [
      { name: "Tokyo", tag: "1959", text: "Weil lived with families here, where he says he first learned about Japanese tea.", lat: 35.6812, lng: 139.7671, view: "Japan" },
      { name: "Kobe", tag: "1959", text: "The second city where Weil stayed with a family that year.", lat: 34.6901, lng: 135.1955, view: "Japan" },
      { name: "Uji, Kyoto", tag: "Tea farms", text: "One of the regions where the company says it works directly with tea-farming families.", lat: 34.8843, lng: 135.7997, view: "Japan" },
      { name: "Wazuka, Kyoto", tag: "Tea farms", text: "A tea town in the hills south-east of Uji, also named by the company.", lat: 34.796, lng: 135.905, view: "Japan" },
      { name: "Kawane, Shizuoka", tag: "Tea farms", text: "The third growing region the company names.", lat: 34.95, lng: 138.08, view: "Japan" },
      { name: "Tucson, Arizona", tag: "Home base", text: "Where Matcha Kari is based. Also home to the University of Arizona, where Weil founded his center for integrative medicine and Fasciola studied psychology.", lat: 32.2226, lng: -110.9747, view: "United States" },
      { name: "Harvard, Massachusetts", tag: "1964 and 1968", text: "Where Weil took his botany degree and then his medical degree.", lat: 42.377, lng: -71.1167, view: "United States" },
    ],
    sources: [
      { label: "Matcha.com: Story", url: "https://matcha.com/pages/our-story" },
      { label: "Matcha.com: Dr. Andrew Weil", url: "https://matcha.com/pages/dr-andrew-weil" },
      { label: "Matcha.com: André Fasciola", url: "https://matcha.com/pages/andre-fasciola" },
      { label: "Matcha Kari wholesale: contact (Tucson)", url: "https://bulk.matcha.com/pages/japan-team" },
      { label: "World Tea News, May 20, 2019", url: "https://www.worldteanews.com/Features/dr-andrew-weil-revealed-himself-co-founder-matchakari" },
    ],
  },
  {
    slug: "max-graham-fortgang",
    name: "Max & Graham Fortgang",
    banner: "Fortgang",
    bannerYears: "2014",
    years: "MatchaBar, from 2014",
    era: "today",
    title: "Opened a café built around matcha in Brooklyn",
    bio: "Brothers Max and Graham Fortgang came across matcha by chance in a New York tea shop while looking for something other than coffee and energy drinks. In 2014 they opened MatchaBar in Williamsburg, Brooklyn, which the company describes as America's first matcha café.",
    contributions: [
      "Opened MatchaBar in Williamsburg, Brooklyn, in 2014, and later a café in Los Angeles",
      "Put bottled matcha on Whole Foods Market shelves, first in three New York-area stores and then nationwide",
      "Buy from a family farm in Nishio, Japan, and travel there each year for the spring harvest, according to Whole Foods Market's 2018 profile",
    ],
    note: "“America's first matcha café” is the company's own description. We could not check it independently.",
    facts: [
      { label: "Company", value: "MatchaBar" },
      { label: "First café", value: "Williamsburg, Brooklyn, 2014" },
      { label: "Founders", value: "Brothers Max and Graham Fortgang" },
      { label: "Tea from", value: "A family farm in Nishio, Japan" },
    ],
    places: [
      { name: "Williamsburg, Brooklyn", tag: "2014", text: "Where the brothers opened the first MatchaBar café.", lat: 40.7142, lng: -73.9614, view: "United States" },
      { name: "Los Angeles", tag: "Second café", text: "The brothers took MatchaBar west with a café here.", lat: 34.0522, lng: -118.2437, view: "United States" },
      { name: "Nishio, Aichi", tag: "Tea farm", text: "Home of the family farm MatchaBar buys from; the brothers visit each spring harvest, according to Whole Foods Market's 2018 profile.", lat: 34.8621, lng: 137.0617, view: "Japan" },
      { name: "Kagoshima", tag: "Blending", text: "Where Graham Fortgang described working with family farmers and a master tea blender (Whole Foods Market, 2018).", lat: 31.5966, lng: 130.5571, view: "Japan" },
    ],
    sources: [
      { label: "MatchaBar: About us", url: "https://www.matchabar.co/pages/about-us" },
      { label: "Whole Foods Market, January 3, 2018", url: "https://www.wholefoodsmarket.com/tips-and-ideas/archive/how-matchabar-reinvigorating-livelihoods-and-energy-levels" },
    ],
  },
];

export const personBySlug = (slug: string) => PEOPLE.find((p) => p.slug === slug);
