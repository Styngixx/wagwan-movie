require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createClient } = require('@supabase/supabase-js');

const movieRoutes = require('./src/routes/movie.routes');

const app = express();
const PORT = process.env.PORT || 3600;

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);
const JWT_SECRET = process.env.JWT_SECRET || 'wawamovie_jwt_secret_2026_prod';

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// === REGISTRO EN SUPABASE (POST /api/auth/register) ===
app.post('/api/auth/register', async (req, res) => {
    try {
        const { nombre_usr, username, nombre, email, password } = req.body;
        const userFinal = String(nombre_usr || username || nombre || '').trim();
        const emailFinal = String(email || '').trim().toLowerCase();
        const passFinal = String(password || '').trim();

        if (!userFinal || !emailFinal || !passFinal) {
            return res.status(400).json({
                success: false,
                error: 'Completa usuario, correo y contraseña.'
            });
        }

        if (passFinal.length < 4) {
            return res.status(400).json({
                success: false,
                error: 'La contraseña debe tener al menos 4 caracteres.'
            });
        }

        const { data: emailExiste, error: errEmail } = await supabase
            .from('usuarios')
            .select('id')
            .eq('email', emailFinal)
            .maybeSingle();

        if (errEmail) throw errEmail;
        if (emailExiste) {
            return res.status(409).json({ success: false, error: 'Ese correo ya está registrado.' });
        }

        const { data: userExiste, error: errUser } = await supabase
            .from('usuarios')
            .select('id')
            .eq('nombre_usr', userFinal)
            .maybeSingle();

        if (errUser) throw errUser;
        if (userExiste) {
            return res.status(409).json({ success: false, error: 'Ese nombre de usuario ya existe.' });
        }

        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(passFinal, salt);

        const baseUser = {
            id: crypto.randomUUID(),
            nombre_usr: userFinal,
            email: emailFinal,
            password: passwordHash,
            created_at: new Date().toISOString()
        };

        // 1. Inserta omitiendo 'rol' para usar el DEFAULT de Supabase
        let { data: nuevo, error: errInsert } = await supabase
            .from('usuarios')
            .insert([baseUser])
            .select('id, nombre_usr, email, rol, created_at')
            .single();

        // 2. Si 'rol' es NOT NULL sin default, prueba los valores permitidos por usuarios_rol_check
        if (errInsert) {
            for (const rolPermitido of ['user', 'usuario', 'cliente']) {
                const intento = await supabase
                    .from('usuarios')
                    .insert([{ ...baseUser, rol: rolPermitido }])
                    .select('id, nombre_usr, email, rol, created_at')
                    .single();
                if (!intento.error) {
                    nuevo = intento.data;
                    errInsert = null;
                    break;
                }
                errInsert = intento.error;
            }
        }

        if (errInsert) throw errInsert;

        const userPayload = {
            id: nuevo.id,
            nombre_usr: nuevo.nombre_usr,
            email: nuevo.email,
            rol: nuevo.rol || 'user'
        };

        const token = jwt.sign(userPayload, JWT_SECRET, { expiresIn: '24h' });

        return res.status(201).json({
            success: true,
            message: 'Cuenta creada en Supabase',
            token,
            user: userPayload
        });
    } catch (err) {
        console.error('Error en /api/auth/register:', err);
        return res.status(500).json({
            success: false,
            error: err?.message || err?.details || 'Error al guardar en Supabase.'
        });
    }
});

// === LOGIN CON SUPABASE (POST /api/auth/login) ===
app.post('/api/auth/login', async (req, res) => {
    try {
        const rawInput = req.body.identificador || req.body.email || req.body.nombre_usr || '';
        const identificador = String(rawInput).trim();
        const password = String(req.body.password || '').trim();

        if (!identificador || !password) {
            return res.status(400).json({
                success: false,
                error: 'Ingresa tu usuario o correo y contraseña.'
            });
        }

        let { data: usuario, error } = await supabase
            .from('usuarios')
            .select('*')
            .eq('email', identificador.toLowerCase())
            .maybeSingle();

        if (error) throw error;

        if (!usuario) {
            const resUser = await supabase
                .from('usuarios')
                .select('*')
                .eq('nombre_usr', identificador)
                .maybeSingle();
            if (resUser.error) throw resUser.error;
            usuario = resUser.data;
        }

        if (!usuario) {
            return res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos.' });
        }

        const storedPass = String(usuario.password || '');
        const esBcrypt = storedPass.startsWith('$2a$') || storedPass.startsWith('$2b$') || storedPass.startsWith('$2y$');
        const valida = esBcrypt
            ? await bcrypt.compare(password, storedPass)
            : password === storedPass;

        if (!valida) {
            return res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos.' });
        }

        const userPayload = {
            id: usuario.id,
            nombre_usr: usuario.nombre_usr,
            email: usuario.email,
            rol: usuario.rol || 'user'
        };

        const token = jwt.sign(userPayload, JWT_SECRET, { expiresIn: '24h' });

        return res.json({
            success: true,
            message: 'Inicio de sesión exitoso',
            token,
            user: userPayload
        });
    } catch (err) {
        console.error('Error en /api/auth/login:', err);
        return res.status(500).json({
            success: false,
            error: err?.message || 'Error interno al iniciar sesión.'
        });
    }
});

// Rutas de cursos
app.use('/api', movieRoutes);

// Archivos estáticos
app.use('/public', express.static(path.join(__dirname, 'public')));

// Redirigir vistas al Frontend en Angular cuando corre en Vercel
app.get(/.*/, (req, res) => {
    if (process.env.VERCEL) {
        return res.redirect('https://wagwan-moviex.vercel.app');
    }
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

module.exports = app;

if (!process.env.VERCEL) {
    app.listen(PORT, () => {
        console.log(`🚀 Servidor Wagwan corriendo en http://localhost:${PORT}`);
        console.log(`✅ POST /api/auth/register y POST /api/auth/login listos`);
    });
}