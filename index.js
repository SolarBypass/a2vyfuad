require('dotenv').config();
const express = require('express');
const session = require('express-session');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const moment = require('moment-timezone');
const { loadData, saveData } = require('./utils/dbManager');
const { logEvent, logSecurityEvent } = require('./utils/logger');
const { getDaysRemaining, calculateExpirationDate } = require('./utils/timeUtils');

// --- Configuration ---
const PORT = process.env.API_PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'anjimeinetiz123';
const SESSION_SECRET = process.env.SESSION_SECRET || 'secret_key_change_me';

// --- Data Container ---
const data = {
    users: [],
    keys: [],
    bannedHwids: []
};

// --- Express App Setup ---
const app = express();

app.set('view engine', 'ejs');
app.use(cors());
app.use(express.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: true
}));

// --- Data Management ---
async function initializeData() {
    try {
        data.users = await loadData('users');
        data.bannedHwids = await loadData('bannedHwids');
        console.log('Dados JSON carregados com sucesso!');
    } catch (error) {
        console.error('Erro ao carregar dados iniciais:', error.message);
    }
}

// --- Middleware for Dashboard Auth ---
function requireAuth(req, res, next) {
    if (req.session.isAuthenticated) {
        next();
    } else {
        res.redirect('/dashboard/login');
    }
}

// --- API Routes (For C++ Client) ---
app.post('/auth/login', async (req, res) => {
    const { username, password, hwid, ipAddress } = req.body;

    if (!username || !password || !hwid) {
        return res.status(400).json({ message: 'Usuário, senha e HWID são obrigatórios.' });
    }

    try {
        // Check HWID Blacklist first
        if (data.bannedHwids.includes(hwid)) {
            console.log(`[API] Login bloqueado: HWID banido (${hwid})`);
            return res.status(403).json({ message: 'HWID banido. Acesso negado permanentemente.' });
        }

        const userIndex = data.users.findIndex(u => u.username === username);
        if (userIndex === -1) {
            return res.status(401).json({ message: 'Credenciais inválidas.' });
        }

        let user = data.users[userIndex];

        if (user.password !== password) {
            return res.status(401).json({ message: 'Credenciais inválidas.' });
        }

        if (user.isBanned) {
            return res.status(403).json({ message: 'Sua conta está banida.' });
        }

        const daysRemaining = getDaysRemaining(user.expirationDate);
        if (daysRemaining <= 0) {
            return res.status(403).json({ message: 'Sua conta está expirada.' });
        }

        if (user.maxUsers === 1) {
            if (!user.hwid) {
                user.hwid = hwid;
                user.lastLoginIp = ipAddress || req.ip;
                user.lastLoginTime = new Date().toISOString();
                user.timesUsed = 1;
                console.log(`[API] HWID registrado para ${user.username}: ${hwid}`);
                logSecurityEvent('API', 'HWID Registrado', `HWID ${hwid} registrado para o usuário '${user.username}'.`);
            } else if (user.hwid !== hwid) {
                console.log(`[API] Login bloqueado para ${user.username}: HWID diferente (${hwid} vs ${user.hwid})`);
                logSecurityEvent('API', 'Tentativa de HWID Inválido', `Login bloqueado para '${user.username}' com HWID diferente: ${hwid}. HWID registrado: ${user.hwid}.`);
                return res.status(403).json({ message: 'HWID inválido. Esta conta está vinculada a outro computador.' });
            } else {
                 user.lastLoginTime = new Date().toISOString();
            }
        } else {
            if (user.timesUsed >= user.maxUsers) {
                console.log(`[API] Login bloqueado para ${user.username}: limite de uso atingido (${user.timesUsed}/${user.maxUsers})`);
                return res.status(403).json({ message: 'Limite máximo de usuários para esta conta atingido.' });
            }
            if (!user.lastLoginIp || user.lastLoginIp !== (ipAddress || req.ip)) {
                user.lastLoginIp = ipAddress || req.ip;
            }
            user.timesUsed++;
            console.log(`[API] Usuário multi-uso ${user.username} logado. Usos: ${user.timesUsed}/${user.maxUsers}`);
        }

        // Update data
        data.users[userIndex] = user;
        await saveData('users', data.users);

        res.status(200).json({
            message: 'Autenticação bem-sucedida!',
            user: {
                username: user.username,
                daysRemaining: daysRemaining,
                isBanned: user.isBanned,
                expirationDate: user.expirationDate,
                timesUsed: user.timesUsed
            }
        });

    } catch (error) {
        console.error('Erro no login:', error);
        res.status(500).json({ message: 'Erro interno no servidor.' });
    }
});

// --- Dashboard Routes ---
app.get('/dashboard/login', (req, res) => {
    res.render('login', { error: null });
});

app.post('/dashboard/login', (req, res) => {
    const { password } = req.body;
    if (password === ADMIN_PASSWORD) {
        req.session.isAuthenticated = true;
        res.redirect('/dashboard');
    } else {
        res.render('login', { error: 'Senha incorreta' });
    }
});

app.get('/dashboard/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/dashboard/login');
});

app.get('/dashboard', requireAuth, (req, res) => {
    // Prepare users data for display
    const usersFormatted = data.users.map(u => ({
        ...u,
        formattedExpiration: u.expirationDate ? moment(u.expirationDate).format('DD/MM/YYYY HH:mm') : 'N/A',
        formattedLastLogin: u.lastLoginTime ? moment(u.lastLoginTime).format('DD/MM/YYYY HH:mm') : 'Nunca',
        isHwidBanned: u.hwid ? data.bannedHwids.includes(u.hwid) : false
    }));
    res.render('dashboard', { users: usersFormatted });
});

app.post('/dashboard/hwid/ban', requireAuth, async (req, res) => {
    const { hwid } = req.body;
    if (hwid && !data.bannedHwids.includes(hwid)) {
        data.bannedHwids.push(hwid);
        await saveData('bannedHwids', data.bannedHwids);
    }
    res.redirect('/dashboard');
});

app.post('/dashboard/hwid/unban', requireAuth, async (req, res) => {
    const { hwid } = req.body;
    if (hwid) {
        data.bannedHwids = data.bannedHwids.filter(h => h !== hwid);
        await saveData('bannedHwids', data.bannedHwids);
    }
    res.redirect('/dashboard');
});

app.post('/dashboard/users/create', requireAuth, async (req, res) => {
    const { username, password, days, maxUsers } = req.body;
    
    if (data.users.find(u => u.username === username)) {
        // Handle error (todo: show error in dashboard)
        return res.redirect('/dashboard');
    }

    const newUser = {
        username,
        password,
        expirationDate: calculateExpirationDate(parseInt(days)),
        maxUsers: parseInt(maxUsers),
        isBanned: false,
        hwid: null,
        timesUsed: 0,
        createdAt: new Date().toISOString(),
        lastLoginTime: null,
        lastLoginIp: null
    };

    data.users.push(newUser);
    await saveData('users', data.users);
    res.redirect('/dashboard');
});

app.post('/dashboard/users/delete', requireAuth, async (req, res) => {
    const { username } = req.body;
    data.users = data.users.filter(u => u.username !== username);
    await saveData('users', data.users);
    res.redirect('/dashboard');
});

app.post('/dashboard/users/reset-hwid', requireAuth, async (req, res) => {
    const { username } = req.body;
    const user = data.users.find(u => u.username === username);
    if (user) {
        user.hwid = null;
        await saveData('users', data.users);
    }
    res.redirect('/dashboard');
});

app.post('/dashboard/users/update-expiration', requireAuth, async (req, res) => {
    const { username, newExpirationDate } = req.body;
    const user = data.users.find(u => u.username === username);
    if (user) {
        // newExpirationDate comes from datetime-local input (YYYY-MM-DDTHH:mm)
        user.expirationDate = moment(newExpirationDate).toISOString();
        await saveData('users', data.users);
    }
    res.redirect('/dashboard');
});

app.get('/', (req, res) => {
    res.redirect('/dashboard');
});

// --- Initialization ---
(async () => {
    await initializeData();
    
    app.listen(PORT, () => {
        console.log(`Servidor Web/API rodando na porta ${PORT}`);
    });
})();
