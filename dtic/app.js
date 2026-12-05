'use strict';

const DTIC = (() => {
  const version = '0.2.0-beta';
  const config = window.DTIC_CONFIG || {};
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const ficticio = config.modo === 'pruebas' &&
    loopback && config.apiUrl === '/api';
  const apiUrl = (() => {
    if (!config.apiUrl) return '';
    try {
      const url = new URL(config.apiUrl, location.origin);
      if (url.protocol === 'https:' || (loopback && url.origin === location.origin)) return url.href;
    } catch { /* La configuración provisional puede estar vacía. */ }
    return '';
  })();
  const roles = {
    SUPERADMIN: 'Superadmin', DIRECTOR: 'Director', COORDINADOR: 'Coordinador',
    APOYO: 'Apoyo', AUDITOR: 'Auditor'
  };
  const iconos = {
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    correo: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    ajustes: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4M5 5l3 3m8 8 3 3m0-14-3 3M8 16l-3 3"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>',
    salir: '<path d="M10 17l5-5-5-5m5 5H3m9-8h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7"/>',
    tema: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
    cerrar: '<path d="m6 6 12 12M18 6 6 18"/>',
    ordenar: '<path d="m8 8 4-4 4 4m-8 8 4 4 4-4"/>'
  };
  const $ = (s, raiz = document) => raiz.querySelector(s);
  const html = (valor) => String(valor ?? '').replace(/[&<>"']/g, (caracter) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[caracter]);
  const ico = (nombre) => `<svg viewBox="0 0 24 24" class="icono" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${iconos[nombre] || ''}</svg>`;
  let usuario;
  let sistema;
  let token = '';
  let generacionSesion = 0;
  let cargaGoogle;
  let googleInicializado = false;
  let recibirGoogle;
  let vistaActiva = 0;
  let temporizador;
  let estadoTema = 'claro';
  const vistas = new Map();

  function fecha(valor) {
    const partes = String(valor || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : (valor || '—');
  }

  function fechaLocal() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts().filter(({ type }) => type !== 'literal').reduce((fechaCorta, { type, value }) => ({ ...fechaCorta, [type]: value }), {});
  }

  function hoy() {
    const { year, month, day } = fechaLocal();
    return `${year}-${month}-${day}`;
  }

  function permiso(nombre) {
    return Boolean(usuario?.permisos?.includes(nombre) || usuario?.permisos?.includes('*'));
  }

  function mensaje(texto, tipo = 'exito') {
    clearTimeout(temporizador);
    const aviso = document.createElement('div');
    aviso.className = `toast ${tipo}`;
    aviso.textContent = texto;
    $('#mensajes').replaceChildren(aviso);
    temporizador = setTimeout(() => aviso.remove(), 6500);
  }

  function aplicarTema(tema) {
    estadoTema = tema === 'oscuro' ? 'oscuro' : 'claro';
    document.documentElement.classList.toggle('dark', estadoTema === 'oscuro');
    const boton = $('#tema');
    if (boton) {
      boton.setAttribute('aria-pressed', String(estadoTema === 'oscuro'));
      $('#tema-actual', boton).textContent = estadoTema === 'oscuro' ? 'Oscuro' : 'Claro';
    }
  }

  function alternarTema() {
    aplicarTema(estadoTema === 'oscuro' ? 'claro' : 'oscuro');
    try { localStorage.setItem('dtic:tema', estadoTema); } catch { /* Almacenamiento no disponible. */ }
  }

  function idSolicitud() {
    return crypto.randomUUID();
  }

  async function solicitar(accion, datos, credencial, solicitud, validarSesion = () => {}) {
    if (!apiUrl) throw new Error('El acceso de DTIC aún no está configurado.');
    validarSesion();
    let resultado;
    try {
      const respuesta = await fetch(apiUrl, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ accion, datos, token: credencial, id_solicitud: solicitud }),
        credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(18000)
      });
      if (!respuesta.ok) throw new Error('Respuesta HTTP no disponible.');
      resultado = await respuesta.json();
    } catch {
      validarSesion();
      const error = new Error('No se pudo conectar con DTIC. Revise la conexión y vuelva a intentar.');
      error.codigo = 'CONEXION';
      throw error;
    }
    validarSesion();
    if (!resultado?.ok) {
      const detalle = resultado?.error || {};
      const error = new Error(detalle.mensaje || 'No se pudo completar la operación.');
      error.codigo = detalle.codigo;
      throw error;
    }
    return resultado.datos;
  }

  async function api(accion, datos = {}, opciones = {}) {
    if (!token) throw new Error('La sesión de DTIC está pendiente de conexión.');
    const credencial = token;
    const generacion = generacionSesion;
    const validarSesion = () => {
      if (generacion === generacionSesion && token === credencial) return;
      const error = new Error('La sesión cambió.');
      error.codigo = 'SESION_CAMBIADA';
      throw error;
    };
    const solicitud = opciones.escritura ? (opciones.idSolicitud || idSolicitud()) : undefined;
    const intentos = opciones.escritura && !opciones.sinReintento ? 2 : 1;
    for (let intento = 1; intento <= intentos; intento += 1) {
      try {
        return await solicitar(accion, datos, credencial, solicitud, validarSesion);
      } catch (error) {
        if (error.codigo === 'SIN_SESION' && usuario) {
          reiniciarAcceso(error.message);
          error.codigo = 'SESION_CAMBIADA';
        }
        if (error.codigo !== 'CONEXION' || intento === intentos) throw error;
      }
    }
  }

  function modal(titulo, contenido, botones = [], origen = document.activeElement) {
    const dialogo = document.createElement('dialog');
    const id = `dialogo-${idSolicitud()}`;
    dialogo.className = 'modal';
    dialogo.setAttribute('aria-labelledby', id);
    dialogo.innerHTML = `
      <div class="modal-cab"><h2 id="${id}">${html(titulo)}</h2>
        <button type="button" class="btn btn-ico cerrar-dialogo" aria-label="Cerrar ${html(titulo)}">${ico('cerrar')}</button>
      </div>
      <div class="modal-cuerpo apilado"></div>
      <div class="modal-pie"></div>`;
    $('.modal-cuerpo', dialogo).innerHTML = contenido;
    const pie = $('.modal-pie', dialogo);
    for (const { texto, clase, alHacer, identificador } of botones) {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.textContent = texto;
      boton.className = clase ? `btn ${clase}` : 'btn';
      if (identificador) boton.id = identificador;
      boton.addEventListener('click', () => alHacer(dialogo, boton));
      pie.append(boton);
    }
    pie.hidden = !botones.length;
    $('.cerrar-dialogo', dialogo).addEventListener('click', () => dialogo.close());
    dialogo.addEventListener('close', () => {
      dialogo.remove();
      if (origen?.isConnected) origen.focus();
    }, { once: true });
    document.body.append(dialogo);
    dialogo.showModal();
    return dialogo;
  }

  async function ocupar(boton, accion) {
    if (boton.disabled) return;
    boton.disabled = true;
    boton.setAttribute('aria-busy', 'true');
    try { await accion(); } catch (err) {
      if (err.codigo !== 'SESION_CAMBIADA') mensaje(err.message, 'error');
    }
    finally {
      if (boton.isConnected) {
        boton.disabled = false;
        boton.removeAttribute('aria-busy');
      }
    }
  }

  function novedades() {
    return modal('Novedades de DTIC', `
      <section class="apilado"><h3>Versión ${html(sistema?.version || version)}</h3>
        <ul class="historial">
          <li>Inicio con usuario y contraseña, y acceso Google reservado a la cuenta propietaria.</li>
          <li>Administración de usuarios, códigos temporales de activación y revocación de sesiones.</li>
        </ul>
        <h3>Versión 0.1.1-beta</h3>
        <ul class="historial">
          <li>Tema claro al iniciar por primera vez. La barra superior permite escoger el tema oscuro y recuerda la elección.</li>
        </ul>
        <h3>Versión 0.1.0-beta</h3>
        <ul class="historial">
          <li>Registro y consulta de correspondencia entrante y saliente.</li>
          <li>Redacción, revisión del Director, aprobación e impresión del documento.</li>
          <li>Seguimiento de firma, sello y recepción, con historial según el rol.</li>
        </ul>
      </section>`, [{ texto: 'Entendido', clase: 'btn-prim', alHacer: (d) => d.close() }]);
  }

  function anunciarVersion() {
    const clave = `dtic:novedades:${usuario.id}:${sistema.version || version}`;
    try { if (localStorage.getItem(clave) === '1') return; } catch { /* Preferencia no disponible. */ }
    const dialogo = novedades();
    dialogo.addEventListener('close', () => {
      try { localStorage.setItem(clave, '1'); } catch { /* Preferencia no disponible. */ }
    }, { once: true });
  }

  function registrar(id, datos) {
    vistas.set(id, datos);
  }

  function ruta() {
    const actual = location.hash.slice(1).split('?')[0];
    return vistas.has(actual) ? actual : null;
  }

  function montarVista() {
    if (!usuario) return;
    const id = ruta() || [...vistas.keys()].find((key) => vistas.get(key).visible());
    const vista = vistas.get(id);
    const contenido = $('#contenido');
    const carga = ++vistaActiva;
    const actual = () => carga === vistaActiva && Boolean(usuario);
    $('main').setAttribute('tabindex', '-1');
    $('#lateral a[aria-current]')?.removeAttribute('aria-current');
    document.querySelectorAll('#lateral a.activo').forEach((a) => a.classList.remove('activo'));
    if (!vista || !vista.visible()) {
      contenido.innerHTML = '<h1 class="titulo-pagina">Acceso restringido</h1><p class="suave">Su rol de DTIC no tiene acceso a esta sección.</p>';
      $('#barra-titulo').textContent = 'DTIC';
      contenido.focus();
      return;
    }
    const enlace = `#lateral a[href="#${id}"]`;
    $(enlace)?.setAttribute('aria-current', 'page');
    $(enlace)?.classList.add('activo');
    $('#barra-titulo').textContent = vista.titulo;
    contenido.replaceChildren();
    contenido.focus();
    Promise.resolve(vista.montar(contenido, actual)).catch((err) => {
      if (!actual()) return;
      const aviso = document.createElement('p');
      aviso.className = 'alerta alerta-peligro';
      aviso.setAttribute('role', 'alert');
      aviso.textContent = err.message;
      contenido.append(aviso);
    });
  }

  function acceso(titulo, contenido, mensajeEntrada = '') {
    ++vistaActiva;
    $('#app').innerHTML = `<main id="contenido" tabindex="-1" class="entrada">
      <section class="tarjeta apilado">
        <a class="marca" href="/"><img alt="" src="assets/logo.jpg"><span><strong>Alcaldía de Guanipa</strong><small>ERP Guanipa · DTIC</small></span></a>
        <h1 class="titulo-pagina">${html(titulo)}</h1>
        <p id="error-acceso" class="alerta alerta-peligro" role="alert" ${mensajeEntrada ? '' : 'hidden'}>${html(mensajeEntrada)}</p>
        ${contenido}
      </section>
    </main>`;
    $('#contenido').focus();
  }

  function errorAcceso(texto) {
    const aviso = $('#error-acceso');
    if (!aviso) return;
    aviso.textContent = texto;
    aviso.hidden = !texto;
  }

  function campoClave(id, etiqueta, autocomplete) {
    const descripcion = autocomplete === 'new-password' ? `mayus-${id} requisitos-clave` : `mayus-${id}`;
    return `<div><label class="etiqueta" for="${id}">${etiqueta}</label>
      <div class="entrada-clave"><input class="campo" id="${id}" name="${id}" type="password" maxlength="256" autocomplete="${autocomplete}" aria-describedby="${descripcion}" required>
        <button class="btn btn-chico" type="button" data-clave="${id}" aria-label="Mostrar ${etiqueta.toLowerCase()}" aria-pressed="false">Mostrar</button></div>
      <p class="nota" id="mayus-${id}" hidden>Bloq Mayús está activado.</p></div>`;
  }

  function activarControlesClave() {
    document.querySelectorAll('#contenido [data-clave]').forEach((boton) => {
      const campo = document.getElementById(boton.dataset.clave);
      const nombre = campo.labels[0].textContent.toLowerCase();
      const aviso = document.getElementById(`mayus-${campo.id}`);
      const comprobarMayus = (e) => { aviso.hidden = !e.getModifierState('CapsLock'); };
      campo.addEventListener('keydown', comprobarMayus);
      campo.addEventListener('keyup', comprobarMayus);
      campo.addEventListener('blur', () => { aviso.hidden = true; });
      boton.addEventListener('click', () => {
        const visible = campo.type === 'password';
        campo.type = visible ? 'text' : 'password';
        boton.textContent = visible ? 'Ocultar' : 'Mostrar';
        boton.setAttribute('aria-label', `${boton.textContent} ${nombre}`);
        boton.setAttribute('aria-pressed', String(visible));
      });
    });
  }

  function pantalla(mensajeEntrada = '') {
    recibirGoogle = null;
    const cuentas = ficticio && Array.isArray(config.cuentas) ? config.cuentas : [];
    if (ficticio && config.accesoLocalPruebas !== true) {
      acceso('DTIC · Correspondencia', `<p class="alerta alerta-aviso">Entorno de pruebas. Todos los registros y las cuentas son ficticios.</p>
          <form id="form-acceso" class="apilado">
            <label for="cuenta-prueba">Cuenta de prueba</label>
            <select id="cuenta-prueba" class="campo" required>
              <option value="">Seleccione una cuenta</option>
              ${cuentas.map((cuenta, i) => `<option value="${i}">${html(cuenta.nombre)}${cuenta.rol ? ` · ${html(roles[cuenta.rol] || cuenta.rol)}` : ''}</option>`).join('')}
            </select>
            <button class="btn btn-prim" type="submit">Entrar a Pruebas</button>
          </form>`, mensajeEntrada);
      $('#form-acceso').addEventListener('submit', (e) => {
        e.preventDefault();
        const cuenta = cuentas[$('#cuenta-prueba').value];
        if (!cuenta?.token) return;
        ocupar(e.submitter, () => iniciar(cuenta.token));
      });
      return;
    }
    if (!apiUrl) {
      acceso('DTIC · Correspondencia', '<p class="suave">El acceso de DTIC aún no está configurado.</p><a class="btn" href="/">Volver al portal del ERP</a>', mensajeEntrada);
      return;
    }
    acceso('Iniciar sesión en DTIC', `
      <form id="form-inicio" class="apilado">
        <div><label class="etiqueta" for="usuario-acceso">Usuario</label>
          <input class="campo" id="usuario-acceso" name="usuario" autocomplete="username" maxlength="40" required></div>
        ${campoClave('clave-acceso', 'Contraseña o código temporal', 'current-password')}
        <button class="btn btn-prim" type="submit">Entrar a DTIC</button>
      </form>
      ${ficticio ? '<p class="alerta alerta-aviso">Entorno local con cuentas ficticias.</p>' : `
        <section class="apilado separador acceso-google" aria-label="Acceso del propietario">
          <button class="btn" id="habilitar-google" type="button">Acceso del propietario con Google</button>
          <div id="boton-google" hidden></div>
          <p class="nota">Disponible para la cuenta propietaria de DTIC.</p>
        </section>`}
      <a class="nota" href="/">Volver al portal del ERP</a>`, mensajeEntrada);
    activarControlesClave();
    $('#form-inicio').addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const clave = form.elements.namedItem('clave-acceso');
      const datos = { usuario: form.elements.usuario.value.trim(), clave: clave.value };
      clave.value = '';
      autenticar('acceso.iniciar', datos, e.submitter || $('button[type="submit"]', form));
    });
    $('#habilitar-google')?.addEventListener('click', (e) => ocupar(e.currentTarget, mostrarGoogle));
  }

  async function autenticar(accion, datos, boton) {
    await ocupar(boton, async () => {
      errorAcceso('');
      const generacion = ++generacionSesion;
      try {
        const resultado = await solicitar(accion, datos);
        if (generacion !== generacionSesion) return;
        if (typeof resultado?.token !== 'string' || !resultado.token) throw new Error('No se pudo iniciar la sesión de DTIC.');
        recibirGoogle = null;
        if (resultado.cambiar_clave === true) {
          token = resultado.token;
          activarAcceso();
        } else {
          await iniciar(resultado.token);
        }
      } catch (error) {
        if (generacion === generacionSesion) errorAcceso(error.message);
      }
    });
  }

  function cargarGoogle() {
    if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
    if (!cargaGoogle) {
      cargaGoogle = new Promise((resolver, rechazar) => {
        const script = document.createElement('script');
        script.src = 'https://accounts.google.com/gsi/client';
        script.async = true;
        const fallo = () => {
          script.remove();
          rechazar(new Error('No se pudo cargar el acceso con Google.'));
        };
        const espera = setTimeout(fallo, 12000);
        script.addEventListener('load', () => {
          clearTimeout(espera);
          if (window.google?.accounts?.id) resolver(window.google.accounts.id);
          else fallo();
        }, { once: true });
        script.addEventListener('error', () => { clearTimeout(espera); fallo(); }, { once: true });
        document.head.append(script);
      }).catch((error) => {
        cargaGoogle = null;
        throw error;
      });
    }
    return cargaGoogle;
  }

  async function mostrarGoogle() {
    const contenedor = $('#boton-google');
    if (!contenedor || ficticio) return;
    errorAcceso('');
    const opciones = await solicitar('acceso.config', {});
    if (!/^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(opciones?.googleClientId || '')) {
      throw new Error('Google no está configurado para la cuenta propietaria de DTIC.');
    }
    const google = await cargarGoogle();
    if (!contenedor.isConnected || token || usuario) return;
    recibirGoogle = (credencial) => {
      if (!contenedor.isConnected || token || usuario || contenedor.disabled) return;
      autenticar('acceso.google', { credencial }, contenedor);
    };
    if (!googleInicializado) {
      google.initialize({
        client_id: opciones.googleClientId, ux_mode: 'popup', auto_select: false,
        callback: ({ credential }) => { if (typeof credential === 'string' && credential) recibirGoogle?.(credential); }
      });
      googleInicializado = true;
    }
    contenedor.hidden = false;
    const boton = $('#habilitar-google');
    boton.hidden = true;
    google.renderButton(contenedor, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', locale: 'es' });
    contenedor.querySelector('[role="button"], iframe, button')?.focus();
  }

  function activarAcceso() {
    acceso('Elija su contraseña', `
      <p class="suave">El código temporal sirve para activar o recuperar la cuenta. Defina su contraseña para entrar a DTIC.</p>
      <form id="form-activar" class="apilado">
        ${campoClave('nueva-clave', 'Nueva contraseña', 'new-password')}
        ${campoClave('confirmar-clave', 'Confirmar contraseña', 'new-password')}
        <ul class="historial nota" id="requisitos-clave"></ul>
        <div class="acciones">
          <button type="button" class="btn" id="cancelar-activacion">Volver al inicio</button>
          <button class="btn btn-prim" type="submit">Guardar contraseña</button>
        </div>
      </form>`);
    activarControlesClave();
    const form = $('#form-activar');
    const clave = form.elements.namedItem('nueva-clave');
    const confirmar = form.elements.namedItem('confirmar-clave');
    const requisitos = () => {
      const valor = clave.value.normalize('NFC');
      const longitud = Array.from(valor).length;
      return [
        ['Entre 8 y 128 caracteres', longitud >= 8 && longitud <= 128],
        ['Al menos una mayúscula', /\p{Lu}/u.test(valor)],
        ['Al menos un signo de puntuación o símbolo', /[\p{P}\p{S}]/u.test(valor)],
        ['Ambas contraseñas coinciden', Boolean(valor) && valor === confirmar.value.normalize('NFC')]
      ];
    };
    const mostrarRequisitos = () => {
      $('#requisitos-clave').innerHTML = requisitos().map(([texto, cumple]) =>
        `<li>${texto} · ${cumple ? 'Cumple' : 'Pendiente'}</li>`).join('');
    };
    clave.addEventListener('input', mostrarRequisitos);
    confirmar.addEventListener('input', mostrarRequisitos);
    mostrarRequisitos();
    $('#cancelar-activacion').addEventListener('click', () => salir());
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (requisitos().some(([, cumple]) => !cumple)) {
        errorAcceso('Revise los requisitos de la contraseña y confirme que ambas coinciden.');
        return;
      }
      const datos = { clave: clave.value, confirmacion: confirmar.value };
      clave.value = '';
      confirmar.value = '';
      mostrarRequisitos();
      ocupar(e.submitter || $('button[type="submit"]', form), async () => {
        errorAcceso('');
        try {
          const resultado = await api('acceso.activar', datos);
          if (!resultado?.token || resultado.cambiar_clave === true) throw new Error('No se pudo confirmar la activación.');
          await iniciar(resultado.token);
        } catch (error) {
          if (error.codigo !== 'SESION_CAMBIADA') errorAcceso(error.message);
        }
      });
    });
  }

  function estructura() {
    const perfil = roles[usuario.rol] || usuario.rol;
    $('#app').innerHTML = `<div class="aplicacion">
      <aside class="lateral" id="lateral" aria-label="Menú principal">
        <a class="marca" href="/"><img src="assets/logo.jpg" alt=""><span><strong>Alcaldía de Guanipa</strong><small>DTIC · ${html(sistema.version || version)}</small></span></a>
        <nav aria-label="Secciones de DTIC">${[...vistas].filter(([, vista]) => vista.visible()).map(([id, vista]) =>
          `<a class="nav" href="#${id}">${ico(vista.icono)}<span>${html(vista.titulo)}</span></a>`).join('')}</nav>
        <footer class="marca-pie"><div class="perfil-movil"><strong>${html(usuario.nombre)}</strong><span>${html(perfil)}</span></div>ERP Guanipa · DTIC</footer>
      </aside>
      <div class="velo" id="velo" hidden></div>
      <div class="area" id="area">
        ${sistema.entorno === 'PRUEBAS' ? '<div class="banda-pruebas" role="status"><strong>Entorno de pruebas</strong> · datos ficticios</div>' : ''}
        <header class="barra">
          <button class="btn btn-ico boton-menu" id="menu" type="button" aria-label="Abrir menú" aria-expanded="false" aria-controls="lateral">${ico('menu')}</button>
          <strong class="barra-titulo" id="barra-titulo">DTIC</strong>
          <div class="barra-acciones">
            <div class="perfil"><strong>${html(usuario.nombre)}</strong><small class="suave">${html(perfil)}</small></div>
            <button class="btn btn-chico" id="tema" type="button" aria-label="Tema oscuro" aria-pressed="false" title="Cambiar entre tema claro y oscuro">${ico('tema')}<span id="tema-actual" aria-hidden="true">Claro</span></button>
            <button class="btn btn-chico" id="novedades" type="button">Novedades</button>
            <button class="btn btn-ico" id="salir" type="button" aria-label="Cerrar sesión" title="Cerrar sesión">${ico('salir')}</button>
          </div>
        </header>
        <main id="contenido" class="contenido" tabindex="-1"></main>
      </div>
    </div>`;
    aplicarTema(estadoTema);
    const menu = $('#menu');
    const lateral = $('#lateral');
    const velo = $('#velo');
    const area = $('#area');
    const movil = matchMedia('(max-width: 767px)');
    function abrir(visible, devolverFoco = true) {
      const abrirEnMovil = visible && movil.matches;
      lateral.classList.toggle('abierto', abrirEnMovil);
      velo.hidden = !abrirEnMovil;
      menu.setAttribute('aria-expanded', String(abrirEnMovil));
      area.inert = abrirEnMovil;
      if (abrirEnMovil) lateral.querySelector('nav a, .marca')?.focus();
      else if (devolverFoco && movil.matches) menu.focus();
    }
    menu.addEventListener('click', () => abrir(true));
    velo.addEventListener('click', () => abrir(false));
    lateral.addEventListener('keydown', (e) => {
      if (!lateral.classList.contains('abierto')) return;
      if (e.key === 'Escape') abrir(false);
      if (e.key === 'Tab') {
        const enlaces = [...lateral.querySelectorAll('a[href]')];
        const extremo = e.shiftKey ? enlaces[0] : enlaces.at(-1);
        if (document.activeElement === extremo) {
          e.preventDefault();
          (e.shiftKey ? enlaces.at(-1) : enlaces[0])?.focus();
        }
      }
    });
    lateral.querySelectorAll('nav a').forEach((a) => a.addEventListener('click', () => abrir(false, false)));
    movil.addEventListener('change', () => abrir(false, false), { signal: eventosSesion.signal });
    $('#tema').addEventListener('click', alternarTema);
    $('#novedades').addEventListener('click', novedades);
    $('#salir').addEventListener('click', () => salir());
    montarVista();
    anunciarVersion();
  }

  let eventosSesion = new AbortController();

  function reiniciarAcceso(motivo = '') {
    eventosSesion.abort();
    eventosSesion = new AbortController();
    generacionSesion += 1;
    token = '';
    usuario = null;
    sistema = null;
    document.querySelectorAll('dialog[open]').forEach((d) => d.close());
    $('#mensajes').replaceChildren();
    history.replaceState(null, '', location.pathname);
    pantalla(motivo);
  }

  async function salir() {
    const credencial = token;
    reiniciarAcceso();
    if (!credencial || (ficticio && config.accesoLocalPruebas !== true)) return;
    try {
      await solicitar('acceso.salir', {}, credencial);
    } catch (error) {
      if (error.codigo !== 'SIN_SESION' && !token) mensaje('El servidor no confirmó el cierre. El acceso de este navegador se limpió.', 'aviso');
    }
  }

  async function iniciar(credencial) {
    const generacion = ++generacionSesion;
    token = credencial;
    try {
      const sesion = await api('sesion.iniciar');
      if (!sesion?.usuario || !roles[sesion.usuario.rol]) {
        throw new Error('Acceso restringido. Consulte con la administración de TI.');
      }
      usuario = sesion.usuario;
      sistema = sesion.sistema || { version };
      estructura();
    } catch (err) {
      if (generacion !== generacionSesion) return;
      token = '';
      pantalla(err.message);
    }
  }

  function identidad() {
    try { aplicarTema(localStorage.getItem('dtic:tema')); } catch { aplicarTema('claro'); }
    $('.saltar').addEventListener('click', (e) => {
      e.preventDefault();
      $('#contenido')?.focus();
    });
    window.addEventListener('hashchange', () => {
      document.querySelectorAll('dialog[open]').forEach((d) => d.close());
      montarVista();
    });
    pantalla();
  }

  document.addEventListener('DOMContentLoaded', identidad, { once: true });

  return { $, api, html, ico, fecha, hoy, permiso, modal, mensaje, ocupar, registrar, idSolicitud,
    usuario: () => usuario, sistema: () => sistema, roles };
})();
