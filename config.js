// Kiln Cloud: the Supabase project that stores published apps and app data.
// Both values are made to be public. For Kiln, the key can only call the
// kiln_ functions in supabase/schema.sql, never Kiln's tables directly.
// (This project is shared with miles-broker; the key gives the same access
// to its API that its own site already gives.)
// Leave them empty to run Kiln without Publish or cloud data.
export const SUPABASE_URL = "https://amxjxidukjhxstpqinws.supabase.co";
export const SUPABASE_KEY = "sb_publishable_AUOamAGvkHRbhQkB4gUvdQ_aaHNhL6t";
