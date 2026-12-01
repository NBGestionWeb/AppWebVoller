import React, { useState, useEffect } from 'react';
import Swal from 'sweetalert2';
import toast from 'react-hot-toast';
import { supabase } from '../config/supabase';
import { usePermisos } from '../hooks/usePermisos';
import ModalAudifono from '../components/Audifonos/ModalAudifono';

const IconoVer = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
    </svg>
);

const IconoEditar = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
    </svg>
);

const IconoEliminar = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
    </svg>
);

const IconoBuscar = () => (
    <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 104.5 4.5a7.5 7.5 0 0012.15 12.15z" />
    </svg>
);

function combinarObservaciones(regDer, regIzq) {
    const obsDer = (regDer?.observaciones || '').trim();
    const obsIzq = (regIzq?.observaciones || '').trim();
    if (obsDer && obsIzq) {
        return obsDer === obsIzq ? obsDer : `Derecho: ${obsDer} | Izquierdo: ${obsIzq}`;
    }
    return obsDer || obsIzq || '';
}

function agruparAudifonosPorPar(items) {
    const grupos = new Map();

    items.forEach((item) => {
        const claveGrupo = [
            item.paciente_id || item.paciente,
            (item.modelo || '').trim().toLowerCase(),
            (item.tipo_operacion || '').trim().toLowerCase(),
            (item.modalidad_entrega || '').trim().toLowerCase(),
            (item.tipo || '').trim().toLowerCase()
        ].join('|');

        if (!grupos.has(claveGrupo)) {
            grupos.set(claveGrupo, []);
        }
        grupos.get(claveGrupo).push(item);
    });

    const resultado = [];

    grupos.forEach((listaGrupo) => {
        const derechos = listaGrupo.filter(g => (g.oido || '').toLowerCase() === 'derecho');
        const izquierdos = listaGrupo.filter(g => (g.oido || '').toLowerCase() === 'izquierdo');
        const otros = listaGrupo.filter(g => {
            const o = (g.oido || '').toLowerCase();
            return o !== 'derecho' && o !== 'izquierdo';
        });

        const paresCount = Math.min(derechos.length, izquierdos.length);

        for (let i = 0; i < paresCount; i += 1) {
            const regDer = derechos[i];
            const regIzq = izquierdos[i];
            const principal = regDer || regIzq;

            const estadoDer = (regDer.estado || 'pendiente').toLowerCase();
            const estadoIzq = (regIzq.estado || 'pendiente').toLowerCase();
            const estadosUnicos = Array.from(new Set([estadoDer, estadoIzq]));

            const fechaDer = regDer.fechaEntrega || '';
            const fechaIzq = regIzq.fechaEntrega || '';

            resultado.push({
                ...principal,
                oido: 'Ambos (Derecho / Izquierdo)',
                serie: `${regDer.serie || '-'} / ${regIzq.serie || '-'}`,
                serieDerecho: regDer.serie || '',
                serieIzquierdo: regIzq.serie || '',
                fechaEntrega: fechaDer || fechaIzq,
                fechaEntregaDerecho: fechaDer,
                fechaEntregaIzquierdo: fechaIzq,
                estado: estadosUnicos.length === 1 ? estadosUnicos[0] : `${estadoDer} / ${estadoIzq}`,
                estadosAsociados: estadosUnicos,
                idsAsociados: [regDer.id, regIzq.id],
                observaciones: combinarObservaciones(regDer, regIzq),
                reparaciones: [
                    ...(Array.isArray(regDer.reparaciones) ? regDer.reparaciones : []),
                    ...(Array.isArray(regIzq.reparaciones) ? regIzq.reparaciones : [])
                ]
            });
        }

        const sobrantes = [
            ...derechos.slice(paresCount),
            ...izquierdos.slice(paresCount),
            ...otros
        ];

        sobrantes.forEach((unico) => {
            const est = (unico.estado || 'pendiente').toLowerCase();
            resultado.push({
                ...unico,
                estadosAsociados: [est],
                idsAsociados: [unico.id]
            });
        });
    });

    return resultado.sort((a, b) => {
        const fechaA = new Date(a.created_at || 0).getTime();
        const fechaB = new Date(b.created_at || 0).getTime();
        return fechaB - fechaA;
    });
}

const Audifonos = () => {
    const { tienePermiso, loadingPermisos } = usePermisos();

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [audifonoAEditar, setAudifonoAEditar] = useState(null);
    const [filtroEstado, setFiltroEstado] = useState('Todos');
    const [busquedaPaciente, setBusquedaPaciente] = useState('');
    const [audifonos, setAudifonos] = useState([]);

    const [audifonoSeleccionado, setAudifonoSeleccionado] = useState(null);
    const [isModalVerOpen, setIsModalVerOpen] = useState(false);

    const fetchAudifonos = async () => {
        const { data, error } = await supabase
            .from('audifonos')
            .select(`
                *,
                pacientes (
                    id,
                    nombre,
                    apellido,
                    dni
                )
            `)
            .order('created_at', { ascending: false });

        if (error) {
            console.error('Error al cargar audífonos:', error.message);
        } else {
            const datosMapeados = (data || []).map(item => ({
                ...item,
                paciente: item.pacientes ? `${item.pacientes.apellido} ${item.pacientes.nombre}`.trim() : 'Sin asignar',
                fechaEntrega: item.fecha_entrega ? item.fecha_entrega.split('T')[0] : ''
            }));
            setAudifonos(agruparAudifonosPorPar(datosMapeados));
        }
    };

    useEffect(() => {
        fetchAudifonos();
    }, []);

    const formatearFecha = (fechaStr) => {
        if (!fechaStr) return '';
        const partes = fechaStr.split('-');
        if (partes.length === 3) {
            const [anio, mes, dia] = partes;
            return `${dia}/${mes}/${anio}`;
        }
        return fechaStr;
    };

    const formatearFechaItem = (item) => {
        if (item.fechaEntregaDerecho || item.fechaEntregaIzquierdo) {
            const fDer = formatearFecha(item.fechaEntregaDerecho);
            const fIzq = formatearFecha(item.fechaEntregaIzquierdo);
            if (fDer && fIzq && fDer !== fIzq) {
                return `${fDer} / ${fIzq}`;
            }
            return fDer || fIzq;
        }
        return formatearFecha(item.fechaEntrega);
    };

    const handleEditClick = (audifono) => {
        if (loadingPermisos) {
            toast.loading('Cargando permisos, por favor espera...');
            return;
        }

        if (!tienePermiso('edicion_eliminacion_audifonos')) {
            Swal.fire({
                title: 'Acceso Denegado',
                text: 'No se puede editar porque no tiene los permisos necesarios.',
                icon: 'warning',
                confirmButtonColor: '#c86d51',
                confirmButtonText: 'Entendido'
            });
            toast.error('No cuentas con permisos para editar audífonos.');
            return;
        }

        setAudifonoAEditar(audifono);
        setIsModalOpen(true);
    };

    const handleDeleteClick = (item) => {
        const ids = Array.isArray(item?.idsAsociados) && item.idsAsociados.length > 0
            ? item.idsAsociados
            : [item?.id].filter(Boolean);

        if (loadingPermisos) {
            toast.loading('Cargando permisos, por favor espera...');
            return;
        }

        if (!tienePermiso('edicion_eliminacion_audifonos')) {
            Swal.fire({
                title: 'Acceso Denegado',
                text: 'No se puede eliminar porque no tiene los permisos necesarios.',
                icon: 'warning',
                confirmButtonColor: '#c86d51',
                confirmButtonText: 'Entendido'
            });
            toast.error('No cuentas con permisos para eliminar audífonos.');
            return;
        }

        Swal.fire({
            title: '¿Estás seguro?',
            text: ids.length > 1
                ? '¿Estás seguro de eliminar este registro (ambos oídos asociados)?'
                : '¿Estás seguro de eliminar este audífono?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#c86d51',
            cancelButtonColor: '#f3f4f6',
            confirmButtonText: 'Sí, eliminar',
            cancelButtonText: 'Cancelar',
            reverseButtons: true,
            customClass: {
                confirmButton: 'text-white font-medium px-4 py-2 rounded-lg',
                cancelButton: '!text-gray-700 font-medium px-4 py-2 rounded-lg'
            }
        }).then(async (result) => {
            if (result.isConfirmed) {
                const { error } = await supabase
                    .from('audifonos')
                    .delete()
                    .in('id', ids);

                if (error) {
                    Swal.fire('Error', `No se pudo eliminar el audífono: ${error.message}`, 'error');
                } else {
                    await fetchAudifonos();
                    Swal.fire('Eliminado', 'El audífono ha sido eliminado', 'success');
                }
            }
        });
    };

    const handleSaveAudifono = async (nuevoAudifono) => {
        const estadoNormalizado = nuevoAudifono.estado
            ? String(nuevoAudifono.estado).toLowerCase().trim()
            : 'pendiente';

        const oidoNormalizado = nuevoAudifono.oido
            ? String(nuevoAudifono.oido).toLowerCase().trim()
            : '';

        const fechaIso = nuevoAudifono.fechaEntrega
            ? new Date(`${String(nuevoAudifono.fechaEntrega).split('T')[0]}T12:00:00`).toISOString()
            : null;

        const baseRegistro = {
            paciente_id: nuevoAudifono.paciente_id || null,
            modelo: nuevoAudifono.modelo,
            tipo_operacion: nuevoAudifono.tipo_operacion,
            modalidad_entrega: nuevoAudifono.modalidad_entrega || null,
            tipo: nuevoAudifono.tipo,
            estado: estadoNormalizado,
            fecha_entrega: fechaIso,
            observaciones: nuevoAudifono.observaciones || null,
            reparaciones: nuevoAudifono.reparaciones || []
        };

        if (audifonoAEditar) {
            const idsEdit = Array.isArray(audifonoAEditar.idsAsociados) && audifonoAEditar.idsAsociados.length > 0
                ? audifonoAEditar.idsAsociados
                : [audifonoAEditar.id];

            if (oidoNormalizado === 'ambos' && (nuevoAudifono.serieDerecho || nuevoAudifono.serieIzquierdo)) {
                if (idsEdit.length > 1) {
                    const [id1, id2] = idsEdit;
                    const res1 = await supabase
                        .from('audifonos')
                        .update({ ...baseRegistro, oido: 'derecho', serie: (nuevoAudifono.serieDerecho || '').trim() })
                        .eq('id', id1)
                        .select();
                    const res2 = await supabase
                        .from('audifonos')
                        .update({ ...baseRegistro, oido: 'izquierdo', serie: (nuevoAudifono.serieIzquierdo || '').trim() })
                        .eq('id', id2)
                        .select();

                    if (res1.error || res2.error) {
                        const msg = res1.error?.message || res2.error?.message;
                        Swal.fire('Error', `No se pudo actualizar el registro: ${msg}`, 'error');
                        return false;
                    }
                } else {
                    const resUpd = await supabase
                        .from('audifonos')
                        .update({ ...baseRegistro, oido: 'derecho', serie: (nuevoAudifono.serieDerecho || '').trim() })
                        .eq('id', audifonoAEditar.id)
                        .select();

                    const resIns = await supabase
                        .from('audifonos')
                        .insert([{ ...baseRegistro, oido: 'izquierdo', serie: (nuevoAudifono.serieIzquierdo || '').trim() }])
                        .select();

                    if (resUpd.error || resIns.error) {
                        const msg = resUpd.error?.message || resIns.error?.message;
                        Swal.fire('Error', `No se pudo actualizar el registro: ${msg}`, 'error');
                        return false;
                    }
                }
            } else {
                const { data, error } = await supabase
                    .from('audifonos')
                    .update({
                        ...baseRegistro,
                        serie: nuevoAudifono.serie,
                        oido: oidoNormalizado
                    })
                    .eq('id', audifonoAEditar.id)
                    .select();

                if (error) {
                    console.error('Error al actualizar:', error.message);
                    Swal.fire('Error', `No se pudo actualizar el registro: ${error.message}`, 'error');
                    return false;
                }

                if (!data || data.length === 0) {
                    Swal.fire('Aviso', 'No se modificó ningún registro en la base de datos. Verifique permisos o el ID del audífono.', 'warning');
                    return false;
                }
            }
        } else {
            const registrosAInsertar =
                oidoNormalizado === 'ambos' && (nuevoAudifono.serieDerecho || nuevoAudifono.serieIzquierdo)
                    ? [
                        {
                            ...baseRegistro,
                            oido: 'derecho',
                            serie: (nuevoAudifono.serieDerecho || '').trim()
                        },
                        {
                            ...baseRegistro,
                            oido: 'izquierdo',
                            serie: (nuevoAudifono.serieIzquierdo || '').trim()
                        }
                    ]
                    : [
                        {
                            ...baseRegistro,
                            oido: oidoNormalizado,
                            serie: nuevoAudifono.serie
                        }
                    ];

            const { error } = await supabase
                .from('audifonos')
                .insert(registrosAInsertar)
                .select();

            if (error) {
                console.error('Error al insertar:', error.message);
                Swal.fire('Error', `No se pudo guardar el registro en la base de datos: ${error.message}`, 'error');
                return false;
            }
        }

        await fetchAudifonos();
        setAudifonoAEditar(null);
        setIsModalOpen(false);
        Swal.fire('¡Éxito!', 'El audífono se guardó correctamente', 'success');
        return true;
    };

    const terminoBusqueda = busquedaPaciente.trim().toLowerCase();

    const audifonosFiltrados = audifonos.filter((a) => {
        const filtroLower = filtroEstado.toLowerCase();
        const estadosItem = Array.isArray(a.estadosAsociados) && a.estadosAsociados.length > 0
            ? a.estadosAsociados
            : [(a.estado || '').toLowerCase()];

        const coincideEstado = filtroEstado === 'Todos'
            ? true
            : estadosItem.includes(filtroLower);

        if (!coincideEstado) return false;
        if (!terminoBusqueda) return true;

        const apellidoNombre = (a.paciente || '').toLowerCase();
        const dni = (a.pacientes?.dni || '').toString().toLowerCase();
        const modelo = (a.modelo || '').toLowerCase();
        const serie = (a.serie || '').toLowerCase();

        return (
            apellidoNombre.includes(terminoBusqueda) ||
            dni.includes(terminoBusqueda) ||
            modelo.includes(terminoBusqueda) ||
            serie.includes(terminoBusqueda)
        );
    });

    const getBadgeEstado = (estado) => {
        const estadoLower = estado ? estado.toLowerCase() : '';
        if (estadoLower.includes('/')) {
            return 'bg-purple-50 text-purple-700 border-purple-200';
        }
        switch (estadoLower) {
            case 'pendiente':
                return 'bg-amber-50 text-amber-700 border-amber-200';
            case 'terminado':
                return 'bg-blue-50 text-blue-700 border-blue-200';
            case 'entregado':
                return 'bg-emerald-50 text-emerald-700 border-emerald-200';
            default:
                return 'bg-gray-50 text-gray-700 border-gray-200';
        }
    };

    return (
        <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h2 className="text-2xl font-semibold text-gray-800">Gestión de Audífonos</h2>
                    <p className="text-sm text-gray-500">Administra el estado, números de serie, entregas y reparaciones de audífonos.</p>
                </div>
                <button
                    type="button"
                    onClick={() => {
                        if (loadingPermisos) {
                            toast.loading('Cargando permisos, por favor espera...');
                            return;
                        }
                        if (!tienePermiso('carga_audifonos')) {
                            toast.error('No cuentas con permisos para cargar audífonos.');
                            return;
                        }
                        setAudifonoAEditar(null);
                        setIsModalOpen(true);
                    }}
                    disabled={loadingPermisos}
                    className="w-full sm:w-auto bg-terracota-500 hover:bg-terracota-600 text-white font-medium px-4 py-2 rounded-lg transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    <span className="text-lg leading-none">+</span> Nuevo Audífono
                </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-200 pb-3">
                <div className="flex gap-2 overflow-x-auto scrollbar-none">
                    {['Todos', 'Pendiente', 'Terminado', 'Entregado'].map((tab) => (
                        <button
                            key={tab}
                            type="button"
                            onClick={() => setFiltroEstado(tab)}
                            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                                filtroEstado === tab
                                    ? 'bg-terracota-500 text-white shadow-xs'
                                    : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
                            }`}
                        >
                            {tab === 'Todos' ? 'Todos' : `${tab}s`}
                        </button>
                    ))}
                </div>

                <div className="relative w-full sm:w-72">
                    <span className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                        <IconoBuscar />
                    </span>
                    <input
                        type="text"
                        value={busquedaPaciente}
                        onChange={(e) => setBusquedaPaciente(e.target.value)}
                        placeholder="Buscar por apellido, DNI o serie..."
                        aria-label="Buscar paciente por apellido"
                        className="w-full pl-9 pr-8 py-2 text-sm bg-white border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-terracota-500 text-gray-700 placeholder-gray-400"
                    />
                    {busquedaPaciente && (
                        <button
                            type="button"
                            onClick={() => setBusquedaPaciente('')}
                            className="absolute inset-y-0 right-2.5 flex items-center text-gray-400 hover:text-gray-600 cursor-pointer text-base leading-none"
                            title="Limpiar búsqueda"
                            aria-label="Limpiar búsqueda"
                        >
                            &times;
                        </button>
                    )}
                </div>
            </div>

            <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
                {audifonosFiltrados.length > 0 ? (
                    <>
                        <div className="grid grid-cols-1 gap-4 p-4 md:hidden">
                            {audifonosFiltrados.map((item, index) => (
                                <div key={item.idsAsociados ? item.idsAsociados.join('-') : item.id} className="bg-gray-50/60 border border-gray-200 rounded-xl p-4 space-y-3 shadow-xs">
                                    <div className="flex justify-between items-start gap-2">
                                        <div>
                                            <span className="text-xs text-gray-400 font-medium">#{index + 1}</span>
                                            <h3 className="font-semibold text-gray-800 text-base">{item.paciente}</h3>
                                        </div>
                                        <span className={`px-2.5 py-1 rounded-full text-xs font-medium border capitalize ${getBadgeEstado(item.estado)}`}>
                                            {item.estado}
                                        </span>
                                    </div>

                                    <div className="grid grid-cols-2 gap-2 text-sm border-t border-gray-200/60 pt-3">
                                        <div>
                                            <span className="text-xs text-gray-500 block">Modelo</span>
                                            <span className="font-medium text-gray-800">{item.modelo}</span>
                                        </div>
                                        <div>
                                            <span className="text-xs text-gray-500 block">Operación</span>
                                            <span className="font-medium text-terracota-600">
                                                {item.tipo_operacion} {item.modalidad_entrega ? `(${item.modalidad_entrega})` : ''}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex justify-end gap-2 pt-3 border-t border-gray-200/60">
                                        <button
                                            type="button"
                                            onClick={() => { setAudifonoSeleccionado(item); setIsModalVerOpen(true); }}
                                            className="inline-flex items-center justify-center p-2 text-terracota-600 hover:text-terracota-700 hover:bg-terracota-100/70 bg-terracota-50 border border-terracota-200 rounded-lg shadow-2xs transition-colors cursor-pointer"
                                            title="Ver detalle"
                                            aria-label="Ver detalle"
                                        >
                                            <IconoVer />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleEditClick(item)}
                                            className="inline-flex items-center justify-center p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 bg-white border border-gray-200 rounded-lg shadow-2xs transition-colors cursor-pointer"
                                            title="Editar"
                                            aria-label="Editar"
                                        >
                                            <IconoEditar />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleDeleteClick(item)}
                                            className="inline-flex items-center justify-center p-2 text-red-600 hover:text-red-700 hover:bg-red-50 bg-white border border-red-200 rounded-lg shadow-2xs transition-colors cursor-pointer"
                                            title="Eliminar"
                                            aria-label="Eliminar"
                                        >
                                            <IconoEliminar />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="hidden md:block overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-gray-50 border-b border-gray-100 text-gray-600 text-sm font-semibold">
                                        <th className="py-3 px-6">#</th>
                                        <th className="py-3 px-6">Paciente</th>
                                        <th className="py-3 px-6">Modelo</th>
                                        <th className="py-3 px-6">Operación</th>
                                        <th className="py-3 px-6">Tipo / Serie</th>
                                        <th className="py-3 px-6">Oído</th>
                                        <th className="py-3 px-6">Fecha</th>
                                        <th className="py-3 px-6">Estado</th>
                                        <th className="py-3 px-6 text-end">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 text-sm">
                                    {audifonosFiltrados.map((item, index) => (
                                        <tr key={item.idsAsociados ? item.idsAsociados.join('-') : item.id} className="hover:bg-gray-50/50 transition-colors">
                                            <td className="py-4 px-6 text-gray-500">{index + 1}</td>
                                            <td className="py-4 px-6 font-medium text-gray-800">{item.paciente}</td>
                                            <td className="py-4 px-6 font-medium text-gray-800">{item.modelo}</td>
                                            <td className="py-4 px-6">
                                                <span className="font-semibold text-terracota-600">{item.tipo_operacion}</span>
                                                {item.modalidad_entrega && (
                                                    <span className="block text-xs text-gray-500">{item.modalidad_entrega}</span>
                                                )}
                                            </td>
                                            <td className="py-4 px-6">
                                                <div className="flex items-center gap-2">
                                                    <span className="bg-gray-100 text-gray-700 px-2 py-0.5 rounded-md text-xs font-medium">
                                                        {item.tipo}
                                                    </span>
                                                    <span className="text-xs text-gray-600 font-mono">{item.serie}</span>
                                                </div>
                                            </td>
                                            <td className="py-4 px-6 text-gray-600">{item.oido}</td>
                                            <td className="py-4 px-6 text-gray-600">{formatearFechaItem(item)}</td>
                                            <td className="py-4 px-6">
                                                <span className={`px-2.5 py-1 rounded-full text-xs font-medium border capitalize ${getBadgeEstado(item.estado)}`}>
                                                    {item.estado}
                                                </span>
                                            </td>
                                            <td className="py-4 px-6 text-end whitespace-nowrap">
                                                <div className="inline-flex items-center justify-end gap-1.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => { setAudifonoSeleccionado(item); setIsModalVerOpen(true); }}
                                                        className="inline-flex items-center justify-center p-2 text-terracota-600 hover:text-terracota-800 hover:bg-terracota-100/70 bg-terracota-50 border border-terracota-200 rounded-lg transition-colors cursor-pointer"
                                                        title="Ver información completa"
                                                        aria-label="Ver información completa"
                                                    >
                                                        <IconoVer />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleEditClick(item)}
                                                        className="inline-flex items-center justify-center p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-gray-200 rounded-lg transition-colors cursor-pointer"
                                                        title="Editar"
                                                        aria-label="Editar"
                                                    >
                                                        <IconoEditar />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDeleteClick(item)}
                                                        className="inline-flex items-center justify-center p-2 text-red-600 hover:text-red-800 hover:bg-red-50 border border-red-200 rounded-lg transition-colors cursor-pointer"
                                                        title="Eliminar"
                                                        aria-label="Eliminar"
                                                    >
                                                        <IconoEliminar />
                                                    </button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </>
                ) : (
                    <div className="text-center py-12 text-gray-400 px-4">
                        {terminoBusqueda
                            ? `No se encontraron audífonos que coincidan con "${busquedaPaciente}".`
                            : 'No hay audífonos registrados en esta sección.'}
                    </div>
                )}
            </div>

            <ModalAudifono
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                onSave={handleSaveAudifono}
                audifonoAEditar={audifonoAEditar}
            />

            {isModalVerOpen && audifonoSeleccionado && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
                    <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg overflow-hidden border border-gray-100 my-auto animate-in fade-in zoom-in duration-200">
                        <div className="flex justify-between items-center px-5 py-4 border-b border-gray-100 bg-terracota-500 text-white">
                            <h3 className="text-base font-bold">Detalle del Dispositivo / Audífono</h3>
                            <button
                                type="button"
                                onClick={() => setIsModalVerOpen(false)}
                                className="text-white/80 hover:text-white font-bold text-xl cursor-pointer"
                            >
                                &times;
                            </button>
                        </div>

                        <div className="p-5 space-y-4 max-h-[70vh] overflow-y-auto text-sm">
                            <div className="bg-gray-50 p-3 rounded-xl border border-gray-200 space-y-1">
                                <span className="text-[10px] font-bold text-gray-400 uppercase">Paciente Asignado</span>
                                <p className="font-semibold text-gray-800 text-base">{audifonoSeleccionado.paciente}</p>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                                    <span className="text-[10px] font-bold text-gray-400 uppercase">Modelo / Marca</span>
                                    <p className="font-medium text-gray-800">{audifonoSeleccionado.modelo}</p>
                                </div>
                                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                                    <span className="text-[10px] font-bold text-gray-400 uppercase">Tipo de Operación</span>
                                    <p className="font-medium text-terracota-600">
                                        {audifonoSeleccionado.tipo_operacion}
                                        {audifonoSeleccionado.modalidad_entrega ? ` (${audifonoSeleccionado.modalidad_entrega})` : ''}
                                    </p>
                                </div>
                            </div>

                            <div className="grid grid-cols-3 gap-3">
                                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                                    <span className="text-[10px] font-bold text-gray-400 uppercase">Tipo</span>
                                    <p className="font-medium text-gray-800">{audifonoSeleccionado.tipo}</p>
                                </div>
                                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                                    <span className="text-[10px] font-bold text-gray-400 uppercase">Nº de Serie</span>
                                    <p className="font-mono text-gray-800">{audifonoSeleccionado.serie}</p>
                                </div>
                                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                                    <span className="text-[10px] font-bold text-gray-400 uppercase">Oído</span>
                                    <p className="font-medium text-gray-800">{audifonoSeleccionado.oido}</p>
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                                    <span className="text-[10px] font-bold text-gray-400 uppercase">Fecha de Registro</span>
                                    <p className="font-medium text-gray-800">{formatearFechaItem(audifonoSeleccionado) || 'No especificada'}</p>
                                </div>
                                <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                                    <span className="text-[10px] font-bold text-gray-400 uppercase">Estado Actual</span>
                                    <p className="font-medium capitalize text-gray-800">{audifonoSeleccionado.estado}</p>
                                </div>
                            </div>

                            <div className="bg-gray-50 p-3 rounded-xl border border-gray-200 space-y-1">
                                <span className="text-[10px] font-bold text-gray-400 uppercase block">Observaciones</span>
                                <p className="text-gray-700 text-xs whitespace-pre-line">
                                    {audifonoSeleccionado.observaciones || 'Sin observaciones registradas.'}
                                </p>
                            </div>

                            <div className="border-t border-gray-200 pt-3 space-y-2">
                                <h4 className="font-bold text-gray-800 text-xs uppercase tracking-wider">
                                    🛠️ Historial de Envíos a Laboratorio ({audifonoSeleccionado.reparaciones?.length || 0})
                                </h4>

                                {(!audifonoSeleccionado.reparaciones || audifonoSeleccionado.reparaciones.length === 0) ? (
                                    <p className="text-gray-400 text-xs italic bg-gray-50 p-3 rounded-xl border border-dashed border-gray-200 text-center">
                                        Este audífono no registra envíos a laboratorio.
                                    </p>
                                ) : (
                                    <div className="space-y-2">
                                        {audifonoSeleccionado.reparaciones.map((rep, rIdx) => (
                                            <div key={rIdx} className="bg-amber-50/60 p-3 rounded-xl border border-amber-200 text-xs space-y-1">
                                                <div className="flex justify-between font-bold text-amber-900 border-b border-amber-200 pb-1">
                                                    <span>Envío #{rIdx + 1}</span>
                                                    <span>{rep.costo ? `Costo: $${rep.costo}` : 'Sin costo'}</span>
                                                </div>
                                                <p className="text-gray-700"><b>Fecha de Envío:</b> {formatearFecha(rep.fecha_envio) || 'N/D'}</p>
                                                <p className="text-gray-700"><b>Fecha de Devolución:</b> {formatearFecha(rep.fecha_devolucion) || 'Pendiente'}</p>
                                                <p className="text-gray-700"><b>Informe del Laboratorio:</b> {rep.informe || 'Sin informe registrado'}</p>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="bg-gray-50 px-5 py-3 border-t border-gray-100 flex justify-end">
                            <button
                                type="button"
                                onClick={() => setIsModalVerOpen(false)}
                                className="bg-gray-800 hover:bg-gray-700 text-white px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                            >
                                Cerrar Ventana
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Audifonos;
