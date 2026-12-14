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
      throw new RequestError(500, 'Doctor account creation is not configured on the server.');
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
      throw new RequestError(403, 'Only administrators can create doctor accounts.');
    }

    let input: Record<string, unknown>;
    try {
      input = await request.json();
    } catch {
      throw new RequestError(400, 'Enter valid doctor account details.');
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      throw new RequestError(400, 'Enter valid doctor account details.');
    }

    const firstName = typeof input.firstName === 'string' ? input.firstName.trim() : '';
    const lastName = typeof input.lastName === 'string' ? input.lastName.trim() : '';
    const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
    const phone = typeof input.phone === 'string' ? input.phone.trim() : '';
    const specialty = typeof input.specialty === 'string' ? input.specialty.trim() : '';

    if (!firstName || firstName.length > 80) {
      throw new RequestError(400, 'Enter a first name up to 80 characters.');
    }
    if (!lastName || lastName.length > 80) {
      throw new RequestError(400, 'Enter a last name up to 80 characters.');
    }
    if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 254) {
      throw new RequestError(400, 'Enter a valid email address.');
    }
    if (!phone || phone.length > 40) {
      throw new RequestError(400, 'Enter a phone number up to 40 characters.');
    }
    if (!specialty || specialty.length > 120) {
      throw new RequestError(400, 'Enter a specialty up to 120 characters.');
    }
    const temporaryPassword = createTemporaryPassword(8);
    const { data: created, error: createError } = await supabase.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
      user_metadata: {
        first_name: firstName,
        last_name: lastName,
        name: `${firstName} ${lastName}`,
        phone,
      },
    });
    if (createError) throw new RequestError(400, createError.message);
    if (!created.user) throw new Error('Supabase did not return the created user.');

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .update({ role: 'doctor', specialty })
      .eq('id', created.user.id)
      .select('id, email, first_name, last_name, name, phone, role, specialty, profile_photo_path')
      .single();
    if (profileError) {
      const { error: rollbackError } = await supabase.auth.admin.deleteUser(created.user.id);
      if (rollbackError) {
        console.error('Unable to roll back a doctor account after profile creation failed.', rollbackError);
      }
      throw new RequestError(
        500,
        'The login was created but the doctor profile could not be completed. Contact the administrator before retrying.',
      );
    }

    return jsonResponse({ profile, temporaryPassword }, 201);
  } catch (error) {
    if (error instanceof RequestError) {
      return jsonResponse({ error: error.message }, error.status);
    }
    console.error('Doctor account creation failed.', error);
    return jsonResponse({ error: 'Unable to create the doctor account. Please try again.' }, 500);
  }
});
