// A small drawing for each flavour word the database uses.
const PATHS: Record<string, string> = {
  Sweet: "M12 3c4 5 6 8 6 11a6 6 0 11-12 0c0-3 2-6 6-11zM9.5 14.500a2.500 2.500 0 002.500 2.500",
  Umami: "M4 12h16a8 8 0 01-16 0zM9 4c-1.500 2 1.500 3 0 5M14 4c-1.500 2 1.500 3 0 5M8 21h8",
  Smooth: "M3 9c3-3 6 3 9 0s6 3 9 0M3 15c3-3 6 3 9 0s6 3 9 0",
  Rich: "M12 3l9 6-9 12L3 9zM3 9h18M8 9l4 12 4-12",
  Delicate: "M20 4C10 5 6 11 5 19M5 19C14 19 20 13 20 4M8 15h6M10 11h6",
  Creamy: "M7 8h10l-1.500 12h-7zM7 8l-3-3M9 4h8M12 12c2 1 1 3-1 3",
  Grassy: "M4 20c1-6 3-9 5-11 0 4 0 7 1 11M10 20c0-8 2-13 5-16 0 6-1 11-1 16M15 20c1-5 3-7 6-9-1 3-2 6-2 9M3 20h18",
  Nutty: "M5 11h14c0 6-4 9-7 10-3-1-7-4-7-10zM4 11c0-3 4-5 8-5s8 2 8 5zM12 6c0-2 1-3 3-3",
  Bitter: "M12 3c5 3 7 7 7 10a7 7 0 01-14 0c0-3 2-7 7-10zM12 6v12M9 9c2 2 2 6 0 8M15 9c-2 2-2 6 0 8",
  Astringent: "M5 19C5 10 11 5 20 4c0 9-5 15-15 15zM5 19l9-9M9 15h5M12 12V8",
  Floral: "M12 12m-2.500 0a2.500 2.500 0 105 0 2.500 2.500 0 10-5 0M12 9.500c-3-8 6-5 2 .8M14.4 11.3c7-4 7 5.500 0 2M13.5 14.2c5 6.500-5 8-2.5.4M9.8 13.7c-8 3-7-7 0-2.500",
  Roasted: "M12 3c1 4 6 6 6 11a6 6 0 11-12 0c0-3 2-4 3-6 1 1 1 2 1 3 2-2 3-5 2-8z",
  Earthy: "M3 19l6-11 4 7 2-3 6 7zM7 11.500l2 1.500 2-1.500",
  Chocolatey: "M5 4h14v16H5zM5 9.500h14M5 15h14M12 4v16",
  Fruity: "M8 20a4 4 0 110-8 4 4 0 010 8zM17 18a4 4 0 110-8 4 4 0 010 8zM8 12c1-4 4-7 10-8M17 10c-1-3 0-5 1-6",
  Marine: "M3 15c3-3 6 3 9 0s6 3 9 0M3 20c3-3 6 3 9 0s6 3 9 0M7 8c3-4 8-4 11 0-3 4-8 4-11 0zM7 8L4 5v6z",
};
export function FlavorIcon({ name, size = 28 }: { name: string; size?: number }) {
  const d = PATHS[name];
  if (!d) return null;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
