import { Router } from 'express';
import { supabase } from '../lib/supabase';
import { requireAuth, AuthenticatedRequest } from '../middleware/auth';

const router = Router();

// GET /api/admin/salon-bookings
// Fetch all at-salon bookings (vendor_orders) with full details (read-only)
router.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userRole = req.user?.role?.toUpperCase();
    if (userRole !== 'ADMIN' && userRole !== 'MANAGER') {
        return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    try {
        const { data: orders, error } = await supabase
            .from('vendor_orders')
            .select(`
                *,
                vendor:vendor!vendor_id (id, shopname)
            `)
            .order('created_at', { ascending: false });

        if (error) throw error;

        res.json({ success: true, data: orders });
    } catch (error: any) {
        console.error('Error fetching admin salon bookings:', error);
        res.status(500).json({ success: false, message: 'Failed to fetch bookings', error: error.message });
    }
});

// PATCH /api/admin/salon-bookings/:id/mark-cod-collected
// Admin-only: confirms cash was actually received for a COD salon booking.
router.patch('/:id/mark-cod-collected', requireAuth, async (req: AuthenticatedRequest, res) => {
    const userRole = req.user?.role?.toUpperCase();
    if (userRole !== 'ADMIN') {
        return res.status(403).json({ success: false, message: 'Unauthorized' });
    }

    try {
        const { id } = req.params;

        const { data: order, error: fetchError } = await supabase
            .from('vendor_orders')
            .select('id, payment_method, payment_status')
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

        res.json({ success: true, data: updated });
    } catch (error: any) {
        console.error('Error marking COD collected:', error);
        res.status(500).json({ success: false, message: 'Failed to update payment status', error: error.message });
    }
});

export default router;
