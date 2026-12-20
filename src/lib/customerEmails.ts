import { sendEmail } from './email';

// Home Bonzenga brand palette, matching the frontend's theme.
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

const detailRow = (label: string, value: string, emphasize = false) => `
  <tr>
    <td style="padding: 8px 0; color: ${COLORS.brandLight}; font-size: 14px;">${label}</td>
    <td style="padding: 8px 0; text-align: right; font-size: ${emphasize ? '16px' : '14px'}; font-weight: ${emphasize ? 'bold' : 'normal'}; color: ${emphasize ? COLORS.accent : COLORS.brandDark};">${value}</td>
  </tr>
`;

export const sendBookingConfirmationEmail = async (params: {
  to: string;
  customerName: string;
  bookingId: string;
  totalAmount: number;
}) => {
  const { to, customerName, bookingId, totalAmount } = params;
  const html = wrapper(
    'Your booking is confirmed!',
    `
      <p>Hi ${customerName},</p>
      <p>Thanks for booking with Home Bonzenga. Here are your details:</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        ${detailRow('Booking Reference', bookingId)}
        ${detailRow('Payment Method', 'Cash on Delivery')}
        ${detailRow('Total Amount', `$${totalAmount.toFixed(2)}`, true)}
      </table>
      <p>Pay in cash when your service is completed. We'll keep you updated on your booking's progress.</p>
    `
  );

  return sendEmail(to, 'Your Home Bonzenga booking is confirmed', html);
};

export const sendPaymentCollectedThankYouEmail = async (params: {
  to: string;
  customerName: string;
  bookingId: string;
  totalAmount: number;
}) => {
  const { to, customerName, bookingId, totalAmount } = params;
  const html = wrapper(
    'Thank you for choosing Home Bonzenga!',
    `
      <p>Hi ${customerName},</p>
      <p>We've confirmed receipt of your cash payment. Here's a summary:</p>
      <table style="width: 100%; border-collapse: collapse; margin: 16px 0;">
        ${detailRow('Booking Reference', bookingId)}
        ${detailRow('Amount Paid', `$${totalAmount.toFixed(2)}`, true)}
      </table>
      <p>We hope you enjoyed your service — we'd love to see you again soon!</p>
    `
  );

  return sendEmail(to, 'Thank you for booking with Home Bonzenga', html);
};
