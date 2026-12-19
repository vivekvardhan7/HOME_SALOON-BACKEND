import { Router } from 'express';
import { supabase } from '../lib/supabase';

const router = Router();

// POST /api/contact - public contact form submission
router.post('/contact', async (req, res) => {
  try {
    const { name, email, message } = req.body;

    if (!name || !email || !message) {
      return res.status(400).json({ success: false, message: 'Name, email and message are required' });
    }

    const { data, error } = await supabase
      .from('contact_messages')
      .insert({ name, email, message })
      .select('id')
      .single();

    if (error) {
      console.error('Contact message insert error:', error);
      return res.status(500).json({ success: false, message: 'Failed to submit message' });
    }

    return res.status(200).json({ success: true, id: data.id });
  } catch (err: any) {
    console.error('Contact submission error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

// POST /api/newsletter/subscribe - public newsletter signup
router.post('/newsletter/subscribe', async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required' });
    }

    const { error } = await supabase
      .from('newsletter_subscribers')
      .upsert({ email, is_active: true }, { onConflict: 'email' });

    if (error) {
      console.error('Newsletter subscribe error:', error);
      return res.status(500).json({ success: false, message: 'Failed to subscribe' });
    }

    return res.status(200).json({ success: true });
  } catch (err: any) {
    console.error('Newsletter subscribe error:', err);
    return res.status(500).json({ success: false, message: 'Server error' });
  }
});

export default router;
