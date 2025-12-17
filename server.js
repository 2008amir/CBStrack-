const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const { Pool } = require('pg');

const app = express();
const PORT = 3001;

// ==========================================
// 🔴 SUPABASE POSTGRES CONNECTION
// ==========================================
const pool = new Pool({
  user: 'postgres',
  host: 'db.rjmhsstwxzkxycenbumv.supabase.co',
  database: 'postgres',
  password: '#Amir#2008@091',
  port: 5432,
  ssl: {
    rejectUnauthorized: false // Required for Supabase connections
  }
});

// Test Connection and Init Tables
pool.connect()
  .then(async client => {
    console.log("✅ Connected to Supabase (PostgreSQL)");
    
    try {
        // Initialize Users Table
        await client.query(`
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password TEXT,
                is_verified BOOLEAN DEFAULT FALSE,
                verification_code TEXT,
                reset_code TEXT,
                is_google BOOLEAN DEFAULT FALSE,
                created_at BIGINT
            );
        `);

        // Initialize Sessions Table
        await client.query(`
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                title TEXT,
                messages JSONB,
                updated_at BIGINT
            );
        `);
        console.log("✅ Database Tables Initialized");
    } catch (err) {
        console.error("❌ Table Initialization Error:", err);
    } finally {
        client.release();
    }
  })
  .catch(err => console.error("❌ Database Connection Error:", err));


// Middleware
app.use(cors());
// Increase payload limit to handle base64 images/audio
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));


// --- AUTH ENDPOINTS ---

// 1. Register
app.post('/api/register', async (req, res) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

        // Check if user exists
        const check = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        if (check.rows.length > 0) return res.status(400).json({ error: 'User already exists' });

        const verificationCode = Math.floor(100000 + Math.random() * 900000).toString();
        const id = `user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const createdAt = Date.now();

        await pool.query(
            'INSERT INTO users (id, email, password, verification_code, created_at) VALUES ($1, $2, $3, $4, $5)',
            [id, email, password, verificationCode, createdAt]
        );
        
        console.log(`[EMAIL SIMULATION] To: ${email} | Code: ${verificationCode}`);
        res.json({ message: 'Registration successful. Please verify your email.' });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Server error' });
    }
});

// 2. Verify Email
app.post('/api/verify-email', async (req, res) => {
    try {
        const { email, code } = req.body;
        const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        const user = result.rows[0];

        if (!user) return res.status(404).json({ error: 'User not found' });
        
        if (user.is_verified) {
            return res.json({ 
                message: 'Already verified',
                user: { id: user.id, email: user.email },
                token: `jwt-token-${user.id}`
            });
        }

        if (user.verification_code === code) {
            await pool.query('UPDATE users SET is_verified = TRUE, verification_code = NULL WHERE id = $1', [user.id]);
            
            return res.json({ 
                message: 'Email verified successfully',
                user: { id: user.id, email: user.email },
                token: `jwt-token-${user.id}`
            });
        } else {
            return res.status(400).json({ error: 'Invalid verification code' });
        }
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Server error' });
    }
});

// 3. Login
app.post('/api/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        const user = result.rows[0];

        if (!user || user.password !== password) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }

        if (!user.is_verified && !user.is_google) {
            return res.status(403).json({ error: 'Email not verified', needsVerification: true });
        }

        res.json({
            user: { id: user.id, email: user.email },
            token: `jwt-token-${user.id}`
        });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Server error' });
    }
});

// 4. Forgot Password Request
app.post('/api/forgot-password', async (req, res) => {
    try {
        const { email } = req.body;
        const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        const user = result.rows[0];

        if (user) {
            const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
            await pool.query('UPDATE users SET reset_code = $1 WHERE id = $2', [resetCode, user.id]);
            console.log(`[EMAIL SIMULATION] Reset Password for ${email} | Code: ${resetCode}`);
        }
        res.json({ message: 'If this email exists, a reset code has been sent.' });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Server error' });
    }
});

// 5. Reset Password
app.post('/api/reset-password', async (req, res) => {
    try {
        const { email, code, newPassword } = req.body;
        const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        const user = result.rows[0];

        if (!user || user.reset_code !== code) {
            return res.status(400).json({ error: 'Invalid code or email.' });
        }

        await pool.query(
            'UPDATE users SET password = $1, reset_code = NULL, is_verified = TRUE WHERE id = $2',
            [newPassword, user.id]
        );

        res.json({ message: 'Password reset successfully. You can now login.' });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Server error' });
    }
});

// 6. Google Login (Mock/Store)
app.post('/api/google-login', async (req, res) => {
    try {
        const { email } = req.body;
        let result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
        let user = result.rows[0];

        if (!user) {
            const id = `user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            await pool.query(
                'INSERT INTO users (id, email, is_google, is_verified, created_at) VALUES ($1, $2, TRUE, TRUE, $3)',
                [id, email, Date.now()]
            );
            user = { id, email, is_google: true };
        }

        res.json({
            user: { id: user.id, email: user.email, isGoogle: true },
            token: `jwt-token-${user.id}`
        });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Server error' });
    }
});

// --- DATA SYNC ENDPOINTS ---

// Sync: Client sends its local sessions, server merges with database
app.post('/api/sync', async (req, res) => {
    const { userId, sessions } = req.body;
    if (!userId) return res.status(400).json({ error: 'UserId required' });

    try {
        // 1. Fetch all existing sessions for this user from DB
        const serverResult = await pool.query('SELECT * FROM sessions WHERE user_id = $1', [userId]);
        const serverSessions = serverResult.rows.map(row => ({
            id: row.id,
            userId: row.user_id,
            title: row.title,
            messages: row.messages,
            updatedAt: parseInt(row.updated_at)
        }));

        const mergedMap = new Map();
        
        // 2. Add Server Sessions to Map
        serverSessions.forEach(s => mergedMap.set(s.id, s));

        // 3. Process Client Sessions (Merge logic)
        if (Array.isArray(sessions)) {
            for (const clientSession of sessions) {
                if (mergedMap.has(clientSession.id)) {
                    const serverSession = mergedMap.get(clientSession.id);
                    // If client version is newer, use client version
                    if (clientSession.updatedAt > serverSession.updatedAt) {
                        mergedMap.set(clientSession.id, { ...clientSession, userId });
                    }
                } else {
                    // New session from client
                    mergedMap.set(clientSession.id, { ...clientSession, userId });
                }
            }
        }

        const mergedArray = Array.from(mergedMap.values());
        mergedArray.sort((a, b) => b.updatedAt - a.updatedAt);

        // 4. Save merged state back to Postgres (Upsert logic)
        for (const session of mergedArray) {
            await pool.query(
                `INSERT INTO sessions (id, user_id, title, messages, updated_at)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (id) DO UPDATE 
                 SET title = EXCLUDED.title, 
                     messages = EXCLUDED.messages, 
                     updated_at = EXCLUDED.updated_at`,
                [session.id, userId, session.title, JSON.stringify(session.messages), session.updatedAt]
            );
        }

        // 5. Return updated list to client
        res.json({ sessions: mergedArray });
    } catch (e) {
        console.error("Sync Error:", e);
        res.status(500).json({ error: 'Sync failed' });
    }
});

// Save Single Session
app.post('/api/sessions', async (req, res) => {
    const { userId, session } = req.body;
    if (!userId || !session) return res.status(400).json({ error: 'Invalid data' });

    try {
        await pool.query(
            `INSERT INTO sessions (id, user_id, title, messages, updated_at)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (id) DO UPDATE 
             SET title = EXCLUDED.title, 
                 messages = EXCLUDED.messages, 
                 updated_at = EXCLUDED.updated_at`,
            [session.id, userId, session.title, JSON.stringify(session.messages), session.updatedAt]
        );
        res.json({ success: true });
    } catch (e) {
        console.error("Save Session Error:", e);
        res.status(500).json({ error: 'Save failed' });
    }
});

app.listen(PORT, () => {
    console.log(`Backend Server running on http://localhost:${PORT}`);
});