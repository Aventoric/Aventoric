/* ==========================================================================
   AVENTORIC — comportamiento del sitio
   ========================================================================== */

/* La configuración (Supabase, correo, teléfono) vive en config.js */
const AVENTORIC_CONFIG = window.AVENTORIC_CONFIG || {};

document.addEventListener('DOMContentLoaded', () => {

    /* 1. PRELOADER (solo en la portada): barra de 15 s; se muestra completo una vez por sesión de navegación */
    const INTRO_MS = 15000;
    const preloader = document.getElementById('preloader');
    const loadingBar = document.getElementById('loading-bar');
    if (preloader && loadingBar) {
        let visto = false;
        try { visto = sessionStorage.getItem('aventoric_intro') === '1'; } catch { /* sin almacenamiento: se muestra siempre */ }
        if (visto) {
            preloader.classList.add('hidden');
        } else {
            requestAnimationFrame(() => requestAnimationFrame(() => {
                loadingBar.style.transition = `width ${INTRO_MS}ms linear`;
                loadingBar.style.width = '100%';
            }));
            setTimeout(() => {
                preloader.classList.add('hidden');
                try { sessionStorage.setItem('aventoric_intro', '1'); } catch { /* ignorar */ }
            }, INTRO_MS + 300);
        }
    }

    /* 1b. TARJETA INTERACTIVA DE LA PORTADA: el brillo sigue al cursor */
    const heroCta = document.getElementById('hero-cta');
    if (heroCta) {
        heroCta.addEventListener('pointermove', e => {
            const r = heroCta.getBoundingClientRect();
            heroCta.style.setProperty('--mx', `${e.clientX - r.left}px`);
            heroCta.style.setProperty('--my', `${e.clientY - r.top}px`);
        });
    }

    /* 2. CARRUSELES */
    document.querySelectorAll('.carousel-btn').forEach(button => {
        button.addEventListener('click', () => {
            const track = document.getElementById(button.dataset.target);
            if (!track) return;
            const step = Math.max(320, track.clientWidth * 0.7);
            track.scrollBy({ left: button.classList.contains('next') ? step : -step, behavior: 'smooth' });
        });
    });

    /* 3. FAQ ACORDEÓN */
    document.querySelectorAll('.accordion-header').forEach(header => {
        header.addEventListener('click', () => {
            const item = header.parentElement;
            const wasActive = item.classList.contains('active');
            document.querySelectorAll('.accordion-item').forEach(i => {
                i.classList.remove('active');
                i.querySelector('.accordion-body').style.maxHeight = null;
                i.querySelector('.icon').textContent = '+';
            });
            if (!wasActive) {
                item.classList.add('active');
                const body = item.querySelector('.accordion-body');
                body.style.maxHeight = body.scrollHeight + 'px';
                header.querySelector('.icon').textContent = '−';
            }
        });
    });

    /* 4. REVELADO AL HACER SCROLL */
    const revealTargets = document.querySelectorAll('.section-header, .pillar, .mvv, .card-item, .compact-item, .team-card, .steps li, .request-intro, .faq-section h2, .accordion-item, .panel, .split-text, .opp-card, .about-item');
    revealTargets.forEach(el => el.classList.add('reveal'));
    if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver(entries => {
            entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
        }, { threshold: 0.12 });
        revealTargets.forEach(el => io.observe(el));
    } else {
        revealTargets.forEach(el => el.classList.add('in'));
    }

    /* 5. FONDO ANIMADO: RED DE CONEXIONES */
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.querySelectorAll('canvas.hero-canvas, canvas.bg-canvas').forEach(canvas => initNetwork(canvas, reduce));

    function initNetwork(canvas, still) {
        const ctx = canvas.getContext('2d');
        const parent = canvas.parentElement;
        let w, h, nodes = [], raf, visible = true;
        const gold = '212,175,55';

        function resize() {
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            w = parent.clientWidth; h = parent.clientHeight;
            canvas.width = w * dpr; canvas.height = h * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const count = Math.round(Math.min(70, Math.max(24, (w * h) / 22000)));
            nodes = Array.from({ length: count }, () => ({
                x: Math.random() * w, y: Math.random() * h,
                vx: (Math.random() - .5) * .28, vy: (Math.random() - .5) * .28,
                r: Math.random() * 1.6 + .8, hub: Math.random() < .12
            }));
            draw();
        }

        function draw() {
            ctx.clearRect(0, 0, w, h);
            const g = ctx.createRadialGradient(w * .7, h * .35, 0, w * .7, h * .35, Math.max(w, h) * .8);
            g.addColorStop(0, '#16202f'); g.addColorStop(1, '#0a0c10');
            ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
            const maxD = Math.min(170, w / 5);
            for (let i = 0; i < nodes.length; i++) {
                const a = nodes[i];
                for (let j = i + 1; j < nodes.length; j++) {
                    const b = nodes[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
                    if (d < maxD) {
                        ctx.strokeStyle = `rgba(${gold},${(1 - d / maxD) * (a.hub || b.hub ? .5 : .22)})`;
                        ctx.lineWidth = .8;
                        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
                    }
                }
            }
            nodes.forEach(n => {
                ctx.fillStyle = n.hub ? `rgba(${gold},.95)` : 'rgba(255,255,255,.55)';
                ctx.beginPath(); ctx.arc(n.x, n.y, n.hub ? n.r + 1.6 : n.r, 0, 6.283); ctx.fill();
            });
        }

        function tick() {
            if (visible) {
                nodes.forEach(n => {
                    n.x += n.vx; n.y += n.vy;
                    if (n.x < 0 || n.x > w) n.vx *= -1;
                    if (n.y < 0 || n.y > h) n.vy *= -1;
                });
                draw();
            }
            raf = requestAnimationFrame(tick);
        }

        resize();
        window.addEventListener('resize', resize);
        if (!still) {
            if ('IntersectionObserver' in window) {
                new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(parent);
            }
            tick();
        }
    }

    /* 6. FORMULARIOS DE CONTACTO (cliente / proveedor) */
    const OK_MSG = 'Solicitud enviada. El equipo de AVENTORIC le responderá pronto.';
    const paneles = { cliente: document.getElementById('panel-cliente'), proveedor: document.getElementById('panel-proveedor') };
    document.querySelectorAll('.choice button').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.choice button').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
            Object.entries(paneles).forEach(([k, p]) => { if (p) p.hidden = k !== btn.dataset.panel; });
        });
    });
    // Enlace directo desde otras páginas: contacto.html#proveedor
    if (location.hash === '#proveedor') { const b = document.querySelector('.choice button[data-panel="proveedor"]'); if (b) b.click(); }

    document.querySelectorAll('form.request-form[data-perfil]').forEach(form => {
        const status = form.querySelector('.form-status');
        const perfil = form.dataset.perfil;
        const msg = (t, c) => { status.textContent = t; status.className = 'form-status ' + c; };
        const val = n => (form.elements[n] ? form.elements[n].value.trim() : '');

        form.addEventListener('submit', async e => {
            e.preventDefault();
            msg('', '');
            let ok = true;
            form.querySelectorAll('[required]').forEach(f => {
                const bad = f.type === 'checkbox' ? !f.checked : !f.value.trim() || (f.type === 'email' && !/^\S+@\S+\.\S+$/.test(f.value.trim()));
                f.classList.toggle('invalid', bad);
                if (bad) ok = false;
            });
            const cat = val('catalogo');
            const catBad = cat && !(/^https?:\/\/\S+$/i.test(cat) && cat.length >= 12 && cat.length <= 400);
            if (form.elements.catalogo) form.elements.catalogo.classList.toggle('invalid', !!catBad);
            if (catBad) ok = false;
            if (!ok) {
                msg(catBad ? 'El catálogo debe ser un enlace completo que empiece por https://' : 'Revise los campos marcados y acepte el tratamiento de datos.', 'err');
                return;
            }

            // Campo trampa anti-spam: si un robot lo llena, se simula éxito sin enviar nada
            if (val('sitio_web')) { msg(OK_MSG, 'ok'); form.reset(); return; }

            const datos = {};
            ['tipo_solicitante', 'requerimientos', 'categoria', 'catalogo', 'capacidad', 'cobertura', 'productos'].forEach(k => { const v = val(k); if (v) datos[k] = v; });

            const payload = {
                perfil, tipo: val('tipo'), nombre: val('nombre'), empresa: val('empresa'),
                ubicacion: val('ubicacion'), correo: val('correo'), telefono: val('telefono'),
                whatsapp: val('whatsapp'), detalle: val('detalle'), datos, consentimiento: true
            };
            // Texto base obligatorio en proveedor: si falta la propuesta, se usa la descripción de su oferta
            if (!payload.detalle) payload.detalle = val('productos');

            const btn = form.querySelector('button[type=submit]');
            btn.disabled = true;
            try {
                const r = await fetch(`${AVENTORIC_CONFIG.supabaseUrl}/rest/v1/solicitudes`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'apikey': AVENTORIC_CONFIG.supabaseKey, 'Prefer': 'return=minimal' },
                    body: JSON.stringify(payload)
                });
                if (!r.ok) throw Object.assign(new Error('http ' + r.status), { status: r.status });
                msg(OK_MSG, 'ok');
                form.reset();
            } catch (err) {
                msg(err.status === 429
                    ? 'Ha enviado varias solicitudes en poco tiempo. Por favor intente de nuevo más tarde.'
                    : 'No fue posible enviar la solicitud. Intente de nuevo en unos minutos.', 'err');
            } finally {
                btn.disabled = false;
            }
        });
    });

    /* 8. FONDOS (video/imagen) ADMINISTRADOS DESDE EL PANEL */
    (async function aplicarFondos() {
        if (!AVENTORIC_CONFIG.supabaseUrl) return;
        try {
            const r = await fetch(`${AVENTORIC_CONFIG.supabaseUrl}/rest/v1/fondos?select=slot,tipo,ruta`, { headers: { apikey: AVENTORIC_CONFIG.supabaseKey } });
            if (!r.ok) return;
            (await r.json()).forEach(f => {
                const sec = document.querySelector(`[data-fondo="${f.slot}"]`);
                if (!sec) return;
                const url = `${AVENTORIC_CONFIG.supabaseUrl}/storage/v1/object/public/fondos/${encodeURIComponent(f.ruta)}`;
                const canvas = sec.querySelector('canvas'), video = sec.querySelector('video');
                if (f.tipo === 'video' && video && sec.classList.contains('team-card')) {
                    // Tarjetas del ecosistema: el video se descarga y reproduce solo cuando la tarjeta es visible
                    video.muted = true;
                    video.addEventListener('loadeddata', () => sec.classList.add('con-video'), { once: true });
                    if ('IntersectionObserver' in window) {
                        new IntersectionObserver(([e]) => {
                            if (e.isIntersecting) {
                                if (!video.getAttribute('src')) video.src = url;
                                video.play().catch(() => {});
                            } else { video.pause(); }
                        }, { threshold: 0.25 }).observe(sec);
                    } else { video.src = url; video.play().catch(() => {}); }
                } else if (f.tipo === 'video' && video) {
                    video.muted = true; video.src = url;
                    video.addEventListener('loadeddata', () => { if (canvas) canvas.style.display = 'none'; video.play().catch(() => {}); }, { once: true });
                } else if (f.tipo === 'imagen') {
                    sec.style.setProperty('--fondo-img', `url("${url}")`);
                    sec.classList.add('con-imagen');
                    if (canvas) canvas.style.display = 'none';
                    if (video) video.remove();
                }
            });
        } catch { /* si falla, queda la animación por defecto */ }
    })();

    /* 7. DATOS DE CONTACTO DESDE CONFIG (se ocultan si no están configurados) */
    function linea(slot, nodo) {
        document.querySelectorAll(`[data-contact="${slot}"]`).forEach(p => { p.replaceChildren(nodo.cloneNode(true)); p.hidden = false; });
    }
    if (AVENTORIC_CONFIG.correo) {
        const a = document.createElement('a');
        a.href = 'mailto:' + AVENTORIC_CONFIG.correo; a.textContent = AVENTORIC_CONFIG.correo;
        linea('correo', a);
    }
    const wa = String(AVENTORIC_CONFIG.whatsapp || '').replace(/\D/g, '');
    if (wa) {
        const a = document.createElement('a');
        a.href = 'https://wa.me/' + wa; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.textContent = 'WhatsApp comercial';
        linea('whatsapp', a);
        const link = document.getElementById('wa-link'), blk = document.getElementById('wa-block');
        if (link && blk) { link.href = 'https://wa.me/' + wa; blk.hidden = false; }
    }
    if (AVENTORIC_CONFIG.empresa) linea('empresa', document.createTextNode(AVENTORIC_CONFIG.empresa));
});
