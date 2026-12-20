import { sendEmail } from './email';

const wrapper = (bodyHtml: string) => `
  <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #4e342e;">
    <h2 style="color: #4e342e;">Home Bonzenga</h2>
    ${bodyHtml}
    <p style="margin-top: 32px; font-size: 13px; color: #6d4c41;">
      This is an automated message, please do not reply directly to this email.
    </p>
  </div>
`;

export const sendBookingConfirmationEmail = async (params: {
  to: string;
  customerName: string;
  bookingId: string;
  totalAmount: number;
}) => {
  const { to, customerName, bookingId, totalAmount } = params;
  const html = wrapper(`
    <p>Hi ${customerName},</p>
    <p>Your booking has been confirmed! Here are the details:</p>
    <ul>
      <li><strong>Booking Reference:</strong> ${bookingId}</li>
      <li><strong>Total Amount:</strong> $${totalAmount.toFixed(2)}</li>
      <li><strong>Payment Method:</strong> Cash on Delivery (pay when your service is completed)</li>
    </ul>
    <p>We'll keep you updated on your booking's progress. Thank you for choosing Home Bonzenga!</p>
  `);

  return sendEmail(to, 'Your Home Bonzenga booking is confirmed', html);
};

export const sendPaymentCollectedThankYouEmail = async (params: {
  to: string;
  customerName: string;
  bookingId: string;
  totalAmount: number;
}) => {
  const { to, customerName, bookingId, totalAmount } = params;
  const html = wrapper(`
    <p>Hi ${customerName},</p>
    <p>Thank you! We've confirmed receipt of your cash payment of <strong>$${totalAmount.toFixed(2)}</strong> for booking <strong>${bookingId}</strong>.</p>
    <p>We hope you enjoyed your service. Thank you for choosing Home Bonzenga — we'd love to see you again!</p>
  `);

  return sendEmail(to, 'Thank you for booking with Home Bonzenga', html);
};
