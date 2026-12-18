// The pictures on the three home page cards. Real photographs only (owner rule, 2026-12-18), each openly licensed on Wikimedia Commons;
// the credits are printed under the cards (HOME_CARD_CREDITS). Decorative here: the card's heading and link carry the meaning.
export type HomeCardKind = "map" | "compare" | "wholesale";

const PHOTO: Record<HomeCardKind, string> = {
  map: "/images/home-find-cafe.jpg",         // a matcha latte on a café table in Kyoto
  compare: "/images/home-compare.jpg",       // matcha tins and bags on a shop shelf
  wholesale: "/images/home-wholesale.jpg",   // a stone mill grinding tencha into matcha
};

export const HOME_CARD_CREDITS: { label: string; author: string; license: string; href: string }[] = [
  { label: "Café", author: "Derjochenmeyer", license: "CC BY-SA 4.0", href: "https://commons.wikimedia.org/wiki/File:Matcha_latte_in_Totaro_caf%C3%A9_Kyoto_Japan.jpg" },
  { label: "Products", author: "Andy Li", license: "CC0", href: "https://commons.wikimedia.org/wiki/File:Matcha_products_in_Kantenya,_Brighton_2023-12-21.jpg" },
  { label: "Wholesale", author: "Derjochenmeyer", license: "CC BY-SA 4.0", href: "https://commons.wikimedia.org/wiki/File:Matcha_stone_mill_grinding_tencha_into_powder.jpg" },
];

export function HomeCardArt({ kind }: { kind: HomeCardKind }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={PHOTO[kind]} alt="" width={1400} height={933} loading="lazy" decoding="async" className="block aspect-[16/9] w-full object-cover" />
  );
}
