import { sendEmail } from './email';

// Home Bonzenga brand palette, matching the frontend's theme (same as customerEmails.ts).
const COLORS = {
  background: '#fdf6f0',
  cardBackground: '#ffffff',
  brandDark: '#4e342e',
  brandLight: '#6d4c41',
  accent: '#d84315',
  border: '#f8d7da'
};

const wrapper = (headline: string, bodyHtml: string) => `
  <div style="background-color: ${COLORS.background}; padding: 32px 16px; font-family: Arial, Helvetica, sans-serif;">
    <div style="max-width: 560px; margin: 0 auto; background-color: ${COLORS.cardBackground}; border-radius: 16px; overflow: hidden; box-shadow: 0 2px 8px rgba(78, 52, 46, 0.08);">
      <div style="background-color: ${COLORS.brandDark}; padding: 28px 32px;">
        <h1 style="margin: 0; color: #ffffff; font-size: 22px; font-family: Georgia, 'Times New Roman', serif;">Home Bonzenga</h1>
      </div>
      <div style="padding: 32px;">
        <h2 style="margin: 0 0 16px; color: ${COLORS.brandDark}; font-size: 18px; font-family: Georgia, 'Times New Roman', serif;">${headline}</h2>
        <div style="color: ${COLORS.brandLight}; font-size: 15px; line-height: 1.6;">
          ${bodyHtml}
        </div>
      </div>
      <div style="padding: 16px 32px; background-color: ${COLORS.background}; border-top: 1px solid ${COLORS.border};">
        <p style="margin: 0; font-size: 12px; color: ${COLORS.brandLight};">
          This is an automated message — please do not reply directly to this email.
        </p>
      </div>
    </div>
  </div>
`;

export const sendVendorApplicationReceivedEmail = async (params: {
  to: string;
  firstName: string;
  shopName: string;
}) => {
  const { to, firstName, shopName } = params;
  const html = wrapper(
    'Application received!',
    `
      <p>Hi ${firstName},</p>
      <p>Thanks for applying to list <strong>${shopName}</strong> on Home Bonzenga.</p>
      <p>Once you've verified your email, our administration team will review your vendor profile. We'll email you again as soon as a decision is made — no action needed from you in the meantime.</p>
    `
  );

  return sendEmail(to, 'Your Home Bonzenga vendor application has been received', html);
};

export const sendVendorApprovedEmail = async (params: {
  to: string;
  firstName: string;
  shopName: string;
}) => {
  const { to, firstName, shopName } = params;
  const html = wrapper(
    "You're approved!",
    `
      <p>Hi ${firstName},</p>
      <p>Great news — your vendor profile for <strong>${shopName}</strong> has been approved.</p>
      <p>You can now sign in and start setting up your services, so customers can begin booking with you on Home Bonzenga.</p>
    `
  );

  return sendEmail(to, 'Your Home Bonzenga vendor application has been approved', html);
};
