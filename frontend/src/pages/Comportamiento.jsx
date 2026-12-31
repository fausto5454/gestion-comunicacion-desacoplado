import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { Save, FileSpreadsheet, CheckCircle2, Loader2, Download, AlertCircle } from 'lucide-react';
import { supabase } from '../config/supabaseClient';
import XLSX from 'xlsx-js-style';
import ExcelJS from 'exceljs';
import Swal from 'sweetalert2';

const AREA_COMPORTAMIENTO = 'COMPORTAMIENTO';

const DIMENSIONES_COMPORTAMIENTO = [
  'PUNTUALIDAD Y PRESENTACIÓN',
  'RESPETO A NORMAS Y AUTORIDAD',
  'CONVIVENCIA Y TRATO ENTRE PARES',
  'CUIDADO DE BIENES E INFRAESTRUCTURA',
];

const OPCIONES_NOTAS_20 = Array.from({ length: 21 }, (_, n) => n);

const normalizarID = (t) =>
  t
    ? String(t)
        .trim()
        .toUpperCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    : '';

const parsearNota20 = (val) => {
  if (val === null || val === undefined || val === '' || val === '-') return null;
  const limpio = String(val).trim();
  if (!/^\d+$/.test(limpio)) return null;
  const num = Number(limpio);
  return Number.isInteger(num) && num >= 0 && num <= 20 ? num : null;
};

const redondearNota20 = (valor) => {
  if (valor === null || valor === undefined || valor === '' || valor === '-') return null;
  const num = typeof valor === 'number' ? valor : Number(String(valor).replace(',', '.').trim());
  if (!Number.isFinite(num) || num < 0 || num > 20) return null;
  return Math.round(num);
};

const COLORES_VIGESIMALES = {
  '0 - 10': 'FF0000',
  '11 - 20': '000000',
};

const getColorSolo = (nota) => {
  if (nota === null || nota === undefined || nota === '' || nota === '-') {
    return 'text-slate-400';
  }
  const num = redondearNota20(nota);
  if (num === null) return 'text-slate-400';
  return num <= 10 ? 'text-red-600' : 'text-slate-900';
};

const getColorNota = (nota) => `font-normal ${getColorSolo(nota)}`;

const getColorNota20 = (nota) => {
  const num = redondearNota20(nota);
  if (num === null) return COLORES_VIGESIMALES['11 - 20'];
  return num <= 10 ? COLORES_VIGESIMALES['0 - 10'] : COLORES_VIGESIMALES['11 - 20'];
};

const obtenerTextoBimestre = (num) => {
  const bimestres = {
    1: '1° BIMESTRE',
    2: '2° BIMESTRE',
    3: '3° BIMESTRE',
    4: '4° BIMESTRE',
  };
  return bimestres[num] || '1° BIMESTRE';
};

const Comportamiento = ({ perfilUsuario, session }) => {
  const [grado, setGrado] = useState('');
  const [area] = useState(AREA_COMPORTAMIENTO);
  const [bimestre, setBimestre] = useState(1);
  const [alumnos, setAlumnos] = useState([]);
  const [notas, setNotas] = useState({});
  const [generos, setGeneros] = useState({});
  const [dnis, setDnis] = useState({});
  const [estadosAlumnos, setEstadosAlumnos] = useState({});
  const [filtroEstado, setFiltroEstado] = useState('TODOS');
  const [mensaje, setMensaje] = useState(null);
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [asignacionesDocente, setAsignacionesDocente] = useState([]);
  const [errorCarga, setErrorCarga] = useState('');
  const [dnisConRegistroPrevio, setDnisConRegistroPrevio] = useState(() => new Set());
  const [dnisConNotasPrevias, setDnisConNotasPrevias] = useState(() => new Set());
  const [docenteArea, setDocenteArea] = useState('NO ASIGNADO');
  const [tutorId, setTutorId] = useState(null);
  const tablaScrollRef = useRef(null);

  const dimensiones = DIMENSIONES_COMPORTAMIENTO;

  const rolActual = Number(perfilUsuario?.rol_id || session?.user?.user_metadata?.rol_id);
  const esEstudiante = rolActual === 6;
  const esAdmin = rolActual === 1;
  
  useEffect(() => {
    const fetchAsignaciones = async () => {
      if (!perfilUsuario?.id_usuario) return;
      const { data, error } = await supabase
        .from('docente_asignaciones')
        .select('grado, seccion, area')
        .eq('id_usuario', perfilUsuario.id_usuario);

      if (!error) setAsignacionesDocente(data || []);
    };
    fetchAsignaciones();
  }, [perfilUsuario]);

  const opcionesPermitidas = useMemo(() => {
    if (esAdmin) {
      return {
        grados: [
          '1° A', '1° B', '1° C',
          '2° A', '2° B', '2° C',
          '3° A', '3° B',
          '4° A', '4° B',
          '5° A', '5° B',
        ],
        areas: [AREA_COMPORTAMIENTO],
      };
    }

    if (esEstudiante && perfilUsuario?.grado) {
      return {
        grados: [`${perfilUsuario.grado} ${perfilUsuario.seccion || ''}`.trim()],
        areas: [AREA_COMPORTAMIENTO],
      };
    }

    const gradosUnicos = [
      ...new Set(asignacionesDocente.map((a) => `${a.grado} ${a.seccion}`.trim())),
    ];

    return {
      grados: gradosUnicos,
      areas: [AREA_COMPORTAMIENTO],
    };
  }, [esAdmin, esEstudiante, perfilUsuario, asignacionesDocente]);

  useEffect(() => {
    if (opcionesPermitidas.grados.length > 0 && !grado) {
      setGrado(opcionesPermitidas.grados[0]);
    }
  }, [opcionesPermitidas.grados, grado]);

  const cargarDatos = useCallback(async () => {
    if (!grado || grado.includes('Cargando') || !bimestre) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorCarga('');
    setNotas({});
    setDnisConRegistroPrevio(new Set());

    try {
      const partes = String(grado).trim().split(/\s+/);
      const gradoRaw = partes[0] || '';
      const seccionDB = (partes[1] || 'A').trim().toUpperCase();
      const gradoNum = gradoRaw.replace(/[^\d]/g, '');
      const variantesGrado = [...new Set([gradoRaw, gradoNum, `${gradoNum}°`].filter(Boolean))];
      const bimestreNum = Number(bimestre);

      const dniEstudiante =
        perfilUsuario?.dni ||
        perfilUsuario?.dni_estudiante ||
        localStorage.getItem('dni_estudiante');

      let queryMat = supabase
        .from('matriculas')
        .select('dni_estudiante, apellido_paterno, apellido_materno, nombres, genero, estado_estudiante, grado, seccion')
        .ilike('seccion', seccionDB);

      if (variantesGrado.length === 1) {
        queryMat = queryMat.eq('grado', variantesGrado[0]);
      } else if (variantesGrado.length > 1) {
        queryMat = queryMat.in('grado', variantesGrado);
      }

      if (esEstudiante && dniEstudiante) {
        queryMat = queryMat.eq('dni_estudiante', String(dniEstudiante).trim());
      } else {
        queryMat = queryMat.order('apellido_paterno', { ascending: true });
      }

      const { data: matriculados, error: matError } = await queryMat;
      if (matError) throw matError;

      const listaAlumnos = [];
      const mapaDnis = {};
      const mapaGeneros = {};
      const mapaEstados = {};

      (matriculados || []).forEach((m) => {
        const apellidos = [m.apellido_paterno, m.apellido_materno].filter(Boolean).join(' ').trim();
        const nombreFull = (apellidos ? `${apellidos}, ${m.nombres || ''}` : m.nombres || '')
          .toUpperCase()
          .trim();
        const dniKey = String(m.dni_estudiante || '').trim();
        if (!nombreFull || !dniKey) return;

        listaAlumnos.push(nombreFull);
        mapaDnis[nombreFull] = dniKey;
        mapaGeneros[nombreFull] = m.genero || '';
        mapaEstados[dniKey] = m.estado_estudiante || 'ACTIVO';
      });

      setAlumnos(listaAlumnos);
      setDnis(mapaDnis);
      setGeneros(mapaGeneros);
      setEstadosAlumnos(mapaEstados);

      const dnisConsulta = Object.values(mapaDnis);
      if (dnisConsulta.length === 0) {
        setNotas({});
        setDnisConRegistroPrevio(new Set());
        return;
      }

      const { data: califData, error: califError } = await supabase
        .from('calificaciones')
        .select('*')
        .eq('area', area)
        .eq('bimestre', bimestreNum)
        .in('dni_estudiante', dnisConsulta);

      if (califError) throw califError;

      const filasCalif = Array.isArray(califData) ? califData : [];
      const cargados = new Set(
        filasCalif.map((row) => String(row.dni_estudiante || '').trim()).filter(Boolean)
      );
      setDnisConRegistroPrevio(cargados);

      const nuevasNotas = {};
      filasCalif.forEach((reg) => {
        const dniBusqueda = String(reg.dni_estudiante || '').trim();
        for (let c = 1; c <= 4; c++) {
          for (let d = 1; d <= 4; d++) {
            const num = parsearNota20(reg[`c${c}_d${d}`]);
            if (num !== null) {
              nuevasNotas[`${dniBusqueda}-${c - 1}-${d}`] = num;
            }
          }
        }
      });

      setNotas(nuevasNotas);
    } catch (err) {
      console.error('Error cargando comportamiento:', err);
      setErrorCarga(err.message || 'No se pudo cargar la matrícula.');
    } finally {
      setLoading(false);
    }
  }, [grado, bimestre, area, perfilUsuario, esEstudiante]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  const alumnosFiltrados = useMemo(() => {
    const estadoObjetivo = String(filtroEstado || 'TODOS').trim().toUpperCase();
    const rolUsuario = Number(perfilUsuario?.rol_id || session?.user?.user_metadata?.rol_id);

    return [...alumnos]
      .filter((nombre) => {
        if (!nombre || !String(nombre).trim()) return false;

        const nombreKey = nombre.toUpperCase().trim();
        const dniEst = String(dnis[nombreKey] || '').trim();

        let coincideRol = rolUsuario === 1 || rolUsuario === 3 || !rolUsuario;
        if (!coincideRol) {
          const idFila = normalizarID(nombre);
          const idUsuario = normalizarID(perfilUsuario?.nombre_completo);
          coincideRol = idFila.includes(idUsuario) || idUsuario.includes(idFila);
        }

        if (!coincideRol) return false;
        if (estadoObjetivo === 'TODOS' || estadoObjetivo === 'TODO') return true;

        const estadoAlumno = String(estadosAlumnos[dniEst] || 'ACTIVO').trim().toUpperCase();
        return estadoAlumno === estadoObjetivo;
      })
      .sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base', numeric: true }));
   }, [alumnos, filtroEstado, dnis, estadosAlumnos, perfilUsuario, session]);

   const obtenerDniPorNombre = useCallback(
    (nombre) => {
      if (!nombre) return '';
      const limpio = String(nombre).trim();
      if (/^\d{6,10}$/.test(limpio)) return limpio;
      const key = limpio.toUpperCase();
      return String(dnis[key] || normalizarID(limpio)).trim();
    },
    [dnis]
  );

  const calcularLogroBimestral = useCallback(
    (dniKey, bimestreActual = 1) => {
      const limpioDni = String(dniKey || '').trim();
      if (!limpioDni) {
        return { promedio: null, notaBimestral: null, bimestre: bimestreActual };
      }

      const validas = [];
      for (let c = 0; c < 4; c++) {
        for (let d = 1; d <= 4; d++) {
          const nota = parsearNota20(notas[`${limpioDni}-${c}-${d}`]);
          if (nota !== null) validas.push(nota);
        }
      }

      if (validas.length === 0) {
        return { promedio: null, notaBimestral: null, bimestre: bimestreActual };
      }

      const promedio = validas.reduce((acc, n) => acc + n, 0) / validas.length;
      const notaBimestral = redondearNota20(promedio);

      return {
        promedio: Number(promedio.toFixed(2)),
        notaBimestral,
        bimestre: bimestreActual,
      };
    },
    [notas]
  );

  const calcularPromedioDimension = useCallback(
    (nombreOrDni, dimIdx) => {
      const dniKey = obtenerDniPorNombre(nombreOrDni);
      if (!dniKey) return null;

      let suma = 0;
      let cont = 0;
      for (let d = 1; d <= 4; d++) {
        const nota = parsearNota20(notas[`${dniKey}-${dimIdx}-${d}`]);
        if (nota !== null) {
          suma += nota;
          cont++;
        }
      }
      return cont === 0 ? null : Math.round(suma / cont);
    },
    [notas, obtenerDniPorNombre]
  );

  const calcularPromedioGeneral = useCallback(
    (nombreOrDni) => {
      const dniKey = obtenerDniPorNombre(nombreOrDni);
      if (!dniKey) return null;

      let suma = 0;
      let cont = 0;
      dimensiones.forEach((_, dimIdx) => {
        const prom = calcularPromedioDimension(dniKey, dimIdx);
        if (prom !== null) {
          suma += prom;
          cont++;
        }
      });
      return cont === 0 ? null : Math.round(suma / cont);
    },
    [dimensiones, calcularPromedioDimension, obtenerDniPorNombre]
  );

  const handleGuardarTodo = async () => {
  if (!grado || !area || !bimestre || guardando) return;

  setGuardando(true);
  const batchCalificaciones = [];
  const alumnosOmitidos = [];
  const dnisConNotasEnFrontend = new Set();

  try {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();
    if (userError) throw userError;

    const correo_electronicoResponsable = user?.email || 'usuario_desconocido';

    const partes = grado.trim().split(/\s+/);
    let numGrado = partes[0]?.trim().toUpperCase() || '';
    if (numGrado && !numGrado.includes('°')) {
      numGrado = `${numGrado}°`;
    }
    const seccionFinal = partes[1]?.trim().toUpperCase() || 'A';

    const areaNormalizada = area.toUpperCase().trim();
    const bimestreInt = parseInt(bimestre, 10);

    alumnos.forEach((nombre) => {
      const nombreKey = (nombre || '').toUpperCase().trim();
      const dni = String(dnis[nombreKey] || '').trim();

      if (!dni) {
        alumnosOmitidos.push({ nombre: nombreKey, razon: 'DNI no vinculado' });
        return;
      }

      const gen = generos[nombreKey] || '';
      const situacionAcademica = estadosAlumnos[dni] || 'ACTIVO';
      const esInactivo =
        situacionAcademica === 'RETIRADO' || situacionAcademica === 'TRASLADADO';

      const desempenos = {};
      let tieneAlgunaNotaEnFrontend = false;

      for (let c = 1; c <= 4; c++) {
        for (let d = 1; d <= 4; d++) {
          const notaValida = parsearNota20(notas[`${dni}-${c - 1}-${d}`]);
          if (notaValida !== null) tieneAlgunaNotaEnFrontend = true;
          desempenos[`c${c}_d${d}`] = esInactivo ? null : notaValida;
        }
      }

      if (tieneAlgunaNotaEnFrontend && !esInactivo) {
        dnisConNotasEnFrontend.add(dni);
      }

      const teniaNotasPrevias = dnisConNotasPrevias.has(dni);

      // Solo omitimos si NO tiene notas en frontend Y tampoco tenía notas previas para borrar
      if (
        !tieneAlgunaNotaEnFrontend &&
        !teniaNotasPrevias &&
        (situacionAcademica === 'ACTIVO' || situacionAcademica === 'INGRESANTE')
      ) {
        alumnosOmitidos.push({ nombre: nombreKey, razon: 'Sin calificaciones' });
        return;
      }

      const obtenerUltimaNota = (compIdx) => {
        const notasValidas = [1, 2, 3, 4]
          .map((d) => parsearNota20(notas[`${dni}-${compIdx}-${d}`]))
          .filter((n) => n !== null);
        return notasValidas.length > 0 ? notasValidas[notasValidas.length - 1] : null;
      };

      const p1 = esInactivo ? null : obtenerUltimaNota(0);
      const p2 = esInactivo ? null : obtenerUltimaNota(1);
      const p3 = esInactivo ? null : obtenerUltimaNota(2);
      const p4 = esInactivo ? null : obtenerUltimaNota(3);

      const calculoBimestral = calcularLogroBimestral(dni, bimestreInt);
      const logroFinal = esInactivo ? null : calculoBimestral.notaBimestral;

      batchCalificaciones.push({
        dni_estudiante: dni,
        nombre_estudiante: nombreKey,
        grado: numGrado,
        seccion: seccionFinal,
        area: areaNormalizada,
        bimestre: bimestreInt,
        genero: gen,
        ...desempenos,
        promedio_c1: p1,
        promedio_c2: p2,
        promedio_c3: p3,
        promedio_c4: p4,
        logro_bimestral: logroFinal,
        estado_estudiante: situacionAcademica,
        correo_electronico: correo_electronicoResponsable,
      });
    });

    // 1. Filas válidas para upsert
    const batchParaGuardar = batchCalificaciones.filter((fila) => {
      const esInactivo =
        fila.estado_estudiante === 'RETIRADO' || fila.estado_estudiante === 'TRASLADADO';
      if (esInactivo) return dnisConRegistroPrevio.has(fila.dni_estudiante);

      return [
        fila.c1_d1, fila.c1_d2, fila.c1_d3, fila.c1_d4,
        fila.c2_d1, fila.c2_d2, fila.c2_d3, fila.c2_d4,
        fila.c3_d1, fila.c3_d2, fila.c3_d3, fila.c3_d4,
        fila.c4_d1, fila.c4_d2, fila.c4_d3, fila.c4_d4,
      ].some((v) => v !== null && v !== undefined);
    });

    // 2. DNIs con notas previas que quedaron en '-' (borrado desde frontend)
    const dnisGuardadosSet = new Set(
      batchParaGuardar.map((f) => String(f.dni_estudiante || '').trim())
    );
    const previasNormalizadas = new Set(
      Array.from(dnisConNotasPrevias || []).map((dni) => String(dni || '').trim())
    );

    const dnisParaEliminar = Array.from(previasNormalizadas).filter(
      (dni) =>
        dni &&
        !dnisGuardadosSet.has(dni) &&
        !dnisConNotasEnFrontend.has(dni)
    );

    // 3. Conteos coherentes para el modal
    const dnisEliminadosSet = new Set(dnisParaEliminar);

    const omitidosActivos = alumnos.filter((nombre) => {
      const nombreKey = (nombre || '').toUpperCase().trim();
      const dni = String(dnis[nombreKey] || '').trim();
      if (!dni) return true;

      const situacion = estadosAlumnos[dni] || 'ACTIVO';
      const esInactivo = situacion === 'RETIRADO' || situacion === 'TRASLADADO';
      if (esInactivo) return false;

      return !dnisGuardadosSet.has(dni) && !dnisEliminadosSet.has(dni);
    }).length;

    const inactivosSinCambios = alumnos.filter((nombre) => {
      const nombreKey = (nombre || '').toUpperCase().trim();
      const dni = String(dnis[nombreKey] || '').trim();
      if (!dni) return false;

      const situacion = estadosAlumnos[dni] || 'ACTIVO';
      const esInactivo = situacion === 'RETIRADO' || situacion === 'TRASLADADO';
      return esInactivo && !dnisGuardadosSet.has(dni) && !dnisEliminadosSet.has(dni);
    }).length;

    if (batchParaGuardar.length === 0 && dnisParaEliminar.length === 0) {
      await Swal.fire({
        icon: 'info',
        title: 'SIN DATOS',
        text: 'No hay calificaciones válidas para guardar ni registros por eliminar.',
      });
      return;
    }

    // 4. Modal de confirmación unificado
    const result = await Swal.fire({
      title:
        '<span style="color:#1e293b; font-weight:800; font-size:22px;">CONFIRMAR REGISTRO</span>',
      html: `
        <div style="text-align: left; font-size: 14px; color: #475569; padding: 0 10px;">
          <p style="margin-bottom: 15px;">Se procesará la información oficial de <b>${areaNormalizada}</b> en el servidor central.</p>
          <div style="background: #f1f5f9; padding: 20px; border-radius: 24px; border: 1px solid #e2e8f0; margin-bottom: 10px;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 10px;">
              <span style="font-weight: 500;">✅ Estudiantes listos:</span>
              <span style="font-weight: 800; color: #10b981; background: #d1fae5; padding: 4px 15px; border-radius: 50px;">${batchParaGuardar.length}</span>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: ${(inactivosSinCambios > 0 || dnisParaEliminar.length > 0) ? '10px' : '0'};">
              <span style="font-weight: 500;">⚠️ Registros omitidos:</span>
              <span style="font-weight: 800; color: #f43f5e; background: #fee2e2; padding: 4px 15px; border-radius: 50px;">${omitidosActivos}</span>
            </div>
            ${
              inactivosSinCambios > 0
                ? `<div style="display: flex; justify-content: space-between; margin-bottom: ${dnisParaEliminar.length > 0 ? '10px' : '0'};">
                    <span style="font-weight: 500;">⏸️ Inactivos sin registro:</span>
                    <span style="font-weight: 800; color: #64748b; background: #e2e8f0; padding: 4px 15px; border-radius: 50px;">${inactivosSinCambios}</span>
                  </div>`
                : ''
            }
            ${
              dnisParaEliminar.length > 0
                ? `<div style="display: flex; justify-content: space-between;">
                    <span style="font-weight: 500;">🗑️ Por eliminar (en '-'):</span>
                    <span style="font-weight: 800; color: #dc2626; background: #fee2e2; padding: 4px 15px; border-radius: 50px;">${dnisParaEliminar.length}</span>
                  </div>`
                : ''
            }
          </div>
          <p style="font-size: 11px; color: #94a3b8; text-align: center; margin-top: 15px;">
            Responsable de envío: <br/> <b>${correo_electronicoResponsable}</b>
          </p>
        </div>`,
      icon: 'question',
      iconColor: '#0f172a',
      showCancelButton: true,
      confirmButtonColor: '#0f172a',
      cancelButtonColor: '#0cad07',
      confirmButtonText: 'SÍ, GUARDAR AHORA',
      cancelButtonText: 'REVISAR',
      reverseButtons: true,
      background: '#ffffff',
      borderRadius: '30px',
    });

    if (!result.isConfirmed) return;

    // 5. Upsert de filas con notas
    let totalActualizados = 0;
    if (batchParaGuardar.length > 0) {
      const { data, error } = await supabase
        .from('calificaciones')
        .upsert(batchParaGuardar, { onConflict: 'dni_estudiante,area,bimestre' })
        .select();

      if (error) throw error;
      totalActualizados = data?.length ?? batchParaGuardar.length;
    }

    // 6. Delete de registros que quedaron vacíos ('-')
    if (dnisParaEliminar.length > 0) {
      const { error: delError } = await supabase
        .from('calificaciones')
        .delete()
        .eq('area', areaNormalizada)
        .eq('bimestre', bimestreInt)
        .in('dni_estudiante', dnisParaEliminar);

      if (delError) throw delError;

      setNotas((prev) => {
        const next = { ...prev };
        dnisParaEliminar.forEach((dni) => {
          for (let c = 0; c < 4; c++) {
            for (let d = 1; d <= 4; d++) {
              delete next[`${dni}-${c}-${d}`];
            }
          }
        });
        return next;
      });
    }

    // 7. Sincronizar Sets de registros y notas previas
    setDnisConRegistroPrevio((prev) => {
      const next = new Set(prev);
      dnisParaEliminar.forEach((dni) => next.delete(dni));
      batchParaGuardar.forEach((row) => next.add(row.dni_estudiante));
      return next;
    });

    setDnisConNotasPrevias((prev) => {
      const next = new Set(prev);
      dnisParaEliminar.forEach((dni) => next.delete(dni));
      batchParaGuardar.forEach((row) => next.add(row.dni_estudiante));
      return next;
    });

    // 8. Modal de éxito coherente
    const resumenPartes = [];
    if (totalActualizados > 0) {
      resumenPartes.push(
        `se ${totalActualizados === 1 ? 'actualizó' : 'actualizaron'} <b style="color:#15803d;">${totalActualizados}</b> ${totalActualizados === 1 ? 'registro' : 'registros'}`
      );
    }
    if (dnisParaEliminar.length > 0) {
      resumenPartes.push(
        `se ${dnisParaEliminar.length === 1 ? 'eliminó' : 'eliminaron'} <b style="color:#dc2626;">${dnisParaEliminar.length}</b> ${dnisParaEliminar.length === 1 ? 'registro' : 'registros'}`
      );
    }

    await Swal.fire({
      icon: 'success',
      iconColor: '#16a34a',
      title:
        '<span style="color:#15803d; font-weight:800; font-size:22px;">¡REGISTRO EXITOSO!</span>',
      html: `
        <div style="text-align:center; font-size:14px; color:#475569; padding:4px 8px;">
          <p style="margin:0 0 12px 0;">
            En <b>${areaNormalizada}</b> ${resumenPartes.join(' y ') || 'no hubo cambios'}.
          </p>
          <span style="display:inline-block; background:#dcfce7; color:#166534; font-weight:700; font-size:11px; padding:4px 12px; border-radius:999px;">
            ${numGrado} ${seccionFinal} · ${obtenerTextoBimestre(bimestreInt)}
          </span>
        </div>
      `,
      confirmButtonText: 'ACEPTAR',
      confirmButtonColor: '#16a34a',
      background: '#ffffff',
      borderRadius: '28px',
    });
   } catch (err) {
    console.error('Error guardando comportamiento:', err);
    await Swal.fire({
      icon: 'error',
      title: 'ERROR AL GUARDAR',
      text: err?.message || 'No se pudo completar el guardado.',
    });
   } finally {
    setGuardando(false);
  }
 };

const obtenerDocenteSesion = useCallback(async () => {
  // 1) Sesión activa en Supabase Auth -> public.usuarios
  try {
    const { data: authData } = await supabase.auth.getUser();
    const authUser = authData?.user;

    if (authUser?.id || authUser?.email) {
      let query = supabase
        .from('usuarios')
        .select('nombre_completo, correo_electronico, rol');

      if (authUser.id) {
        query = query.eq('id_usuario', authUser.id);
      } else {
        query = query.eq('correo_electronico', authUser.email);
      }

      const { data: perfil } = await query.limit(1).maybeSingle();
      const nombrePerfil = String(perfil?.nombre_completo || '').trim();
      if (nombrePerfil) return nombrePerfil.toUpperCase();

      const metaNombre = String(
        authUser.user_metadata?.nombre_completo ||
        authUser.user_metadata?.full_name ||
        authUser.email ||
        ''
      ).trim();
      if (metaNombre) return metaNombre.toUpperCase();
    }
  } catch {
    // Continúa al fallback local
  }

  // 2) Fallback si tu login guarda el usuario en localStorage
  try {
    const claves = ['usuario', 'sesion', 'user', 'usuarioActual', 'usuario_actual'];
    for (const clave of claves) {
      const raw = localStorage.getItem(clave);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const nombreLocal = String(
        parsed?.nombre_completo || parsed?.nombre || parsed?.correo_electronico || ''
      ).trim();
      if (nombreLocal) return nombreLocal.toUpperCase();
    }
  } catch {
    // Ignora JSON inválido
  }

  return 'NO ASIGNADO';
}, []);

useEffect(() => {
  let activo = true;

  (async () => {
    const nombreActivo = await obtenerDocenteSesion();
    if (activo) {
      setDocenteArea(nombreActivo || 'NO ASIGNADO');
    }
  })();

  return () => {
    activo = false;
   };
  }, [grado, obtenerDocenteSesion]);

  const normalizarRgb = (valor, fallback = '0F172A') => {
  if (!valor || typeof valor !== 'string') return fallback;
  const limpio = valor.replace('#', '').trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(limpio) ? limpio : fallback;
};

const getEstiloSexoExcel = (sexo, zebraFill, borderThin) => {
  const base = {
    border: borderThin,
    alignment: { horizontal: 'center', vertical: 'center' },
    fill: { fgColor: { rgb: zebraFill } },
  };

  if (sexo === 'H') {
    return { ...base, font: { bold: true, sz: 9, color: { rgb: '2563EB' } } };
  }
  if (sexo === 'M') {
    return { ...base, font: { bold: true, sz: 9, color: { rgb: 'DB2777' } } };
  }
  return { ...base, font: { sz: 9, color: { rgb: '94A3B8' } } };
};

 const obtenerConclusionComportamiento = (nota) => {
  if (nota === null || nota === undefined || Number.isNaN(Number(nota))) {
    return 'Sin calificación registrada en el periodo.';
  }
  const valor = Number(nota);
  if (valor >= 18) {
    return 'Destacado: evidencia convivencia armónica, responsabilidad y respeto ejemplar a las normas.';
  }
  if (valor >= 14) {
    return 'Logrado: cumple con las normas de convivencia y muestra actitud positiva en el aula.';
  }
  if (valor >= 11) {
    return 'En proceso: requiere seguimiento y orientación constante para consolidar hábitos de conducta.';
  }
  return 'En inicio: necesita intervención tutorial, compromiso familiar y plan de mejora conductual.';
 };
 
  const exportarExcel = useCallback(
  (bimestreSeleccionado = bimestre) => {
    if (!Array.isArray(alumnosFiltrados) || alumnosFiltrados.length === 0) {
      Swal.fire({
        icon: 'info',
        title: 'Sin registros',
        text: `No hay estudiantes con estado "${filtroEstado}" para exportar.`,
      });
      return;
    }

    const borderThin = {
      top: { style: 'thin', color: { rgb: 'CBD5E1' } },
      bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
      left: { style: 'thin', color: { rgb: 'CBD5E1' } },
      right: { style: 'thin', color: { rgb: 'CBD5E1' } },
    };

    const borderHeader = {
      top: { style: 'thin', color: { rgb: '14532D' } },
      bottom: { style: 'medium', color: { rgb: '14532D' } },
      left: { style: 'thin', color: { rgb: '14532D' } },
      right: { style: 'thin', color: { rgb: '14532D' } },
    };

    const estiloInfoCentrado = {
      font: { bold: true, sz: 8.5, color: { rgb: '1E293B' } },
      fill: { fgColor: { rgb: 'F0FDF4' } },
      border: borderThin,
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    };

    const estiloTitulo = {
      font: { bold: true, sz: 12.5, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '15803D' } },
      alignment: { horizontal: 'center', vertical: 'center' },
    };

    const estiloInfo = {
      font: { bold: true, sz: 8.5, color: { rgb: '1E293B' } },
      fill: { fgColor: { rgb: 'F0FDF4' } },
      border: borderThin,
      alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
    };

    const estiloInfoFecha = {
      ...estiloInfo,
      alignment: { horizontal: 'right', vertical: 'center', wrapText: true },
    };

    const estiloHeaderPizarra = {
      font: { bold: true, sz: 8, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '475569' } },
      border: borderHeader,
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    };

    const estiloSubEncabezado = {
      font: { bold: true, sz: 8, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '334155' } },
      border: borderHeader,
      alignment: { horizontal: 'center', vertical: 'center' },
    };

    const estiloHeaderNum = {
      font: { bold: true, sz: 8.5, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '047857' } },
      border: borderHeader,
      alignment: { horizontal: 'center', vertical: 'center' },
    };

    const estiloHeaderSexo = {
      font: { bold: true, sz: 8.5, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: 'BE185D' } },
      border: borderHeader,
      alignment: { horizontal: 'center', vertical: 'center' },
    };

    const estiloHeaderProm = {
      font: { bold: true, sz: 8, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '16A34A' } }, // Verde intenso en subcabecera PROM
      border: borderHeader,
      alignment: { horizontal: 'center', vertical: 'center' },
    };

    const estiloCeldaProm = {
      font: { bold: true, sz: 8.5, color: { rgb: '065F46' } },
      fill: { fgColor: { rgb: 'ECFDF5' } }, // Verde menta suave en filas PROM
      border: borderThin,
      alignment: { horizontal: 'center', vertical: 'center' },
    };

    const estiloHeaderNotaFinal = {
      font: { bold: true, sz: 8, color: { rgb: '1E293B' } },
      fill: { fgColor: { rgb: 'FACC15' } },
      border: borderHeader,
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    };

    const estiloHeaderConclusion = {
      font: { bold: true, sz: 8, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '0F766E' } },
      border: borderHeader,
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    };

    const estiloNumCelda = {
      font: { bold: true, sz: 8.5, color: { rgb: '334155' } },
      fill: { fgColor: { rgb: 'D1FAE5' } },
      border: borderThin,
      alignment: { horizontal: 'center', vertical: 'center' },
    };

    const estiloPromedioCol = {
      font: { bold: true, sz: 8.5, color: { rgb: '065F46' } },
      fill: { fgColor: { rgb: 'DCFCE7' } },
      border: borderThin,
      alignment: { horizontal: 'center', vertical: 'center' },
    };

    const estiloBase = {
      font: { sz: 8.5, color: { rgb: '0F172A' } },
      border: borderThin,
      alignment: { horizontal: 'center', vertical: 'center' },
    };

    const dims = Array.isArray(dimensiones) ? dimensiones : [];
    const totalCols = 3 + dims.length * 5 + 2;
    const colNotaFinal = totalCols - 2;
    const colConclusion = totalCols - 1;

    const filaConEstilo = (estilo = {}) =>
      Array.from({ length: totalCols }, () => ({ v: '', s: estilo }));

    const textoBimestre =
      typeof obtenerTextoBimestre === 'function'
        ? obtenerTextoBimestre(bimestreSeleccionado)
        : `${bimestreSeleccionado}° BIMESTRE`;

    const docenteFinal = String(docenteArea || '').trim() || 'NO ASIGNADO';
    const gradoTexto = String(grado || '-').trim();
    const fechaHoy = new Date().toLocaleDateString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });

    const rows = [];

    // Fila 0: Título
    const filaTitulo = filaConEstilo(estiloTitulo);
    filaTitulo[0] = {
      v: `REGISTRO DE COMPORTAMIENTO (0 - 20) · ${textoBimestre}`,
      s: estiloTitulo,
    };
    rows.push(filaTitulo);

    // Fila 1: Encabezado anclado a los bloques reales de la tabla
    const filaInfo = filaConEstilo(estiloInfoCentrado);
    const finArea = Math.min(2, totalCols - 1);
    const inicioGrado = Math.min(3, totalCols - 1);
    const finGrado = Math.min(7, totalCols - 1);
    const inicioDocente = Math.min(8, totalCols - 1);
    const finDocente = Math.max(inicioDocente, colNotaFinal - 1);

    filaInfo[0] = { v: `ÁREA: ${AREA_COMPORTAMIENTO}`, s: estiloInfoCentrado };
    if (inicioGrado < totalCols) {
      filaInfo[inicioGrado] = { v: `GRADO: ${gradoTexto}`, s: estiloInfoCentrado };
    }
    if (inicioDocente < colNotaFinal) {
      filaInfo[inicioDocente] = { v: `DOCENTE: ${docenteFinal}`, s: estiloInfoCentrado };
    }
    filaInfo[colNotaFinal] = {
      v: `FECHA: ${fechaHoy}`,
      s: estiloInfoCentrado,
    };
    rows.push(filaInfo);

    // Fila 2: Separador
    rows.push(filaConEstilo({}));

    // Fila 3: Cabecera principal
    const h1 = [
      { v: 'N°', s: estiloHeaderNum },
      { v: 'SEXO', s: estiloHeaderSexo },
      { v: 'APELLIDOS Y NOMBRES', s: estiloHeaderPizarra },
    ];
    dims.forEach((dim) => {
      for (let i = 0; i < 5; i++) {
        h1.push({ v: i === 0 ? dim : '', s: estiloHeaderPizarra });
      }
    });
    h1.push({ v: 'NOTA FINAL', s: estiloHeaderNotaFinal });
    h1.push({ v: 'CONCLUSIÓN DESCRIPTIVA', s: estiloHeaderConclusion });
    rows.push(h1);

    // Fila 4: Subcabecera
    const h2 = [
      { v: '', s: estiloHeaderNum },
      { v: '', s: estiloHeaderSexo },
      { v: '', s: estiloHeaderPizarra },
    ];
    dims.forEach(() => {
      ['D1', 'D2', 'D3', 'D4', 'PROM'].forEach((label) => {
        h2.push({
          v: label,
          s: label === 'PROM' ? estiloHeaderProm : estiloSubEncabezado,
        });
      });
    });
    h2.push({ v: '', s: estiloHeaderNotaFinal });
    h2.push({ v: '', s: estiloHeaderConclusion });
    rows.push(h2);

    // Filas de alumnos
    const filasAlumnosAlto = [];

    alumnosFiltrados.forEach((nombreRaw, idx) => {
      const nombreFull = String(nombreRaw || '').toUpperCase().trim();
      const dni = obtenerDniPorNombre(nombreFull);
      const sexo = String(generos?.[nombreFull] || '-').toUpperCase().trim();
      const zebraFill = idx % 2 === 1 ? 'F8FAFC' : 'FFFFFF';

      const row = [
        { v: idx + 1, s: estiloNumCelda },
        { v: sexo, s: getEstiloSexoExcel(sexo, zebraFill, borderThin) },
        {
          v: nombreFull,
          s: {
            ...estiloBase,
            fill: { fgColor: { rgb: zebraFill } },
            font: { bold: true, sz: 8.5, color: { rgb: '0F172A' } },
            alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
          },
        },
      ];

      dims.forEach((_, dimIdx) => {
        for (let d = 1; d <= 4; d++) {
          const nota = parsearNota20(notas?.[`${dni}-${dimIdx}-${d}`]);
          const color = nota === null ? '64748B' : normalizarRgb(getColorNota20(nota), '0F172A');
          row.push({
            v: nota === null ? '-' : nota,
            s: {
              ...estiloBase,
              fill: { fgColor: { rgb: zebraFill } },
              font: { bold: nota !== null, sz: 8.5, color: { rgb: color } },
            },
          });
        }

        const promDim = calcularPromedioDimension(dni, dimIdx);
        const colorProm = promDim === null ? '065F46' : normalizarRgb(getColorNota20(promDim), '065F46');
        row.push({
          v: promDim === null ? '-' : promDim,
          s: {
            ...estiloPromedioCol,
            font: { bold: true, sz: 8.5, color: { rgb: colorProm } },
          },
        });
      });

      const promGeneral = parsearNota20(calcularPromedioGeneral(dni));
      const colorGen = promGeneral === null ? '0F172A' : normalizarRgb(getColorNota20(promGeneral), '0F172A');
      row.push({
        v: promGeneral === null ? '-' : promGeneral,
        s: {
          ...estiloBase,
          fill: { fgColor: { rgb: 'FEF08A' } },
          font: { bold: true, sz: 9.5, color: { rgb: colorGen } },
        },
      });

      const conclusion = obtenerConclusionComportamiento(promGeneral);
      row.push({
        v: conclusion,
        s: {
          ...estiloBase,
          fill: { fgColor: { rgb: zebraFill } },
          font: { sz: 8.2, color: { rgb: '1E293B' } },
          alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
        },
      });

      const lineasNombre = Math.ceil(nombreFull.length / 22);
      const lineasConclusion = Math.ceil(conclusion.length / 32);
      filasAlumnosAlto.push({
        hpt: Math.max(24, Math.max(1, lineasNombre, lineasConclusion) * 15 + 4),
      });

      rows.push(row);
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);

    // Merges
    const merges = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } },
      { s: { r: 3, c: 0 }, e: { r: 4, c: 0 } },
      { s: { r: 3, c: 1 }, e: { r: 4, c: 1 } },
      { s: { r: 3, c: 2 }, e: { r: 4, c: 2 } },
      { s: { r: 3, c: colNotaFinal }, e: { r: 4, c: colNotaFinal } },
      { s: { r: 3, c: colConclusion }, e: { r: 4, c: colConclusion } },
    ];

    const mergesFila1 =
      totalCols > 10
        ? [
            { s: { r: 1, c: 0 }, e: { r: 1, c: finArea } },
            { s: { r: 1, c: inicioGrado }, e: { r: 1, c: finGrado } },
            { s: { r: 1, c: inicioDocente }, e: { r: 1, c: finDocente } },
            { s: { r: 1, c: colNotaFinal }, e: { r: 1, c: colConclusion } },
          ]
        : [{ s: { r: 1, c: 0 }, e: { r: 1, c: totalCols - 1 } }];

    merges.push(...mergesFila1);
    ws['!merges'] = merges;

    // Refuerza estilo en todas las celdas cubiertas por los merges de la fila 1
    mergesFila1.forEach(({ s, e }) => {
      for (let c = s.c; c <= e.c; c++) {
        const ref = XLSX.utils.encode_cell({ r: 1, c });
        if (ws[ref]) {
          ws[ref].s = estiloInfoCentrado;
        }
      }
    });

    let colCursor = 3;
    dims.forEach(() => {
      merges.push({ s: { r: 3, c: colCursor }, e: { r: 3, c: colCursor + 4 } });
      colCursor += 5;
    });
    ws['!merges'] = merges;

    // Anchos compactos
    const cols = [
      { wch: 3.8 },  // N°
      { wch: 4.6 },  // SEXO
      { wch: 24.0 }, // APELLIDOS Y NOMBRES
    ];
    dims.forEach(() => {
      cols.push(
        { wch: 3.4 }, // D1
        { wch: 3.4 }, // D2
        { wch: 3.4 }, // D3
        { wch: 3.4 }, // D4
        { wch: 4.8 }  // PROM
      );
    });
    cols.push({ wch: 7.4 });  // NOTA FINAL
    cols.push({ wch: 34.0 }); // CONCLUSIÓN DESCRIPTIVA
    ws['!cols'] = cols;

    ws['!rows'] = [
      { hpt: 26 },
      { hpt: 22 },
      { hpt: 7 },
      { hpt: 36 },
      { hpt: 18 },
      ...filasAlumnosAlto,
    ];

    ws['!pageSetup'] = {
      orientation: 'landscape',
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    };
    ws['!sheetViews'] = [{ showGridLines: true }];
    ws['!margins'] = {
      left: 0.2,
      right: 0.2,
      top: 0.3,
      bottom: 0.3,
      header: 0.2,
      footer: 0.2,
    };

    const gradoLimpio = gradoTexto.replace(/\s+/g, '_').replace(/[^\w-]/g, '') || 'Grado';
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'REGISTRO');
    XLSX.writeFile(wb, `Comportamiento_${gradoLimpio}_Bimestre${bimestreSeleccionado}.xlsx`);
   },
   [
    alumnosFiltrados,
    filtroEstado,
    bimestre,
    dimensiones,
    grado,
    docenteArea,
    obtenerDniPorNombre,
    obtenerTextoBimestre,
    generos,
    notas,
    calcularPromedioDimension,
    calcularPromedioGeneral,
   ]
  );
  
  useEffect(() => {
    if (esEstudiante && perfilUsuario?.asignaciones?.length > 0) {
      const miAsignacion = perfilUsuario.asignaciones[0];
      setGrado(`${miAsignacion.grado} ${miAsignacion.seccion}`);
    }
    }, [esEstudiante, perfilUsuario]);

   const getEstiloOpcionNota = (n) => {
       if (n <= 10) return { color: '#991b1b', backgroundColor: '#fef2f2', fontWeight: 700 }; // rojo oscuro
       if (n <= 13) return { color: '#1e3a8a', backgroundColor: '#fffbeb', fontWeight: 700 }; // ámbar oscuro
       if (n <= 17) return { color: '#1e3a8a', backgroundColor: '#f0fdf4', fontWeight: 700 }; // verde oscuro
     return { color: '#1e3a8a', backgroundColor: '#eff6ff', fontWeight: 700 }; // azul oscuro (18-20)
    };

  const [ocultarStickyDerecha, setOcultarStickyDerecha] = useState(false);

  useEffect(() => {
  const el = tablaScrollRef.current;
  if (!el) return;

  const evaluar = () => {
    const sinDesborde = el.scrollWidth <= el.clientWidth + 4;
    const alFinal = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
    setOcultarStickyDerecha(sinDesborde || alFinal);
  };

  evaluar();
  const ro = new ResizeObserver(evaluar);
  ro.observe(el);
  window.addEventListener('resize', evaluar);

  return () => {
    ro.disconnect();
    window.removeEventListener('resize', evaluar);
   };
  }, [dimensiones.length, alumnosFiltrados.length]);

  const [colsPorDim, setColsPorDim] = useState(() =>
  typeof window !== 'undefined' && window.innerWidth >= 768 ? 5 : 3
);

 useEffect(() => {
  const media = window.matchMedia('(min-width: 768px)');
  const actualizarCols = () => setColsPorDim(media.matches ? 5 : 3);

  actualizarCols();
  media.addEventListener('change', actualizarCols);
  return () => media.removeEventListener('change', actualizarCols);
  }, []);

    return (
    <div className="flex flex-col min-h-screen bg-slate-50 font-sans text-slate-900">
       {/* NOTIFICACIÓN */}
        {mensaje && (
          <div className="fixed top-6 right-6 z-[100] bg-slate-900 text-white px-8 py-4 rounded-2xl shadow-2xl flex items-center gap-3">
           <CheckCircle2 className="w-5 h-5 text-green-400" />
            <span className="text-[10px] font-black uppercase tracking-widest">{mensaje.texto}</span>
            </div>
          )}

        {/* HEADER */}
        <div className="bg-slate-600 border-b border-emerald-600 rounded-b-[2.5rem] p-4 md:p-6 shadow-sm z-40">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
             {/* SECCIÓN IZQUIERDA: Ícono, Título y Selectores */}
               <div className="flex items-start md:items-center gap-4">
                 {/* Contenedor del ícono con más espacio (padding mejorado) */}
                  <div className="bg-green-600 p-3.5 rounded-[1.5rem] text-white shadow-lg shadow-green-100 flex-shrink-0">
                  <FileSpreadsheet className="w-7 h-7" />
                   </div>
                  <div className="flex flex-col gap-2">
                 <h1 className="text-2xl md:text-3xl font-black text-green-400 tracking-tighter leading-none">
                Comportamiento 2027
               </h1>
              <div className="flex flex-wrap gap-2">
                <select
                  value={grado}
                  onChange={(e) => setGrado(e.target.value)}
                  disabled={esEstudiante}
                  className="bg-emerald-50 text-slate-800 border border-emerald-200 text-[10px] font-bold px-3 py-2 rounded-xl outline-none">
                  {opcionesPermitidas.grados.length > 0 ? (
                    opcionesPermitidas.grados.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))
                  ) : (
                    <option value="">Cargando grados...</option>
                  )}
                </select>

                <select
                  value={area}
                  disabled
                  className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold px-3 py-2 rounded-xl outline-none cursor-not-allowed">
                  <option value={AREA_COMPORTAMIENTO}>{AREA_COMPORTAMIENTO}</option>
                </select>

                {!localStorage.getItem('dni_estudiante') && (
                  <select
                    value={filtroEstado}
                    onChange={(e) => setFiltroEstado(e.target.value)}
                    className="bg-pink-600 hover:bg-pink-500 text-white text-[10px] font-bold px-4 py-2 rounded-xl outline-none cursor-pointer uppercase">
                    <option value="TODOS" className="bg-slate-800">TODOS</option>
                    <option value="ACTIVO" className="bg-slate-800">ACTIVO</option>
                    <option value="RETIRADO" className="bg-slate-800">RETIRADO</option>
                    <option value="TRASLADADO" className="bg-slate-800">TRASLADADO</option>
                    <option value="INGRESANTE" className="bg-slate-800">INGRESANTE</option>
                  </select>
                )}
              </div>
            </div>
          </div>
          {/* SECCIÓN DERECHA: Bimestres y Acciones */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Selector de Bimestres (Scroll horizontal en móvil para evitar saltos de línea) */}
                <div className="flex bg-gray-50 p-1.5 rounded-[1.25rem] overflow-x-auto">
                    {[1, 2, 3, 4].map(n => (
                        <button 
                          key={n} 
                          onClick={() => setBimestre(n)} 
                          className={`px-4 py-2 rounded-xl text-[10px] font-black whitespace-nowrap transition-all ${
                          bimestre === n ? 'bg-slate-600 text-white shadow-md' : 'text-slate-400 hover:text-slate-600'
                         }`}>
                        {n}° BIM
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                    {!esEstudiante && (
                     <>
                     <button onClick={() => exportarExcel(bimestre)} className="bg-green-600 hover:bg-green-700 text-white px-4 py-2.5 rounded-xl text-[10px] font-black flex items-center justify-center gap-2 transition-all active:scale-95 shadow-lg shadow-green-100 flex-1 sm:flex-none">
                     <Download className="w-4 h-4" /> 
                      <span className="inline">EXCEL</span>
                        </button>
                           <button
                             type="button"
                             onClick={handleGuardarTodo}
                             disabled={loading || guardando}
                             className="bg-gray-900 hover:bg-slate-800 text-white px-7 py-4 rounded-xl text-[10px] font-black flex items-center justify-center gap-2 transition-all active:scale-95 shadow-xl shadow-slate-200 disabled:bg-slate-400 flex-1 sm:flex-none">
                             {guardando ? (
                             <Loader2 className="w-4 h-4 animate-spin text-green-300" />
                             ) : (
                             <Save className="w-4 h-4 text-green-100" />
                             )}
                             <span>{guardando ? 'GUARDANDO...' : 'GUARDAR'}</span>
                           </button>
                            </>
                           )}
                        </div>
                      </div>
                    </div>
                   </div>
                {/* TABLA: SOLUCIÓN AL DESPLAZAMIENTO */}
                <div className="p-2 md:p-4 flex-1 min-w-0">
                 <div className="bg-white border border-slate-200 shadow-2xl rounded-[1.5rem] overflow-hidden">
                  {/* Contenedor con scroll horizontal */}
                  <div
                    ref={tablaScrollRef}
                     className="relative overflow-x-auto custom-scrollbar">
                     <table className="w-max min-w-full border-separate border-spacing-0 table-fixed">
                       <colgroup>
                         <col style={{ width: '36px' }} />
                         <col className="hidden md:table-column" style={{ width: '36px' }} />
                         <col style={{ width: '150px' }} />
                           {dimensiones.map((_, i) => (
                             <React.Fragment key={i}>
                                <col style={{ width: '32px' }} />
                                <col style={{ width: '32px' }} />
                                <col style={{ width: '32px' }} />
                                <col style={{ width: '32px' }} />
                                <col style={{ width: '34px' }} />
                             </React.Fragment>
                           ))}
                         <col style={{ width: '44px' }} />
                         </colgroup>

                     <thead>
                    <tr className="bg-slate-600 text-white text-[9px] uppercase font-bold h-9 md:h-10">
                   <th
                  rowSpan="2"
                 className="p-1 w-9 md:w-10 sticky left-0 z-50 bg-emerald-700 border-r border-b border-green-500 text-center">
                 N°
                </th>

                 <th
                 rowSpan="2"
                  className="hidden md:table-cell p-1 w-10 sticky left-10 z-50 bg-pink-700 border-r border-b border-green-500 text-center">
                   SEXO
                   </th>

                <th
                 rowSpan="2"
                  className="w-[110px] sm:w-[135px] md:w-[220px] min-w-[110px] sm:min-w-[135px] md:min-w-[220px] sticky left-[36px] md:left-20 z-40 bg-slate-600 border-r border-b border-slate-400 text-center px-1.5">
                  <div className="text-[9px] md:text-[10px] leading-tight whitespace-normal md:whitespace-nowrap flex items-center justify-center h-full">
                APELLIDOS Y NOMBRES
              </div>
            </th>

            {dimensiones.map((d, i) => {
              const label = typeof d === 'object' ? d?.nombre ?? d?.titulo ?? '' : String(d ?? '');
              return (
                <th
                  key={i}
                   colSpan="5"
                   className="px-1 py-1 border-r border-b border-slate-400 bg-slate-600 text-center align-middle">
                  <div
                    className="max-w-[135px] md:max-w-[145px] mx-auto text-center text-[7px] md:text-[7.5px] leading-[1.15] whitespace-normal break-words line-clamp-2 overflow-hidden"
                    title={label}>
                    {label}
                  </div>
                </th>
              );
            })}

            <th
              rowSpan="2"
              className="p-0.5 w-[44px] min-w-[44px] max-w-[44px] sticky right-0 z-50 bg-yellow-400 text-slate-800 font-black border-l border-b border-yellow-500 text-center text-[7.5px] leading-tight">
              NOTA FINAL
            </th>
          </tr>

          <tr className="bg-slate-800 text-white text-[9px] text-center uppercase h-7">
            {dimensiones.map((_, i) => (
              <React.Fragment key={i}>
                <th className="w-8 border-r border-b border-green-600/50">D1</th>
                <th className="w-8 border-r border-b border-green-600/50">D2</th>
                <th className="w-8 border-r border-b border-green-600/50">D3</th>
                <th className="w-8 border-r border-b border-green-600/50">D4</th>
                <th className="w-9 md:w-8 bg-emerald-500 font-bold border-r border-b border-green-600 text-white">
                  PROM
                </th>
              </React.Fragment>
            ))}
          </tr>
        </thead>

        <tbody className={`text-[10px] ${esEstudiante ? 'pointer-events-none' : ''}`}>
          {alumnosFiltrados.map((nombre, idx) => {
            const nombreEst = nombre.toUpperCase().trim();
            const dniEst = dnis[nombreEst];
            const generoActual = generos[nombreEst] || '';
            const estadoActual = String(estadosAlumnos[dniEst] || 'ACTIVO').trim().toUpperCase();
            const promedioGeneral = calcularPromedioGeneral(dniEst);

            return (
              <tr
                key={`${dniEst || idx}-${idx}`}
                 className="border-b border-slate-200 hover:bg-emerald-50/40 h-9">
                  {/* N° */}
                  <td className="text-center sticky left-0 z-40 bg-emerald-100 font-bold border-r border-b border-slate-300 text-slate-700 w-9 md:w-10 min-w-[36px] md:min-w-[40px] text-[9px]">
                  {idx + 1}
                </td>

                {/* SEXO - Solo escritorio */}
                <td className="hidden md:table-cell p-0 sticky left-10 z-30 bg-slate-100 border-r border-b border-slate-300 w-10 min-w-[40px]">
                  <select
                    disabled={esEstudiante}
                    value={generoActual}
                    onChange={(e) =>
                      setGeneros((prev) => ({ ...prev, [nombreEst]: e.target.value }))
                    }
                    className={`w-full h-full text-center font-bold outline-none appearance-none bg-transparent ${
                      generoActual === 'H'
                        ? 'text-blue-600'
                        : generoActual === 'M'
                        ? 'text-pink-600'
                        : 'text-slate-400'
                    }`}>
                    <option value="">-</option>
                    <option value="M">M</option>
                    <option value="H">H</option>
                  </select>
                </td>

                {/* APELLIDOS Y NOMBRES */}
                <td className="p-0 sticky left-[36px] md:left-20 z-[35] bg-white border-r border-b border-slate-200 w-[110px] sm:w-[135px] md:w-[220px] min-w-[110px] sm:min-w-[135px] md:min-w-[220px] max-w-[220px]">
                  <div className="flex flex-col px-1.5 md:px-2 justify-center h-full min-h-[36px] leading-tight">
                    <span className="font-bold uppercase text-[7px] md:text-[9px] text-slate-700 whitespace-normal break-words line-clamp-2">
                      {nombre}
                    </span>
                    <span
                      className={`text-[7px] font-black uppercase ${
                        estadoActual === 'ACTIVO'
                          ? 'text-emerald-600'
                          : estadoActual === 'TRASLADADO'
                          ? 'text-amber-600'
                          : estadoActual === 'INGRESANTE'
                          ? 'text-blue-600'
                          : 'text-red-600'
                      }`}>
                      {estadoActual}
                    </span>
                  </div>
                </td>

                {/* D1 - D4 + PROM */}
                {dimensiones.map((_, dimIdx) => {
                  const promDim = calcularPromedioDimension(dniEst, dimIdx);
                  return (
                    <React.Fragment key={`dim-${dniEst}-${dimIdx}`}>
                      {[1, 2, 3, 4].map((dIdx) => {
                        const notaKey = `${dniEst}-${dimIdx}-${dIdx}`;
                        const notaEntera = parsearNota20(notas[notaKey]);
                        const valorSelect = notaEntera === null ? '' : String(notaEntera);

                        return (
                          <td
                            key={notaKey}
                            className="p-0 h-9 bg-white border-r border-b border-slate-200 w-8 min-w-[32px]">
                            <select
                              disabled={esEstudiante}
                              value={valorSelect}
                              onChange={(e) => {
                                const val = e.target.value;
                                setNotas((prev) => ({
                                  ...prev,
                                  [notaKey]: val === '' ? '' : Number(val),
                                }));
                              }}
                              style={{
                                color:
                                  valorSelect === ''
                                    ? '#334155'
                                    : getEstiloOpcionNota(Number(valorSelect)).color,
                              }}
                              className={`w-full h-9 text-center text-[10px] md:text-[11px] font-bold bg-transparent outline-none md:appearance-none cursor-pointer focus:bg-emerald-50 ${getColorNota(
                                valorSelect
                              )}`}>
                              <option
                                value=""
                                style={{
                                  color: '#181f29',
                                  backgroundColor: '#eee0e0',
                                  fontWeight: 700,
                                }}>-</option>
                              {OPCIONES_NOTAS_20.map((n) => (
                                <option key={n} value={String(n)} style={getEstiloOpcionNota(n)}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          </td>
                        );
                      })}

                      <td
                        className={`text-center bg-emerald-50 border-r border-b border-slate-200 text-[10px] md:text-[11px] w-9 md:w-8 min-w-[34px] md:min-w-[32px] p-0 ${getColorNota(
                          promDim
                        )}`}>
                        {promDim !== null ? promDim : '-'}
                      </td>
                    </React.Fragment>
                  );
                })}

                {/* NOTA FINAL */}
                <td
                  className={`text-center bg-yellow-200 sticky right-0 z-40 border-l border-b border-yellow-300 text-[12px] md:text-[11px] w-[44px] min-w-[44px] max-w-[44px] ${getColorNota(
                    promedioGeneral
                  )}`}>
                  {promedioGeneral !== null ? promedioGeneral : '-'}
                 </td>
                </tr>
               );
             })}
           </tbody>
         </table>
       </div>
     </div>
   </div>

     {/* MODAL CONFIRMACIÓN */}
       {showConfirm && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-800 backdrop-blur-sm">
          <div className="bg-white rounded-[2rem] p-8 max-w-sm w-full text-center shadow-2xl">
            <h3 className="text-xl font-black text-slate-800">¿Guardar registro?</h3>
            <div className="flex gap-4 mt-8">
              <button onClick={() => setShowConfirm(false)} className="flex-1 py-4 bg-green-600 text-white font-bold rounded-2xl text-xs uppercase">Cancelar</button>
              <button onClick={handleGuardarTodo} className="flex-1 py-4 bg-slate-900 hover:bg-slate-400 text-white font-bold rounded-2xl text-xs uppercase">Sí, Guardar</button>
            </div>
          </div>
         </div>
       )}
     </div>
   );
 };
    
export default Comportamiento;