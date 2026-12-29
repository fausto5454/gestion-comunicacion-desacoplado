import React, { useState, useEffect } from 'react';
import { supabase } from '../config/supabaseClient';
import { Monitor, GraduationCap, ClipboardCheck, Send, AlertTriangle, MessageSquare } from 'lucide-react';
import { Doughnut } from 'react-chartjs-2';
import { Chart as ChartJS, ArcElement, Tooltip, Legend } from 'chart.js';
import { percentageLabelPlugin } from "../utils/dashboardPlugins";
import ConfigurarSeguridad from '../components/ConfigurarSeguridad';
import { toast } from 'sonner';

ChartJS.register(ArcElement, Tooltip, Legend, percentageLabelPlugin);

const NIVELES_VIGESIMALES = [
    { key: 'destacado', label: 'Destacado (18-20)', color: '#04920b' }, // Verde
    { key: 'logrado',   label: 'Logrado (14-17)',   color: '#1f41fd' }, // Azul
    { key: 'proceso',   label: 'Proceso (11-13)',   color: '#e0bf05' }, // Ámbar
    { key: 'inicio',    label: 'Inicio (0-10)',     color: '#fd2f2f' }, // Rojo
];

const clasificarNotaVigesimal = (registro) => {
    const candidato = registro?.logro_bimestral;
    if (candidato === null || candidato === undefined || candidato === '' || candidato === '-') {
        return null;
    }

    const num = typeof candidato === 'number'
        ? candidato
        : Number(String(candidato).replace(',', '.').trim());

    if (!Number.isFinite(num) || num < 0 || num > 20) return null;

    const redondeada = Math.round(num);
    if (redondeada >= 18) return 'destacado';
    if (redondeada >= 14) return 'logrado';
    if (redondeada >= 11) return 'proceso';
    return 'inicio';
};

const DashboardPage = ({ session }) => {
    const [aula, setAula] = useState('1° A');
    const [area, setArea] = useState('MATEMÁTICA');
    const [bimestre, setBimestre] = useState(1);
    const [loading, setLoading] = useState(false);

    const [stats, setStats] = useState({
        totalNotas: 0,
        aprobados: 0,
        totalComs: 0,
        urgentes: 0,
        leidos: 0,
        pendientes: 0,
        chartData: [0, 0, 0, 0], // [Destacado, Logrado, Proceso, Inicio]
        dataFlujo: []
    });

    const aulas = ['1° A', '1° B', '1° C', '2° A', '2° B', '2° C', '3° A', '3° B', '4° A', '4° B', '5° A', '5° B'];
    const areas = [
        'MATEMÁTICA', 'COMUNICACIÓN', 'CIENCIA Y TECNOLOGÍA', 'DPCC',
        'CIENCIAS SOCIALES', 'EPT', 'RELIGIÓN', 'INGLÉS', 'ARTE Y CULTURA', 'EDUCACION FÍSICA'
    ];

    useEffect(() => {
        if (!aula || !area || !bimestre || !session?.user?.id) return;

        const fetchAllData = async () => {
    setLoading(true);
    try {
        const aulaLimpia = aula.trim();
        const [gradoParte = '', seccionParte = ''] = aulaLimpia.split(/\s+/);
        const areaLimpia = area.trim();
        const bimestreNum = Number(bimestre);
        const userId = session.user.id;

        // 1. Consulta principal de calificaciones (soporta grado='1°' & seccion='A' o grado='1° A')
        let nResponse = await supabase
            .from('calificaciones')
            .select('logro_bimestral, promedio_c1, promedio_c2, promedio_c3, promedio_c4')
            .eq('grado', gradoParte)
            .eq('seccion', seccionParte)
            .ilike('area', areaLimpia)
            .eq('bimestre', bimestreNum);

        if (!nResponse.error && (!nResponse.data || nResponse.data.length === 0) && seccionParte) {
            nResponse = await supabase
                .from('calificaciones')
                .select('logro_bimestral, promedio_c1, promedio_c2, promedio_c3, promedio_c4')
                .eq('grado', aulaLimpia)
                .ilike('area', areaLimpia)
                .eq('bimestre', bimestreNum);
        }

        if (nResponse.error) {
            console.error('Error calificaciones:', {
                code: nResponse.error.code,
                message: nResponse.error.message,
                details: nResponse.error.details,
                hint: nResponse.error.hint
            });
            throw nResponse.error;
        }

        // 2. Consulta de comunicaciones sin tumbar el gráfico si devuelve 400
        const cResponse = await supabase
            .from('comunicaciones')
            .select('*')
            .or(`remitente_id.eq.${userId},matricula_id.eq.${userId}`);

        if (cResponse.error) {
            console.warn('Error comunicaciones:', {
                code: cResponse.error.code,
                message: cResponse.error.message,
                details: cResponse.error.details
            });
        }

        const nData = nResponse.data || [];
        const cData = cResponse.error ? [] : (cResponse.data || []);

        let countDestacado = 0; // 18-20 (Verde)
        let countLogrado   = 0; // 14-17 (Azul)
        let countProceso   = 0; // 11-13 (Ámbar)
        let countInicio    = 0; // 0-10  (Rojo)

        for (const fila of nData) {
            const nivel = clasificarNotaVigesimal(fila);
            if (nivel === 'destacado') countDestacado++;
            else if (nivel === 'logrado') countLogrado++;
            else if (nivel === 'proceso') countProceso++;
            else if (nivel === 'inicio') countInicio++;
        }

        const totalC = cData.length;
        const leidosCount = Math.round(totalC * 0.4);

        setStats({
            totalNotas: nData.length,
            aprobados: countDestacado + countLogrado,
            totalComs: totalC,
            urgentes: cData.filter(c => c.prioridad === 'Urgente').length,
            leidos: leidosCount,
            pendientes: totalC - leidosCount,
            chartData: [countDestacado, countLogrado, countProceso, countInicio],
            dataFlujo: [
                { name: 'Sem 1', v: Math.floor(nData.length * 0.2) },
                { name: 'Sem 2', v: Math.floor(nData.length * 0.5) },
                { name: 'Sem 3', v: nData.length }
             ]
          });
        } catch (err) {
          console.error('Error cargando datos:', err?.message || err, err);
        } finally {
          setTimeout(() => setLoading(false), 300);
       }
     };

        fetchAllData();
    }, [aula, area, bimestre, session]);

    const [showSecurityConfig, setShowSecurityConfig] = useState(false);
    const [userData, setUserData] = useState(null);

    useEffect(() => {
        const checkSecurityData = async () => {
            const { data: { user } } = await supabase.auth.getUser();
            if (user) {
                const { data } = await supabase
                    .from('usuarios')
                    .select('pregunta_seguridad, correo_electronico, id_usuario')
                    .eq('correo_electronico', user.email)
                    .single();

                if (data && (!data.pregunta_seguridad || data.pregunta_seguridad.trim() === "")) {
                    setUserData(data);
                    setShowSecurityConfig(true);
                }
            }
        };
        checkSecurityData();
    }, []);

    return (
        <div className="p-6 space-y-6 bg-gray-200/70 min-h-screen relative">
            {showSecurityConfig && (
                <ConfigurarSeguridad
                    user={userData}
                    onComplete={() => {
                        setShowSecurityConfig(false);
                        setTimeout(() => {
                            toast.success("Seguridad establecida", {
                                description: "Contraseña actualizada y seguridad configurada correctamente.",
                            });
                        }, 1500);
                    }}
                />
            )}

            {/* CABECERA DINÁMICA */}
            <header className="bg-sky-900 p-4 md:p-6 rounded-[1.5rem] md:rounded-[2.5rem] shadow-sm border border-slate-200 flex flex-col xl:flex-row justify-between items-center gap-4">
                <div className="flex items-center gap-3 md:gap-4 w-full xl:w-auto justify-center md:justify-start">
                    <div className="bg-[#00a859] p-2 md:p-3 rounded-xl md:rounded-2xl text-white shadow-lg shrink-0">
                        <Monitor className="w-5 h-5 md:w-6 md:h-6" />
                    </div>
                    <div className="text-center md:text-left">
                        <h1 className="text-lg md:text-xl font-black text-green-400 tracking-tight uppercase leading-tight">
                            Bienvenidos al Sistema
                        </h1>
                        <p className="text-[9px] md:text-[10px] text-white font-bold uppercase tracking-widest leading-none mt-1">
                            I.E. 2079 Antonio Raimondi
                        </p>
                    </div>
                </div>

                {/* ZONA DE FILTROS */}
                <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3 w-full xl:w-auto">
                    <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-inner w-full sm:w-auto justify-center">
                        {[1, 2, 3, 4].map(b => (
                            <button
                                key={b}
                                onClick={() => setBimestre(b)}
                                className={`flex-1 sm:flex-none px-1 md:px-3 py-1 rounded-lg text-[10px] font-black transition-all ${
                                    bimestre === b ? 'bg-green-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'
                                }`}>
                                {b}° BIM
                            </button>
                        ))}
                    </div>

                    <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl px-2 md:px-3 py-2 hover:bg-white transition-all shadow-sm">
                            <span className="text-[8px] md:text-[9px] font-black text-slate-400 uppercase mr-1 md:mr-2 border-r pr-1 md:pr-2 border-slate-200">Aula</span>
                            <select
                                value={aula}
                                onChange={e => setAula(e.target.value)}
                                className="bg-transparent border-none font-bold text-[10px] md:text-xs focus:ring-0 outline-none cursor-pointer text-slate-700 w-full sm:w-auto min-w-[40px]">
                                {aulas.map(a => <option key={a} value={a}>{a}</option>)}
                            </select>
                        </div>

                        <div className="flex items-center bg-slate-50 border border-slate-200 rounded-xl px-2 md:px-2 py-2 hover:bg-white transition-all shadow-sm">
                            <span className="text-[8px] md:text-[9px] font-black text-slate-400 uppercase mr-1 md:mr-2 border-r pr-1 md:pr-2 border-slate-200">Área</span>
                            <select
                                value={area}
                                onChange={e => setArea(e.target.value)}
                                className="bg-transparent border-none font-bold text-[10px] md:text-[11px] uppercase focus:ring-0 outline-none cursor-pointer text-slate-700 w-full sm:w-auto max-w-[120px] md:max-w-[180px] truncate">
                                {areas.map(a => <option key={a} value={a}>{a}</option>)}
                            </select>
                        </div>
                    </div>
                </div>
            </header>

            {/* TARJETAS KPI */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card
                    label="Progreso Registro"
                    value={loading ? '...' : stats.totalNotas}
                    color="border-emerald-500"
                    textColor="text-emerald-500"
                    icon={<ClipboardCheck size={20} className="text-green-600" />}/>
                <Card
                    label="Efectividad (14-20)"
                    value={loading ? '...' : `${stats.totalNotas > 0 ? Math.round((stats.aprobados / stats.totalNotas) * 100) : 0}%`}
                    color="border-blue-600"
                    textColor="text-blue-700"
                    icon={<GraduationCap size={20} className="text-blue-800" />}/>
                <Card
                    label="Comunicaciones"
                    value={stats.totalComs}
                    color="border-purple-500"
                    textColor="text-purple-700"
                    icon={<MessageSquare size={20} className="text-purple-700" />}/>
                <Card
                    label="Alertas Críticas"
                    value={stats.urgentes}
                    color="border-rose-500"
                    textColor="text-red-700"
                    icon={<AlertTriangle size={20} className="text-rose-700" />}/>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* SALUD ACADÉMICA */}
                <div className="lg:col-span-2 bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100">
                    <h3 className="font-black text-slate-700 text-xs mb-8 uppercase tracking-widest flex items-center gap-2">
                        <div className="w-2 h-2 bg-blue-600 rounded-full animate-pulse" /> Salud Académica (Vigesimal) - {area}
                    </h3>

                    <div className="h-72 w-full flex items-center justify-center p-4">
                        <Doughnut
                            key={`${aula}-${area}-${bimestre}-${stats.totalNotas}`}
                            data={{
                                labels: NIVELES_VIGESIMALES.map(n => n.label),
                                datasets: [{
                                    data: stats.chartData,
                                    backgroundColor: NIVELES_VIGESIMALES.map(n => n.color),
                                    spacing: 3,
                                    borderRadius: 4,
                                    borderWidth: 0,
                                    hoverOffset: 15,
                                }]
                            }}
                            options={{
                                responsive: true,
                                maintainAspectRatio: false,
                                plugins: {
                                    legend: {
                                        display: true,
                                        position: 'bottom',
                                        labels: {
                                            usePointStyle: true,
                                            padding: 24,
                                            font: { size: 12, weight: '600' },
                                            generateLabels: (chart) => {
                                                const { data } = chart;
                                                return data.labels.map((label, i) => ({
                                                    text: label,
                                                    fillStyle: data.datasets[0].backgroundColor[i],
                                                    fontColor: data.datasets[0].backgroundColor[i],
                                                    hidden: false,
                                                    index: i
                                                }));
                                            }
                                        }
                                    },
                                    tooltip: {
                                        backgroundColor: 'rgba(0, 0, 0, 0.85)',
                                        callbacks: {
                                            label: (context) => {
                                                const total = context.dataset.data.reduce((a, b) => a + b, 0);
                                                const percentage = total > 0 ? ((context.raw / total) * 100).toFixed(1) : 0;
                                                return ` ${context.label}: ${context.raw} Estudiantes (${percentage}%)`;
                                            }
                                        }
                                    }
                                },
                                cutout: '65%'
                            }}
                        />
                    </div>
                </div>

                {/* TASA DE LECTURA */}
                <div className="bg-white p-8 rounded-[2.5rem] shadow-sm border border-slate-100 flex flex-col justify-between">
                    <div>
                        <h3 className="font-black text-slate-700 text-xs mb-8 uppercase tracking-widest flex items-center gap-2">
                            <Send size={14} className="text-purple-500" /> Seguimiento de Padres
                        </h3>
                        <div className="space-y-10">
                            <ProgressItem
                                label="Leídos / Confirmados"
                                current={stats.leidos}
                                total={stats.totalComs}
                                color="bg-emerald-500"
                            />
                            <ProgressItem
                                label="Sin Confirmar (Pendientes)"
                                current={stats.pendientes}
                                total={stats.totalComs}
                                color={stats.pendientes > (stats.totalComs / 2) ? "bg-rose-500" : "bg-slate-200"}
                            />
                        </div>
                    </div>
                    <div className={`mt-6 p-4 rounded-2xl border border-dashed transition-colors ${stats.pendientes > (stats.totalComs / 2) ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'}`}>
                        <p className="text-[10px] font-black text-slate-500 uppercase mb-1">Estado de Gestión:</p>
                        <p className="text-[11px] font-bold text-slate-600 leading-tight">
                            {stats.pendientes > (stats.totalComs / 2)
                                ? "⚠️ Atención prioritaria: Gran cantidad de padres no han leído los comunicados."
                                : "✅ La mayoría de padres están informados correctamente."}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
};

const Card = ({ label, value, color, textColor = "text-slate-800", textStyle, icon }) => (
    <div className={`bg-white p-6 rounded-[2.2rem] shadow-sm border-b-[6px] ${color} flex flex-col items-center justify-center text-center transition-all hover:-translate-y-2 hover:shadow-lg`}>
        <div className="mb-2 p-3 bg-sky-100 rounded-2xl">{icon}</div>
        <p
            className={`text-3xl font-semibold tracking-tighter ${textColor}`}
            style={textStyle}>
            {value}
        </p>
        <p className="text-[10px] font-black text-blue-600 uppercase mt-1 tracking-widest">{label}</p>
    </div>
);

const ProgressItem = ({ label, current, total, color }) => {
    const percentage = total > 0 ? (current / total) * 100 : 0;
    return (
        <div className="space-y-2">
            <div className="flex justify-between items-end">
                <span className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">{label}</span>
                <span className="text-xs font-black text-slate-800">{Math.round(percentage)}%</span>
            </div>
            <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden shadow-inner border border-slate-50">
                <div
                    className={`${color} h-full rounded-full transition-all duration-1000 ease-in-out`}
                    style={{ width: `${percentage}%` }}
                />
            </div>
        </div>
    );
};

export default DashboardPage;