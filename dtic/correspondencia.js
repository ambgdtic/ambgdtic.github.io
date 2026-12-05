'use strict';

(() => {
  const { $, api, html, ico, fecha, hoy, permiso, modal, mensaje, ocupar } = DTIC;
  const estados = {
    NO_INICIADA: 'No iniciada', EN_CURSO: 'En curso', PENDIENTE_APROBACION: 'Pendiente de aprobación',
    POR_IMPRIMIR: 'Por imprimir', TERMINADO: 'Terminado', FALTA_RESPUESTA: 'Falta respuesta', CANCELADO: 'Cancelado'
  };
  const tipos = { ENTRADA: 'Entrada', SALIDA: 'Salida' };
  const colores = {
    EN_CURSO: 'info', PENDIENTE_APROBACION: 'aviso', POR_IMPRIMIR: 'aviso',
    TERMINADO: 'ok', FALTA_RESPUESTA: 'aviso', CANCELADO: 'peligro'
  };
  const etiquetaAccion = {
    editar: 'Editar', previsualizar: 'Vista previa', enviar: 'Enviar a revisión',
    aprobar: 'Aprobar para imprimir', imprimir: 'Imprimir oficio', terminar: 'Marcar terminado',
    recibir: 'Registrar recepción', anular: 'Anular', estado: 'Cambiar estado'
  };
  const etiquetaAuditoria = {
    CREAR: 'Registro creado', EDITAR: 'Cambios guardados', ENVIAR: 'Enviado a revisión',
    APROBAR: 'Aprobado para impresión', TERMINAR: 'Firma y sello confirmados',
    RECIBIR: 'Recepción confirmada', ANULAR: 'Anulado', ESTADO: 'Estado actualizado'
  };
  let catalogos = null;
  let filtros = {};

  function etiquetaCategoria(id) {
    return catalogos?.categorias?.find((categoria) => categoria.id === id)?.nombre || id || '—';
  }

  function etiquetaEstado(valor) {
    return estados[valor] || valor || '—';
  }

  function numero(registro) {
    return registro.referencia || registro.numero || '—';
  }

  function contraparte(registro) {
    if (registro.tipo === 'ENTRADA') return registro.remitente;
    return [registro.destinatario, registro.destinatarioResponsable].filter(Boolean).join(' · ');
  }

  async function cargarCatalogos() {
    if (permiso('catalogos.ver')) catalogos = await api('catalogos.listar');
    return catalogos || { categorias: [], destinatarios: [] };
  }

  function formField(id, etiqueta, campo, clase = '') {
    return `<div class="${clase}"><label for="${id}" class="etiqueta">${etiqueta}</label>${campo}</div>`;
  }

  function input(id, etiqueta, valor, { tipo = 'text', requerido = false, limite, nombre = id, clase = '' } = {}) {
    return formField(id, etiqueta, `<input id="${id}" name="${nombre}" value="${html(valor)}" class="campo" type="${tipo}"
      ${requerido ? 'required' : ''} ${limite ? `maxlength="${limite}"` : ''}>`, clase);
  }

  function opcionesDestinatario(datos, seleccionado) {
    const grupos = new Map();
    const ordenar = (a, b) => a.direccion.localeCompare(b.direccion, 'es') || a.responsable.localeCompare(b.responsable, 'es');
    for (const opcion of [...(datos.destinatarios || [])].sort(ordenar)) {
      if (opcion.activo === false && opcion.id !== seleccionado) continue;
      const grupo = grupos.get(opcion.direccion) || [];
      grupo.push(opcion);
      grupos.set(opcion.direccion, grupo);
    }
    return '<option value="">Seleccione un destinatario</option>' + [...grupos].map(([direccion, opciones]) =>
      `<optgroup label="${html(direccion)}">${opciones.map((opcion) =>
        `<option value="${html(opcion.id)}" ${opcion.id === seleccionado ? 'selected' : ''}>${html(direccion)} (${html(opcion.responsable)})${opcion.activo === false ? ' · Inactivo' : ''}</option>`).join('')}</optgroup>`
    ).join('');
  }

  function nuevoDestinatario(alAgregar) {
    const dialogo = modal('Añadir destinatario', `
      <form id="form-destinatario" class="apilado">
        ${input('direccion-cat', 'Dirección o dependencia', '', { requerido: true, limite: 160, nombre: 'direccion' })}
        ${input('responsable-cat', 'Responsable', '', { requerido: true, limite: 160, nombre: 'responsable' })}
        ${input('cargo-cat', 'Cargo', '', { limite: 160, nombre: 'cargo' })}
        <p class="nota">El destinatario aparecerá agrupado bajo su dirección.</p>
      </form>`, [
        { texto: 'Cancelar', alHacer: (d) => d.close() },
        { texto: 'Añadir destinatario', clase: 'btn-prim', alHacer: (d) => $('form', d).requestSubmit() }
      ]);
    const form = $('form', dialogo);
    let pendiente;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const datos = Object.fromEntries(new FormData(form));
      const clave = JSON.stringify(datos);
      if (!pendiente || pendiente.clave !== clave) pendiente = { clave, id: DTIC.idSolicitud() };
      const boton = $('.btn-prim', dialogo);
      ocupar(boton, async () => {
        const resultado = await api('catalogos.agregar', datos, { escritura: true, idSolicitud: pendiente.id });
        dialogo.close();
        mensaje('Destinatario añadido.');
        await alAgregar(resultado);
      });
    });
  }

  async function editor(tipo, registro, actualizar) {
    const datosCatalogo = tipo === 'SALIDA' ? await cargarCatalogos() : null;
    const salida = tipo === 'SALIDA';
    const nombreAccion = registro ? 'Guardar cambios' : salida ? 'Guardar borrador' : 'Guardar entrada';
    const contenido = `<form id="form-oficio" class="rejilla">
      ${input('of-fecha', 'Fecha', registro?.fecha || hoy(), { tipo: 'date', requerido: true, nombre: 'fecha' })}
      ${salida ? formField('of-categoria', 'Tipo de oficio', `<select class="campo" name="categoria" id="of-categoria" required>
        <option value="">Seleccione un tipo</option>
        ${(datosCatalogo.categorias || []).map((c) => `<option value="${html(c.id)}" ${registro?.categoria === c.id ? 'selected' : ''}>${html(c.nombre)}</option>`).join('')}
      </select>`) : input('of-referencia', 'Referencia recibida', registro?.referencia, { requerido: true, limite: 120, nombre: 'referencia' })}
      ${salida ? formField('of-destinatario', 'Dirección y responsable', `<div class="apilado">
        <select class="campo" id="of-destinatario" name="destinatarioId" required>${opcionesDestinatario(datosCatalogo, registro?.destinatarioId)}</select>
        ${permiso('catalogos.agregar') ? '<div><button class="btn btn-chico" id="agregar-destinatario" type="button">Añadir destinatario</button></div>' : ''}
      </div>`, 'ancho') : input('of-remitente', 'Remitente', registro?.remitente, { requerido: true, limite: 180, nombre: 'remitente', clase: 'ancho' })}
      ${input('of-asunto', 'Asunto', registro?.asunto, { requerido: true, limite: 200, nombre: 'asunto', clase: 'ancho' })}
      ${formField('of-cuerpo', salida ? 'Cuerpo del oficio' : 'Descripción', `<textarea class="campo" name="cuerpo" id="of-cuerpo" rows="6" maxlength="16000"
       ${salida && DTIC.usuario().rol === 'DIRECTOR' ? 'required' : ''}>${html(registro?.cuerpo)}</textarea>`, 'ancho')}
      ${salida ? '<p class="nota ancho">El sistema añade el membrete, el saludo, el cierre y el bloque de firma.</p>' : ''}
    </form>`;
    const titulo = registro ? 'Editar oficio' : salida ? 'Redactar oficio' : 'Registrar entrada';
    const dialogo = modal(titulo, contenido, [
      { texto: 'Cancelar', alHacer: (d) => d.close() },
      { texto: nombreAccion, clase: 'btn-prim', alHacer: (d) => $('form', d).requestSubmit() }
    ]);
    const form = $('form', dialogo);
    let pendiente;
    $('#agregar-destinatario', dialogo)?.addEventListener('click', () => nuevoDestinatario(async (resultado) => {
      const actual = $('#of-destinatario', dialogo);
      const anterior = actual.value;
      const opciones = await cargarCatalogos();
      if (!actual.isConnected) return;
      actual.innerHTML = opcionesDestinatario(opciones, resultado?.id || resultado?.destinatario?.id || anterior);
      actual.focus();
    }));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const campos = Object.fromEntries(new FormData(form));
      const datos = { ...campos, tipo };
      if (registro) Object.assign(datos, { id: registro.id, revision: registro.revision });
      const clave = JSON.stringify(datos);
      if (!pendiente || pendiente.clave !== clave) pendiente = { clave, id: DTIC.idSolicitud() };
      ocupar($('.btn-prim', dialogo), async () => {
        const resultado = await api('correspondencia.guardar', datos, { escritura: true, idSolicitud: pendiente.id });
        dialogo.close();
        mensaje(salida ? 'Oficio guardado.' : 'Entrada guardada.');
        await actualizar();
        if (resultado?.id) await detalle(resultado.id, actualizar);
      });
    });
  }

  function visor(datos, oficial) {
    const dialogo = modal(oficial ? 'Documento aprobado' : 'Vista previa', '<iframe class="visor" title="Vista del oficio" sandbox="allow-same-origin allow-modals"></iframe>', [
      { texto: 'Cerrar', alHacer: (d) => d.close() },
      ...(oficial ? [{ texto: 'Imprimir', clase: 'btn-prim', alHacer: (d) => {
        const marco = $('iframe', d);
        marco.contentWindow.focus();
        marco.contentWindow.print();
      } }] : [])
    ]);
    const marco = $('iframe', dialogo);
    // La impresión se aísla del documento principal. Los datos provienen de una respuesta autorizada.
    const restriccion = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:">';
    const fuente = String(datos?.html || '');
    marco.srcdoc = /^<!doctype html>\s*<html[^>]*>/i.test(fuente)
      ? fuente.replace(/^<!doctype html>\s*<html[^>]*>/i, (etiqueta) => etiqueta + restriccion)
      : '<!doctype html><html>' + restriccion + fuente + '</html>';
  }

  function camposConfirmacion(accion, registro) {
    if (accion === 'anular') {
      return formField('motivo', 'Motivo de anulación', '<textarea class="campo" id="motivo" name="motivo" rows="3" required maxlength="500"></textarea>');
    }
    if (accion === 'terminar') return `
      <p>Confirme que el oficio fue firmado y sellado.</p>
      <label class="check"><input type="checkbox" name="firmado" required> Firmado</label>
      <label class="check"><input type="checkbox" name="sellado" required> Sellado</label>`;
    if (accion === 'recibir') return `
      <label class="check"><input type="checkbox" name="recibido" ${registro.recibido ? 'checked' : ''}> Recibido por el destinatario</label>
      ${input('recepcion-fecha', 'Fecha de recepción (opcional)', registro.fechaRecepcion, { tipo: 'date', nombre: 'fechaRecepcion' })}`;
    if (accion === 'estado') return formField('estado-entrada', 'Estado de la entrada', `
      <select id="estado-entrada" name="estado" class="campo" required>
        ${['NO_INICIADA', 'EN_CURSO', 'TERMINADO', 'FALTA_RESPUESTA'].map((estado) => `<option value="${estado}"
          ${registro.estado === estado ? 'selected' : ''}>${estados[estado]}</option>`).join('')}
      </select>`);
    if (accion === 'aprobar') return '<p>Se habilitará la impresión de la versión aprobada y se avisará al Coordinador.</p>';
    return '<p>El oficio quedará disponible para que el Director lo revise.</p>';
  }

  function confirmar(accion, registro, dialogoDetalle, actualizar) {
    const titulo = etiquetaAccion[accion];
    const dialogo = modal(titulo, `<form class="apilado">${camposConfirmacion(accion, registro)}</form>`, [
      { texto: 'Volver', alHacer: (d) => d.close() },
      { texto: titulo, clase: 'btn-prim', alHacer: (d) => $('form', d).requestSubmit() }
    ]);
    let pendiente;
    $('form', dialogo).addEventListener('submit', (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      const datos = { ...Object.fromEntries(new FormData(form)), id: registro.id, revision: registro.revision };
      for (const campo of ['recibido', 'firmado', 'sellado']) {
        if (form.elements.namedItem(campo)) datos[campo] = form.elements.namedItem(campo).checked;
      }
      const clave = JSON.stringify(datos);
      if (!pendiente || pendiente.clave !== clave) pendiente = { clave, id: DTIC.idSolicitud() };
      ocupar($('.btn-prim', dialogo), async () => {
        await api(`correspondencia.${accion}`, datos, { escritura: true, idSolicitud: pendiente.id });
        dialogo.close();
        if (dialogoDetalle.open) dialogoDetalle.close();
        mensaje('Correspondencia actualizada.');
        await actualizar();
      });
    });
  }

  async function detalle(id, actualizar) {
    const datos = await api('correspondencia.detalle', { id });
    const acciones = new Set(datos.acciones || []);
    const ficha = [
      ['Tipo', tipos[datos.tipo] || datos.tipo], ['Fecha', fecha(datos.fecha)],
      ['Número o referencia', numero(datos)], ['Estado', etiquetaEstado(datos.estado)],
      ['Asunto', datos.asunto], [datos.tipo === 'ENTRADA' ? 'Remitente' : 'Destinatario', contraparte(datos)],
      ...(datos.destinatarioCargo ? [['Cargo', datos.destinatarioCargo]] : []),
      ...(typeof datos.recibido === 'boolean' ? [['Recepción', datos.recibido ? `Recibido${datos.fechaRecepcion ? ` el ${fecha(datos.fechaRecepcion)}` : ''}` : 'Pendiente de confirmar']] : [])
    ];
    const contenido = `
      <dl class="detalle">${ficha.map(([etiqueta, valor]) => `<div><dt>${html(etiqueta)}</dt><dd>${html(valor || '—')}</dd></div>`).join('')}</dl>
      ${datos.cuerpo ? `<section class="apilado"><h3>Cuerpo o descripción</h3><p class="cuerpo-oficio">${html(datos.cuerpo)}</p></section>` : ''}
      ${datos.alertaImpresion ? '<div class="alerta alerta-ok">Oficio aprobado. Está listo para imprimir.</div>' : ''}
      ${datos.historial?.length ? `<section class="apilado"><h3>Historial de cambios</h3><ul class="historial">
        ${datos.historial.map((e) => `<li>${html(fecha(e.fecha || e.cuando))} · ${html(etiquetaAuditoria[e.accion] || e.accion)} · ${html(e.autor || e.actorNombre || e.autorId)}${e.detalle?.motivo ? ` · ${html(e.detalle.motivo)}` : ''}</li>`).join('')}
      </ul></section>` : ''}
      ${acciones.has('anular') ? '<div><button type="button" class="btn btn-peligro" id="anular-oficio">Anular</button></div>' : ''}`;
    const orden = ['previsualizar', 'editar', 'estado', 'recibir', 'enviar', 'aprobar', 'imprimir', 'terminar'];
    const visibles = orden.filter((accion) => acciones.has(accion));
    const prioridad = ['enviar', 'aprobar', 'imprimir', 'terminar', 'estado'].find((accion) => visibles.includes(accion));
    const botones = visibles.map((accion) => ({
      texto: etiquetaAccion[accion], clase: accion === prioridad ? 'btn-prim' : '',
      alHacer: (dialogo, boton) => {
        if (accion === 'editar') {
          dialogo.close();
          ocupar(boton, () => editor(datos.tipo, datos, actualizar));
        } else if (accion === 'previsualizar' || accion === 'imprimir') {
          ocupar(boton, async () => visor(await api(accion === 'imprimir' ? 'correspondencia.documento' : 'correspondencia.previsualizar', { id }), accion === 'imprimir'));
        } else {
          confirmar(accion, datos, dialogo, actualizar);
        }
      }
    }));
    const dialogo = modal(datos.tipo === 'ENTRADA' ? 'Detalle de entrada' : 'Detalle de oficio', contenido, botones);
    $('#anular-oficio', dialogo)?.addEventListener('click', () => confirmar('anular', datos, dialogo, actualizar));
  }

  function celda(valor) {
    const texto = String(valor ?? '');
    const seguro = /^[\s\uFEFF]*[=+\-@]/.test(texto) || /^[\t\r\n]/.test(texto) ? "'" + texto : texto;
    return '"' + seguro.replaceAll('"', '""') + '"';
  }

  async function exportar() {
    const respuesta = await api('correspondencia.exportar', filtros);
    const registros = Array.isArray(respuesta) ? respuesta : respuesta.registros || [];
    const cabecera = ['Tipo', 'Número o referencia', 'Fecha', 'Asunto', 'Dirección / remitente', 'Estado', 'Recibido'];
    const filas = registros.map((r) => [tipos[r.tipo], numero(r), fecha(r.fecha), r.asunto, contraparte(r), etiquetaEstado(r.estado), r.recibido ? 'Sí' : 'No']);
    const contenido = [cabecera, ...filas].map((fila) => fila.map(celda).join(';')).join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', contenido], { type: 'text/csv;charset=utf-8' }));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = 'dtic-correspondencia.csv';
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function montar(contenedor, actual) {
    catalogos = null;
    filtros = { tipo: '', estado: '', busqueda: '', pagina: 1, limite: 20, orden: { campo: 'fecha', direccion: 'desc' } };
    contenedor.innerHTML = `<section class="apilado">
      <header class="encabezado"><div><h1 class="titulo-pagina">Correspondencia</h1>
        <p class="suave">Entradas, salidas y seguimiento de oficios de DTIC.</p></div>
        <div class="acciones">
          ${permiso('exportar') ? '<button type="button" class="btn" id="exportar">Exportar</button>' : ''}
          ${permiso('crear') ? '<button type="button" class="btn" id="nueva-entrada">Registrar entrada</button><button type="button" class="btn btn-prim" id="redactar">Redactar oficio</button>' : ''}
        </div>
      </header>
      <div id="alertas-correspondencia" aria-live="polite" hidden></div>
      <section class="tarjeta" aria-label="Listado de correspondencia">
        <div class="filtros">
          ${formField('buscar-oficio', 'Buscar oficio', '<input id="buscar-oficio" class="campo" type="search" placeholder="Número, asunto o destinatario">', 'buscar')}
          ${formField('filtrar-tipo', 'Tipo', '<select class="campo" id="filtrar-tipo"><option value="">Todos</option><option value="ENTRADA">Entrada</option><option value="SALIDA">Salida</option></select>')}
          ${formField('filtrar-estado', 'Estado', `<select class="campo" id="filtrar-estado"><option value="">Todos</option>
            ${Object.entries(estados).map(([id, nombre]) => `<option value="${id}">${nombre}</option>`).join('')}</select>`)}
        </div>
        <p class="progreso" id="progreso" aria-live="polite"></p>
        <div class="tabla-env"><table class="tabla">
          <caption class="sr-only">Oficios de entrada y salida</caption>
          <thead><tr><th scope="col"><button class="ordenar" type="button" data-orden="fecha">Fecha ${ico('ordenar')}</button></th>
            <th scope="col"><button class="ordenar" type="button" data-orden="numero">Número ${ico('ordenar')}</button></th>
            <th scope="col">Tipo</th><th scope="col"><button class="ordenar" type="button" data-orden="asunto">Asunto ${ico('ordenar')}</button></th>
            <th scope="col">Destinatario / remitente</th><th scope="col">Estado</th><th scope="col" class="acciones-fila">Acciones</th>
          </tr></thead>
          <tbody id="oficios"><tr><td colspan="7" class="vacio">Cargando oficios…</td></tr></tbody>
        </table></div>
        <div class="paginacion">
          <span id="rango" class="suave" aria-live="polite"></span>
          <button class="btn btn-chico" id="pagina-anterior" type="button" disabled>Anterior</button>
          <button class="btn btn-chico" id="pagina-siguiente" type="button" disabled>Siguiente</button>
        </div>
      </section></section>`;
    let consulta = 0;
    let espera;
    let cargado = false;
    let paqueteAlertas;
    const filtroEstado = $('#filtrar-estado', contenedor);
    const cuerpo = $('#oficios', contenedor);
    const progreso = $('#progreso', contenedor);
    const anterior = $('#pagina-anterior', contenedor);
    const siguiente = $('#pagina-siguiente', contenedor);

    function abrirDetalle(e) {
      const abrir = e.target.closest('[data-abrir]');
      if (abrir && permiso('detalle')) ocupar(abrir, () => detalle(abrir.dataset.abrir, actualizar));
    }

    cuerpo.addEventListener('click', abrirDetalle);

    async function actualizarAlertas() {
      if (DTIC.usuario()?.rol !== 'COORDINADOR') return;
      const area = $('#alertas-correspondencia', contenedor);
      try {
        const { registros, total } = await api('correspondencia.alertas');
        if (!actual()) return;
        const paquete = JSON.stringify(registros || []);
        if (paquete === paqueteAlertas) return;
        paqueteAlertas = paquete;
        area.hidden = !total;
        if (total) {
          area.className = 'alerta alerta-ok apilado';
          area.innerHTML = `<strong>${html(total)} ${total === 1 ? 'oficio listo para imprimir' : 'oficios listos para imprimir'}</strong>
            <div class="acciones">${(registros || []).slice(0, 4).map((r) =>
              `<button class="btn btn-chico" type="button" data-abrir="${html(r.id)}">${html(numero(r))} · ${html(r.asunto)}</button>`).join('')}</div>`;
        }
      } catch { /* El listado principal sigue operativo. */ }
    }
    $('#alertas-correspondencia', contenedor).addEventListener('click', abrirDetalle);

    async function cargar() {
      const secuencia = ++consulta;
      progreso.textContent = cargado ? 'Actualizando listado…' : 'Consultando oficios…';
      try {
        const resultado = await api('correspondencia.listar', filtros);
        if (!actual() || secuencia !== consulta) return;
        const registros = resultado.registros || [];
        const total = Number(resultado.total || 0);
        if (total && !registros.length && filtros.pagina > 1) {
          filtros.pagina -= 1;
          return cargar();
        }
        cargado = true;
        progreso.textContent = '';
        cuerpo.innerHTML = registros.length ? registros.map((r) => `<tr>
          <td>${html(fecha(r.fecha))}</td><td>${html(numero(r))}</td><td>${html(tipos[r.tipo] || r.tipo)}</td>
          <td><strong>${html(r.asunto || '—')}</strong>
          ${r.categoria ? `<div class="nota">${html(etiquetaCategoria(r.categoria))}</div>` : ''}</td>
          <td>${html(contraparte(r) || '—')}</td><td><span class="pill pill-${colores[r.estado] || 'neutro'}">${html(etiquetaEstado(r.estado))}</span></td>
          <td class="acciones-fila">${permiso('detalle') ? `<button type="button" class="btn btn-chico" data-abrir="${html(r.id)}">Ver oficio</button>` : '—'}</td></tr>`).join('') :
          '<tr><td colspan="7" class="vacio">No hay oficios que coincidan con los filtros.</td></tr>';
        const desde = (filtros.pagina - 1) * filtros.limite + 1;
        $('#rango', contenedor).textContent = total ? `${desde}–${desde + registros.length - 1} de ${total}` : '0 oficios';
        anterior.disabled = filtros.pagina <= 1;
        siguiente.disabled = filtros.pagina * filtros.limite >= total;
      } catch (err) {
        if (actual() && secuencia === consulta) progreso.textContent = err.message;
      }
    }

    function actualizar() {
      return Promise.all([cargar(), actualizarAlertas()]);
    }

    function filtrar() {
      filtros.pagina = 1;
      cargar();
    }

    $('#buscar-oficio', contenedor).addEventListener('input', (e) => {
      filtros.busqueda = e.target.value.trim();
      clearTimeout(espera);
      espera = setTimeout(() => { if (actual()) filtrar(); }, 250);
    });
    $('#filtrar-tipo', contenedor).addEventListener('change', (e) => {
      const tipo = e.target.value;
      const aplicables = Object.keys(estados).filter((estado) =>
        tipo === 'ENTRADA' ? !['PENDIENTE_APROBACION', 'POR_IMPRIMIR'].includes(estado) :
        tipo === 'SALIDA' ? estado !== 'FALTA_RESPUESTA' : true);
      const valor = aplicables.includes(filtros.estado) ? filtros.estado : '';
      filtroEstado.innerHTML = '<option value="">Todos</option>' + aplicables.map((estado) => `<option value="${estado}">${estados[estado]}</option>`).join('');
      filtroEstado.value = valor;
      Object.assign(filtros, { tipo, estado: valor });
      filtrar();
    });
    filtroEstado.addEventListener('change', (e) => { filtros.estado = e.target.value; filtrar(); });
    for (const boton of contenedor.querySelectorAll('[data-orden]')) {
      const th = boton.closest('th');
      if (boton.dataset.orden === filtros.orden.campo) th.setAttribute('aria-sort', 'descending');
      boton.addEventListener('click', () => {
        const campo = boton.dataset.orden;
        const direccion = filtros.orden.campo === campo && filtros.orden.direccion === 'asc' ? 'desc' : 'asc';
        filtros.orden = { campo, direccion };
        contenedor.querySelectorAll('[aria-sort]').forEach((encabezado) => encabezado.removeAttribute('aria-sort'));
        th.setAttribute('aria-sort', direccion === 'asc' ? 'ascending' : 'descending');
        filtrar();
      });
    }
    anterior.addEventListener('click', () => { filtros.pagina -= 1; cargar(); });
    siguiente.addEventListener('click', () => { filtros.pagina += 1; cargar(); });
    $('#redactar', contenedor)?.addEventListener('click', (e) => ocupar(e.currentTarget, () => editor('SALIDA', null, actualizar)));
    $('#nueva-entrada', contenedor)?.addEventListener('click', (e) => ocupar(e.currentTarget, () => editor('ENTRADA', null, actualizar)));
    $('#exportar', contenedor)?.addEventListener('click', (e) => ocupar(e.currentTarget, exportar));
    await actualizar();
    if (DTIC.usuario()?.rol === 'COORDINADOR') {
      const consultarAlertas = async () => {
        if (!actual()) return;
        if (!document.hidden) await actualizarAlertas();
        if (actual()) setTimeout(consultarAlertas, 20000);
      };
      setTimeout(consultarAlertas, 20000);
    }
  }

  DTIC.registrar('correspondencia', { titulo: 'Correspondencia', icono: 'correo', visible: () => permiso('ver'), montar });
  window.DTICCatalogoDestinatarios = Object.freeze({ nuevo: nuevoDestinatario });
})();
