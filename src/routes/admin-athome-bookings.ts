import { Router } from 'express';
import { supabase } from '../lib/supabase';
import { requireAuth, requireRole, AuthenticatedRequest } from '../middleware/auth';
import { sendPaymentCollectedThankYouEmail } from '../lib/customerEmails';

const router = Router();

// GET /api/admin/athome-bookings
// Fetch all at-home bookings with full details (read-only)
router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
    // Admin check - either strictly 'admin' role or relying on requireRole middleware if configured
    // For now, we'll check role manually to be safe or assume requireAuth adds user.
    // Admin check - either strictly 'admin' role or relying on requireRole middleware if configured
    // For now, allow admin AND manager just in case, but primary is admin.
    const userRole = req.user?.role?.toUpperCase();
    if (userRole !== 'ADMIN' && userRole !== 'MANAGER') {
        return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    try {
        console.log('[Admin] Fetching all At-Home Bookings');

        const { data: bookings, error } = await supabase
            .from('athome_bookings')
            .select(`
                *,
                customer:users!athome_bookings_customer_id_fkey(first_name, last_name, email, phone),
                beautician:beauticians!athome_bookings_assigned_beautician_id_fkey(*),
                services:athome_booking_services!fk_abs_booking(
                    *,
                    master:admin_services!fk_abs_service(name, duration_minutes, price)
                ),
                products:athome_booking_products!fk_abp_booking(
                    *,
                    master:admin_products!fk_abp_product(name, price, image_url)
                )
            `)
            .order('created_at', { ascending: false });

        if (error) throw error;

        // Fetch Live Updates manually (Missing FK workaround)
        const bookingIds = bookings.map((b: any) => b.id);
        let updatesMap: Record<string, any[]> = {};

        if (bookingIds.length > 0) {
            const { data: updates } = await supabase
                .from('booking_live_updates')
                .select('id, status, message, created_at, updated_by, booking_id')
                .in('booking_id', bookingIds)
                .order('created_at', { ascending: false });

            (updates || []).forEach((u: any) => {
                if (!updatesMap[u.booking_id]) updatesMap[u.booking_id] = [];
                updatesMap[u.booking_id].push(u);
            });
        }

        const enrichedBookings = bookings.map((b: any) => ({
            ...b,
            live_updates: updatesMap[b.id] || []
        }));

        res.json({
            success: true,
            data: enrichedBookings
        });

    } catch (error: any) {
        console.error('Error fetching admin at-home bookings:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch bookings', error: error.message });
    }
});

// PATCH /api/admin/athome-bookings/:id/mark-cod-collected
// Admin-only: confirms cash was actually received for a COD booking.
// Sets payment_status to SUCCESS so it also flows into the existing
// finance/commission calculations, which already filter on SUCCESS.
router.patch('/:id/mark-cod-collected', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userRole = req.user?.role?.toUpperCase();
    if (userRole !== 'ADMIN') {
        return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    try {
        const { id } = req.params;

        const { data: booking, error: fetchError } = await supabase
            .from('athome_bookings')
            .select('id, payment_status, customer_id, total_amount')
            .eq('id', id)
            .single();

        if (fetchError || !booking) {
            return res.status(404).json({ success: false, message: 'Booking not found' });
        }

        if (booking.payment_status === 'SUCCESS') {
            return res.status(400).json({ success: false, message: 'This booking is already marked as collected' });
        }

        const { data: updated, error } = await supabase
            .from('athome_bookings')
            .update({ payment_status: 'SUCCESS' })
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;

        await supabase.from('booking_live_updates').insert({
            booking_id: id,
            status: 'COD_COLLECTED',
            message: 'Cash payment confirmed received by admin.',
            updated_by: req.user?.id,
            customer_visible: false
        });

        const { data: customer } = await supabase
            .from('users')
            .select('email, first_name')
            .eq('id', booking.customer_id)
            .single();

        if (customer?.email) {
            sendPaymentCollectedThankYouEmail({
                to: customer.email,
                customerName: customer.first_name || customer.email.split('@')[0],
                bookingId: id,
                totalAmount: Number(booking.total_amount) || 0
            }).catch((err) => console.error('Failed to send thank-you email:', err));
        }

        res.json({ success: true, data: updated });
    } catch (error: any) {
        console.error('Error marking COD collected:', error);
        res.status(500).json({ success: false, message: 'Failed to update payment status', error: error.message });
    }
});

export default router;
