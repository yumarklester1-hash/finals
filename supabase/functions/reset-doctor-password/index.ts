import { createClient } from 'npm:@supabase/supabase-js@2';
import { createTemporaryPassword } from '../_shared/temporary-password.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

class RequestError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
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
      throw new RequestError(500, 'Password reset is not configured on the server.');
    }

    const authorization = request.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) {
      throw new RequestError(401, 'Sign in as an administrator to continue.');
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: { user: caller }, error: authError } = await supabase.auth.getUser(
      authorization.slice('Bearer '.length),
    );
    if (authError || !caller) {
      throw new RequestError(401, 'Your session is invalid. Sign in again.');
    }

    const { data: callerProfile, error: callerProfileError } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', caller.id)
      .single();
    if (callerProfileError) throw callerProfileError;
    if (callerProfile.role !== 'admin') {
      throw new RequestError(403, 'Only administrators can reset doctor passwords.');
    }

    let input: Record<string, unknown>;
    try {
      input = await request.json();
    } catch {
      throw new RequestError(400, 'Choose a doctor account to reset.');
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new RequestError(400, 'Choose a doctor account to reset.');
    }

    const doctorId = typeof input.doctorId === 'string' ? input.doctorId : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(doctorId)) {
      throw new RequestError(400, 'Choose a valid doctor account.');
    }

    const { data: doctor, error: doctorError } = await supabase
      .from('profiles')
      .select('id, email, role')
      .eq('id', doctorId)
      .single();
    if (doctorError) throw new RequestError(404, 'The doctor account could not be found.');
    if (doctor.role !== 'doctor' && doctor.role !== 'staff') {
      throw new RequestError(400, 'Passwords can only be reset for doctor accounts.');
    }

    const temporaryPassword = createTemporaryPassword(8);
    const { error: passwordError } = await supabase.auth.admin.updateUserById(doctorId, {
      password: temporaryPassword,
    });
    if (passwordError) throw new RequestError(500, 'Unable to reset the doctor password.');

    return jsonResponse({
      email: doctor.email,
      temporaryPassword,
    });
  } catch (error) {
    if (error instanceof RequestError) {
      return jsonResponse({ error: error.message }, error.status);
    }
    console.error('Doctor password reset failed.', error);
    return jsonResponse({ error: 'Unable to reset the doctor password. Please try again.' }, 500);
  }
});
