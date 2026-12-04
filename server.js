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

// ==========================================
// 1. REGISTRO DE USUARIO (POST /api/auth/register)
// ==========================================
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
            rol: 'estudiante',
            created_at: new Date().toISOString()
        };

        let { data: nuevo, error: errInsert } = await supabase
            .from('usuarios')
            .insert([baseUser])
            .select('id, nombre_usr, email, rol, created_at')
            .single();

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
            rol: nuevo.rol || 'estudiante'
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

// ==========================================
// 2. INICIO DE SESIÓN (POST /api/auth/login)
// ==========================================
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
            rol: usuario.rol || 'estudiante'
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

// ==========================================
// 3. PERFIL Y PROGRESO ACADÉMICO
// ==========================================
app.get('/api/auth/profile/:id', async (req, res) => {
    try {
        const { id } = req.params;

        const { data: usuario, error: errUser } = await supabase
            .from('usuarios')
            .select('id, nombre_usr, email, rol, created_at')
            .eq('id', id)
            .single();

        if (errUser || !usuario) {
            return res.status(404).json({ success: false, error: 'Usuario no encontrado.' });
        }

        const { data: progresos, error: errProg } = await supabase
            .from('progreso_cursos')
            .select('*')
            .eq('usuario_id', id)
            .order('updated_at', { ascending: false });

        if (errProg) throw errProg;

        return res.json({
            success: true,
            user: usuario,
            progresos: progresos || []
        });
    } catch (err) {
        console.error('Error en GET /api/auth/profile:', err);
        return res.status(500).json({ success: false, error: err?.message || 'Error al cargar perfil.' });
    }
});

app.put('/api/auth/profile/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const nombre_usr = String(req.body.nombre_usr || '').trim();
        const email = String(req.body.email || '').trim().toLowerCase();

        if (!nombre_usr || !email) {
            return res.status(400).json({ success: false, error: 'El nombre de usuario y correo son obligatorios.' });
        }

        const { data: duplicados, error: errDup } = await supabase
            .from('usuarios')
            .select('id, nombre_usr, email')
            .neq('id', id)
            .or(`email.eq.${email},nombre_usr.eq.${nombre_usr}`);

        if (errDup) throw errDup;
        if (duplicados && duplicados.length > 0) {
            const repiteEmail = duplicados.some(u => u.email === email);
            return res.status(409).json({
                success: false,
                error: repiteEmail ? 'Ese correo ya está en uso por otra cuenta.' : 'Ese nombre de usuario ya existe.'
            });
        }

        const { data: actualizado, error: errUpd } = await supabase
            .from('usuarios')
            .update({ nombre_usr, email })
            .eq('id', id)
            .select('id, nombre_usr, email, rol, created_at')
            .single();

        if (errUpd) throw errUpd;

        const userPayload = {
            id: actualizado.id,
            nombre_usr: actualizado.nombre_usr,
            email: actualizado.email,
            rol: actualizado.rol
        };

        const token = jwt.sign(userPayload, JWT_SECRET, { expiresIn: '24h' });

        return res.json({
            success: true,
            message: 'Datos actualizados correctamente.',
            token,
            user: userPayload
        });
    } catch (err) {
        console.error('Error en PUT /api/auth/profile:', err);
        return res.status(500).json({ success: false, error: err?.message || 'No se pudo actualizar el perfil.' });
    }
});

app.put('/api/auth/password/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const currentPassword = String(req.body.currentPassword || '').trim();
        const newPassword = String(req.body.newPassword || '').trim();

        if (!currentPassword || !newPassword) {
            return res.status(400).json({ success: false, error: 'Completa la contraseña actual y la nueva.' });
        }

        if (newPassword.length < 4) {
            return res.status(400).json({ success: false, error: 'La nueva contraseña debe tener al menos 4 caracteres.' });
        }

        const { data: usuario, error: errUser } = await supabase
            .from('usuarios')
            .select('id, password')
            .eq('id', id)
            .single();

        if (errUser || !usuario) {
            return res.status(404).json({ success: false, error: 'Usuario no encontrado.' });
        }

        const storedPass = String(usuario.password || '');
        const esBcrypt = storedPass.startsWith('$2a$') || storedPass.startsWith('$2b$') || storedPass.startsWith('$2y$');
        const valida = esBcrypt
            ? await bcrypt.compare(currentPassword, storedPass)
            : currentPassword === storedPass;

        if (!valida) {
            return res.status(401).json({ success: false, error: 'La contraseña actual es incorrecta.' });
        }

        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(newPassword, salt);

        const { error: errUpd } = await supabase
            .from('usuarios')
            .update({ password: passwordHash })
            .eq('id', id);

        if (errUpd) throw errUpd;

        return res.json({ success: true, message: 'Contraseña actualizada de forma segura.' });
    } catch (err) {
        console.error('Error en PUT /api/auth/password:', err);
        return res.status(500).json({ success: false, error: err?.message || 'Error al cambiar la contraseña.' });
    }
});

app.post('/api/auth/progress', async (req, res) => {
    try {
        const { usuario_id, curso_id, curso_titulo, categoria, progreso, completado, notas } = req.body;

        if (!usuario_id || !curso_id) {
            return res.status(400).json({ success: false, error: 'Faltan datos del usuario o del curso.' });
        }

        const porcentaje = Math.min(100, Math.max(0, Number(progreso) || 0));
        const estaCompletado = Boolean(completado) || porcentaje === 100;

        const { data, error } = await supabase
            .from('progreso_cursos')
            .upsert({
                usuario_id,
                curso_id: String(curso_id),
                curso_titulo: String(curso_titulo || 'Curso'),
                categoria: String(categoria || 'General'),
                progreso: estaCompletado ? 100 : porcentaje,
                completado: estaCompletado,
                notas: String(notas || ''),
                updated_at: new Date().toISOString()
            }, { onConflict: 'usuario_id,curso_id' })
            .select()
            .single();

        if (error) throw error;

        return res.json({ success: true, progreso: data });
    } catch (err) {
        console.error('Error en POST /api/auth/progress:', err);
        return res.status(500).json({ success: false, error: err?.message || 'Error al guardar avance.' });
    }
});

// ==========================================
// 4. RUTAS DE CURSOS Y ARCHIVOS ESTÁTICOS
// ==========================================
app.use('/api', movieRoutes);
app.use('/public', express.static(path.join(__dirname, 'public')));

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
        console.log(`✅ Rutas Auth, Perfil y Progreso activas`);
    });
}