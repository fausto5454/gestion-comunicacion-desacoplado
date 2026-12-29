import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
    Send,
    X,
    Megaphone,
    ChevronRight,
    Clock,
    CheckCircle,
    AlertCircle,
    Loader2,
    Trash2,
    AlertTriangle,
    Paperclip,
    Inbox,
} from 'lucide-react';
import { supabase } from '../config/supabaseClient';
import { toast, Toaster } from 'sonner';
import Select from 'react-select';

const GRADOS_SECCIONES_OPCIONES = [
    { value: '1A', label: '1° GRADO A' }, { value: '1B', label: '1° GRADO B' },
    { value: '1C', label: '1° GRADO C' }, { value: '2A', label: '2° GRADO A' },
    { value: '2B', label: '2° GRADO B' }, { value: '2C', label: '2° GRADO C' },
    { value: '3A', label: '3° GRADO A' }, { value: '3B', label: '3° GRADO B' },
    { value: '4A', label: '4° GRADO A' }, { value: '4B', label: '4° GRADO B' },
    { value: '5A', label: '5° GRADO A' }, { value: '5B', label: '5° GRADO B' },
];

const SELECT_STYLES = {
    control: (base, state) => ({
        ...base,
        minHeight: '46px',
        borderRadius: '0.875rem',
        padding: '0 6px',
        backgroundColor: '#f8fafc',
        borderColor: state.isFocused ? '#059669' : '#cbd5e1',
        color: '#0f172a',
        fontSize: '13px',
        fontWeight: 600,
        boxShadow: state.isFocused ? '0 0 0 3px rgba(5, 150, 105, 0.14)' : 'none',
        '&:hover': { borderColor: '#059669', backgroundColor: '#ffffff' },
    }),
    singleValue: (base) => ({ ...base, color: '#0f172a' }),
    input: (base) => ({ ...base, color: '#0f172a' }),
    placeholder: (base) => ({ ...base, color: '#64748b' }),
    menu: (base) => ({
        ...base,
        borderRadius: '1rem',
        overflow: 'hidden',
        backgroundColor: '#ffffff',
        border: '1px solid #e2e8f0',
        boxShadow: '0 14px 28px -10px rgba(15, 23, 42, 0.14)',
        zIndex: 50,
    }),
    groupHeading: (base) => ({
        ...base,
        fontSize: '10px',
        fontWeight: 800,
        letterSpacing: '0.08em',
        color: '#0284c7',
        textTransform: 'uppercase',
        padding: '8px 14px 4px',
        backgroundColor: '#f0f9ff',
    }),
    option: (base, { isFocused, isSelected }) => ({
        ...base,
        backgroundColor: isSelected ? '#d1fae5' : isFocused ? '#f0fdf4' : '#ffffff',
        color: isSelected ? '#065f46' : '#1e293b',
        padding: '9px 14px',
        fontSize: '12px',
        fontWeight: isSelected ? 700 : 500,
        cursor: 'pointer',
    }),
};

const ComunicacionesPage = ({ session }) => {
    const userId = session?.user?.id;

    const [usuarios, setUsuarios] = useState([]);
    const [loading, setLoading] = useState(false);
    const [tab, setTab] = useState('recibidos');
    const [msgDetalle, setMsgDetalle] = useState(null);
    const [form, setForm] = useState({
        titulo: '',
        mensaje: '',
        prioridad: 'Normal',
        destinatario_id: '',
        identificador_destino: '',
        grado_destino: '',
        seccion_destino: '',
    });
    const [archivo, setArchivo] = useState(null);
    const [userRol, setUserRol] = useState(null);
    const [userSeccion, setUserSeccion] = useState(null);
    const [userGrado, setUserGrado] = useState(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [showConfirm, setShowConfirm] = useState(false);
    const [confirmText, setConfirmText] = useState('');
    const [esDifusionGlobal, setEsDifusionGlobal] = useState(false);
    const [mensajesRecibidos, setMensajesRecibidos] = useState([]);
    const [mensajesEnviados, setMensajesEnviados] = useState([]);
    const [usuarioSeleccionado, setUsuarioSeleccionado] = useState(null);
    const [opcionesSelect, setOpcionesSelect] = useState([]);

    const fileInputRef = useRef(null);
    const selectRef = useRef(null);

    const esModoGrado = !esDifusionGlobal && !form.destinatario_id;

    const formatFecha = (fechaRaw, extendido = false) => {
        if (!fechaRaw) return '';
        const fecha = new Date(fechaRaw);
        const opciones = {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: true,
        };
        const formateada = fecha.toLocaleString('es-ES', opciones).toUpperCase();
        return extendido ? formateada : formateada.replace(',', ' •');
    };

    useEffect(() => {
        const estructuraOpciones = [
            {
                label: 'Difusión institucional',
                options: [{ value: 'GENERAL', label: 'GENERAL (Toda la I.E.)' }],
            },
            {
                label: 'Grados y secciones',
                options: GRADOS_SECCIONES_OPCIONES,
            },
            ...(usuarios.length > 0
                ? [
                    {
                        label: 'Usuarios individuales',
                        options: usuarios
                            .filter((u) => u.id_usuario !== userId)
                            .map((u) => ({
                                value: u.id_usuario,
                                label: `${u.nombre_completo} ${u.rol_id === 6 ? '(Estudiante)' : '(Personal)'}`,
                            })),
                    },
                ]
                : []),
        ];

        setOpcionesSelect(estructuraOpciones);
    }, [usuarios, userId]);

    useEffect(() => {
        const cargarIdentidadHibrida = async () => {
            if (!userId) return;

            const { data: userData } = await supabase
                .from('usuarios')
                .select('rol_id, seccion, grado')
                .eq('id_usuario', userId)
                .maybeSingle();

            if (userData) {
                setUserRol(userData.rol_id);
                setUserSeccion(userData.seccion);
                setUserGrado(userData.grado);
                return;
            }

            const dniExtraido = session?.user?.email?.split('@')[0];
            if (!dniExtraido) return;

            const { data: matData } = await supabase
                .from('matriculas')
                .select('seccion, grado')
                .eq('dni_estudiante', dniExtraido)
                .maybeSingle();

            if (matData) {
                setUserRol(6);
                setUserSeccion(matData.seccion);
                setUserGrado(matData.grado);
            }
        };

        cargarIdentidadHibrida();
    }, [userId, session?.user?.email]);

    const mostrarToast = useCallback((mensaje, tipo = 'success') => {
        if (tipo === 'error') return toast.error(mensaje);
        if (tipo === 'warning') return toast.warning(mensaje);
        return toast.success(mensaje);
    }, []);

    const fetchData = useCallback(async () => {
        if (!userId) return;

        setLoading(true);
        try {
            let filtros = 'es_global.eq.true';

            if (userRol === 6) {
                const identificador = `${userGrado || ''} ${userSeccion || ''}`.trim();
                if (identificador) {
                    filtros += `,identificador_destino.eq."${identificador}"`;
                }
            } else {
                filtros += `,usuario_destino_id.eq.${userId}`;
            }

            const { data: recibidos, error: errR } = await supabase
                .from('comunicaciones')
                .select('*')
                .or(filtros)
                .neq('remitente_id', userId)
                .order('fecha_envio', { ascending: false });

            if (errR) throw errR;

            const { data: enviados, error: errE } = await supabase
                .from('comunicaciones')
                .select('*')
                .eq('remitente_id', userId)
                .order('fecha_envio', { ascending: false });

            if (errE) throw errE;

            setMensajesRecibidos(recibidos || []);
            setMensajesEnviados(enviados || []);
        } catch (error) {
            console.error('Error al cargar bandejas:', error.message);
            mostrarToast('No se pudieron actualizar las bandejas.', 'error');
        } finally {
            setLoading(false);
        }
    }, [userId, userRol, userGrado, userSeccion, mostrarToast]);

    useEffect(() => {
        if (!userId) return;
        fetchData();
    }, [userId, fetchData]);

    useEffect(() => {
        if (!userId) return;

        const channel = supabase
            .channel(`cambios-comunicaciones-${userId}`)
            .on(
                'postgres_changes',
                { event: '*', schema: 'public', table: 'comunicaciones' },
                (payload) => {
                    fetchData();
                    if (payload.eventType === 'INSERT' && payload.new?.usuario_destino_id === userId) {
                        toast('Nuevo mensaje en tu bandeja', {
                            description: payload.new?.titulo || 'Comunicado institucional',
                            icon: '📬',
                        });
                    }
                }
            )
            .subscribe();

        return () => {
            supabase.removeChannel(channel);
        };
    }, [userId, fetchData]);

    const abrirMensaje = async (msg) => {
        setMsgDetalle(msg);

        if (!userId) return;
        const esDestinatario =
            msg.usuario_destino_id === userId ||
            (msg.es_global && msg.remitente_id !== userId);

        if (esDestinatario && msg.estado === 'no leído') {
            try {
                const { error } = await supabase
                    .from('comunicaciones')
                    .update({
                        estado: 'leído',
                        fecha_lectura: new Date().toISOString(),
                    })
                    .eq('id_comunicacion', msg.id_comunicacion);

                if (!error) {
                    setMensajesRecibidos((prev) =>
                        prev.map((m) =>
                            m.id_comunicacion === msg.id_comunicacion
                                ? { ...m, estado: 'leído' }
                                : m
                        )
                    );
                }
            } catch (err) {
                console.error('Error al actualizar estado de lectura:', err);
            }
        }
    };

    const handleEnviar = async (e) => {
        e.preventDefault();

        if (!userId) {
            mostrarToast('Sesión no detectada. Recarga la página.', 'error');
            return;
        }

        const idDestino = usuarioSeleccionado?.value || form.destinatario_id || form.identificador_destino;
        if (!idDestino && !esDifusionGlobal) {
            mostrarToast('Selecciona un destinatario, grado/sección o difusión general.', 'warning');
            return;
        }

        setLoading(true);
        try {
            let urlPublica = null;

            if (archivo) {
                const fileName = `${Date.now()}_${archivo.name.replace(/\s/g, '_')}`;
                const { error: uploadError } = await supabase.storage
                    .from('comunicaciones_adjuntos')
                    .upload(fileName, archivo);

                if (uploadError) throw new Error(`Error de Storage: ${uploadError.message}`);

                const { data: urlData } = supabase.storage
                    .from('comunicaciones_adjuntos')
                    .getPublicUrl(fileName);

                urlPublica = urlData.publicUrl;
            }

            const esMasivo = idDestino === 'GENERAL' || esDifusionGlobal;
            const esIndividual = !esMasivo && typeof idDestino === 'string' && idDestino.length > 20;

            const nuevoComunicado = {
                titulo: form.titulo.trim(),
                mensaje: form.mensaje.trim(),
                remitente_id: userId,
                prioridad: form.prioridad || 'Normal',
                archivo_url: urlPublica,
                estado: 'no leído',
                fecha_envio: new Date().toISOString(),
                usuario_destino_id: esIndividual ? idDestino : null,
                es_global: esMasivo,
                identificador_destino: esMasivo ? 'GENERAL' : idDestino,
                tipo_destino: esMasivo ? 'Masivo' : esIndividual ? 'personal' : 'Grado',
            };

            const { error: dbError } = await supabase
                .from('comunicaciones')
                .insert([nuevoComunicado]);

            if (dbError) throw new Error(`Error en BD: ${dbError.message}`);

            mostrarToast('Comunicado enviado con éxito.', 'success');

            setForm({
                titulo: '',
                mensaje: '',
                prioridad: 'Normal',
                destinatario_id: '',
                identificador_destino: '',
                grado_destino: '',
                seccion_destino: '',
            });
            setUsuarioSeleccionado(null);
            setEsDifusionGlobal(false);
            setArchivo(null);
            if (fileInputRef.current) fileInputRef.current.value = '';
            selectRef.current?.clearValue?.();

            await fetchData();
        } catch (error) {
            console.error('Error completo al enviar:', error);
            mostrarToast(error.message || 'No se pudo enviar el comunicado.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const fetchComunicaciones = useCallback(async () => {
        if (!session?.user) return;

        setLoading(true);
        const t0 = performance.now();

        try {
            const userRole = session?.user?.user_metadata?.rol_id ?? userRol;
            const gradoMeta = session?.user?.user_metadata?.grado ?? userGrado;
            const seccionMeta = session?.user?.user_metadata?.seccion ?? userSeccion;
            const identificadorAlumno = `${gradoMeta || ''} ${seccionMeta || ''}`.trim();

            let query = supabase
                .from('v_comunicados_oficiales')
                .select('*');

            if (userRole === 6 && identificadorAlumno) {
                query = query.or(`identificador_destino.eq."${identificadorAlumno}",es_global.eq.true`);
            }

            const { data, error } = await query.order('fecha_envio', { ascending: false });
            if (error) throw error;

            setMensajesRecibidos(data || []);

            const duracion = Math.round(performance.now() - t0);
            await supabase.from('auditoria').insert([{
                accion: 'SELECT',
                modulo: 'Comunicaciones',
                usuario_responsable: session?.user?.email || 'Sistema',
                descripcion: `Carga de comunicados: ${(data || []).length} mensajes para ${identificadorAlumno || 'General'}`,
                duracion_ms: duracion,
                fecha_hora: new Date().toISOString(),
            }]);
        } catch (error) {
            console.error('Error en fetchComunicaciones:', error);
            mostrarToast('No se pudieron cargar los comunicados.', 'error');
        } finally {
            setLoading(false);
        }
    }, [session, userRol, userGrado, userSeccion, mostrarToast]);

    useEffect(() => {
        if (!session?.user) return;
        fetchComunicaciones();
    }, [session?.user, fetchComunicaciones]);

    useEffect(() => {
        const cargarUsuariosSelector = async () => {
            const { data, error } = await supabase
                .from('usuarios')
                .select('id_usuario, nombre_completo, rol_id')
                .order('nombre_completo', { ascending: true });

            if (error) {
                console.error('Error cargando usuarios:', error.message);
                return;
            }

            setUsuarios(data || []);
        };

        cargarUsuariosSelector();
    }, []);

    const handleEliminar = async () => {
        if (confirmText.trim() !== 'ELIMINAR') {
            mostrarToast('Escribe ELIMINAR para confirmar.', 'warning');
            return;
        }

        if (!msgDetalle) return;

        setLoading(true);
        try {
            let query = supabase.from('comunicaciones').delete();

            if (msgDetalle.es_global || msgDetalle.tipo_destino === 'Masivo') {
                query = query
                    .eq('remitente_id', msgDetalle.remitente_id)
                    .eq('titulo', msgDetalle.titulo)
                    .eq('fecha_envio', msgDetalle.fecha_envio);
            } else {
                query = query.eq('id_comunicacion', msgDetalle.id_comunicacion);
            }

            const { error } = await query;
            if (error) throw error;

            mostrarToast('Comunicado eliminado correctamente.', 'success');
            setMsgDetalle(null);
            setShowConfirm(false);
            setConfirmText('');
            await fetchData();
        } catch (error) {
            console.error('Error al eliminar:', error.message);
            mostrarToast(`No se pudo eliminar: ${error.message}`, 'error');
        } finally {
            setLoading(false);
        }
    };

    const obtenerNombreAMostrar = (msg) => {
        if (tab === 'recibidos') {
            return `De: ${msg.remitente_nombre || 'Personal Administrativo'}`;
        }
        if (msg.es_global) return 'Para: Todo el personal';
        if (msg.grado_destino) return `Para: ${msg.grado_destino}° ${msg.seccion_destino || ''}`.trim();
        return `Para: ${msg.destinatario_nombre || 'Usuario individual'}`;
    };

    const getPrioridadEstilo = (prioridad) => {
        switch (prioridad?.toLowerCase()) {
            case 'urgente':
                return 'bg-rose-50 text-rose-700 border border-rose-200';
            case 'alta':
                return 'bg-amber-50 text-amber-700 border border-amber-200';
            case 'normal':
                return 'bg-sky-50 text-sky-700 border border-sky-200';
            default:
                return 'bg-slate-100 text-slate-700 border border-slate-200';
        }
    };

    const filtrados = tab === 'recibidos'
        ? mensajesRecibidos
        : (() => {
            const agrupados = [];
            const procesados = new Set();

            mensajesEnviados.forEach((m) => {
                const uniqueKey = m.id_comunicacion || `${m.titulo}-${m.fecha_envio}`;
                if (procesados.has(uniqueKey)) return;

                const fechaBase = m.fecha_envio?.substring(0, 16);
                const rel = mensajesEnviados.filter(
                    (r) => r.fecha_envio?.substring(0, 16) === fechaBase && r.titulo === m.titulo
                );

                if (rel.length > 1) {
                    agrupados.push({
                        ...m,
                        esDifusion: true,
                        totalDestinatarios: rel.length,
                        id_comunicacion: `group-${uniqueKey}`,
                    });
                    rel.forEach((r) => procesados.add(r.id_comunicacion || `${r.titulo}-${r.fecha_envio}`));
                } else {
                    agrupados.push(m);
                    procesados.add(uniqueKey);
                }
            });

            return agrupados.sort((a, b) => new Date(b.fecha_envio) - new Date(a.fecha_envio));
        })();

    const itemsPerPage = 5;
    const totalPages = Math.max(1, Math.ceil(filtrados.length / itemsPerPage));
    const safePage = Math.min(currentPage, totalPages);
    const currentItems = filtrados.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

    const isStudent = userRol === 6;

    if (!userRol) {
        return (
            <div className="mx-auto max-w-6xl p-6">
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm font-medium text-slate-600 shadow-sm">
                    <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                    Cargando centro de mensajes...
                </div>
            </div>
         );
      }

      return (
            <div className="min-h-[calc(100vh-4rem)] bg-emerald-100 via-slate-100 to-sky-50/80 p-4 md:p-6">
            <div className="mx-auto max-w-6xl space-y-6">
                <Toaster position="top-right" richColors />

                {/* ENCABEZADO CON ACENTO INSTITUCIONAL */}
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-emerald-200/80 bg-white px-6 py-4 shadow-sm">
                    <div className="flex items-center gap-3.5">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-600 text-white shadow-sm">
                            <Send size={22} />
                        </div>
                        <div>
                            <h1 className="text-xl font-extrabold tracking-tight text-slate-900 md:text-2xl">
                                Centro de mensajes
                            </h1>
                            <p className="text-1xs font-medium text-emerald-600">
                                Repositorio institucional de comunicados, citaciones y difusión académica
                            </p>
                        </div>
                    </div>
                    <span className="rounded-full border border-sky-200 bg-sky-50 px-3.5 py-1 text-xs font-bold text-sky-500">
                        {mensajesRecibidos.filter((m) => m.estado === 'no leído').length} pendientes
                    </span>
                </div>

                {/* FORMULARIO DE ENVÍO */}
                {!isStudent && (
                    <form
                        onSubmit={handleEnviar}
                        className="overflow-hidden rounded-3xl border border-slate-200/90 bg-slate-300 shadow-sm">
                        {/* FRANJA SUPERIOR SUAVE */}
                        {/* FRANJA SUPERIOR SUAVE */}
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/80 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-sky-50 px-6 py-4 md:px-7">
                        <div>
                            <h2 className="text-sm font-extrabold uppercase tracking-wider text-emerald-950">
                                Redactar comunicado
                            </h2>
                            <p className="text-1xs text-emerald-600">
                                Elige el alcance y redacta el aviso oficial para la comunidad educativa.
                            </p>
                        </div>
                        <span className={`rounded-full px-3 py-1 text-[11px] font-bold ${getPrioridadEstilo(form.prioridad)}`}>
                            Prioridad: {form.prioridad}
                        </span>
                    </div>

                    <div className="space-y-5 p-6 md:p-7">
                        {/* ALCANCE Y DESTINO */}
                        <div className="grid grid-cols-1 items-center gap-3.5 rounded-2xl border border-sky-200/80 bg-sky-50/70 p-4 md:grid-cols-12">
                            <div className="md:col-span-5">
                                <Select
                                    ref={selectRef}
                                    options={opcionesSelect}
                                    styles={SELECT_STYLES}
                                    placeholder="Buscar usuario, grado o difusión..."
                                    isSearchable
                                    isClearable
                                    onChange={(opt) => {
                                        setForm((prev) => ({ ...prev, destinatario_id: opt?.value || '' }));
                                        setUsuarioSeleccionado(opt);
                                    }}/>
                            </div>

                            <div className="flex h-[46px] items-center justify-center rounded-xl border border-emerald-200/90 bg-white px-4 md:col-span-3">
                                <label className="relative flex cursor-pointer select-none items-center gap-3">
                                    <input
                                        type="checkbox"
                                        className="peer sr-only"
                                        checked={esDifusionGlobal}
                                        onChange={(e) => setEsDifusionGlobal(e.target.checked)}/>
                                    <div className="relative h-6 w-11 rounded-full bg-slate-200 transition-colors after:absolute after:top-[2px] after:left-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform peer-checked:bg-emerald-600 peer-checked:after:translate-x-5" />
                                    <span className="text-xs font-bold text-slate-700">
                                        {esDifusionGlobal ? 'Difusión masiva' : 'Por grado'}
                                    </span>
                                </label>
                            </div>

                            <div className="md:col-span-4">
                                {esModoGrado ? (
                                    <select
                                        className="h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10"
                                        value={form.identificador_destino || ''}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            const [grado, seccion] = val.split(' ');
                                            setForm((prev) => ({
                                                ...prev,
                                                identificador_destino: val,
                                                grado_destino: grado || '',
                                                seccion_destino: seccion || '',
                                            }));
                                        }}
                                        required>
                                        <option value="">Seleccionar grado y sección...</option>
                                        {['1°', '2°', '3°', '4°', '5°'].map((grado) =>
                                            ['A', 'B', 'C'].map((seccion) => (
                                                <option key={`${grado}${seccion}`} value={`${grado} ${seccion}`}>
                                                    {grado} {seccion}
                                                </option>
                                            ))
                                        )}
                                    </select>
                                    ) : (
                                    <select
                                        className="h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-semibold text-slate-700 outline-none transition focus:border-emerald-600 focus:ring-4 focus:ring-emerald-600/10"
                                        value={form.prioridad}
                                        onChange={(e) => setForm((prev) => ({ ...prev, prioridad: e.target.value }))}>
                                        <option value="Normal">Prioridad: Normal</option>
                                        <option value="Alta">Prioridad: Alta</option>
                                        <option value="Urgente">Prioridad: Urgente</option>
                                    </select>
                                  )}
                              </div>
                           </div>

                            {/* ASUNTO Y PRIORIDAD */}
                            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-12">
                                <input
                                    className={`${
                                        esModoGrado ? 'md:col-span-9' : 'md:col-span-12'
                                    } h-[46px] rounded-2xl border border-slate-300/90 bg-slate-50 px-4 text-sm font-medium text-slate-600 placeholder:text-slate-600 outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10`}
                                    placeholder="Asunto del comunicado..."
                                    value={form.titulo}
                                    onChange={(e) => setForm((prev) => ({ ...prev, titulo: e.target.value }))}
                                    required/>
                                {esModoGrado && (
                                    <select
                                        className="h-[46px] rounded-2xl border border-slate-300/90 bg-slate-50 px-3.5 text-sm font-semibold text-slate-700 outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10 md:col-span-3"
                                        value={form.prioridad}
                                        onChange={(e) => setForm((prev) => ({ ...prev, prioridad: e.target.value }))}>
                                        <option value="Normal">Normal</option>
                                        <option value="Alta">Alta</option>
                                        <option value="Urgente">Urgente</option>
                                    </select>
                                )}
                            </div>

                            {/* CUERPO */}
                            <textarea
                                className="min-h-[124px] w-full rounded-2xl border border-slate-300/90 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700 placeholder:text-slate-700 outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-4 focus:ring-emerald-600/10"
                                placeholder="Escriba el contenido oficial del comunicado..."
                                value={form.mensaje}
                                onChange={(e) => setForm((prev) => ({ ...prev, mensaje: e.target.value }))}
                                required/>

                            {/* ACCIONES */}
                            <div className="flex flex-col items-stretch justify-between gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center">
                                <div className="flex flex-wrap items-center gap-3">
                                    <button
                                        type="button"
                                        onClick={() => fileInputRef.current?.click()}
                                        className="inline-flex items-center gap-2 rounded-2xl border border-dashed border-sky-300 bg-slate-700 px-4 py-3 text-xs font-bold text-white transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800">
                                        <Paperclip size={16} />
                                        {archivo ? `Adjunto: ${archivo.name}` : 'Adjuntar archivo'}
                                    </button>
                                    {archivo && (
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setArchivo(null);
                                                if (fileInputRef.current) fileInputRef.current.value = '';
                                            }}
                                            className="text-xs font-bold text-rose-600 hover:underline">
                                            Quitar
                                        </button>
                                    )}
                                    <input
                                        type="file"
                                        ref={fileInputRef}
                                        hidden
                                        onChange={(e) => setArchivo(e.target.files?.[0] || null)}/>
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 px-7 py-3.5 text-xs font-extrabold uppercase tracking-wider text-white shadow-sm transition hover:from-emerald-700 hover:to-teal-700 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-300">
                                    {loading && <Loader2 size={16} className="animate-spin" />}
                                    {loading ? 'Registrando...' : 'Enviar comunicado'}
                                </button>
                            </div>
                        </div>
                    </form>
                )}

            {/* BANDEJAS */}
            <div className="space-y-4">
                <div className="flex gap-8 border-b border-slate-200">
                    <button
                        type="button"
                        onClick={() => { setTab('recibidos'); setCurrentPage(1); }}
                        className={`relative pb-3 text-xs font-extrabold uppercase tracking-wider transition-colors ${
                            tab === 'recibidos' ? 'text-green-600' : 'text-slate-400 hover:text-slate-600'
                        }`}>
                        Bandeja de entrada ({mensajesRecibidos.length})
                        {tab === 'recibidos' && (
                            <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-green-600" />
                        )}
                    </button>

                    {!isStudent && (
                        <button
                            type="button"
                            onClick={() => { setTab('enviados'); setCurrentPage(1); }}
                            className={`relative pb-3 text-xs font-extrabold uppercase tracking-wider transition-colors ${
                                tab === 'enviados' ? 'text-green-600' : 'text-slate-400 hover:text-slate-600'
                            }`}>
                            Enviados / Difusiones ({mensajesEnviados.length})
                            {tab === 'enviados' && (
                                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-green-600" />
                            )}
                        </button>
                    )}
                </div>

                {/* LISTADO */}
                <div className="grid gap-3">
                    {currentItems.length > 0 ? (
                        currentItems.map((msg) => {
                            const barraPrioridad = {
                                urgente: 'bg-rose-500',
                                alta: 'bg-amber-500',
                                normal: 'bg-sky-500',
                            }[msg.prioridad?.toLowerCase()] || 'bg-slate-400';

                            const esNoLeido = msg.estado === 'no leído' && tab === 'recibidos';

                            return (
                                <div
                                    key={msg.id_comunicacion || msg.id}
                                    onClick={() => abrirMensaje(msg)}
                                    className={`group relative flex cursor-pointer items-center justify-between overflow-hidden rounded-3xl border p-4 transition-all md:p-5 ${
                                        esNoLeido
                                            ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-300'
                                            : 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-sm'
                                    }`}>
                                    <div className={`absolute inset-y-0 left-0 w-1.5 ${barraPrioridad}`} />

                                    <div className="flex min-w-0 flex-1 items-center gap-4 pl-2">
                                        <div
                                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
                                                msg.es_global
                                                    ? 'bg-sky-50 text-sky-700'
                                                    : esNoLeido
                                                        ? 'bg-emerald-100 text-emerald-700'
                                                        : 'bg-slate-100 text-slate-600'
                                            }`}>
                                            {msg.es_global ? <Megaphone size={20} /> : <Clock size={20} />}
                                        </div>

                                        <div className="min-w-0 flex-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h4 className={`truncate text-sm ${esNoLeido ? 'font-black text-slate-900' : 'font-bold text-slate-800'}`}>
                                                    {msg.titulo || 'Sin título'}
                                                </h4>
                                                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${getPrioridadEstilo(msg.prioridad)}`}>
                                                    {msg.prioridad || 'Normal'}
                                                </span>
                                            </div>

                                            <p className="mt-0.5 truncate text-[11px] font-semibold text-slate-500">
                                                <span className="text-sky-700">{obtenerNombreAMostrar(msg)}</span>
                                                <span className="mx-2 text-slate-300">•</span>
                                                <span>{formatFecha(msg.fecha_envio)}</span>
                                            </p>

                                            <p className="mt-1 line-clamp-1 text-xs text-slate-600">
                                                {msg.mensaje}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="ml-4 flex shrink-0 items-center gap-3">
                                        <span
                                            className={`hidden items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-bold uppercase md:inline-flex ${
                                                msg.estado === 'leído'
                                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                                    : 'border-amber-200 bg-amber-50 text-amber-700'
                                            }`}>
                                            {msg.estado === 'leído' ? <CheckCircle size={12} /> : <AlertCircle size={12} />}
                                            {msg.estado === 'leído' ? 'Leído' : 'Pendiente'}
                                        </span>
                                        <ChevronRight className="text-slate-400 transition-transform group-hover:translate-x-0.5" size={18} />
                                    </div>
                                </div>
                            );
                        })
                        ) : (
                        <div className="rounded-3xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
                            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500">
                                <Inbox size={20} />
                            </div>
                            <p className="text-sm font-bold text-slate-700">
                                No hay comunicados en esta bandeja
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                                {tab === 'recibidos'
                                    ? 'Los avisos institucionales, citaciones y mensajes dirigidos a tu perfil aparecerán aquí.'
                                    : 'Los envíos individuales y difusiones por grado quedarán registrados para auditoría.'}
                            </p>
                        </div>
                    )}
                </div>

                {/* PAGINACIÓN */}
                {totalPages > 1 && (
                    <div className="flex items-center justify-center gap-5 pt-4 pb-8">
                        <button
                            type="button"
                            disabled={safePage === 1}
                            onClick={() => {
                                setCurrentPage((p) => Math.max(1, p - 1));
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="rounded-2xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:opacity-30">
                            <ChevronRight className="rotate-180" size={18} />
                        </button>

                        <div className="text-center">
                            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
                                Página {safePage} de {totalPages}
                            </p>
                            <p className="text-[11px] font-medium text-slate-500">
                                {currentItems.length} de {filtrados.length} registros
                            </p>
                        </div>

                        <button
                            type="button"
                            disabled={safePage === totalPages}
                            onClick={() => {
                                setCurrentPage((p) => Math.min(totalPages, p + 1));
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="rounded-2xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-sm transition hover:bg-slate-50 disabled:opacity-30">
                            <ChevronRight size={18} />
                        </button>
                    </div>
                )}
            </div>

            {/* MODAL DE LECTURA */}
            {msgDetalle && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
                    <div className="relative w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-7 shadow-2xl">
                        <div className="absolute top-5 right-5 flex items-center gap-2">
                            {(Number(userRol) === 1 || msgDetalle.remitente_id === userId) && (
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setShowConfirm(true);
                                    }}
                                    className="rounded-xl border border-rose-100 bg-rose-50 p-2.5 text-rose-600 transition hover:bg-rose-600 hover:text-white"
                                    title="Eliminar comunicado">
                                    <Trash2 size={18} />
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setMsgDetalle(null)}
                                className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-slate-500 transition hover:bg-slate-200"
                                title="Cerrar">
                                <X size={18} />
                            </button>
                        </div>

                        <div className="pr-24">
                            <span className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${getPrioridadEstilo(msgDetalle.prioridad)}`}>
                                {msgDetalle.prioridad || 'Normal'}
                            </span>
                            <h2 className="mt-2 text-xl font-black leading-tight text-slate-900">
                                {msgDetalle.titulo}
                            </h2>
                            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-slate-500">
                                <Clock size={13} />
                                {formatFecha(msgDetalle.fecha_envio, true)}
                            </p>
                        </div>

                        <div className="my-5 min-h-[140px] whitespace-pre-wrap rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm leading-relaxed text-slate-700">
                            {msgDetalle.mensaje}
                        </div>

                        {msgDetalle.archivo_url && (
                            <button
                                type="button"
                                onClick={() => window.open(msgDetalle.archivo_url, '_blank', 'noopener,noreferrer')}
                                className="w-full rounded-2xl bg-emerald-600 py-3.5 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-emerald-700">
                                Abrir documento / descargar
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* MODAL DE CONFIRMACIÓN DE ELIMINACIÓN */}
            {showConfirm && (
                <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
                    <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-2xl">
                        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                            <AlertTriangle size={28} />
                        </div>
                        <h3 className="text-lg font-black text-slate-900">Eliminación segura</h3>
                        <p className="mt-1 mb-4 text-xs font-medium text-slate-500">
                            Escribe <span className="font-bold text-slate-800">ELIMINAR</span> para borrar este registro.
                        </p>
                        <input
                            autoFocus
                            className="mb-4 w-full rounded-2xl border-2 border-rose-100 bg-slate-50 p-3.5 text-center text-sm font-black uppercase tracking-widest text-rose-600 outline-none focus:border-rose-400"
                            value={confirmText}
                            onChange={(e) => setConfirmText(e.target.value.toUpperCase())}
                            placeholder="ELIMINAR"/>
                        <div className="grid grid-cols-2 gap-3">
                            <button
                                type="button"
                                onClick={() => {
                                    setShowConfirm(false);
                                    setConfirmText('');
                                }}
                                className="rounded-2xl border border-slate-200 bg-slate-100 py-3 text-xs font-extrabold uppercase tracking-wider text-slate-700 transition hover:bg-slate-200">
                                Cancelar
                            </button>
                            <button
                                type="button"
                                onClick={handleEliminar}
                                disabled={confirmText.trim() !== 'ELIMINAR' || loading}
                                className="rounded-2xl bg-rose-600 py-3 text-xs font-extrabold uppercase tracking-wider text-white transition hover:bg-rose-700 disabled:bg-rose-200">
                                {loading ? 'Borrando...' : 'Confirmar'}
                          </button>
                        </div>
                     </div>
                  </div>
                 )}
            </div>
        </div>
    );
};

export default ComunicacionesPage;