require('dotenv').config();
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(supabaseUrl, supabaseKey);

const JWT_SECRET = process.env.JWT_SECRET || 'wawamovie_jwt_secret_2026_prod';

// === POST: /api/auth/register ===
router.post('/register', async (req, res) => {
    try {
        const { nombre_usr, username, nombre, email, password } = req.body;
        const userFinal = String(nombre_usr || username || nombre || '').trim();
        const emailFinal = String(email || '').trim().toLowerCase();
        const passFinal = String(password || '').trim();

        if (!userFinal || !emailFinal || !passFinal) {
            return res.status(400).json({
                success: false,
                error: 'Completa tu nombre de usuario, correo y contraseña.'
            });
        }

        if (passFinal.length < 4) {
            return res.status(400).json({
                success: false,
                error: 'La contraseña debe tener al menos 4 caracteres.'
            });
        }

        // Verificar si el correo o username ya existen en Supabase
        const { data: existentes, error: errBusqueda } = await supabase
            .from('usuarios')
            .select('id, email, nombre_usr')
            .or(`email.eq.${emailFinal},nombre_usr.eq.${userFinal}`);

        if (errBusqueda) throw errBusqueda;

        if (existentes && existentes.length > 0) {
            const repiteCorreo = existentes.some(u => u.email === emailFinal);
            return res.status(409).json({
                success: false,
                error: repiteCorreo ? 'Ese correo ya está registrado.' : 'Ese nombre de usuario ya está en uso.'
            });
        }

        // Encriptar contraseña
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(passFinal, salt);

        // Insertar en tabla usuarios de Supabase
        const { data: nuevo, error: errInsert } = await supabase
            .from('usuarios')
            .insert([{
                nombre_usr: userFinal,
                email: emailFinal,
                password: passwordHash,
                rol: 'estudiante'
            }])
            .select('id, nombre_usr, email, rol, created_at')
            .single();

        if (errInsert) throw errInsert;

        const userPayload = {
            id: nuevo.id,
            nombre_usr: nuevo.nombre_usr,
            email: nuevo.email,
            rol: nuevo.rol
        };

        const token = jwt.sign(userPayload, JWT_SECRET, { expiresIn: '24h' });

        res.status(201).json({
            success: true,
            message: 'Cuenta creada correctamente',
            token,
            user: userPayload
        });
    } catch (err) {
        console.error('Error en register:', err);
        res.status(500).json({ success: false, error: 'Error al registrar la cuenta en Supabase.' });
    }
});

// === POST: /api/auth/login ===
router.post('/login', async (req, res) => {
    try {
        // Acepta 'identificador', 'email' o 'nombre_usr' desde el input "Usuario / Correo"
        const rawInput = req.body.identificador || req.body.email || req.body.nombre_usr || '';
        const identificador = String(rawInput).trim();
        const password = String(req.body.password || '').trim();

        if (!identificador || !password) {
            return res.status(400).json({
                success: false,
                error: 'Ingresa tu usuario o correo y tu contraseña.'
            });
        }

        // Buscar por email (en minúsculas) o por nombre_usr exacto
        const { data: usuario, error } = await supabase
            .from('usuarios')
            .select('*')
            .or(`email.eq.${identificador.toLowerCase()},nombre_usr.eq.${identificador}`)
            .maybeSingle();

        if (error) throw error;

        if (!usuario) {
            return res.status(401).json({
                success: false,
                error: 'Usuario o contraseña incorrectos.'
            });
        }

        // Validar tanto hashes bcrypt como contraseñas actuales en texto plano
        const storedPass = String(usuario.password || '');
        const esBcrypt = storedPass.startsWith('$2a$') || storedPass.startsWith('$2b$') || storedPass.startsWith('$2y$');
        const valida = esBcrypt
            ? await bcrypt.compare(password, storedPass)
            : password === storedPass;

        if (!valida) {
            return res.status(401).json({
                success: false,
                error: 'Usuario o contraseña incorrectos.'
            });
        }

        const userPayload = {
            id: usuario.id,
            nombre_usr: usuario.nombre_usr,
            email: usuario.email,
            rol: usuario.rol || 'estudiante'
        };

        const token = jwt.sign(userPayload, JWT_SECRET, { expiresIn: '24h' });

        res.json({
            success: true,
            message: 'Bienvenido',
            token,
            user: userPayload
        });
    } catch (err) {
        console.error('Error en login:', err);
        res.status(500).json({ success: false, error: 'Error interno al iniciar sesión.' });
    }
});

module.exports = router;