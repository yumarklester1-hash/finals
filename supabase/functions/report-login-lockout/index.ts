import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

async function hashSource(secret: string, source: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(source),
  );
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      console.error('Login-lockout reporting is not configured.');
      return jsonResponse({ error: 'Security reporting is unavailable.' }, 503);
    }

    let input: Record<string, unknown>;
    try {
      input = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid report.' }, 400);
    }
    if (!input || typeof input !== 'object' || Array.isArray(input) || input.attempts !== 5) {
      return jsonResponse({ error: 'Invalid report.' }, 400);
    }

    const source = (
      request.headers.get('cf-connecting-ip')
      || request.headers.get('x-real-ip')
      || request.headers.get('x-forwarded-for')?.split(',')[0].trim()
      || ''
    ).trim();
    if (!source) {
      return jsonResponse({ error: 'Unable to identify the report source.' }, 503);
    }

    const sourceHash = await hashSource(serviceRoleKey, source);
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { error } = await supabase.rpc('ingest_login_lockout', {
      p_source_hash: sourceHash,
    });
    if (error) throw error;

    return jsonResponse({ accepted: true });
  } catch (error) {
    console.error('Unable to record a login lockout event.', error);
    return jsonResponse({ error: 'Unable to record the security event.' }, 500);
  }
});
