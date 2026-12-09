// The daily AI allowance, shared by every function that calls the model.
//
// The count lives in the database (consume_ai_call(), 50 a day per person,
// Kigali time) and is taken with the caller's own token, so it is always the
// signed-in person's allowance that is spent. Checked before the model is
// called: a refused request costs nothing.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { json } from './gemini.ts';

/** Returns a response to send instead, or null when the call may go ahead. */
export async function aiQuotaRefusal(req: Request, feature: string): Promise<Response | null> {
  const db = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false },
    },
  );

  const { data: allowed, error } = await db.rpc('consume_ai_call');
  if (error) {
    console.error(`${feature}: quota check failed`, error.message);
    return json({ error: `${feature} is unavailable right now.` }, 502);
  }
  if (allowed !== true) {
    return json(
      { error: "You have reached today's limit for AI answers. Try again tomorrow, or use the filters." },
      429,
    );
  }
  return null;
}
