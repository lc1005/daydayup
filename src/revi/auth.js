const DAYDAYUP_SUPABASE_URL = 'https://nhvgefuwsafsqcnojkoh.supabase.co';
const DAYDAYUP_SUPABASE_KEY = 'sb_publishable_1z7AAFmcg5jAy0WU3JGYiA_vlDPIB9P';
const daydayupDb = supabase.createClient(DAYDAYUP_SUPABASE_URL, DAYDAYUP_SUPABASE_KEY);

async function requireAuth() {
  const { data: { session } } = await daydayupDb.auth.getSession();
  if (session?.user) return session.user;
  const next = `${location.pathname}${location.search}`;
  location.href = `auth.html?next=${encodeURIComponent(next)}`;
  return null;
}

async function signOut() {
  await daydayupDb.auth.signOut();
  location.href = 'auth.html';
}
