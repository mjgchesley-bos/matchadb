import media from "@/lib/media.json";

// The photo library on the site (files: public/images/lib/, built by scripts/media_build.py; full catalogue: data/media-library.json).
// Rules: a place photo is shown only where its own title names that place. Stock photos never go on one café's or one supplier's
// profile, where they would read as that business's own picture.
export type PhotoSlug = keyof typeof media;

export const photoSrc = (slug: PhotoSlug, w: 700 | 1600 = 1600) => `/images/lib/${slug}-${w}.webp`;
export const photoSet = (slug: PhotoSlug) => `${photoSrc(slug, 700)} 700w, ${photoSrc(slug)} 1600w`;
export const photoFocus = (slug: PhotoSlug) => `50% ${media[slug].focus}%`;
export const photoSize = (slug: PhotoSlug) => ({ width: media[slug].w, height: media[slug].h });

/** The ten strongest pictures: the homepage shows them in a fresh random order on every visit. */
export const HOME_PHOTOS: PhotoSlug[] = ["tea-fields-fuji", "cafe-laptop-terrace", "barista-pour-glass", "bowl-whisk-dark", "fresh-leaves-hands", "tea-room-friends", "farmhouse-terraces", "barista-whisking", "fuji-pagoda-blossom", "sifting-powder"];

const ALT: Record<string, string[]> = {
  // order of HOME_PHOTOS
  en: ["Tea fields below Mount Fuji", "A woman working on a café terrace with an iced matcha", "A barista pouring matcha over milk", "A bowl of matcha, a whisk and powder on dark wood", "Hands holding fresh tea leaves", "Three women in kimono sharing matcha", "A farmhouse above terraced tea fields", "A barista whisking matcha behind the counter", "A pagoda and Mount Fuji in cherry blossom", "Matcha being sifted into a glass pitcher"],
  ja: ["富士山と茶畑", "カフェのテラスでアイス抹茶と一緒に仕事をする女性", "ミルクに抹茶を注ぐバリスタ", "濃い色の木の上の抹茶碗、茶筅、抹茶", "摘みたての茶葉を持つ手", "着物姿で抹茶を楽しむ三人の女性", "段々の茶畑を見下ろす農家", "カウンターで抹茶を点てるバリスタ", "桜の季節の五重塔と富士山", "ガラスの器に抹茶をふるう様子"],
  ko: ["후지산 아래의 차밭", "카페 테라스에서 아이스 말차와 함께 일하는 여성", "우유에 말차를 붓는 바리스타", "짙은 나무 위의 말차 사발, 차선, 가루", "갓 딴 찻잎을 든 손", "기모노를 입고 말차를 나누는 세 여성", "계단식 차밭 위의 농가", "카운터에서 말차를 젓는 바리스타", "벚꽃 속의 오층탑과 후지산", "유리 주전자에 말차를 체에 치는 모습"],
  zh: ["富士山下的茶园", "女士在咖啡馆露台工作，手边是冰抹茶", "咖啡师把抹茶倒入牛奶", "深色木桌上的抹茶碗、茶筅和茶粉", "双手捧着新鲜茶叶", "三位身穿和服的女子一起喝抹茶", "梯田茶园上方的农舍", "咖啡师在吧台后点抹茶", "樱花中的五重塔与富士山", "把抹茶筛入玻璃壶"],
  es: ["Campos de té al pie del monte Fuji", "Una mujer trabaja en la terraza de un café con un matcha helado", "Un barista vierte matcha sobre leche", "Un cuenco de matcha, un batidor y polvo sobre madera oscura", "Manos sosteniendo hojas de té frescas", "Tres mujeres en kimono comparten matcha", "Una casa de campo sobre terrazas de té", "Una barista bate matcha tras la barra", "Una pagoda y el monte Fuji entre cerezos en flor", "Matcha tamizado en una jarra de vidrio"],
  fr: ["Champs de thé au pied du mont Fuji", "Une femme travaille en terrasse avec un matcha glacé", "Un barista verse du matcha sur du lait", "Un bol de matcha, un fouet et de la poudre sur bois sombre", "Des mains tenant des feuilles de thé fraîches", "Trois femmes en kimono partagent un matcha", "Une ferme au-dessus de théiers en terrasses", "Une barista fouette du matcha derrière le comptoir", "Une pagode et le mont Fuji sous les cerisiers en fleurs", "Du matcha tamisé dans un pichet en verre"],
  de: ["Teefelder unterhalb des Fuji", "Eine Frau arbeitet mit einem Iced Matcha auf der Café-Terrasse", "Ein Barista gießt Matcha auf Milch", "Matchaschale, Besen und Pulver auf dunklem Holz", "Hände mit frischen Teeblättern", "Drei Frauen im Kimono trinken gemeinsam Matcha", "Ein Bauernhaus über Teeterrassen", "Eine Barista schlägt Matcha hinter dem Tresen", "Pagode und Fuji zur Kirschblüte", "Matcha wird in ein Glaskännchen gesiebt"],
};
export const homeAlts = (lang: string) => ALT[lang] ?? ALT.en;

// Countries and prefectures with a picture of their own; other countries rotate through café photos so neighbours differ.
const COUNTRY: Record<string, PhotoSlug> = { JP: "fuji-pagoda-blossom", KR: "boseong-fields" };
const CAFE: PhotoSlug[] = ["cafe-smile", "cafe-laptop-terrace", "barista-pour-glass", "barista-whisking", "barista-team", "barista-lids", "pour-counter", "pour-iced-latte"];
const PREF: Record<string, PhotoSlug> = { tokyo: "tokyo-aerial", kyoto: "uji-byodoin", yamanashi: "fuji-pagoda-blossom", shizuoka: "tea-fields-fuji" };
const JAPAN: PhotoSlug[] = ["picking-basket", "fresh-leaves-hands", "tea-room-friends"];
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
export const countryPhoto = (cc: string): PhotoSlug => COUNTRY[cc.toUpperCase()] ?? CAFE[hash(cc.toUpperCase()) % CAFE.length];
export const prefecturePhoto = (slug: string): PhotoSlug => PREF[slug] ?? JAPAN[hash(slug) % JAPAN.length];

// Towns we have a picture of. Every other town keeps its map or members' photos.
export const cityPhoto = (cc: string, slug: string, prefecture = ""): PhotoSlug | null => {
  if (cc.toUpperCase() !== "JP") return null;
  if (/^(tokyo|東京)/i.test(slug) || prefecture === "東京都") return "tokyo-aerial"; // Tokyo's wards and towns have their own pages
  if (/^(uji(-shi)?|宇治市?)$/i.test(slug)) return "uji-byodoin";
  if (/^(fujiyoshida|富士吉田市?)/i.test(slug)) return "fuji-pagoda-blossom";
  if (/^(kyoto|京都市?)$/i.test(slug)) return "tea-room-table";
  return null;
};

// A search that names a place gets that place's picture. Most specific first ("tokyo japan" shows Tokyo).
const SEARCH: [RegExp, PhotoSlug][] = [
  [/\btokyo\b|東京|도쿄|东京/i, "tokyo-aerial"],
  [/\buji\b|宇治|우지/i, "uji-byodoin"],
  [/\bkyoto\b|京都|교토/i, "tea-room-table"],
  [/\bshizuoka\b|静岡|静冈|시즈오카/i, "tea-fields-fuji"],
  [/\b(mount |mt\.? )?fuji\b|富士|yamanashi|山梨/i, "fuji-pagoda-blossom"],
  [/\bjapan(ese)?\b|\bjapon\b|\bjapón\b|日本|일본/i, "fuji-pagoda-blossom"],
  [/\bboseong\b|\bkorea\b|한국|보성|韓国|韩国/i, "boseong-fields"],
];
export const searchPhoto = (q: string): PhotoSlug | null => SEARCH.find(([re]) => re.test(q))?.[1] ?? null;
