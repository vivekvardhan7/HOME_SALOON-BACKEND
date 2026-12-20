import { Router } from 'express';
import { supabase } from '../lib/supabase';
import { authenticate } from '../middleware/auth';
import { authorizeAdmin } from '../middleware/authorizeAdmin';
import { sendPaymentCollectedThankYouEmail } from '../lib/customerEmails';

const router = Router();

router.get('/at-salon-services', authenticate, authorizeAdmin, async (req: any, res: any) => {
    try {
        console.log('📋 Fetching all at-salon services for admin (dedicated route)...');
        const { data, error } = await supabase
            .from('vendor_orders')
            .select(`
        id,
        vendor_id,
        vendor:vendor(shopname),
        customer_name,
        customer_email,
        services,
        total_amount,
        appointment_date,
        appointment_time,
        booking_status,
        payment_status,
        payment_method,
        created_at
      `)
            .order('created_at', { ascending: false });

        if (error) throw error;

        const formattedOrders = (data || []).map((order: any) => ({
            id: order.id,
            vendorName: order.vendor?.shopname || 'Unknown Salon',
            customerName: order.customer_name,
            customerEmail: order.customer_email,
            appointmentDate: order.appointment_date,
            appointmentTime: order.appointment_time,
            services: order.services || [],
            totalAmount: order.total_amount,
            paymentStatus: order.payment_status,
            paymentMethod: order.payment_method,
            bookingStatus: order.booking_status,
            createdAt: order.created_at
        }));

        res.json({
            success: true,
            orders: formattedOrders,
            count: formattedOrders.length
        });
    } catch (err: any) {
        console.error('Error in adminAtSalonServices:', err);
        res.status(500).json({
            success: false,
            message: err.message || 'Failed to fetch at-salon services',
            orders: [],
            count: 0
        });
    }
});

// PATCH /api/admin/at-salon-services/:id/mark-cod-collected
// Admin-only: confirms cash was actually received for a COD salon booking.
router.patch('/at-salon-services/:id/mark-cod-collected', authenticate, authorizeAdmin, async (req: any, res: any) => {
    try {
        const { id } = req.params;

        const { data: order, error: fetchError } = await supabase
            .from('vendor_orders')
            .select('id, payment_method, payment_status, customer_name, customer_email, total_amount')
            .eq('id', id)
            .single();

        if (fetchError || !order) {
            return res.status(404).json({ success: false, message: 'Booking not found' });
        }

        if (order.payment_method !== 'COD') {
            return res.status(400).json({ success: false, message: 'This booking is not a COD payment' });
        }

        const { data: updated, error } = await supabase
            .from('vendor_orders')
            .update({ payment_status: 'COD_COLLECTED' })
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        if (order.customer_email) {
            sendPaymentCollectedThankYouEmail({
                to: order.customer_email,
                customerName: order.customer_name || order.customer_email.split('@')[0],
                bookingId: id,
                totalAmount: Number(order.total_amount) || 0
            }).catch((err) => console.error('Failed to send thank-you email:', err));
        }

        res.json({ success: true, data: updated });
    } catch (error: any) {
        console.error('Error marking COD collected:', error);
        res.status(500).json({ success: false, message: 'Failed to update payment status', error: error.message });
    }
});

export default router;
