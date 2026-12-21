import express from 'express';
import bcrypt from 'bcryptjs';
import jwt, { type Secret, type SignOptions } from 'jsonwebtoken';
import { createClient } from '@supabase/supabase-js';
import { rateLimitMiddleware } from '../lib/rateLimiter';
import { supabase } from '../lib/supabase';
import { sendVendorApplicationReceivedEmail } from '../lib/vendorEmails';
import crypto from 'crypto';

const router = express.Router();

// Password verification uses its own short-lived client rather than the
// shared service-role `supabase` singleton. signInWithPassword() sets a
// session on whatever client instance calls it; doing that on the shared
// singleton (used for privileged admin/service-role queries everywhere else
// in the app) would make later requests on that client use the just-logged-in
// user's session/RLS instead of the service role, and would race across
// concurrent logins since the client is a module-level singleton.
const verifyPassword = async (
  email: string,
  password: string
): Promise<{ matches: boolean; emailConfirmed: boolean }> => {
  const authClient = createClient(
    process.env.SUPABASE_URL || '',
    process.env.SUPABASE_ANON_KEY || '',
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });
  if (error) {
    console.log(`🔑 Password verification failed for ${email}: ${error.message}`);
    return { matches: false, emailConfirmed: false };
  }
  return { matches: true, emailConfirmed: !!data.user?.email_confirmed_at };
};

// Helper function to get client IP and user agent
const getClientInfo = (req: express.Request) => {
  const ip = req.ip ||
    req.socket.remoteAddress ||
    (req.headers['x-forwarded-for'] as string)?.split(',')[0] ||
    'unknown';
  const userAgent = req.headers['user-agent'] || 'unknown';
  return { ip, userAgent };
};

// Helper function to log access attempt
const logAccessAttempt = async (
  userId: string | null,
  emailAttempted: string | null,
  roleAttempted: string | null,
  success: boolean,
  method: 'email_password' | 'google',
  ipAddress: string | null,
  userAgent: string | null
) => {
  try {
    // Skip if access_log table doesn't exist in Supabase
    await supabase.from('access_log').insert({
      user_id: userId || undefined,
      email_attempted: emailAttempted,
      role_attempted: roleAttempted,
      success,
      method,
      ip_address: ipAddress,
      user_agent: userAgent,
    });
  } catch (error) {
    // Silently fail - logging failures shouldn't break auth flow
  }
};

// Generate JWT tokens
const generateTokens = (user: any) => {
  const payload = {
    id: user.id,
    email: user.email,
    role: user.role,
    type: 'access' as const,
  };

  const secret: Secret = process.env.JWT_SECRET || 'your-super-secret-jwt-key-for-development';
  const expiresIn: SignOptions['expiresIn'] = (process.env.JWT_EXPIRES_IN || '7d') as SignOptions['expiresIn'];
  const refreshExpiresIn: SignOptions['expiresIn'] = (process.env.JWT_REFRESH_EXPIRES_IN || '30d') as SignOptions['expiresIn'];

  const accessToken = jwt.sign(payload, secret, { expiresIn });
  const refreshToken = jwt.sign(payload, secret, { expiresIn: refreshExpiresIn });

  return { accessToken, refreshToken };
};

// Register vendor (Backend-controlled profile creation)
router.post('/register-vendor', async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      email,
      password,
      phone,
      shopName,
      description,
      address,
      city,
      state,
      zipCode,
      latitude,
      longitude,
      operatingHours
    } = req.body;

    if (!email || !firstName || !lastName || !shopName || !password) {
      return res.status(400).json({
        success: false,
        message: 'Missing required fields (email, password, name, shopName)'
      });
    }

    const emailLower = email.toLowerCase();

    // Check if USER exists
    const userExists = await supabase.from('users').select('id').eq('email', emailLower).maybeSingle();
    if (userExists.data) {
      return res.status(409).json({ success: false, message: 'User with this email already exists' });
    }

    // Hash Password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create User (is_verified = false)
    const userRes = await supabase.from('users').insert({
      first_name: firstName,
      last_name: lastName,
      email: emailLower,
      password: hashedPassword,
      phone: phone ? phone.substring(0, 20) : null,
      role: 'VENDOR',
      status: 'ACTIVE',
      email_verified: false,
      // No custom token needed, Supabase Auth handles this
      // email_verification_token: crypto.randomBytes(32).toString('hex'),
    }).select().single();

    if (userRes.error) throw userRes.error;
    const user = userRes.data;

    // Normalizing Coords
    const normalizedLatitude =
      typeof latitude === 'number'
        ? latitude
        : latitude
          ? parseFloat(latitude)
          : 0;
    const normalizedLongitude =
      typeof longitude === 'number'
        ? longitude
        : longitude
          ? parseFloat(longitude)
          : 0;

    const stringifyHours = (value: any) =>
      value ? JSON.stringify(value) : null;

    // Create vendor profile
    const vendorRes = await supabase
      .from('vendor')
      .insert({
        user_id: user.id,
        shopname: shopName,
        description: description || null,
        address: address || '',
        city: city || '',
        state: state || '',
        zip_code: zipCode || '',
        latitude: Number.isFinite(normalizedLatitude) ? normalizedLatitude : 0,
        longitude: Number.isFinite(normalizedLongitude) ? normalizedLongitude : 0,
        status: 'PENDING_APPROVAL',
        verification_token: null,
        verification_token_expires_at: null,
        rejection_reason: null,
        monday_hours: stringifyHours(operatingHours?.monday),
        tuesday_hours: stringifyHours(operatingHours?.tuesday),
        wednesday_hours: stringifyHours(operatingHours?.wednesday),
        thursday_hours: stringifyHours(operatingHours?.thursday),
        friday_hours: stringifyHours(operatingHours?.friday),
        saturday_hours: stringifyHours(operatingHours?.saturday),
        sunday_hours: stringifyHours(operatingHours?.sunday)
      })
      .select()
      .single();

    if (vendorRes.error) throw vendorRes.error;
    const vendor = vendorRes.data;

    // Create audit log (non-blocking)
    try {
      await supabase.from('audit_log').insert({
        user_id: user.id,
        action: 'VENDOR_REGISTRATION',
        resource: 'VENDOR',
        resource_id: vendor.id,
        new_data: JSON.stringify({ shopName: vendor.shopname, email: user.email })
      });
    } catch (err) { console.error('Audit log failed', err); }

    // NOTE: Notifications to managers are disabled as per strict requirement (no backend email sending)

    res.status(201).json({
      success: true,
      message: 'Registration successful. Please verify your email via the link sent by Supabase.',
      vendor: { id: vendor.id, status: vendor.status }
    });

  } catch (error: any) {
    console.error('❌ Error registering vendor:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error during vendor registration',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Vendor signup actually happens client-side via supabase.auth.signUp() (see
// SupabaseAuthContext.registerVendorAccount), not through /register-vendor
// above. The frontend calls this endpoint right after that succeeds, just to
// send the "application received" email — same mail system as customer emails.
router.post('/vendor-application-received', async (req, res) => {
  try {
    const { email, firstName, shopName } = req.body;

    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }

    await sendVendorApplicationReceivedEmail({
      to: email,
      firstName: firstName || 'there',
      shopName: shopName || 'your shop'
    });

    res.json({ success: true });
  } catch (error: any) {
    console.error('Failed to send vendor application received email:', error);
    // Non-critical — don't fail the signup flow over an email hiccup.
    res.json({ success: false });
  }
});

router.get('/vendor-status/:supabaseUserId', async (req, res) => {
  try {
    const { supabaseUserId } = req.params;

    if (!supabaseUserId) {
      return res.status(400).json({ success: false, message: 'Vendor id is required' });
    }

    // Join with users explicitly to get is_verified correct
    const vendorRes = await supabase
      .from('vendor')
      .select(`
        *,
        user:users!user_id ( email_verified )
      `)
      .eq('user_id', supabaseUserId)
      .single();

    if (vendorRes.error || !vendorRes.data) {
      return res.status(404).json({ success: false, message: 'Vendor not found' });
    }

    const vendor = vendorRes.data;

    res.json({
      success: true,
      status: vendor.status,
      rejectionReason: vendor.rejection_reason || vendor.rejectionReason,
      emailVerified: vendor.user?.email_verified ?? false,
      shopName: vendor.shopname || vendor.shopName
    });
  } catch (error) {
    console.error('Error fetching vendor status:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch vendor status' });
  }
});

// Pre-signup check: one email maps to exactly one account/role (public.users.email
// is UNIQUE and role is set once, never changed by the auth-sync trigger). Lets a
// signup form block early with a clear message instead of letting Supabase Auth's
// signUp silently no-op (confirmed email) or reuse the existing row (unconfirmed
// email) — either of which can leave a second app logging into the first one's
// account. Read-only, rate-limited since it is unauthenticated and email-enumerating.
router.get('/check-email', rateLimitMiddleware, async (req, res) => {
  try {
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ success: false, message: 'email is required' });
    }

    const { data: existing, error } = await supabase
      .from('users')
      .select('role')
      .eq('email', email)
      .maybeSingle();

    if (error) throw error;

    res.json({ success: true, data: { exists: !!existing, role: existing?.role ?? null } });
  } catch (error: any) {
    console.error('Error checking email:', error);
    res.status(500).json({ success: false, message: 'Failed to check email' });
  }
});

// Static admin login. Credential lives in ADMIN_EMAIL / ADMIN_PASSWORD_HASH
// (env vars, never in source) and is checked with bcrypt, not a plaintext
// equality check. MANAGER is handled separately via system_credentials table.
const STATIC_ADMIN = {
  id: 'admin-static-id',
  email: process.env.ADMIN_EMAIL || '',
  firstName: 'System',
  lastName: 'Admin',
  role: 'ADMIN',
  status: 'ACTIVE',
};

// Login endpoint with role-based authentication
router.post('/login', rateLimitMiddleware, async (req, res) => {
  try {
    const { email, password } = req.body;
    const { ip, userAgent } = getClientInfo(req);
    const rateLimitInfo = (req as any).rateLimitInfo;

    // Validate inputs
    if (!email || !password) {
      await logAccessAttempt(
        null,
        email || null,
        null,
        false,
        'email_password',
        ip,
        userAgent
      );
      return res.status(400).json({ message: 'Email and password are required' });
    }

    const emailLower = email.toLowerCase();

    // ---------------------------------------------------------
    // 1. CHECK SYSTEM CREDENTIALS (MANAGER)
    // ---------------------------------------------------------
    // Check if this is a Manager login via system_credentials table
    // This allows Manager to be a strictly system role without a 'users' table entry
    try {
      const { data: systemUser, error: sysError } = await supabase
        .from('system_credentials')
        .select('*')
        .eq('role', 'MANAGER')
        .eq('email', emailLower)
        .maybeSingle();

      if (systemUser) {
        if (!systemUser.is_active) {
          await logAccessAttempt(systemUser.id, emailLower, 'MANAGER', false, 'email_password', ip, userAgent);
          return res.status(403).json({ message: 'Manager account is inactive' });
        }

        const isMatch = await bcrypt.compare(password, systemUser.password_hash);
        if (isMatch) {
          // Success
          if (rateLimitInfo?.decrement) rateLimitInfo.decrement();

          const tokens = generateTokens({
            id: systemUser.id,
            email: systemUser.email,
            role: 'MANAGER'
          });

          await logAccessAttempt(systemUser.id, emailLower, 'MANAGER', true, 'email_password', ip, userAgent);

          return res.json({
            user: {
              id: systemUser.id,
              email: systemUser.email,
              role: 'MANAGER',
              firstName: 'System',
              lastName: 'Manager'
            },
            ...tokens,
            redirectPath: ('/manager')
          });
        } else {
          await logAccessAttempt(systemUser.id, emailLower, 'MANAGER', false, 'email_password', ip, userAgent);
          return res.status(401).json({ message: 'Invalid credentials' });
        }
      }
    } catch (err) {
      // Table might not exist or other error, proceed to normal flow but log warning
      // Console.warn('System credentials check failed, possibly table missing (expected during migration):', err);
    }

    // ---------------------------------------------------------
    // 2. CHECK STATIC ADMIN
    // ---------------------------------------------------------
    if (STATIC_ADMIN.email && emailLower === STATIC_ADMIN.email.toLowerCase()) {
      const adminHash = process.env.ADMIN_PASSWORD_HASH;
      const isMatch = !!adminHash && await bcrypt.compare(password, adminHash);

      if (isMatch) {
        if (rateLimitInfo?.decrement) {
          rateLimitInfo.decrement();
        }

        const tokens = generateTokens(STATIC_ADMIN);

        await logAccessAttempt(
          STATIC_ADMIN.id,
          emailLower,
          STATIC_ADMIN.role,
          true,
          'email_password',
          ip,
          userAgent
        );

        return res.json({
          user: STATIC_ADMIN,
          ...tokens,
          redirectPath: '/admin',
        });
      } else {
        await logAccessAttempt(
          STATIC_ADMIN.id,
          emailLower,
          STATIC_ADMIN.role,
          false,
          'email_password',
          ip,
          userAgent
        );
        return res.status(401).json({ message: 'Invalid credentials' });
      }
    }

    // If not a static user, check Supabase database
    const userRes = await supabase
      .from('users')
      .select('*')
      .eq('email', emailLower)
      .single();

    // Log attempt (before checking password to avoid timing attacks)
    if (userRes.error || !userRes.data) {
      await logAccessAttempt(
        null,
        emailLower,
        null,
        false,
        'email_password',
        ip,
        userAgent
      );
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const user = userRes.data;

    // Verify password via Supabase Auth (the users table has no password
    // column of its own — real credentials live in Supabase's auth.users).
    // This check was previously missing entirely for CUSTOMER/VENDOR logins,
    // which let anyone log in to any account knowing only the email.
    const { matches: passwordMatches, emailConfirmed } = await verifyPassword(emailLower, password);
    if (!passwordMatches) {
      await logAccessAttempt(
        user.id,
        emailLower,
        user.role,
        false,
        'email_password',
        ip,
        userAgent
      );
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    // Check if user is active
    if (user.status === 'PENDING_VERIFICATION') {
      await logAccessAttempt(
        user.id,
        emailLower,
        user.role,
        false,
        'email_password',
        ip,
        userAgent
      );
      return res.status(403).json({
        message: 'Please verify your email to continue.',
        code: 'EMAIL_NOT_VERIFIED'
      });
    }

    if (user.status !== 'ACTIVE') {
      await logAccessAttempt(
        user.id,
        emailLower,
        user.role,
        false,
        'email_password',
        ip,
        userAgent
      );
      return res.status(403).json({ message: 'Account is not active' });
    }

    // CHECK VERIFICATION — use Supabase Auth's real confirmation status, not
    // the `email_verified` column below: that column is only ever set at
    // signup time and nothing updates it when the user actually clicks the
    // confirmation link, since that happens inside Supabase Auth itself.
    if (!emailConfirmed) {
      await logAccessAttempt(
        user.id,
        emailLower,
        user.role,
        false,
        'email_password',
        ip,
        userAgent
      );
      return res.status(403).json({
        message: 'Please verify your email to continue',
        code: 'EMAIL_NOT_VERIFIED'
      });
    }

    // Self-heal the stale column now that we know the real status, so other
    // code paths reading `email_verified` directly (e.g. vendor profile) stay
    // in sync too.
    if (user.email_verified === false) {
      supabase.from('users').update({ email_verified: true }).eq('id', user.id)
        .then(() => {}, (err) => console.error('Failed to sync email_verified flag:', err));
    }

    // Success - decrement rate limit counter
    if (rateLimitInfo?.decrement) {
      rateLimitInfo.decrement();
    }

    const { password: _, ...userWithoutPassword } = user;

    if (user.role === 'VENDOR') {
      const vendorRes = await supabase
        .from('vendor')
        .select('*')
        .eq('user_id', user.id)
        .single();

      if (vendorRes.error || !vendorRes.data) {
        await logAccessAttempt(
          user.id,
          emailLower,
          user.role,
          false,
          'email_password',
          ip,
          userAgent
        );
        return res.status(404).json({ message: 'Vendor profile not found' });
      }

      const vendorProfile = vendorRes.data;

      const isVerified = user.email_verified;

      if (!isVerified) {
        return res.status(403).json({
          message: 'Please verify your email before signing in.',
          status: vendorProfile.status,
          emailVerified: false,
          code: 'EMAIL_NOT_VERIFIED',
        });
      }

      if (vendorProfile.status === 'REJECTED') {
        await logAccessAttempt(
          user.id,
          emailLower,
          user.role,
          false,
          'email_password',
          ip,
          userAgent
        );
        return res.status(403).json({
          message: 'Your vendor application has been rejected.',
          status: vendorProfile.status,
          reason: vendorProfile.rejection_reason || vendorProfile.rejectionReason || null,
          code: 'VENDOR_REJECTED',
        });
      }

      if (vendorProfile.status === 'PENDING') {
        await logAccessAttempt(
          user.id,
          emailLower,
          user.role,
          false,
          'email_password',
          ip,
          userAgent
        );
        return res.status(403).json({
          message: 'Your registration is still pending.',
          status: vendorProfile.status,
          emailVerified: isVerified,
          code: 'VENDOR_PENDING_EMAIL',
        });
      }

      const tokens = generateTokens(user);

      await logAccessAttempt(
        user.id,
        emailLower,
        user.role,
        true,
        'email_password',
        ip,
        userAgent
      );

      const pendingMessage = 'Account verified. Waiting for manager approval. You will be notified.';

      return res.json({
        user: userWithoutPassword,
        vendor: {
          id: vendorProfile.id,
          status: vendorProfile.status,
          emailVerified: isVerified,
          rejectionReason: vendorProfile.rejection_reason || vendorProfile.rejectionReason,
        },
        status: vendorProfile.status,
        accessRestricted: vendorProfile.status !== 'APPROVED',
        message: vendorProfile.status === 'PENDING_APPROVAL' ? pendingMessage : 'Login successful',
        ...tokens,
        redirectPath: '/vendor',
      });
    }

    // Generate tokens for admin/manager
    const tokens = generateTokens(user);

    await logAccessAttempt(
      user.id,
      emailLower,
      user.role,
      true,
      'email_password',
      ip,
      userAgent
    );

    const redirectPath = user.role === 'ADMIN' ? '/admin' : '/manager';

    res.json({
      user: userWithoutPassword,
      ...tokens,
      redirectPath,
    });
  } catch (error) {
    console.error('Login error:', error);
    const { ip, userAgent } = getClientInfo(req);
    await logAccessAttempt(
      null,
      req.body.email || null,
      null,
      false,
      'email_password',
      ip,
      userAgent
    );
    res.status(500).json({ message: 'Internal server error' });
  }
});

// Log Google OAuth login (called from frontend after successful OAuth)
router.post('/log-google-auth', async (req, res) => {
  try {
    const { userId, email, role, success, ipAddress, userAgent } = req.body;

    await logAccessAttempt(
      userId || null,
      email || null,
      role || null,
      success !== false, // Default to true if not specified
      'google',
      ipAddress || null,
      userAgent || null
    );

    res.json({ success: true });
  } catch (error) {
    console.error('Error logging Google auth:', error);
    // Don't fail the request if logging fails
    res.json({ success: true });
  }
});

// Register customer (Backend-controlled profile creation)
router.post('/register-customer', async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      email,
      password,
      phone
    } = req.body;

    // Check if user already exists
    const existingUserRes = await supabase
      .from('users')
      .select('*')
      .eq('email', email.toLowerCase())
      .maybeSingle();

    if (existingUserRes.data) {
      return res.status(400).json({ message: 'User with this email already exists' });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create user (is_verified = false)
    const userRes = await supabase
      .from('users')
      .insert({
        first_name: firstName,
        last_name: lastName,
        email: email.toLowerCase(),
        password: hashedPassword,
        phone: phone ? phone.substring(0, 20) : null,
        role: 'CUSTOMER',
        status: 'ACTIVE',
        email_verified: false,
        // No custom token needed, Supabase Auth handles this
        // email_verification_token: crypto.randomBytes(32).toString('hex'),
      })
      .select()
      .single();

    if (userRes.error) throw userRes.error;
    const user = userRes.data;

    res.status(201).json({
      message: 'Registration successful. Please verify your email via the link sent by Supabase.',
      user: {
        id: user.id,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        role: user.role
      }
    });

  } catch (error: any) {
    console.error('Error registering customer:', error);
    res.status(500).json({ message: 'Internal server error', error: process.env.NODE_ENV === 'development' ? error.message : undefined });
  }
});

export default router;
