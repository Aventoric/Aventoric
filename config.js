/* ==========================================================================
   AVENTORIC — configuración del sitio
   La clave "publishable" de Supabase es pública por diseño: la seguridad
   la garantizan las políticas RLS de la base de datos. NUNCA ponga aquí la
   clave "secret" ni "service_role".
   ========================================================================== */
window.AVENTORIC_CONFIG = {
    supabaseUrl: 'https://vlhvbjgyzosvtcctjaem.supabase.co',
    supabaseKey: 'sb_publishable_aK-BsT-evAoRjoGBz4DNcQ_rb4KK2vi',

    // Verificación en dos pasos (TOTP con QR) para el panel. false = solo correo y contraseña.
    // Para reactivarla: poner true aquí Y exigir aal2 en la función es_admin() de la base de datos.
    requerirMFA: false,

    // Datos de contacto institucional (se muestran en el pie de página cuando se completan)
    correo: '',      // ej. 'contacto@aventoric.com'
    telefono: '',    // ej. '+57 300 000 0000'
    whatsapp: '',    // solo dígitos con indicativo de país, ej. '573001234567' (activa el botón WHATSAPP COMERCIAL)
    empresa: ''      // información empresarial para el pie (razón social, NIT, ciudad)
};
