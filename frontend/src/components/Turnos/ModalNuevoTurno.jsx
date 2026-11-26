import React, { useState, useEffect } from 'react';
import { supabase } from '../../config/supabase.js';
import { usePermisos } from '../../hooks/usePermisos';

function obtenerFechaLocalHoy() {
    const ahora = new Date();
    const anio = ahora.getFullYear();
    const mes = String(ahora.getMonth() + 1).padStart(2, '0');
    const dia = String(ahora.getDate()).padStart(2, '0');
    return `${anio}-${mes}-${dia}`;
}

function ModalNuevoTurno({ isOpen, onClose, onTurnoCreado, fechaSeleccionada }) {
    const { tienePermiso, loadingPermisos } = usePermisos();

    const [profesionales, setProfesionales] = useState([]);
    const [profesionalesNoDisponibles, setProfesionalesNoDisponibles] = useState([]);

    const [dniInput, setDniInput] = useState('');
    const [pacienteEncontrado, setPacienteEncontrado] = useState(null);
    const [buscandoDni, setBuscandoDni] = useState(false);

    const [profesionalId, setProfesionalId] = useState('');
    const [fecha, setFecha] = useState('');
    const [hora, setHora] = useState('09:00');
    const [permitirSabado, setPermitirSabado] = useState(false);

    const [turnoTomado, setTurnoTomado] = useState(false);
    const [permitirSobreturno, setPermitirSobreturno] = useState(false);

    const [motivo, setMotivo] = useState('');
    const [loading, setLoading] = useState(false);
    const [mensajeAlerta, setMensajeAlerta] = useState(null);

    const cerrarModalLimpio = () => {
        setTurnoTomado(false);
        setPermitirSobreturno(false);
        setProfesionalId('');
        setPacienteEncontrado(null);
        setDniInput('');
        setMotivo('');
        setPermitirSabado(false);
        setMensajeAlerta(null);
        onClose();
    };

    useEffect(() => {
        if (!isOpen) {
            setTurnoTomado(false);
            setPermitirSobreturno(false);
            setMensajeAlerta(null);
            return;
        }

        const hoyStr = obtenerFechaLocalHoy();
        let fechaActual = hoyStr;
        let horaActual = '09:00';

        if (fechaSeleccionada) {
            const [f, h] = fechaSeleccionada.split('T');
            if (f) fechaActual = f;
            if (h) horaActual = h.slice(0, 5);
        }

        if (fechaActual < hoyStr) {
            fechaActual = hoyStr;
        }

        setTurnoTomado(false);
        setPermitirSobreturno(false);
        setMensajeAlerta(null);
        setFecha(fechaActual);
        setHora(horaActual);
        setDniInput('');
        setPacienteEncontrado(null);
        setProfesionalId('');
        setMotivo('');
        setPermitirSabado(false);
        cargarDatosAuxiliares(fechaActual);
    }, [isOpen, fechaSeleccionada]);

    useEffect(() => {
        if (isOpen && fecha && profesionales.length > 0) {
            verificarDisponibilidadProfesionales(fecha);
            validarDiaFinDeSemana(fecha);
        }
    }, [isOpen, fecha, profesionales, permitirSabado]);

    useEffect(() => {
        let cancelado = false;

        const comprobarTurnoTomado = async () => {
            if (!isOpen || !profesionalId || !fecha || !hora) {
                if (!cancelado) {
                    setTurnoTomado(false);
                    setPermitirSobreturno(false);
                }
                return;
            }

            const fechaHoraCompleta = `${fecha}T${hora}:00`;
            try {
                const { data, error } = await supabase
                    .from('turnos')
                    .select('id, pacientes (nombre, apellido)')
                    .eq('profesional_id', profesionalId)
                    .eq('fecha_hora', fechaHoraCompleta)
                    .neq('estado', 'cancelado');

                if (error) throw error;
                if (cancelado) return;

                if (data && data.length > 0) {
                    setTurnoTomado(true);
                } else {
                    setTurnoTomado(false);
                    setPermitirSobreturno(false);
                }
            } catch (err) {
                if (!cancelado) {
                    console.error('Error al comprobar disponibilidad del turno:', err.message);
                }
            }
        };

        comprobarTurnoTomado();

        return () => {
            cancelado = true;
        };
    }, [isOpen, profesionalId, fecha, hora]);

    const validarDiaFinDeSemana = (fechaStr) => {
        if (!fechaStr) return;
        const [anio, mes, dia] = fechaStr.split('-');
        const fechaObj = new Date(Number(anio), Number(mes) - 1, Number(dia));
        const diaSemana = fechaObj.getDay();

        if (diaSemana === 0) {
            setMensajeAlerta({
                texto: 'Los días domingo están bloqueados para evitar errores en la agenda. No se pueden dar turnos este día.',
                tipo: 'error'
            });
        } else if (diaSemana === 6 && !permitirSabado) {
            setMensajeAlerta({
                texto: 'Los días sábado se encuentran bloqueados por defecto. Si hay profesionales asignados, habilite la casilla de excepción abajo.',
                tipo: 'error'
            });
        } else {
            setMensajeAlerta(prev =>
                prev && prev.texto && (prev.texto.includes('domingo') || prev.texto.includes('sábado')) ? null : prev
            );
        }
    };

    const cargarDatosAuxiliares = async (fechaConsulta) => {
        try {
            const { data: dataProfesionales, error: errProfesionales } = await supabase
                .from('profesionales')
                .select('id, nombre, apellido, especialidad');
            if (errProfesionales) throw errProfesionales;
            setProfesionales(dataProfesionales || []);

            await verificarDisponibilidadProfesionales(fechaConsulta, dataProfesionales || []);
        } catch (err) {
            console.error('Error al cargar datos para el turno:', err.message);
        }
    };

    const handleValidarDni = async (e) => {
        e.preventDefault();
        setMensajeAlerta(null);

        if (!dniInput.trim()) {
            setMensajeAlerta({ texto: 'Por favor ingrese un número de DNI para buscar.', tipo: 'error' });
            return;
        }

        setBuscandoDni(true);
        try {
            const { data, error } = await supabase
                .from('pacientes')
                .select('id, nombre, apellido, dni')
                .eq('dni', dniInput.trim())
                .single();

            if (error || !data) {
                setPacienteEncontrado(null);
                setMensajeAlerta({
                    texto: 'No se encontró ningún paciente registrado con ese DNI.',
                    tipo: 'error'
                });
            } else {
                setPacienteEncontrado(data);
                setMensajeAlerta({
                    texto: `Paciente validado: ${data.nombre} ${data.apellido}`,
                    tipo: 'success'
                });
            }
        } catch (err) {
            console.error('Error al buscar paciente por DNI:', err.message);
            setPacienteEncontrado(null);
            setMensajeAlerta({ texto: 'No se encontró un paciente con el DNI ingresado.', tipo: 'error' });
        } finally {
            setBuscandoDni(false);
        }
    };

    const verificarDisponibilidadProfesionales = async (fechaObj, listaProf = profesionales) => {
        try {
            const { data: licencias, error: errLicencias } = await supabase
                .from('eventos_calendario')
                .select('profesional_id, titulo, fecha_inicio, fecha_fin')
                .lte('fecha_inicio', fechaObj)
                .gte('fecha_fin', fechaObj)
                .not('profesional_id', 'is', null);

            if (errLicencias) throw errLicencias;

            const noDisponibles = (licencias || []).map(lic => {
                const prof = listaProf.find(p => p.id === lic.profesional_id);
                const fIni = lic.fecha_inicio ? lic.fecha_inicio.split('T')[0] : '';
                const fFin = lic.fecha_fin ? lic.fecha_fin.split('T')[0] : '';
                const fIniFmt = fIni ? new Date(fIni + 'T00:00:00').toLocaleDateString() : '';
                const fFinFmt = fFin ? new Date(fFin + 'T00:00:00').toLocaleDateString() : '';

                return {
                    id: lic.profesional_id,
                    nombreCompleto: prof ? `Dr./a ${prof.nombre} ${prof.apellido} (${prof.especialidad})` : 'Profesional',
                    motivo: lic.titulo || 'Licencia / Vacaciones',
                    desde: fIniFmt,
                    hasta: fFinFmt
                };
            });

            setProfesionalesNoDisponibles(noDisponibles);
        } catch (err) {
            console.error('Error al verificar disponibilidad de profesionales:', err.message);
        }
    };

    const validarDisponibilidadHoraria = async (profId, fechaSeleccionada, horaSeleccionada) => {
        const dias = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
        const [anio, mes, dia] = fechaSeleccionada.split('-');
        const fechaObj = new Date(Number(anio), Number(mes) - 1, Number(dia));
        const nombreDia = dias[fechaObj.getDay()];

        const { data, error } = await supabase
            .from('disponibilidad_profesionales')
            .select('*')
            .eq('profesional_id', profId)
            .eq('dia_semana', nombreDia)
            .single();

        if (error || !data) {
            return { disponible: false, mensaje: `El profesional no atiende los días ${nombreDia}.` };
        }

        const horaInicio = data.hora_inicio.slice(0, 5);
        const horaFin = data.hora_fin.slice(0, 5);

        if (horaSeleccionada < horaInicio || horaSeleccionada >= horaFin) {
            return {
                disponible: false,
                mensaje: `Fuera de horario de atención. El profesional atiende de ${horaInicio} a ${horaFin} hs.`
            };
        }

        return { disponible: true };
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setMensajeAlerta(null);

        if (turnoTomado && !permitirSobreturno) {
            setMensajeAlerta({
                texto: 'Turno tomado: marque la casilla de sobreturno si desea asignar un turno adicional en este horario.',
                tipo: 'error'
            });
            return;
        }

        const ahora = new Date();
        const fechaHoraIngresada = new Date(`${fecha}T${hora}:00`);

        if (fechaHoraIngresada < ahora) {
            setMensajeAlerta({
                texto: 'No se pueden agendar turnos en fechas u horarios anteriores al momento actual.',
                tipo: 'error'
            });
            return;
        }

        const [anio, mes, dia] = fecha.split('-');
        const fechaObj = new Date(Number(anio), Number(mes) - 1, Number(dia));
        const diaSemana = fechaObj.getDay();

        if (diaSemana === 0) {
            setMensajeAlerta({ texto: 'No se pueden agendar turnos los días domingo.', tipo: 'error' });
            return;
        }
        if (diaSemana === 6 && !permitirSabado) {
            setMensajeAlerta({ texto: 'Los días sábado están bloqueados. Habilite la excepción si hay profesionales disponibles.', tipo: 'error' });
            return;
        }

        if (!loadingPermisos && !tienePermiso('carga_turnos')) {
            setMensajeAlerta({ texto: 'No cuentas con permisos para agendar nuevos turnos.', tipo: 'error' });
            return;
        }

        if (!pacienteEncontrado) {
            setMensajeAlerta({ texto: 'Debe validar un DNI de paciente existente antes de agendar.', tipo: 'error' });
            return;
        }

        if (!profesionalId || !fecha || !hora) {
            setMensajeAlerta({ texto: 'Por favor completa los campos obligatorios.', tipo: 'error' });
            return;
        }

        setLoading(true);
        try {
            const fechaHoraCompleta = `${fecha}T${hora}:00`;

            const { data: turnosPacienteMismoHorario, error: errPacienteHorario } = await supabase
                .from('turnos')
                .select(`
                    id,
                    profesionales (nombre, apellido)
                `)
                .eq('paciente_id', pacienteEncontrado.id)
                .eq('fecha_hora', fechaHoraCompleta)
                .neq('estado', 'cancelado');

            if (errPacienteHorario) throw errPacienteHorario;

            if (turnosPacienteMismoHorario && turnosPacienteMismoHorario.length > 0) {
                const profAsignado = turnosPacienteMismoHorario[0].profesionales
                    ? `Dr./a. ${turnosPacienteMismoHorario[0].profesionales.apellido}`
                    : 'otro profesional';

                setMensajeAlerta({
                    texto: `Conflicto de horario: el paciente ${pacienteEncontrado.nombre} ${pacienteEncontrado.apellido} ya tiene un turno agendado en este mismo horario (${hora} hs) con ${profAsignado}.`,
                    tipo: 'error'
                });
                setLoading(false);
                return;
            }

            const { data: licencias, error: errLicencias } = await supabase
                .from('eventos_calendario')
                .select('*')
                .eq('profesional_id', profesionalId)
                .lte('fecha_inicio', fecha)
                .gte('fecha_fin', fecha);

            if (errLicencias) throw errLicencias;

            if (licencias && licencias.length > 0) {
                setMensajeAlerta({
                    texto: 'El profesional seleccionado no se encuentra disponible en esta fecha por licencia o vacaciones.',
                    tipo: 'error'
                });
                setLoading(false);
                return;
            }

            const validacionHoraria = await validarDisponibilidadHoraria(profesionalId, fecha, hora);
            if (!validacionHoraria.disponible) {
                setMensajeAlerta({ texto: validacionHoraria.mensaje, tipo: 'error' });
                setLoading(false);
                return;
            }

            const { data: turnosExistentes, error: errTurnosExistentes } = await supabase
                .from('turnos')
                .select('id')
                .eq('profesional_id', profesionalId)
                .eq('fecha_hora', fechaHoraCompleta)
                .neq('estado', 'cancelado');

            if (errTurnosExistentes) throw errTurnosExistentes;

            if (turnosExistentes && turnosExistentes.length > 0 && !permitirSobreturno) {
                setTurnoTomado(true);
                setLoading(false);
                return;
            }

            const motivoFinal = permitirSobreturno
                ? `[SOBRETURNO] ${motivo || 'Consulta general'}`
                : (motivo || 'Consulta general');

            const nuevoTurno = {
                paciente_id: pacienteEncontrado.id,
                profesional_id: profesionalId,
                fecha_hora: fechaHoraCompleta,
                motivo: motivoFinal,
                estado: 'pendiente'
            };

            const { error } = await supabase.from('turnos').insert([nuevoTurno]);
            if (error) throw error;

            onTurnoCreado();
            cerrarModalLimpio();
        } catch (err) {
            console.error('Error al guardar el turno:', err.message);
            setMensajeAlerta({ texto: 'Hubo un error al crear el turno: ' + err.message, tipo: 'error' });
        } finally {
            setLoading(false);
        }
    };

    if (!isOpen) return null;

    const [anioSel, mesSel, diaSel] = fecha ? fecha.split('-') : [0, 0, 0];
    const esSabadoSeleccionado = fecha ? new Date(Number(anioSel), Number(mesSel) - 1, Number(diaSel)).getDay() === 6 : false;
    const esDomingoSeleccionado = fecha ? new Date(Number(anioSel), Number(mesSel) - 1, Number(diaSel)).getDay() === 0 : false;
    const turnoBloqueadoPorFinDeSemana = esDomingoSeleccionado || (esSabadoSeleccionado && !permitirSabado);

    const hoyStr = obtenerFechaLocalHoy();

    const horasDisponibles = [
        '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
        '12:00', '12:30', '13:00', '13:30', '14:00', '14:30',
        '15:00', '15:30', '16:00', '16:30', '17:00', '17:30',
        '18:00', '18:30', '19:00'
    ];

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 z-50 overflow-y-auto">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg border border-gray-100 overflow-hidden my-auto max-h-[90vh] flex flex-col">

                <div className="px-5 py-4 border-b border-gray-100 flex justify-between items-center bg-white sticky top-0 z-10">
                    <h3 className="text-base sm:text-lg font-bold text-gray-800">Nuevo Turno Médico</h3>
                    <button
                        type="button"
                        onClick={cerrarModalLimpio}
                        className="text-gray-400 hover:text-gray-600 text-2xl font-bold cursor-pointer p-1 leading-none"
                    >
                        &times;
                    </button>
                </div>

                <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-sm flex-1">
                    {turnoTomado && (
                        <div className="p-3 rounded-xl text-xs border bg-amber-50 text-amber-900 border-amber-300 space-y-2">
                            <div className="font-bold">
                                Turno tomado: este horario ({hora} hs) ya está reservado con el profesional seleccionado.
                            </div>
                            <label className="flex items-center space-x-2 cursor-pointer font-semibold">
                                <input
                                    type="checkbox"
                                    checked={permitirSobreturno}
                                    onChange={(e) => setPermitirSobreturno(e.target.checked)}
                                    className="rounded border-amber-400 text-terracota-600 focus:ring-terracota-500 h-4 w-4 cursor-pointer"
                                />
                                <span>Habilitar sobreturno en este horario</span>
                            </label>
                        </div>
                    )}

                    {mensajeAlerta && (
                        <div className={`p-3 rounded-xl text-xs font-medium border flex justify-between items-center ${
                            mensajeAlerta.tipo === 'error'
                                ? 'bg-red-50 text-red-700 border-red-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}>
                            <span>{mensajeAlerta.texto}</span>
                            <button
                                type="button"
                                onClick={() => setMensajeAlerta(null)}
                                className="text-current font-bold ml-2 hover:opacity-70 cursor-pointer text-base"
                            >
                                &times;
                            </button>
                        </div>
                    )}

                    <form onSubmit={handleSubmit} id="form-nuevo-turno" className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">Fecha *</label>
                                <input
                                    type="date"
                                    min={hoyStr}
                                    className="w-full border border-gray-300 px-3 py-2 rounded-lg text-sm outline-none focus:ring-2 focus:ring-terracota-500 bg-white"
                                    value={fecha}
                                    onChange={(e) => setFecha(e.target.value)}
                                    required
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-gray-600 mb-1">Hora (9 a 19 hs) *</label>
                                <select
                                    className="w-full border border-gray-300 px-3 py-2 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-terracota-500"
                                    value={hora}
                                    onChange={(e) => setHora(e.target.value)}
                                    required
                                >
                                    {horasDisponibles.map(h => (
                                        <option key={h} value={h}>{h} hs</option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {esSabadoSeleccionado && (
                            <div className="bg-amber-50 border border-amber-200 p-3 rounded-xl flex items-center space-x-2">
                                <input
                                    type="checkbox"
                                    id="excepcionSabado"
                                    checked={permitirSabado}
                                    onChange={(e) => setPermitirSabado(e.target.checked)}
                                    className="rounded border-gray-300 text-terracota-600 focus:ring-terracota-500 h-4 w-4 cursor-pointer"
                                />
                                <label htmlFor="excepcionSabado" className="text-xs font-medium text-amber-900 cursor-pointer">
                                    Permitir atención en día Sábado (excepción por profesionales activos)
                                </label>
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">DNI del Paciente *</label>
                            <div className="flex flex-col sm:flex-row gap-2">
                                <input
                                    type="text"
                                    className="w-full border border-gray-300 px-3 py-2 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-terracota-500"
                                    placeholder="Ingrese número de DNI..."
                                    value={dniInput}
                                    onChange={(e) => {
                                        setDniInput(e.target.value);
                                        if (pacienteEncontrado) {
                                            setPacienteEncontrado(null);
                                            setMensajeAlerta(null);
                                        }
                                    }}
                                />
                                <button
                                    type="button"
                                    onClick={handleValidarDni}
                                    disabled={buscandoDni}
                                    className="bg-gray-800 hover:bg-gray-900 text-white px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap w-full sm:w-auto text-center"
                                >
                                    {buscandoDni ? 'Buscando...' : 'Validar DNI'}
                                </button>
                            </div>
                        </div>

                        {pacienteEncontrado ? (
                            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-900 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                                <div>
                                    <span className="font-semibold block">Paciente Validado Correctamente:</span>
                                    <span className="text-sm font-bold">{pacienteEncontrado.nombre} {pacienteEncontrado.apellido}</span>
                                    <span className="block text-gray-600">DNI: {pacienteEncontrado.dni}</span>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setPacienteEncontrado(null);
                                        setDniInput('');
                                        setMensajeAlerta(null);
                                    }}
                                    className="text-red-600 hover:underline font-medium text-xs cursor-pointer self-end sm:self-auto"
                                >
                                    Cambiar
                                </button>
                            </div>
                        ) : (
                            <div className="bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs text-gray-500 italic">
                                Ingrese el DNI y presione &quot;Validar DNI&quot; para habilitar la asignación del turno.
                            </div>
                        )}

                        <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">Profesional *</label>
                            <select
                                className="w-full border border-gray-300 px-3 py-2 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-terracota-500"
                                value={profesionalId}
                                onChange={(e) => setProfesionalId(e.target.value)}
                                required
                            >
                                <option value="">Seleccione un profesional...</option>
                                {profesionales.map(pr => {
                                    const noDisp = profesionalesNoDisponibles.some(nd => nd.id === pr.id);
                                    return (
                                        <option key={pr.id} value={pr.id} disabled={noDisp}>
                                            Dr./a. {pr.nombre} {pr.apellido} ({pr.especialidad}) {noDisp ? '[De licencia]' : ''}
                                        </option>
                                    );
                                })}
                            </select>
                        </div>

                        <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-3 text-xs space-y-1.5">
                            <span className="font-semibold text-amber-900 block flex items-center gap-1">
                                <span>Profesionales ausentes en esta fecha:</span>
                            </span>
                            {profesionalesNoDisponibles.length === 0 ? (
                                <p className="text-amber-700/80 italic">Todos los profesionales están disponibles en esta fecha.</p>
                            ) : (
                                <ul className="space-y-1.5 max-h-24 overflow-y-auto pr-1">
                                    {profesionalesNoDisponibles.map((item, index) => (
                                        <li key={index} className="bg-white/80 p-2 rounded-lg border border-amber-100 flex flex-col">
                                            <span className="font-bold text-gray-800">{item.nombreClient || item.nombreCompleto}</span>
                                            <span className="text-gray-500 text-xs">
                                                {item.motivo} ({item.desde} al {item.hasta})
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>

                        <div>
                            <label className="block text-xs font-medium text-gray-600 mb-1">Motivo / Observaciones</label>
                            <input
                                type="text"
                                className="w-full border border-gray-300 px-3 py-2 rounded-lg text-sm outline-none focus:ring-2 focus:ring-terracota-500"
                                placeholder="Ej. Control anual, dolor general..."
                                value={motivo}
                                onChange={(e) => setMotivo(e.target.value)}
                            />
                        </div>
                    </form>
                </div>

                <div className="px-5 py-3.5 bg-gray-50 border-t border-gray-100 flex flex-col-reverse sm:flex-row justify-end gap-2">
                    <button
                        type="button"
                        onClick={cerrarModalLimpio}
                        className="w-full sm:w-auto px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-700 hover:bg-gray-100 cursor-pointer font-medium text-center transition-colors"
                    >
                        Cancelar
                    </button>
                    <button
                        type="submit"
                        form="form-nuevo-turno"
                        disabled={
                            loading ||
                            (turnoTomado && !permitirSobreturno) ||
                            turnoBloqueadoPorFinDeSemana ||
                            !pacienteEncontrado ||
                            (!loadingPermisos && !tienePermiso('carga_turnos'))
                        }
                        className="w-full sm:w-auto px-5 py-2 bg-terracota-500 text-white rounded-lg text-sm hover:bg-terracota-600 disabled:opacity-50 cursor-pointer font-medium text-center transition-colors shadow-sm"
                    >
                        {loading ? 'Guardando...' : permitirSobreturno ? 'Agendar Sobreturno' : 'Agendar Turno'}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default ModalNuevoTurno;