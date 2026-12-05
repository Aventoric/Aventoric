/* ==========================================================================
   AVENTORIC — panel de administración (Supabase Auth + base de datos + Storage)
   - Acceso solo por invitación (correo) y verificación en dos pasos (TOTP).
   - La seguridad real la imponen las políticas RLS de la base de datos:
     este código solo muestra la interfaz.
   ========================================================================== */
(() => {
    const CFG = window.AVENTORIC_CONFIG;
    const $ = id => document.getElementById(id);
    const TIPOS = { compra: 'Compra', servicio: 'Servicio', asesoria: 'Asesoría', abastecimiento: 'Abastecimiento', otro: 'Otro', fabricante: 'Fabricante', distribuidor: 'Distribuidor', mayorista: 'Mayorista', marca: 'Marca', prestador: 'Prestador de servicios' };
    const PERFIL = { cliente: 'Cliente', proveedor: 'Proveedor' };
    const DATOS_ETIQ = { tipo_solicitante: 'Tipo de solicitante', requerimientos: 'Requerimientos', categoria: 'Categoría', catalogo: 'Catálogo', capacidad: 'Capacidad de suministro', cobertura: 'Cobertura', productos: 'Productos o servicios' };
    const etiqTipo = s => (PERFIL[s.perfil] ? PERFIL[s.perfil] + ' · ' : '') + (TIPOS[s.tipo] || s.tipo);
    const ETIQ = { nueva: 'Nueva', analisis: 'En análisis', conexion: 'Conexión', propuesta: 'Propuesta', negociacion: 'Negociación', acuerdo: 'Acuerdo', seguimiento: 'Seguimiento', descartada: 'Descartada' };
    const PRIO = { baja: 'Baja', media: 'Media', alta: 'Alta' };
    const SLOTS = {
        entrada: ['Pantalla de entrada (barra de carga)', 'Video o imagen detrás de la barra de carga de 15 segundos.'],
        hero: ['Portada (inicio)', 'Fondo de la primera pantalla del sitio.'],
        comercio: ['Sección «Comercio que abre oportunidades»', 'Fondo del primer bloque dividido.'],
        tecnologia: ['Sección «Tecnología que conecta y escala»', 'Fondo del segundo bloque dividido.'],
        banner: ['Banner «De la oportunidad al acuerdo»', 'Fondo del banner con tarjetas.'],
        cierre: ['Cierre de página', 'Fondo de la llamada final a la acción.'],
        eco1: ['Ecosistema · Fabricantes y marcas', 'Video o imagen dentro de la tarjeta (formato casi cuadrado o vertical).'],
        eco2: ['Ecosistema · Proveedores y comercializadoras', 'Video o imagen dentro de la tarjeta (formato casi cuadrado o vertical).'],
        eco3: ['Ecosistema · Compradores empresariales', 'Video o imagen dentro de la tarjeta (formato casi cuadrado o vertical).'],
        eco4: ['Ecosistema · Empresas en crecimiento', 'Video o imagen dentro de la tarjeta (formato casi cuadrado o vertical).'],
        eco5: ['Ecosistema · Servicios especializados', 'Video o imagen dentro de la tarjeta (formato casi cuadrado o vertical).'],
        eco6: ['Ecosistema · Aliados estratégicos', 'Video o imagen dentro de la tarjeta (formato casi cuadrado o vertical).'],
        eco7: ['Ecosistema · Emprendimientos', 'Video o imagen dentro de la tarjeta (formato casi cuadrado o vertical).']
    };
    const SELECT = 'select=*,notas(id,creada,tipo,texto)&order=creada.desc&limit=2000';
    const SESSION_KEY = 'aventoric_admin_session';
    const IDLE_MS = 30 * 60 * 1000;
    let data = [], view = 'lista', openId = null, timer = null, session = null, tab = 'solicitudes', mfaFactor = null, idleTimer = null;

    /* ---------- utilidades ---------- */
    function el(tag, props = {}, ...kids) {
        const n = document.createElement(tag);
        for (const [k, v] of Object.entries(props)) {
            if (k === 'class') n.className = v; else if (k === 'text') n.textContent = v;
            else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
        }
        kids.flat().forEach(c => c != null && n.append(c));
        return n;
    }
    const fmt = iso => new Date(iso).toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const fmtDay = iso => new Date(iso).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' });
    function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 3000); }
    const claims = t => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))); } catch { return {}; } };
    const setMsg = (node, text, kind) => { node.textContent = text; node.className = node.className.replace(/\b(ok|error|info)\b/g, '').trim() + (kind ? ' ' + kind : ''); };

    function show(name) {
        ['login', 'password', 'mfa', 'app'].forEach(v => { $(v + '-view').hidden = v !== name; });
        if (name !== 'app') { clearInterval(timer); clearTimeout(idleTimer); }
    }

    function pwError(p, c, email) {
        if (p.length < 12) return 'La contraseña debe tener al menos 12 caracteres.';
        if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Incluya letras y números.';
        if (email && p.toLowerCase().includes(email.split('@')[0].toLowerCase()) && email.split('@')[0].length > 3) return 'La contraseña no debe contener su correo.';
        if (p !== c) return 'Las contraseñas no coinciden.';
        return '';
    }

    /* ---------- sesión (Supabase Auth) ---------- */
    const loadSession = () => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; } };
    const storeSession = s => { session = s; try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch {} };
    const toSession = j => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in - 30) * 1000, email: j.user?.email || claims(j.access_token).email || session?.email });

    async function authCall(path, body, { method = 'POST', token } = {}) {
        const r = await fetch(`${CFG.supabaseUrl}/auth/v1/${path}`, {
            method, headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseKey, ...(token ? { Authorization: 'Bearer ' + token } : {}) },
            body: body ? JSON.stringify(body) : undefined
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { const e = new Error(j.msg || j.message || j.error_description || 'Error de autenticación'); e.status = r.status; e.code = j.error_code || j.code; throw e; }
        return j;
    }

    async function freshToken() {
        if (!session) throw new Error('401');
        if (Date.now() < session.expires_at) return session.access_token;
        try { storeSession(toSession(await authCall('token?grant_type=refresh_token', { refresh_token: session.refresh_token }))); }
        catch { storeSession(null); throw new Error('401'); }
        return session.access_token;
    }

    async function call(path, { method = 'GET', body, prefer, headers = {} } = {}) {
        let token;
        try { token = await freshToken(); } catch { show('login'); throw new Error('401'); }
        const r = await fetch(CFG.supabaseUrl + path, {
            method,
            headers: { apikey: CFG.supabaseKey, Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(prefer ? { Prefer: prefer } : {}), ...headers },
            body: body ? JSON.stringify(body) : undefined
        });
        if (r.status === 401) { storeSession(null); show('login'); throw new Error('401'); }
        const j = r.status === 204 ? null : await r.json().catch(() => null);
        if (!r.ok) throw new Error(j?.message || j?.error || j?.msg || 'Error ' + r.status);
        return j;
    }
    const rest = (path, opts) => call('/rest/v1/' + path, opts);

    /* ---------- inactividad ---------- */
    function bumpIdle() { clearTimeout(idleTimer); if (session && !$('app-view').hidden) idleTimer = setTimeout(() => logout('Sesión cerrada por inactividad.'), IDLE_MS); }
    ['click', 'keydown', 'touchstart', 'scroll'].forEach(ev => document.addEventListener(ev, bumpIdle, { passive: true }));

    async function logout(msg) {
        try { if (session) await fetch(`${CFG.supabaseUrl}/auth/v1/logout`, { method: 'POST', headers: { apikey: CFG.supabaseKey, Authorization: 'Bearer ' + session.access_token } }); } catch {}
        storeSession(null); data = []; closeDrawer(); show('login');
        if (msg) setMsg($('login-info'), msg, 'info');
    }

    /* ---------- arranque: enlaces del correo (invitación / recuperación) ---------- */
    function readEmailLink() {
        if (!location.hash || location.hash.length < 2) return null;
        const p = new URLSearchParams(location.hash.slice(1));
        history.replaceState(null, '', location.pathname + location.search);
        if (p.get('error')) return { error: p.get('error_code') === 'otp_expired' ? 'El enlace venció o ya fue usado. Solicite uno nuevo con «¿Olvidó su contraseña?».' : (p.get('error_description') || 'El enlace no es válido.').replace(/\+/g, ' ') };
        const type = p.get('type'), at = p.get('access_token');
        if (at && (type === 'invite' || type === 'recovery')) {
            const exp = Number(p.get('expires_in')) || 3600;
            return { type, session: { access_token: at, refresh_token: p.get('refresh_token'), expires_at: Date.now() + (exp - 30) * 1000, email: claims(at).email } };
        }
        return null;
    }

    async function start() {
        const link = readEmailLink();
        if (link?.error) { show('login'); setMsg($('login-error'), link.error, 'error'); return; }
        if (link) {
            storeSession(link.session);
            $('pw-title').textContent = link.type === 'invite' ? 'Bienvenido: establezca su contraseña' : 'Restablezca su contraseña';
            $('pw-intro').textContent = `Cuenta: ${link.session.email || ''}. Esta será la contraseña para ingresar al panel.`;
            show('password'); $('pw-new').focus(); return;
        }
        await route();
    }

    // Decide la pantalla según el estado de la sesión
    async function route() {
        session = loadSession();
        if (!session) { show('login'); return; }
        try {
            const admins = await rest('administradores?select=user_id');
            if (!admins || !admins.length) { await logout(); setMsg($('login-error'), 'Este usuario no tiene permisos de administrador.', 'error'); return; }
        } catch (e) { if (e.message !== '401') { show('login'); setMsg($('login-error'), e.message, 'error'); } return; }
        if (CFG.requerirMFA && claims(session.access_token).aal !== 'aal2') { await showMfa(); return; }
        show('app'); bumpIdle();
        $('acct-email').textContent = session.email || '';
        fillFilters(); await load();
        timer = setInterval(() => { if (tab === 'solicitudes') load(true); }, 30000);
    }

    /* ---------- ingreso ---------- */
    $('login-form').addEventListener('submit', async e => {
        e.preventDefault(); setMsg($('login-error'), ''); setMsg($('login-info'), '');
        try {
            storeSession(toSession(await authCall('token?grant_type=password', { email: $('email').value.trim(), password: $('password').value })));
            $('password').value = ''; route();
        } catch (err) { setMsg($('login-error'), err.status === 400 ? 'Correo o contraseña incorrectos.' : err.status === 429 ? 'Demasiados intentos. Espere unos minutos.' : err.message, 'error'); }
    });
    $('forgot-btn').addEventListener('click', async () => {
        const email = $('email').value.trim();
        if (!/^\S+@\S+\.\S+$/.test(email)) { setMsg($('login-error'), 'Escriba su correo arriba y vuelva a pulsar «¿Olvidó su contraseña?».', 'error'); return; }
        setMsg($('login-error'), '');
        try { await authCall('recover?redirect_to=' + encodeURIComponent(location.origin + location.pathname), { email }); } catch {}
        setMsg($('login-info'), 'Si el correo está registrado, recibirá un enlace para restablecer su contraseña.', 'info');
    });

    /* ---------- establecer contraseña (invitación / recuperación) ---------- */
    $('pw-form').addEventListener('submit', async e => {
        e.preventDefault();
        const bad = pwError($('pw-new').value, $('pw-confirm').value, session?.email);
        if (bad) { setMsg($('pw-error'), bad, 'error'); return; }
        try {
            await authCall('user', { password: $('pw-new').value }, { method: 'PUT', token: await freshToken() });
            $('pw-new').value = ''; $('pw-confirm').value = ''; setMsg($('pw-error'), '');
            toast('Contraseña establecida'); route();
        } catch (err) { setMsg($('pw-error'), err.code === 'weak_password' ? 'Esa contraseña es demasiado débil o ya apareció en filtraciones. Use otra.' : err.code === 'same_password' ? 'La nueva contraseña debe ser distinta de la anterior.' : err.message, 'error'); }
    });

    /* ---------- segundo factor (TOTP) ---------- */
    async function showMfa() {
        show('mfa'); setMsg($('mfa-error'), ''); $('mfa-code').value = '';
        try {
            const token = await freshToken();
            const u = await authCall('user', null, { method: 'GET', token });
            const factors = (u.factors || []).filter(f => f.factor_type === 'totp');
            for (const f of factors.filter(f => f.status !== 'verified')) await authCall('factors/' + f.id, null, { method: 'DELETE', token });
            const verified = factors.find(f => f.status === 'verified');
            if (verified) {
                mfaFactor = verified.id; $('mfa-enroll').hidden = true;
                $('mfa-title').textContent = 'Verificación en dos pasos';
                $('mfa-intro').textContent = 'Ingrese el código de 6 dígitos de su aplicación de autenticación.';
            } else {
                const f = await authCall('factors', { factor_type: 'totp', issuer: 'AVENTORIC', friendly_name: 'Administrador ' + Date.now() }, { token });
                mfaFactor = f.id; $('mfa-enroll').hidden = false;
                $('mfa-qr').src = f.totp.qr_code; $('mfa-secret').textContent = f.totp.secret;
                $('mfa-title').textContent = 'Active la verificación en dos pasos';
                $('mfa-intro').textContent = 'Escanee el código QR con Google Authenticator, Authy o similar, y escriba el código de 6 dígitos que muestre.';
            }
            $('mfa-code').focus();
        } catch (err) {
            if (err.message === '401') { show('login'); return; }
            setMsg($('mfa-error'), 'No se pudo preparar la verificación en dos pasos: ' + err.message, 'error');
        }
    }
    $('mfa-form').addEventListener('submit', async e => {
        e.preventDefault(); setMsg($('mfa-error'), '');
        try {
            const token = await freshToken();
            const ch = await authCall(`factors/${mfaFactor}/challenge`, {}, { token });
            const j = await authCall(`factors/${mfaFactor}/verify`, { challenge_id: ch.id, code: $('mfa-code').value.trim() }, { token });
            storeSession(toSession(j)); route();
        } catch (err) { setMsg($('mfa-error'), err.status === 400 || err.status === 422 ? 'Código incorrecto o vencido. Intente con el siguiente código.' : err.message, 'error'); $('mfa-code').value = ''; $('mfa-code').focus(); }
    });
    $('mfa-cancel').addEventListener('click', () => logout());
    $('logout-btn').addEventListener('click', () => logout());

    /* ---------- pestañas ---------- */
    document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => setTab(b.dataset.tab)));
    function setTab(t) {
        tab = t;
        document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
        ['solicitudes', 'fondos', 'equipo', 'auditoria'].forEach(n => { $('tab-' + n).hidden = n !== t; });
        $('export-btn').hidden = t !== 'solicitudes';
        closeDrawer();
        if (t === 'solicitudes') load(); if (t === 'fondos') loadFondos(); if (t === 'equipo') loadEquipo(); if (t === 'auditoria') loadAuditoria();
    }

    /* ================= SOLICITUDES ================= */
    const sortNotas = s => { s.notas = (s.notas || []).sort((a, b) => new Date(a.creada) - new Date(b.creada)); return s; };

    async function load(silent) {
        try {
            const prev = data.length;
            data = (await rest('solicitudes?' + SELECT)).map(sortNotas);
            $('last-sync').textContent = 'Actualizado ' + new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
            if (silent && data.length > prev) toast(`${data.length - prev} solicitud(es) nueva(s)`);
            render();
            if (openId && !$('drawer').hidden && !drawerBusy()) { const s = data.find(x => x.id === openId); if (s) fillDrawer(s); }
        } catch (e) { if (e.message !== '401') toast(e.message); }
    }
    const drawerBusy = () => document.activeElement && ['d-responsable', 'note-text'].includes(document.activeElement.id);

    async function reloadOne(id) {
        const rows = await rest(`solicitudes?id=eq.${id}&select=*,notas(id,creada,tipo,texto)`);
        if (!rows.length) return null;
        const s = sortNotas(rows[0]); data = data.map(x => x.id === id ? s : x); return s;
    }

    function fillFilters() {
        const add = (sel, entries) => { if (sel.options.length > 1) return; entries.forEach(([v, t]) => sel.append(el('option', { value: v, text: t }))); };
        add($('f-estado'), Object.entries(ETIQ)); add($('f-perfil'), Object.entries(PERFIL)); add($('f-tipo'), Object.entries(TIPOS)); add($('f-prioridad'), Object.entries(PRIO));
        if (!$('d-estado').options.length) Object.entries(ETIQ).forEach(([v, t]) => $('d-estado').append(el('option', { value: v, text: t })));
        if (!$('d-prioridad').options.length) Object.entries(PRIO).forEach(([v, t]) => $('d-prioridad').append(el('option', { value: v, text: t })));
    }

    function filtered() {
        const q = $('f-q').value.trim().toLowerCase(), e = $('f-estado').value, t = $('f-tipo').value, p = $('f-prioridad').value, pf = $('f-perfil').value;
        return data.filter(s => (!e || s.estado === e) && (!t || s.tipo === t) && (!pf || s.perfil === pf) && (!p || s.prioridad === p) &&
            (!q || [s.nombre, s.empresa, s.correo, s.ref, s.detalle, s.responsable, s.telefono, s.whatsapp, s.ubicacion, Object.values(s.datos || {}).join(' ')].join(' ').toLowerCase().includes(q)));
    }

    function render() {
        const count = f => data.filter(f).length;
        const enGestion = count(s => ['analisis', 'conexion', 'propuesta', 'negociacion', 'seguimiento'].includes(s.estado));
        const semana = count(s => Date.now() - new Date(s.creada) < 7 * 864e5);
        $('kpis').replaceChildren(...[['Total', data.length, ''], ['Nuevas', count(s => s.estado === 'nueva'), 'hot'], ['En gestión', enGestion, ''], ['Acuerdos', count(s => s.estado === 'acuerdo'), ''], ['Últimos 7 días', semana, '']]
            .map(([l, n, c]) => el('div', { class: 'kpi ' + c }, el('b', { text: String(n) }), el('span', { text: l }))));
        const list = filtered();
        $('empty').hidden = list.length > 0;
        $('list-view').hidden = view !== 'lista' || !list.length;
        $('board-view').hidden = view !== 'tablero' || !list.length;
        if (view === 'lista') renderTable(list); else renderBoard(list);
    }
    const pill = e => el('span', { class: 'pill ' + e, text: ETIQ[e] });
    const prio = p => el('span', { class: 'prio ' + p, text: '● ' + PRIO[p] });

    function renderTable(list) {
        const head = el('tr', {}, ...['Ref.', 'Solicitante', 'Tipo', 'Detalle', 'Estado', 'Prioridad', 'Responsable', 'Fecha'].map(h => el('th', { text: h })));
        const rows = list.map(s => el('tr', { class: 'row', tabindex: '0', onclick: () => openDrawer(s.id), onkeydown: e => { if (e.key === 'Enter') openDrawer(s.id); } },
            el('td', {}, el('span', { class: 'ref', text: s.ref })),
            el('td', {}, el('div', { class: 'name', text: s.nombre }), el('div', { class: 'sub', text: s.empresa || s.correo })),
            el('td', { text: etiqTipo(s) }),
            el('td', {}, el('div', { class: 'snip', text: s.detalle })),
            el('td', {}, pill(s.estado)), el('td', {}, prio(s.prioridad)),
            el('td', { text: s.responsable || '—' }), el('td', { text: fmtDay(s.creada) })));
        $('list-view').replaceChildren(el('table', {}, el('thead', {}, head), el('tbody', {}, rows)));
    }
    function renderBoard(list) {
        $('board-view').replaceChildren(...Object.entries(ETIQ).map(([key, label]) => {
            const items = list.filter(s => s.estado === key);
            return el('div', { class: 'col' }, el('h4', {}, el('span', { text: label }), el('span', { text: String(items.length) })),
                items.map(s => el('div', { class: 'card', tabindex: '0', onclick: () => openDrawer(s.id), onkeydown: e => { if (e.key === 'Enter') openDrawer(s.id); } },
                    el('div', { class: 'name', text: s.nombre }), el('div', { class: 'sub', text: (s.empresa ? s.empresa + ' · ' : '') + etiqTipo(s) }),
                    el('div', { class: 'meta' }, prio(s.prioridad), el('span', { class: 'sub', text: fmtDay(s.creada) })))));
        }));
    }

    function openDrawer(id) { openId = id; const s = data.find(x => x.id === id); if (!s) return; fillDrawer(s); $('scrim').hidden = false; $('drawer').hidden = false; $('d-close').focus(); }
    function closeDrawer() { openId = null; $('scrim').hidden = true; $('drawer').hidden = true; }
    $('d-close').addEventListener('click', closeDrawer); $('scrim').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('drawer').hidden) closeDrawer(); });

    function fillDrawer(s) {
        $('d-ref').textContent = s.ref + ' · ' + fmt(s.creada);
        $('d-title').textContent = s.nombre + (s.empresa ? ' — ' + s.empresa : '');
        $('d-tipo').textContent = etiqTipo(s);
        $('d-estado').value = s.estado; $('d-prioridad').value = s.prioridad; $('d-responsable').value = s.responsable;
        const phone = s.telefono.replace(/[^\d+]/g, '');
        $('d-facts').replaceChildren(
            el('dt', { text: 'Correo' }), el('dd', {}, el('a', { href: 'mailto:' + s.correo, text: s.correo })),
            el('dt', { text: 'Teléfono' }), el('dd', {}, s.telefono ? [el('a', { href: 'tel:' + phone, text: s.telefono }), ' · ', el('a', { href: 'https://wa.me/' + phone.replace('+', ''), target: '_blank', rel: 'noopener', text: 'WhatsApp' })] : '—'),
            el('dt', { text: 'WhatsApp' }), el('dd', {}, s.whatsapp ? el('a', { href: 'https://wa.me/' + s.whatsapp.replace(/\D/g, ''), target: '_blank', rel: 'noopener', text: s.whatsapp }) : '—'),
            el('dt', { text: 'Empresa' }), el('dd', { text: s.empresa || '—' }),
            el('dt', { text: 'Ubicación' }), el('dd', { text: s.ubicacion || '—' }),
            el('dt', { text: 'Autorización' }), el('dd', { text: 'Datos autorizados el ' + fmt(s.consentimiento_fecha) }));
        $('d-detalle').textContent = s.detalle;
        const extra = Object.entries(s.datos || {}).filter(([k]) => DATOS_ETIQ[k]).flatMap(([k, v]) => {
            const val = String(v);
            const dd = k === 'catalogo' && /^https?:\/\/\S+$/i.test(val) ? el('a', { href: val, target: '_blank', rel: 'noopener noreferrer', text: val }) : el('span', { text: val });
            return [el('dt', { text: DATOS_ETIQ[k] }), el('dd', {}, dd)];
        });
        $('d-datos').replaceChildren(...extra);
        $('d-notas').replaceChildren(...[...s.notas].reverse().map(n => el('li', { class: n.tipo === 'sistema' ? 'sistema' : '' }, el('time', { text: fmt(n.creada) }), el('div', { class: 'txt', text: n.texto }))));
    }

    async function patch(body) {
        try {
            await rest('solicitudes?id=eq.' + openId, { method: 'PATCH', body, prefer: 'return=minimal' });
            const s = await reloadOne(openId); if (s) fillDrawer(s); render(); toast('Cambios guardados');
        } catch (e) { if (e.message !== '401') toast(e.message); }
    }
    $('d-estado').addEventListener('change', e => patch({ estado: e.target.value }));
    $('d-prioridad').addEventListener('change', e => patch({ prioridad: e.target.value }));
    $('d-responsable').addEventListener('change', e => patch({ responsable: e.target.value.trim().slice(0, 80) }));
    $('note-form').addEventListener('submit', async e => {
        e.preventDefault(); const texto = $('note-text').value.trim(); if (!texto) return;
        try {
            await rest('notas', { method: 'POST', body: { solicitud_id: openId, texto: texto.slice(0, 2000), tipo: 'nota' }, prefer: 'return=minimal' });
            $('note-text').value = ''; const s = await reloadOne(openId); if (s) fillDrawer(s); render(); toast('Nota agregada');
        } catch (err) { if (err.message !== '401') toast(err.message); }
    });
    $('d-delete').addEventListener('click', async () => {
        const s = data.find(x => x.id === openId);
        if (!s || !confirm(`¿Eliminar la solicitud ${s.ref} de ${s.nombre}? Esta acción no se puede deshacer.`)) return;
        try { await rest('solicitudes?id=eq.' + openId, { method: 'DELETE', prefer: 'return=minimal' }); data = data.filter(x => x.id !== openId); closeDrawer(); render(); toast('Solicitud eliminada'); }
        catch (e) { if (e.message !== '401') toast(e.message); }
    });

    const csvCell = v => { let s = String(v ?? '').replace(/\r?\n/g, ' '); if (/^[=+\-@\t]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    $('export-btn').addEventListener('click', () => {
        const cols = ['ref', 'creada', 'perfil', 'tipo', 'estado', 'prioridad', 'responsable', 'nombre', 'empresa', 'ubicacion', 'correo', 'telefono', 'whatsapp', 'detalle', 'datos'];
        const rows = [cols.join(',')].concat(filtered().map(s => cols.map(c => csvCell(c === 'tipo' ? TIPOS[s.tipo] || s.tipo : c === 'perfil' ? PERFIL[s.perfil] || s.perfil : c === 'datos' ? Object.entries(s.datos || {}).map(([k, v]) => (DATOS_ETIQ[k] || k) + ': ' + v).join(' | ') : s[c])).join(',')));
        const blob = new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        const a = el('a', { href: URL.createObjectURL(blob), download: `aventoric-solicitudes-${new Date().toISOString().slice(0, 10)}.csv` });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });

    ['f-q', 'f-estado', 'f-perfil', 'f-tipo', 'f-prioridad'].forEach(id => $(id).addEventListener('input', render));
    const setView = v => { view = v; $('v-lista').classList.toggle('on', v === 'lista'); $('v-tablero').classList.toggle('on', v === 'tablero'); render(); };
    $('v-lista').addEventListener('click', () => setView('lista')); $('v-tablero').addEventListener('click', () => setView('tablero'));

    /* ================= FONDOS ================= */
    const fondoUrl = ruta => `${CFG.supabaseUrl}/storage/v1/object/public/fondos/${encodeURIComponent(ruta)}`;
    const EXT = { 'video/mp4': 'mp4', 'video/webm': 'webm', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

    async function loadFondos() {
        try {
            const rows = await rest('fondos?select=*');
            const bySlot = Object.fromEntries(rows.map(r => [r.slot, r]));
            $('fondos-grid').replaceChildren(...Object.entries(SLOTS).map(([slot, [titulo, ayuda]]) => fondoCard(slot, titulo, ayuda, bySlot[slot])));
        } catch (e) { if (e.message !== '401') toast(e.message); }
    }

    function fondoCard(slot, titulo, ayuda, row) {
        let preview;
        if (!row) preview = el('div', { class: 'fondo-vacio', text: 'Sin fondo: se muestra la animación por defecto' });
        else if (row.tipo === 'video') preview = el('video', { src: fondoUrl(row.ruta), muted: '', loop: '', autoplay: '', playsinline: '', controls: '' });
        else preview = el('img', { src: fondoUrl(row.ruta), alt: 'Fondo actual: ' + titulo });
        if (row && row.tipo === 'video') preview.muted = true;
        const bar = el('div', { class: 'progress', hidden: '' }, el('div', { class: 'progress-bar' }));
        const msg = el('p', { class: 'small', role: 'status' });
        const input = el('input', { type: 'file', accept: 'video/mp4,video/webm,image/jpeg,image/png,image/webp', class: 'file-hidden', 'aria-label': 'Subir fondo para ' + titulo });
        input.addEventListener('change', () => { if (input.files[0]) subirFondo(slot, input.files[0], row, bar, msg).finally(() => { input.value = ''; }); });
        const actions = el('div', { class: 'fondo-actions' },
            el('button', { type: 'button', class: 'btn primary', onclick: () => input.click(), text: row ? 'Cambiar fondo' : 'Subir fondo' }),
            row ? el('button', { type: 'button', class: 'btn danger-o', text: 'Quitar', onclick: () => quitarFondo(slot, row, msg) }) : null, input);
        return el('article', { class: 'fondo-card' }, el('h3', { text: titulo }), el('p', { class: 'muted small', text: ayuda }), el('div', { class: 'fondo-preview' }, preview),
            row ? el('p', { class: 'muted small', text: (row.tipo === 'video' ? 'Video' : 'Imagen') + ' · actualizado ' + fmtDay(row.actualizado) }) : null, actions, bar, msg);
    }

    function subirArchivo(ruta, file, token, onProgress) {
        return new Promise((resolve, reject) => {
            const x = new XMLHttpRequest();
            x.open('POST', `${CFG.supabaseUrl}/storage/v1/object/fondos/${ruta}`);
            x.setRequestHeader('apikey', CFG.supabaseKey); x.setRequestHeader('Authorization', 'Bearer ' + token);
            x.setRequestHeader('Content-Type', file.type); x.setRequestHeader('x-upsert', 'false');
            x.upload.onprogress = e => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
            x.onload = () => { if (x.status < 300) resolve(); else { let m = ''; try { m = JSON.parse(x.responseText).message; } catch {} reject(new Error(m || 'Error ' + x.status)); } };
            x.onerror = () => reject(new Error('Error de red al subir el archivo.'));
            x.send(file);
        });
    }

    async function subirFondo(slot, file, prev, bar, msg) {
        const ext = EXT[file.type];
        if (!ext) { setMsg(msg, 'Formato no permitido. Use MP4, WebM, JPG, PNG o WebP.', 'error'); return; }
        const esVideo = file.type.startsWith('video/');
        if (file.size > (esVideo ? 50 : 10) * 1048576) { setMsg(msg, `El archivo supera el máximo (${esVideo ? '50' : '10'} MB).`, 'error'); return; }
        const ruta = `${slot}-${Date.now()}.${ext}`;
        setMsg(msg, 'Subiendo…', 'info'); bar.hidden = false; const fill = bar.firstChild; fill.style.width = '0%';
        try {
            await subirArchivo(ruta, file, await freshToken(), p => { fill.style.width = Math.round(p * 100) + '%'; });
            await rest('fondos?on_conflict=slot', { method: 'POST', body: { slot, tipo: esVideo ? 'video' : 'imagen', ruta, actualizado: new Date().toISOString() }, prefer: 'resolution=merge-duplicates,return=minimal' });
            if (prev) await call('/storage/v1/object/fondos/' + encodeURIComponent(prev.ruta), { method: 'DELETE' }).catch(() => {});
            toast('Fondo actualizado'); loadFondos();
        } catch (e) { if (e.message !== '401') setMsg(msg, 'No se pudo subir: ' + e.message, 'error'); }
        finally { bar.hidden = true; }
    }

    async function quitarFondo(slot, row, msg) {
        if (!confirm('¿Quitar este fondo? La sección volverá a mostrar la animación por defecto.')) return;
        try {
            await rest('fondos?slot=eq.' + slot, { method: 'DELETE', prefer: 'return=minimal' });
            await call('/storage/v1/object/fondos/' + encodeURIComponent(row.ruta), { method: 'DELETE' }).catch(() => {});
            toast('Fondo quitado'); loadFondos();
        } catch (e) { if (e.message !== '401') setMsg(msg, e.message, 'error'); }
    }

    /* ================= EQUIPO Y CUENTA ================= */
    async function loadEquipo() {
        $('acct-email').textContent = session?.email || '';
        try {
            const rows = await rest('administradores?select=user_id,correo,invitado_en&order=invitado_en.asc');
            const me = claims(session.access_token).sub;
            $('team-list').replaceChildren(...rows.map(a => el('div', { class: 'team-row' },
                el('div', {}, el('strong', { text: a.correo || '(sin correo registrado)' }), a.user_id === me ? el('span', { class: 'pill seguimiento', text: 'Usted' }) : null,
                    el('div', { class: 'muted small', text: 'Con acceso desde ' + fmtDay(a.invitado_en) })),
                a.user_id === me ? null : el('button', { type: 'button', class: 'btn danger-o', text: 'Quitar acceso', onclick: () => quitarAdmin(a) }))));
        } catch (e) { if (e.message !== '401') toast(e.message); }
    }

    async function quitarAdmin(a) {
        if (!confirm(`¿Quitar el acceso de ${a.correo || 'este administrador'}? Ya no podrá ver ni gestionar nada en el panel.`)) return;
        try { await rest('administradores?user_id=eq.' + a.user_id, { method: 'DELETE', prefer: 'return=minimal' }); toast('Acceso retirado'); loadEquipo(); }
        catch (e) { if (e.message !== '401') toast(e.message); }
    }

    $('invite-form').addEventListener('submit', async e => {
        e.preventDefault();
        const email = $('invite-email').value.trim().toLowerCase(); const msg = $('invite-msg');
        setMsg(msg, 'Enviando invitación…', 'info');
        try {
            const r = await fetch(`${CFG.supabaseUrl}/functions/v1/invitar-admin`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', apikey: CFG.supabaseKey, Authorization: 'Bearer ' + await freshToken() }, body: JSON.stringify({ email })
            });
            const j = await r.json().catch(() => ({}));
            if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
            setMsg(msg, `Invitación enviada a ${email}. Debe abrir el correo y activar su cuenta.`, 'ok'); $('invite-email').value = ''; loadEquipo();
        } catch (err) { if (err.message !== '401') setMsg(msg, err.message === 'Failed to fetch' ? 'No se pudo contactar el servicio de invitaciones.' : err.message, 'error'); }
    });

    $('acct-form').addEventListener('submit', async e => {
        e.preventDefault(); const msg = $('acct-msg');
        const bad = pwError($('acct-new').value, $('acct-confirm').value, session?.email);
        if (bad) { setMsg(msg, bad, 'error'); return; }
        try {
            await authCall('user', { password: $('acct-new').value }, { method: 'PUT', token: await freshToken() });
            $('acct-new').value = ''; $('acct-confirm').value = ''; setMsg(msg, 'Contraseña actualizada.', 'ok');
        } catch (err) { setMsg(msg, err.code === 'weak_password' ? 'Esa contraseña es demasiado débil o ya apareció en filtraciones.' : err.code === 'same_password' ? 'La nueva contraseña debe ser distinta de la actual.' : err.message, 'error'); }
    });

    /* ================= AUDITORÍA ================= */
    async function loadAuditoria() {
        try {
            const rows = await rest('auditoria?select=*&order=id.desc&limit=300');
            const head = el('tr', {}, ...['Fecha', 'Evento', 'Tabla', 'Referencia', 'Usuario', 'IP', 'Detalle'].map(h => el('th', { text: h })));
            const body = rows.map(a => el('tr', {}, el('td', { text: fmt(a.creada) }), el('td', {}, el('span', { class: 'pill', text: a.evento })), el('td', { text: a.tabla }),
                el('td', { text: a.registro_ref || '—' }), el('td', { text: a.usuario_correo || 'visitante' }), el('td', { text: a.ip || '—' }),
                el('td', {}, el('div', { class: 'snip mono', text: a.detalle && Object.keys(a.detalle).length ? JSON.stringify(a.detalle) : '—' }))));
            $('audit-view').replaceChildren(rows.length ? el('table', {}, el('thead', {}, head), el('tbody', {}, body)) : el('p', { class: 'empty', text: 'Aún no hay eventos.' }));
        } catch (e) { if (e.message !== '401') toast(e.message); }
    }

    start();
})();
