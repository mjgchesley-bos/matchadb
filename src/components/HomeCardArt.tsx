// The pictures on the three home page cards. Real photographs only (owner rule, 2026-12-18), each openly licensed (Wikimedia Commons, Pexels);
// the credits are printed under the cards (HOME_CARD_CREDITS). Decorative here: the card's heading and link carry the meaning.
export type HomeCardKind = "map" | "compare" | "wholesale";

const PHOTO: Record<HomeCardKind, string> = {
  map: "/images/home-find-cafe.jpg",         // a layered iced matcha latte, a matcha pour behind it (owner's Adobe Stock licence)
  compare: "/images/home-compare.jpg",       // two photos side by side: a matcha tin with a whisk and powder, on white and on orange
  wholesale: "/images/home-wholesale.jpg",   // a stone mill grinding tencha into matcha
};

export const HOME_CARD_CREDITS: { label: string; author: string; license: string; href: string; source: string }[] = [
  { label: "Products", author: "Jochen Meyer", license: "Pexels license", href: "https://www.pexels.com/photo/premium-organic-matcha-with-bamboo-whisk-33726770/", source: "Pexels" },
  { label: "Wholesale", author: "Derjochenmeyer", license: "CC BY-SA 4.0", href: "https://commons.wikimedia.org/wiki/File:Matcha_stone_mill_grinding_tencha_into_powder.jpg", source: "Wikimedia Commons" },
];

export function HomeCardArt({ kind }: { kind: HomeCardKind }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={PHOTO[kind]} alt="" width={1400} height={784} loading="lazy" decoding="async" className="block aspect-[16/9] w-full object-cover" />
  );
}
