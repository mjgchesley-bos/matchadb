// One matcha a café owner chose from the database (supabase/matcha_picks.sql). `name` is only for the editor's preview: the public page looks
// the brand and product up again, and shows nothing that the database does not hold.
export type MatchaPick = { brand: string; id: number | null; name: string | null };
export const MAX_PICKS = 3;
