'use strict';

(() => {
  const { $, api, html, fecha, permiso, modal, mensaje, ocupar } = DTIC;
  const paneles = [
    ['sistema', 'Sistema', 'sistema'],
    ['entorno', 'Entorno de pruebas', 'sistema'],
    ['config', 'Configuración', 'catalogos.ver'],
    ['usuarios', 'Usuarios', 'sistema'],
    ['auditoria', 'Auditoría', 'auditoria'],
    ['migracion', 'Migración', 'sistema']
  ];
  const rolesLocales = ['DIRECTOR', 'COORDINADOR', 'APOYO', 'AUDITOR'];
  const estadoCuenta = {
    SIN_CLAVE: 'Sin código temporal', PENDIENTE: 'Pendiente de activación',
    ACTIVO: 'Activa', DESACTIVADO: 'Desactivada'
  };

  function valor(etiqueta, contenido) {
    return `<div><dt>${html(etiqueta)}</dt><dd>${html(contenido)}</dd></div>`;
  }

  async function sistema(panel, actual) {
    const datos = await api('admin.estado');
    if (!actual()) return;
    panel.innerHTML = `<h2>Sistema</h2><dl class="detalle">
      ${valor('Versión', datos.version)}
      ${valor('Entorno', datos.entorno)}
      ${valor('Acceso', 'Cuentas de DTIC y Google para la cuenta propietaria')}
      ${valor('Correlativo', datos.correlativoConfigurado ? 'Configurado' : 'Pendiente de verificar')}
      </dl>`;
  }

  function entorno(panel) {
    const pruebas = DTIC.sistema()?.entorno === 'PRUEBAS';
    panel.innerHTML = `<h2>Entorno de pruebas</h2>
      <p class="alerta ${pruebas ? 'alerta-aviso' : 'alerta-info'}">${pruebas
        ? 'Esta sesión trabaja con registros ficticios y almacenamiento de pruebas.'
        : 'Esta sesión está en Producción. El entorno de pruebas se abre en su implementación separada.'}</p>
      ${pruebas && DTIC.usuario()?.propietario === true ? `
        <section class="apilado">
          <h3>Activar Producción</h3>
          <p>Se creará un libro separado para Producción. Los registros y la numeración ficticios quedarán en Pruebas. Al terminar, se cerrará esta sesión y deberá volver a entrar.</p>
          <form class="rejilla" id="form-activar-produccion">
            <div><label class="etiqueta" for="produccion-anio">Año del correlativo</label>
              <input class="campo" id="produccion-anio" name="anio" type="number" min="2000" max="9999" step="1" value="2026" required></div>
            <div><label class="etiqueta" for="produccion-ultimo">Último oficio emitido</label>
              <input class="campo" id="produccion-ultimo" name="ultimo" type="number" min="0" step="1" value="715" aria-describedby="corte-produccion" required></div>
            <p class="nota ancho" id="corte-produccion">El historial registra el 715. Verifique el valor antes de activar. El siguiente número se asignará al aprobar el primer oficio de Producción.</p>
            <div class="ancho"><label class="etiqueta" for="produccion-firmante">Nombre del firmante</label>
              <input class="campo" id="produccion-firmante" name="firmante" maxlength="160" required></div>
            <div class="ancho"><label class="etiqueta" for="produccion-confirmacion">Escriba ACTIVAR PRODUCCION para confirmar</label>
              <input class="campo" id="produccion-confirmacion" name="confirmacion" pattern="ACTIVAR PRODUCCION" maxlength="18" autocomplete="off" required></div>
            <div class="acciones ancho"><button class="btn btn-prim" type="submit">Activar Producción</button></div>
          </form>
        </section>` : ''}`;
    const formulario = $('#form-activar-produccion', panel);
    formulario?.addEventListener('submit', (e) => {
      e.preventDefault();
      const campos = new FormData(formulario);
      const firmante = String(campos.get('firmante') || '').trim();
      if (!firmante) {
        mensaje('Indique el nombre del firmante.', 'error');
        $('#produccion-firmante', formulario).focus();
        return;
      }
      const datos = { anio: Number(campos.get('anio')), ultimo: Number(campos.get('ultimo')), firmante,
        confirmacion: campos.get('confirmacion') };
      ocupar(e.submitter || $('button[type="submit"]', formulario), async () => {
        let resultado;
        try {
          resultado = await api('admin.activarProduccion', datos, { escritura: true, sinReintento: true });
        } catch (error) {
          if (error.codigo !== 'CONEXION') throw error;
          volverAEntrar('Activación pendiente de comprobar',
            'No se recibió confirmación del servidor. Vuelva a entrar y compruebe el entorno activo antes de intentar otra activación.');
          return;
        }
        const proximo = resultado?.proximoCorrelativo;
        const detalle = Number.isInteger(proximo) ? ` El próximo oficio será el ${proximo}.` : '';
        volverAEntrar('Producción activada', `El libro de Producción está activo.${detalle} Vuelva a iniciar sesión para continuar.`);
      });
    });
  }

  function volverAEntrar(titulo, detalle) {
    const dialogo = modal(titulo, `<p>${html(detalle)}</p>`, [
      { texto: 'Volver a iniciar sesión', clase: 'btn-prim', alHacer: (d) => d.close() }
    ]);
    dialogo.addEventListener('close', () => location.reload(), { once: true });
  }

  function editarUsuario(cuenta, actualizar) {
    const campo = (id, etiqueta, valor, limite, atributo = '') =>
      `<div><label class="etiqueta" for="${id}">${etiqueta}</label>
        <input class="campo" id="${id}" name="${id}" value="${html(valor)}" maxlength="${limite}" ${atributo} required></div>`;
    const contenido = `<form class="rejilla" autocomplete="off">
      ${campo('usuario', 'Usuario', cuenta?.usuario, 40, 'pattern="[A-Za-z0-9][A-Za-z0-9._\\-]{2,39}" minlength="3" autocapitalize="none"')}
      <div><label class="etiqueta" for="rol-usuario">Rol</label>
        <select class="campo" id="rol-usuario" name="rol" required><option value="">Seleccione un rol</option>${rolesLocales.map((rol) =>
          `<option value="${rol}" ${cuenta?.rol === rol ? 'selected' : ''}>${DTIC.roles[rol]}</option>`).join('')}</select></div>
      ${campo('nombre', 'Nombre', cuenta?.nombre, 80)}
      ${campo('apellido', 'Apellido', cuenta?.apellido, 80)}
      <p class="nota ancho">El usuario admite de 3 a 40 letras sin acentos, números, puntos, guiones y guiones bajos. Debe comenzar por una letra o un número.</p>
      <label class="check ancho"><input name="activo" type="checkbox" ${cuenta?.activo !== false ? 'checked' : ''}> Cuenta habilitada</label>
      ${cuenta ? '<p class="nota ancho">Cambiar el usuario, el rol o la habilitación cierra las sesiones vigentes de esta cuenta.</p>' : ''}
    </form>`;
    const dialogo = modal(cuenta ? 'Editar usuario' : 'Nuevo usuario', contenido, [
      { texto: 'Cancelar', alHacer: (d) => d.close() },
      { texto: 'Guardar usuario', clase: 'btn-prim', alHacer: (d) => $('form', d).requestSubmit() }
    ]);
    const form = $('form', dialogo);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const datos = { ...Object.fromEntries(new FormData(form)), activo: form.elements.activo.checked };
      if (cuenta) datos.id = cuenta.id;
      ocupar($('.btn-prim', dialogo), async () => {
        await api('admin.usuarioGuardar', datos, { escritura: true, sinReintento: true });
        dialogo.close();
        mensaje(cuenta ? 'Usuario actualizado.' : 'Usuario creado. Puede emitir un código temporal para activarlo.');
        await actualizar();
      });
    });
  }

  function vencimiento(valor) {
    const instante = new Date(valor);
    return Number.isNaN(instante.getTime()) ? 'Sin fecha informada' :
      new Intl.DateTimeFormat('es-VE', { timeZone: 'America/Caracas', dateStyle: 'short', timeStyle: 'short' }).format(instante);
  }

  function mostrarCodigo(resultado) {
    const dialogo = modal('Código temporal de DTIC', `
      <p>Comparta el código en privado con la persona titular de la cuenta. El código se muestra una sola vez y vence después de usarse o al llegar su fecha de vencimiento.</p>
      <dl class="detalle"><div><dt>Usuario</dt><dd id="usuario-clave"></dd></div><div><dt>Vencimiento</dt><dd id="vence-clave"></dd></div></dl>
      <code id="clave-temporal" class="clave-temporal" tabindex="0"></code>`, [
      { texto: 'Entendido', clase: 'btn-prim', alHacer: (d) => d.close() }
    ]);
    const codigo = $('#clave-temporal', dialogo);
    codigo.textContent = resultado.clave_temporal;
    $('#usuario-clave', dialogo).textContent = resultado.usuario;
    $('#vence-clave', dialogo).textContent = vencimiento(resultado.vencimiento);
    dialogo.addEventListener('close', () => {
      codigo.textContent = '';
    }, { once: true });
  }

  function gestionarAcceso(tipo, cuenta, actualizar) {
    const revocar = tipo === 'cerrar';
    const titulo = revocar ? 'Cerrar sesiones del usuario' : cuenta.estado === 'ACTIVO' ? 'Restablecer acceso' : 'Emitir código temporal';
    const descripcion = revocar ? 'La persona deberá entrar nuevamente con su contraseña.' :
      'El nuevo código reemplazará el acceso anterior y se cerrarán las sesiones vigentes. Entregue el código de un solo uso en privado.';
    modal(titulo, `<p>${html(cuenta.usuario)} · ${descripcion}</p>`, [
      { texto: 'Cancelar', alHacer: (d) => d.close() },
      { texto: titulo, clase: 'btn-prim', alHacer: (d, boton) => ocupar(boton, async () => {
        const accion = revocar ? 'admin.cerrarSesiones' : 'admin.claveTemporal';
        const resultado = await api(accion, { id: cuenta.id }, { escritura: true, sinReintento: true });
        d.close();
        if (revocar) mensaje('Se cerraron las sesiones del usuario.');
        else if (typeof resultado?.clave_temporal === 'string' && resultado.clave_temporal) mostrarCodigo(resultado);
        else mensaje('El servidor no entregó el código. Revise el estado de la cuenta antes de emitir otro.', 'aviso');
        await actualizar();
      }) }
    ]);
  }

  async function usuarios(panel, actual) {
    const { usuarios: cuentas } = await api('admin.usuarios');
    if (!actual()) return;
    panel.innerHTML = `<header class="encabezado">
      <div><h2>Usuarios</h2><p class="suave">Cuentas operativas de DTIC y sus permisos.</p></div>
      <button class="btn btn-prim" id="nuevo-usuario" type="button">Nuevo usuario</button>
      </header>
      <div class="tabla-env"><table class="tabla">
        <caption class="sr-only">Usuarios de DTIC</caption>
        <thead><tr><th scope="col">Usuario</th><th scope="col">Nombre</th><th scope="col">Rol</th><th scope="col">Estado</th>
          <th scope="col" class="acciones-fila">Acciones</th></tr></thead>
        <tbody>${cuentas.map((c, i) => `<tr><td>${html(c.usuario)}</td><td>${html([c.nombre, c.apellido].filter(Boolean).join(' '))}</td>
          <td>${html(DTIC.roles[c.rol] || c.rol)}</td><td>${html(estadoCuenta[c.estado] || c.estado)}</td>
          <td class="acciones-fila"><div class="acciones">
            <button class="btn btn-chico" type="button" data-cuenta="${i}" data-accion="editar" aria-label="Editar a ${html(c.usuario)}">Editar</button>
            <button class="btn btn-chico" type="button" data-cuenta="${i}" data-accion="emitir"
              aria-label="${c.estado === 'ACTIVO' ? 'Restablecer acceso de' : 'Emitir código para'} ${html(c.usuario)}" ${c.activo ? '' : 'disabled'}>${c.estado === 'ACTIVO' ? 'Restablecer acceso' : 'Emitir código'}</button>
            <button class="btn btn-chico" type="button" data-cuenta="${i}" data-accion="cerrar" aria-label="Cerrar sesiones de ${html(c.usuario)}">Cerrar sesiones</button>
          </div></td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Aún no hay cuentas operativas.</td></tr>'}
        </tbody></table></div>`;
    const actualizar = () => usuarios(panel, actual);
    $('#nuevo-usuario', panel).addEventListener('click', () => editarUsuario(null, actualizar));
    for (const boton of panel.querySelectorAll('[data-cuenta]')) {
      boton.addEventListener('click', () => {
        const cuenta = cuentas[Number(boton.dataset.cuenta)];
        if (!cuenta) return;
        if (boton.dataset.accion === 'editar') editarUsuario(cuenta, actualizar);
        else gestionarAcceso(boton.dataset.accion, cuenta, actualizar);
      });
    }
  }

  function migracion(panel, actual) {
    const puedeImportar = DTIC.usuario()?.propietario === true && DTIC.sistema()?.entorno === 'PRODUCCION';
    panel.innerHTML = `<h2>Migración</h2>
      <p>El archivo histórico se incorpora por lotes revisados. Los registros disponibles se consultan desde Correspondencia.</p>
      ${puedeImportar ? `<section class="apilado">
        <h3>Importar historial Q4 de 2026</h3>
        <p>La importación incorpora los datos de entradas y salidas que figuran en el libro. Los documentos originales permanecen en Drive y se incorporan por separado.</p>
        <form class="apilado" id="form-historico">
          <div><label class="etiqueta" for="historial-identificador">Enlace o ID del Google Sheets del historial</label>
            <input class="campo" id="historial-identificador" name="identificador" maxlength="2000" autocomplete="off" required></div>
          <div class="acciones"><button class="btn btn-prim" type="submit">Importar historial Q4</button></div>
        </form>
        <div id="resultado-historico" aria-live="polite"></div>
      </section>` : ''}`;
    const formulario = $('#form-historico', panel);
    formulario?.addEventListener('submit', (e) => {
      e.preventDefault();
      const identificador = String(new FormData(formulario).get('identificador') || '').trim();
      if (!identificador) {
        mensaje('Indique el enlace o el ID del Google Sheets.', 'error');
        $('#historial-identificador', formulario).focus();
        return;
      }
      ocupar(e.submitter || $('button[type="submit"]', formulario), async () => {
        const datos = await api('admin.importarHistoricoQ4', { identificador }, { escritura: true, sinReintento: true });
        if (!actual()) return;
        $('#resultado-historico', panel).innerHTML = `<dl class="detalle alerta alerta-ok">
          ${valor('Entradas', datos.entradas)}${valor('Salidas', datos.salidas)}
          ${valor('Omitidos', datos.omitidos)}${valor('Total', datos.total)}
          </dl>`;
      });
    });
  }

  function editarDestinatario(opcion, actualizar) {
    const contenido = `<form class="apilado">
      <div><label for="cat-direccion" class="etiqueta">Dirección o dependencia</label><input class="campo" id="cat-direccion" name="direccion" required maxlength="160" value="${html(opcion.direccion)}"></div>
      <div><label for="cat-persona" class="etiqueta">Responsable</label><input class="campo" id="cat-persona" name="responsable" required maxlength="160" value="${html(opcion.responsable)}"></div>
      <div><label for="cat-cargo" class="etiqueta">Cargo</label><input class="campo" id="cat-cargo" name="cargo" maxlength="160" value="${html(opcion.cargo)}"></div>
      <label class="check"><input type="checkbox" name="activo" ${opcion.activo === false ? '' : 'checked'}> Disponible para nuevos oficios</label>
    </form>`;
    const dialogo = modal('Editar destinatario', contenido, [
      { texto: 'Cancelar', alHacer: (d) => d.close() },
      { texto: 'Guardar', clase: 'btn-prim', alHacer: (d) => $('form', d).requestSubmit() }
    ]);
    const form = $('form', dialogo);
    let pendiente;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const datos = { ...Object.fromEntries(new FormData(form)), id: opcion.id, activo: form.elements.activo.checked };
      const clave = JSON.stringify(datos);
      if (!pendiente || pendiente.clave !== clave) pendiente = { clave, id: DTIC.idSolicitud() };
      ocupar($('.btn-prim', dialogo), async () => {
        await api('catalogos.guardar', datos, { escritura: true, idSolicitud: pendiente.id });
        dialogo.close();
        mensaje('Destinatario actualizado.');
        await actualizar();
      });
    });
  }

  async function config(panel, actual) {
    const { destinatarios, categorias } = await api('catalogos.listar');
    if (!actual()) return;
    const tieneGestion = permiso('catalogos.gestionar');
    panel.innerHTML = `
      <header class="encabezado"><div><h2>Catálogo de destinatarios</h2><p class="suave">Direcciones y responsables que se pueden seleccionar al redactar un oficio.</p></div>
        ${permiso('catalogos.agregar') ? '<button class="btn btn-prim" id="nuevo-destinatario" type="button">Añadir destinatario</button>' : ''}
      </header>
      <div class="tabla-env"><table class="tabla">
        <caption class="sr-only">Direcciones y responsables</caption>
        <thead><tr><th scope="col">Dirección</th><th scope="col">Responsable</th><th scope="col">Cargo</th><th scope="col">Estado</th>
          ${tieneGestion ? '<th scope="col" class="acciones-fila">Acciones</th>' : ''}</tr></thead>
        <tbody>${destinatarios.map((d) => `<tr><td>${html(d.direccion)}</td><td>${html(d.responsable)}</td><td>${html(d.cargo || '—')}</td>
          <td>${d.activo === false ? 'Inactivo' : 'Disponible'}</td>
          ${tieneGestion ? `<td class="acciones-fila"><button class="btn btn-chico" type="button" data-editar="${html(d.id)}">Editar</button></td>` : ''}</tr>`).join('') ||
          `<tr><td colspan="${tieneGestion ? 5 : 4}" class="vacio">Todavía no hay destinatarios.</td></tr>`}</tbody></table></div>
      <div><h3>Tipos de oficio</h3><p class="suave">${categorias.map((c) => html(c.nombre)).join(' · ')}</p></div>`;
    const actualizar = () => config(panel, actual);
    $('#nuevo-destinatario', panel)?.addEventListener('click', () => window.DTICCatalogoDestinatarios.nuevo(actualizar));
    panel.querySelectorAll('[data-editar]').forEach((boton) => boton.addEventListener('click', () => {
      const opcion = destinatarios.find((d) => d.id === boton.dataset.editar);
      if (opcion) editarDestinatario(opcion, actualizar);
    }));
  }

  async function auditoria(panel, actual, pagina = 1) {
    const { registros, total, limite } = await api('admin.auditoria', { pagina, limite: 25 });
    if (!actual()) return;
    panel.innerHTML = `<h2>Auditoría</h2>
      <div class="tabla-env"><table class="tabla"><caption class="sr-only">Eventos de auditoría de DTIC</caption>
        <thead><tr><th scope="col">Fecha</th><th scope="col">Acción</th><th scope="col">Autor</th><th scope="col">Registro</th></tr></thead>
        <tbody>${registros.map((r) => `<tr><td>${html(fecha(r.fecha))}</td><td>${html(r.accion)}</td><td>${html(r.autor || r.autorId)}</td><td>${html(r.registroId || '—')}</td></tr>`).join('') ||
          '<tr><td colspan="4" class="vacio">Aún no hay eventos de auditoría.</td></tr>'}</tbody>
      </table></div>
      <div class="paginacion"><span class="suave">${html(total)} eventos</span>
        <button class="btn btn-chico" id="ant-auditoria" type="button" ${pagina === 1 ? 'disabled' : ''}>Anterior</button>
        <button class="btn btn-chico" id="sig-auditoria" type="button" ${pagina * limite >= total ? 'disabled' : ''}>Siguiente</button>
      </div>`;
    for (const [id, paso] of [['#ant-auditoria', -1], ['#sig-auditoria', 1]]) {
      $(id, panel).addEventListener('click', (e) => ocupar(e.currentTarget, () => auditoria(panel, actual, pagina + paso)));
    }
  }

  const pantallas = { sistema, entorno, config, usuarios, auditoria, migracion };

  function administrar(contenedor, actual) {
    const disponibles = paneles.filter(([id, , acceso]) =>
      permiso(acceso) && (id !== 'usuarios' || DTIC.usuario()?.rol === 'SUPERADMIN'));
    const consulta = new URLSearchParams(location.hash.split('?')[1]);
    const elegido = disponibles.find(([id]) => id === consulta.get('tab'))?.[0] || disponibles[0]?.[0];
    if (!elegido) return;
    contenedor.innerHTML = `<section class="apilado">
      <header class="encabezado"><div><h1 class="titulo-pagina">Administración</h1><p class="suave">Estado del módulo, catálogos y auditoría.</p></div></header>
      <nav class="pestanas" aria-label="Opciones de Administración">${disponibles.map(([id, nombre]) =>
        `<a class="pestana" href="#administracion?tab=${id}" ${id === elegido ? 'aria-current="page"' : ''}>${nombre}</a>`).join('')}</nav>
      <section class="tarjeta panel-admin apilado" id="panel-admin"><p role="status">Cargando…</p></section>
    </section>`;
    return pantallas[elegido]($('#panel-admin', contenedor), actual);
  }

  async function tablero(contenedor, actual) {
    contenedor.innerHTML = `<section class="apilado">
      <header class="encabezado"><div><h1 class="titulo-pagina">Panel</h1><p class="suave">Resumen operativo de Correspondencia.</p></div></header>
      <div id="totales-panel" class="cards"><p role="status">Cargando resumen…</p></div>
    </section>`;
    const conteos = await Promise.all([
      ['Entradas registradas', { tipo: 'ENTRADA' }],
      ['Salidas registradas', { tipo: 'SALIDA' }],
      ['Pendientes de aprobación', { tipo: 'SALIDA', estado: 'PENDIENTE_APROBACION' }],
      ['Por imprimir', { tipo: 'SALIDA', estado: 'POR_IMPRIMIR' }]
    ].map(async ([etiqueta, condiciones]) => [etiqueta, (await api('correspondencia.listar', { pagina: 1, limite: 1, ...condiciones })).total]));
    if (!actual()) return;
    $('#totales-panel', contenedor).innerHTML = conteos.map(([etiqueta, total]) => `<div class="tarjeta"><div class="kpi-etiqueta">${html(etiqueta)}</div><div class="kpi-valor">${html(total)}</div></div>`).join('');
  }

  DTIC.registrar('panel', { titulo: 'Panel', icono: 'panel', visible: () => permiso('ver') && ['SUPERADMIN', 'DIRECTOR', 'AUDITOR'].includes(DTIC.usuario()?.rol), montar: tablero });
  DTIC.registrar('administracion', { titulo: 'Administración', icono: 'ajustes', visible: () => ['sistema', 'catalogos.ver', 'auditoria'].some(permiso), montar: administrar });
})();
