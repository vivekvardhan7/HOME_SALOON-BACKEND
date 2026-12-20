/**
 * EMAIL SENDING DISABLED (pending client confirmation)
 *
 * Note: Supabase Auth's own email only covers customers who sign up through
 * supabase.auth.signUp() on the frontend. Vendor signup (register-vendor in
 * auth.ts) never touches Supabase Auth, so this does NOT mean vendors get
 * a verification email from anywhere today — they get none.
 *
 * When email sending is approved, wire these up to sendEmail() in
 * ../lib/email.ts (SMTP sender, already implemented, just unused).
 */
export const sendVendorSignupNotificationToManagers = async () => {
  console.warn('Email service is disabled. No notification sent.');
  return true;
};

export const sendVerificationEmail = async () => {
  console.warn('Email service is disabled. No verification email sent.');
  return true;
};
