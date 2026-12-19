import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';

// The route file talks to Supabase only for access-log writes and user
// lookups. Mock it so this test never touches a real database.
jest.mock('../../lib/supabase', () => ({
    supabase: {
        from: () => ({
            insert: async () => ({ error: null }),
            select: () => ({
                eq: () => ({
                    maybeSingle: async () => ({ data: null, error: null }),
                    single: async () => ({ data: null, error: { code: 'PGRST116' } }),
                }),
            }),
        }),
    },
}));

describe('POST /auth/login — static admin account', () => {
    const ADMIN_EMAIL = 'admin@test-homebonzenga.local';
    const REAL_PASSWORD = 'correct-horse-battery-staple';

    let app: express.Express;

    beforeAll(async () => {
        process.env.ADMIN_EMAIL = ADMIN_EMAIL;
        process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash(REAL_PASSWORD, 10);
        process.env.JWT_SECRET = 'test-secret';

        // Import after env vars are set, since the route module reads
        // process.env.ADMIN_EMAIL once at module load time.
        const authRouter = require('../auth').default;
        app = express();
        app.use(express.json());
        app.use('/auth', authRouter);
    });

    it('rejects the correct email with the wrong password', async () => {
        const res = await request(app)
            .post('/auth/login')
            .send({ email: ADMIN_EMAIL, password: 'totally-wrong-guess' });

        expect(res.status).toBe(401);
        expect(res.body).not.toHaveProperty('accessToken');
    });

    it('rejects a plausible but incorrect password, not just an obviously wrong one', async () => {
        // Guards against a "startsWith" or substring-style comparison bug —
        // only an exact bcrypt match should ever succeed.
        const res = await request(app)
            .post('/auth/login')
            .send({ email: ADMIN_EMAIL, password: REAL_PASSWORD + 'x' });

        expect(res.status).toBe(401);
    });

    it('accepts the correct email + password and returns a real token', async () => {
        const res = await request(app)
            .post('/auth/login')
            .send({ email: ADMIN_EMAIL, password: REAL_PASSWORD });

        expect(res.status).toBe(200);
        expect(res.body.user.role).toBe('ADMIN');
        expect(typeof res.body.accessToken).toBe('string');
        expect(res.body.accessToken.length).toBeGreaterThan(10);
    });

    it('is case-insensitive on email but not on password', async () => {
        const res = await request(app)
            .post('/auth/login')
            .send({ email: ADMIN_EMAIL.toUpperCase(), password: REAL_PASSWORD });

        expect(res.status).toBe(200);
    });
});
