import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { Save, FileSpreadsheet, CheckCircle2, Loader2, Download, AlertCircle } from 'lucide-react';
import { supabase } from '../config/supabaseClient'; 
import XLSX from 'xlsx-js-style';
import ExcelJS from 'exceljs';
import Swal from 'sweetalert2';

const areasConfig = {
    "MATEMÁTICA": ["RESUELVE PROBLEMAS DE CANTIDAD", "RESUELVE PROBLEMAS DE REGULARIDAD", "FORMA Y MOVIMIENTO", "GESTIÓN DE DATOS"],
    "COMUNICACIÓN": ["SE COMUNICA ORALMENTE", "LEE TEXTOS ESCRITOS", "ESCRIBE TEXTOS"],
    "CIENCIA Y TECNOLOGÍA": ["INDAGA MEDIANTE MÉTODOS", "EXPLICA EL MUNDO FÍSICO", "DISEÑA SOLUCIONES"],
    "CIENCIAS SOCIALES": ["CONSTRUYE INTERPRETACIONES HISTÓRICAS", "GESTIONA RESPONSABLEMENTE EL ESPACIO Y EL AMBIENTE", "GESTIONA RESPONSABLEMENTE LOS RECURSOS ECONÓMICOS"],
    "DPCC": ["CONSTRUYE SU IDENTIDAD", "CONVIVE Y PARTICIPA DEMOCRÁTICAMENTE"],
    "ARTE Y CULTURA": ["APRECIA MANIFESTACIONES", "CREA PROYECTOS DESDE LENGUAJES"],
    "EDUCACION FÍSICA": ["SE DESENVUELVE DE MANERA AUTÓNOMA", "ASUME UNA VIDA SALUDABLE", "INTERACTÚA A TRAVÉS DE HABILIDADES"],
    "EPT": ["GESTIONA PROYECTOS DE EMPRENDIMIENTO ECONÓMICO O SOCIAL"],
    "RELIGIÓN": ["CONSTRUYE SU IDENTIDAD COMO PERSONA DIGNA", "ASUME LA EXPERIENCIA DEL ENCUENTRO"],
    "INGLÉS": ["SE COMUNICA ORALMENTE", "LEE TEXTOS ESCRITOS", "ESCRIBE TEXTOS"]
  };
 
  const OPCIONES_NOTAS_20 = Array.from({ length: 21 }, (_, n) => n);

  const normalizarID = (t) =>
      t ? String(t).trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";

  const parsearNota20 = (val) => {
   if (val === null || val === undefined || val === "" || val === "-") return null;
   const limpio = String(val).trim();
   if (!/^\d+$/.test(limpio)) return null;
   const num = Number(limpio);
   return Number.isInteger(num) && num >= 0 && num <= 20 ? num : null;
  };

  const COLORES_VIGESIMALES = {
   "0 - 10": "FF0000",
   "11 - 20": "000000"
 };

 const getColorNota = (nota) => {
  if (nota === null || nota === undefined || nota === "" || nota === "-") {
    return "text-slate-700";
  }
  if (typeof nota === "string") {
    const limpio = nota.trim();
    if (limpio === "0 - 10") return "text-red-600 font-normal";
    if (limpio === "11 - 20") return "text-blue-900 font-normal";
  }
  const num = redondearNota20(nota);
  if (num === null) return "text-slate-900";
  return num <= 10 ? "text-red-600 font-normal" : "text-blue-900 font-normal";
 };

 const redondearNota20 = (valor, modo = "round") => {
  if (valor === null || valor === undefined || valor === "" || valor === "-") {
    return null;
   }
   const num = typeof valor === "number"
     ? valor
     : Number(String(valor).replace(",", ".").trim());
   if (!Number.isFinite(num) || num < 0 || num > 20) return null;

   if (modo === "floor") return Math.floor(num);
   if (modo === "ceil") return Math.ceil(num);
   return Math.round(num);
 };

 const getColorNota20 = (nota) => {
  if (typeof nota === "string" && COLORES_VIGESIMALES[nota.trim()]) {
    return COLORES_VIGESIMALES[nota.trim()];
  }
  const num = redondearNota20(nota);
  if (num === null) return COLORES_VIGESIMALES["11 - 20"];
  return num <= 10 ? COLORES_VIGESIMALES["0 - 10"] : COLORES_VIGESIMALES["11 - 20"];
};

const resolverConclusion20 = (nota) => {
  const n = parsearNota20(nota);
  if (n === null) return "";
  if (n >= 18) return "Destacado (18-20): supera el nivel previsto con dominio destacado.";
  if (n >= 14) return "Logrado (14-17): evidencia desempeño satisfactorio en la competencia.";
  if (n >= 11) return "En proceso (11-13): requiere práctica guiada para consolidar el logro.";
  return "En inicio (0-10): requiere acompañamiento cercano y plan de recuperación.";
};

const resolverConclusionSiagie = (nota, textoEditado = "") =>
  String(textoEditado || "").trim() || resolverConclusion20(nota);

const RegistroCompetencias = ({ perfilUsuario, session, areaNombre, gradoSeccion }) => {
  const [grado, setGrado] = useState(""); 
  const [area, setArea] = useState("");
  const [bimestre, setBimestre] = useState(1);
  const [alumnos, setAlumnos] = useState([]); 
  const [notas, setNotas] = useState({});
  const [generos, setGeneros] = useState({}); // Nuevo: Estado para Género
  const [mensaje, setMensaje] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showConfirm, setShowConfirm] = useState(false);
  const [nombreDocenteAsignado, setNombreDocenteAsignado] = useState("");
  const [dnis, setDnis] = useState({});
  const [filtroEstado, setFiltroEstado] = useState('TODOS');
  const [estadosAlumnos, setEstadosAlumnos] = useState({});
 
  const competencias = areasConfig[area] || [];
  const rolActual = Number(perfilUsuario?.rol_id || session?.user?.user_metadata?.rol_id);
  const esEstudiante = rolActual === 6;
  const esDocente = rolActual === 3;
  const esAdmin = rolActual === 1;

  const [asignacionesDocente, setAsignacionesDocente] = useState([]);

  useEffect(() => {
    const fetchGradosYAreas = async () => {
     if (!perfilUsuario?.id_usuario) return;
      const { data, error } = await supabase
       .from('docente_asignaciones')
       .select('grado, seccion, area')
       .eq('id_usuario', perfilUsuario.id_usuario);

     if (!error) setAsignacionesDocente(data || []);
   };
   fetchGradosYAreas();
  }, [perfilUsuario]);

  // 3. useMemo CORREGIDO
  const opcionesPermitidas = useMemo(() => {
  const rolActual = Number(perfilUsuario?.rol_id);
  const esAdmin = rolActual === 1;
  const esEstudiante = rolActual === 6;

   // CASO 1: ADMINISTRADOR
   if (esAdmin) {
     return {
       grados: ["1° A", "1° B", "1° C", "2° A", "2° B", "2° C", "3° A", "3° B", "4° A", "4° B", "5° A", "5° B"],
       areas: Object.keys(areasConfig || {})
     };
   }

   // CASO 2: ESTUDIANTE
   if (esEstudiante && perfilUsuario?.grado) {
     return {
       grados: [`${perfilUsuario.grado} ${perfilUsuario.seccion}`],
       areas: Object.keys(areasConfig || {})
     };
   }

  // CASO 3: DOCENTE (Usamos los datos de Supabase)
  const gradosUnicos = [...new Set(asignacionesDocente.map(a => `${a.grado} ${a.seccion}`))];
  const gradoReferencia = grado || gradosUnicos[0];
  const areasDelGrado = asignacionesDocente
    .filter(a => `${a.grado} ${a.seccion}` === gradoReferencia)
    .map(a => a.area);

   return {
     grados: gradosUnicos,
     areas: areasDelGrado.length > 0 ? areasDelGrado : ["Seleccione Área"]
   };
  
   }, [perfilUsuario, grado, asignacionesDocente]); 

  // 4. Auto-selección inicial (Mantenemos tu lógica original)
  useEffect(() => {
   if (opcionesPermitidas.grados.length > 0 && !grado) {
     setGrado(opcionesPermitidas.grados[0]);
   }
   if (opcionesPermitidas.areas.length > 0 && !area) {
     setArea(opcionesPermitidas.areas[0]);
   }
  }, [opcionesPermitidas, grado, area]);

  const cargarDatos = useCallback(async () => {
   // 1. VALIDACIÓN ANTIBLOQUEO: Si el selector tiene el texto inicial, apagamos el loading y salimos.
   if (!grado || grado.includes("Cargando") || !area || !bimestre || !perfilUsuario?.id_usuario) {
     setLoading(false); 
     return;
   }

  setLoading(true);
  try {
    const partes = grado.split(" ");
    const gradoDB = partes[0].trim(); // Ejemplo: "1°"
    const seccionDB = partes[1]?.trim() || "A"; // Ejemplo: "A"
    
    // --- PASO A: OBTENCIÓN DIRECTA DEL DNI ---
    let dniFinal = perfilUsuario?.dni || perfilUsuario?.dni_estudiante;
    let queryMat = supabase
      .from('matriculas')
      .select('dni_estudiante, apellido_paterno, apellido_materno, nombres, genero, estado_estudiante')
      .eq('grado', gradoDB)
      .eq('seccion', seccionDB);

    if (esEstudiante && dniFinal) {
      queryMat = queryMat.eq('dni_estudiante', dniFinal);
    } else {
      queryMat = queryMat.order('apellido_paterno', { ascending: true });
    }

    const { data: matriculados, error: matError } = await queryMat;
    if (matError) throw matError;

    // Sincronizamos la lista de alumnos, géneros y estados
    const listaAlumnosFinal = [];
    const mapaDnis = {};
    const mapaGeneros = {}; 
    const mapaEstados = {}; // <--- NUEVO: Objeto para almacenar la situación académica

    matriculados?.forEach(m => {
      const nombreFull = `${m.apellido_paterno} ${m.apellido_materno}, ${m.nombres}`.toUpperCase().trim();
      const dniKey = String(m.dni_estudiante).trim();

      listaAlumnosFinal.push(nombreFull);
      mapaDnis[nombreFull] = dniKey;
      mapaGeneros[nombreFull] = m.genero; 
      
      // Mapeamos el estado usando el DNI como llave (coincide con tu lógica del JSX)
      mapaEstados[dniKey] = m.estado_estudiante || 'ACTIVO'; 
    });

    // Actualización de estados de React
    setAlumnos(listaAlumnosFinal);
    setDnis(mapaDnis);
    setGeneros(mapaGeneros);
    setEstadosAlumnos(mapaEstados);

    if (matriculados?.length > 0) {
      const areaQuery = area.toUpperCase().trim();

      const { data: califData, error } = await supabase
          .from('calificaciones')
          .select('*')
          .ilike('area', areaQuery)
          .eq('bimestre', parseInt(bimestre))
          .eq('grado', gradoDB)    
          .eq('seccion', seccionDB);

      const nuevasNotas = {};
        (califData || []).forEach(reg => {
          const dniBusqueda = String(reg.dni_estudiante).trim();
          if (!Object.values(mapaDnis).includes(dniBusqueda)) return;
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
       } else {
        setNotas({});
       }
     } catch (err) {
      console.error("Error en sincronización por DNI:", err.message);
     } finally {
      setLoading(false);
    }
   }, [grado, area, bimestre, perfilUsuario, esEstudiante]);

   useEffect(() => {
    if (opcionesPermitidas.areas.length > 0 && (!area || !opcionesPermitidas.areas.includes(area))) {
      setArea(opcionesPermitidas.areas[0]);
      }
    }, [opcionesPermitidas.areas, grado]);

    useEffect(() => {
    cargarDatos();
    }, [grado, area, bimestre, cargarDatos]);

  const alumnosOrdenados = useMemo(() => {
    return [...alumnos].map((nombre, originalIdx) => ({ nombre, originalIdx }))
      .sort((a, b) => {
        if (!a.nombre?.trim()) return 1;
        if (!b.nombre?.trim()) return -1;
        return a.nombre.trim().localeCompare(b.nombre.trim(), 'es', { sensitivity: 'base', numeric: true });
      });
  }, [alumnos]);

  const alumnosFiltrados = useMemo(() => {
  const estadoObjetivo = String(filtroEstado || 'TODOS').trim().toUpperCase();

  return alumnosOrdenados.filter((item) => {
    const nombreFull = typeof item === 'string' ? item : item?.nombre;
    if (!nombreFull || !String(nombreFull).trim()) return false;

    if (estadoObjetivo === 'TODOS' || estadoObjetivo === 'TODO') {
      return true;
    }

    const dniKey = String(dnis[nombreFull.toUpperCase().trim()] || '').trim();
    const estadoAlumno = String(estadosAlumnos[dniKey] || 'ACTIVO').trim().toUpperCase();

    return estadoAlumno === estadoObjetivo;
  });
  }, [alumnosOrdenados, filtroEstado, dnis, estadosAlumnos]);

  const alumnosValidos = useMemo(() => {
    return (alumnosFiltrados || [])
      .map((item) => (typeof item === 'string' ? item : item?.nombre))
      .filter((nombre) => nombre && String(nombre).trim());
  }, [alumnosFiltrados]);

  const obtenerDniPorNombre = useCallback((nombre) => {
  if (!nombre) return "";
  const limpio = String(nombre).trim();
  if (/^\d{6,10}$/.test(limpio)) return limpio; // Ya es DNI
  const key = limpio.toUpperCase();
  return String(dnis[key] || normalizarID(limpio)).trim();
 }, [dnis]);

 const calcularPromedio = useCallback((nombreOrDni, compIdx) => {
  const dniKey = obtenerDniPorNombre(nombreOrDni);
  if (!dniKey) return null;
  let suma = 0;
  let cont = 0;
  for (let d = 1; d <= 4; d++) {
    const n = parsearNota20(notas[`${dniKey}-${compIdx}-${d}`]);
    if (n !== null) {
      suma += n;
      cont++;
    }
  }
  return cont === 0 ? null : Math.round(suma / cont);
 }, [notas, obtenerDniPorNombre]);

 const calcularLogroBimestral = useCallback((nombreOrDni) => {
  const dniKey = obtenerDniPorNombre(nombreOrDni);
  if (!dniKey) return null;
  let suma = 0;
  let cont = 0;
  competencias.forEach((_, cIdx) => {
    const prom = calcularPromedio(dniKey, cIdx);
    if (prom !== null) {
      suma += prom;
      cont++;
    }
   });
   return cont === 0 ? null : Math.round(suma / cont);
  }, [competencias, calcularPromedio, obtenerDniPorNombre]);

  const obtenerTextoBimestre = (num) => {
    const bimestres = {
        1: "1° BIMESTRE",
        2: "2° BIMESTRE",
        3: "3° BIMESTRE",
        4: "4° BIMESTRE"
    };
    return bimestres[num] || "1° BIMESTRE";
   };

  const cargarLogoBase64 = async (rutaLogo = "/logo.png") => {
  const res = await fetch(rutaLogo);
  if (!res.ok) return null;

  const blob = await res.blob();
  const extension = blob.type.includes("jpeg") || blob.type.includes("jpg") ? "jpeg" : "png";

  const base64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      resolve(result.includes(",") ? result.split(",")[1] : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

  return base64 ? { base64, extension } : null;
};

const exportarExcel = async (bimestreSeleccionado = bimestre) => {
  // 1. OBTENCIÓN Y FILTRADO DE ESTUDIANTES SEGÚN FILTRO ACTIVO EN PANTALLA
  const alumnosValidos = alumnosFiltrados
    .map((item) => (typeof item === 'string' ? item : item?.nombre))
    .filter((nombre) => nombre && String(nombre).trim());

  if (alumnosValidos.length === 0) {
    Swal.fire({
      icon: 'info',
      title: 'Sin registros',
      text: `No hay estudiantes con estado "${filtroEstado}" para exportar.`
    });
    return;
  }

  const normalizarRgb = (hex, fallback = '000000') => {
    const limpio = String(hex || '').replace('#', '').trim().toUpperCase();
    return /^[0-9A-F]{6}$/.test(limpio) ? limpio : fallback;
  };

  const anioExport =
    typeof anioLectivo !== 'undefined' && anioLectivo
      ? anioLectivo
      : new Date().getFullYear();

  const numComp = competencias.length;
  const colLogroIdx = 3 + (numComp * 5);

  const colGradoStart = Math.max(6, colLogroIdx - 2);
  const colGradoEnd = colGradoStart + 2;
  const colDocenteStart = colLogroIdx + 2;
  const colDocenteEnd = colLogroIdx + 5;
  const totalCols = Math.max(colLogroIdx + 6, colDocenteEnd + 1);

  const filaVaciaUniforme = () => Array.from({ length: totalCols }, () => ({ v: '', s: {} }));

  // 2. ESTILOS BASE (ALINEADOS A COMPORTAMIENTO)
  const estiloTituloPrincipal = {
    font: { bold: true, sz: 14, color: { rgb: 'FFFFFF' } },
    fill: { fgColor: { rgb: '16A34A' } },
    alignment: { horizontal: 'center', vertical: 'center' }
  };
  const borderThin = {
    top: { style: 'thin', color: { rgb: 'CBD5E1' } },
    bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
    left: { style: 'thin', color: { rgb: 'CBD5E1' } },
    right: { style: 'thin', color: { rgb: 'CBD5E1' } }
  };
  const estiloBase = {
    font: { sz: 8, color: { rgb: '0F172A' } },
    border: borderThin,
    alignment: { vertical: 'center', horizontal: 'center', wrapText: true }
  };
  const estiloVerdeEncabezado = {
    ...estiloBase,
    font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 9 },
    fill: { fgColor: { rgb: '0F766E' } }
  };
  const estiloPromEncabezado = {
    ...estiloBase,
    font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 8 },
    fill: { fgColor: { rgb: '16A34A' } }
  };
  const estiloCompetenciaEncabezado = {
    ...estiloBase,
    font: { bold: true, color: { rgb: 'FFFFFF' }, sz: 7 },
    fill: { fgColor: { rgb: '334155' } },
    alignment: { vertical: 'center', horizontal: 'center', wrapText: true }
  };
  const estiloNaranjaLogro = {
    ...estiloBase,
    font: { bold: true, sz: 8, color: { rgb: '0F172A' } },
    fill: { fgColor: { rgb: 'F4A300' } }
  };
  const estiloTotalGris = {
    ...estiloBase,
    font: { bold: true, sz: 8, color: { rgb: '0F172A' } },
    fill: { fgColor: { rgb: 'D1D5DB' } }
  };

  const obtenerDatosAlumno = (nombreRaw) => {
    const nombreFull = String(nombreRaw).toUpperCase().trim();
    const dniAlumno = dnis[nombreFull] ? String(dnis[nombreFull]).trim() : normalizarID(nombreFull);
    return { nombreFull, dniAlumno };
  };

  // 3. CÁLCULO DE ESTADÍSTICAS (SOLO SOBRE alumnosValidos)
  const parsearNota20Estad = (val) => {
    if (val === null || val === undefined || val === '' || val === '-') return null;
    const num = Number(String(val).replace(',', '.').trim());
    if (Number.isNaN(num) || num < 0 || num > 20) return null;
    return Math.round(num * 10) / 10;
  };

  const nFinales = alumnosValidos.map((nombreRaw) => {
    const { dniAlumno } = obtenerDatosAlumno(nombreRaw);
    return parsearNota20Estad(calcularLogroBimestral(dniAlumno));
  });

  const evaluadosFinales = nFinales.filter((n) => n !== null);
  const totalRegistros = evaluadosFinales.length;

  const stats = {
    R18_20: evaluadosFinales.filter((n) => n >= 18).length,
    R14_17: evaluadosFinales.filter((n) => n >= 14 && n <= 17).length,
    R11_13: evaluadosFinales.filter((n) => n >= 11 && n <= 13).length,
    R0_10: evaluadosFinales.filter((n) => n <= 10).length
  };

  const calcularPorcentajesExactos = () => {
    const claves = ['R18_20', 'R14_17', 'R11_13', 'R0_10'];
    if (totalRegistros === 0) {
      return { R18_20: 0, R14_17: 0, R11_13: 0, R0_10: 0 };
    }

    let sumaRedondeada = 0;

    const datos = claves.map((k) => {
      const real = ((stats[k] || 0) / totalRegistros) * 100;
      const redondeado = Math.round(real);
      sumaRedondeada += redondeado;
      return { k, real, redondeado, diferencia: real - redondeado };
    });

    const diferenciaTotal = 100 - sumaRedondeada;

    if (diferenciaTotal !== 0) {
      datos.sort((a, b) =>
        diferenciaTotal > 0 ? b.diferencia - a.diferencia : a.diferencia - b.diferencia
      );
      datos[0].redondeado += diferenciaTotal;
    }

    return datos.reduce((acc, curr) => ({ ...acc, [curr.k]: curr.redondeado }), {});
  };

  const porcentajesFinales = calcularPorcentajesExactos();
  const nivelesResumen = [
    { l: 'DESTACADO', n: '18 - 20', clave: 'R18_20', c: '07B81F', f: 'FFFFFF' },
    { l: 'ESPERADO', n: '14 - 17', clave: 'R14_17', c: '2563EB', f: 'FFFFFF' },
    { l: 'PROCESO', n: '11 - 13', clave: 'R11_13', c: 'FACC15', f: '0F172A' },
    { l: 'INICIO', n: '0 - 10', clave: 'R0_10', c: 'E60C0C', f: 'FFFFFF' }
  ];

  const rows = [];

  // --- ENCABEZADOS DINÁMICOS ---
  const textoBimestre = obtenerTextoBimestre(bimestreSeleccionado);
  const filaTitulo = filaVaciaUniforme();
  filaTitulo[0] = { v: `REGISTRO AUXILIAR ${anioExport} - ${textoBimestre}`, s: estiloTituloPrincipal };
  rows.push(filaTitulo);

  const filaInfo = filaVaciaUniforme();
  filaInfo[0] = { v: `ÁREA: ${String(area || '').toUpperCase()}`, s: { font: { bold: true, sz: 8 } } };
  filaInfo[colGradoStart] = { v: `GRADO: ${grado || ''}`, s: { font: { bold: true, sz: 8 } } };

  const docenteReal = (
    typeof nombreDocenteAsignado !== 'undefined' && nombreDocenteAsignado
      ? nombreDocenteAsignado
      : perfilUsuario?.nombre_completo || 'SIN ASIGNAR'
  ).toUpperCase();
  filaInfo[colDocenteStart] = { v: `DOCENTE: ${docenteReal}`, s: { font: { bold: true, sz: 8 } } };
  rows.push(filaInfo);

  // Fila separadora uniforme
  rows.push(filaVaciaUniforme());

  const h1 = [
    { v: 'N°', s: estiloVerdeEncabezado },
    { v: 'SEXO', s: { ...estiloVerdeEncabezado, fill: { fgColor: { rgb: 'BE185D' } } } },
    { v: 'APELLIDOS Y NOMBRES', s: { ...estiloVerdeEncabezado, fill: { fgColor: { rgb: '334155' } } } }
  ];

  competencias.forEach((c) => {
    h1.push(
      { v: String(c || '').toUpperCase(), s: estiloCompetenciaEncabezado },
      { v: '', s: estiloCompetenciaEncabezado },
      { v: '', s: estiloCompetenciaEncabezado },
      { v: '', s: estiloCompetenciaEncabezado },
      { v: '', s: estiloCompetenciaEncabezado }
    );
  });
  h1.push(
    { v: 'LOGRO', s: estiloNaranjaLogro },
    { v: '', s: {} },
    { v: 'RESUMEN ESTADÍSTICO', s: estiloVerdeEncabezado },
    { v: '', s: estiloVerdeEncabezado },
    { v: '', s: estiloVerdeEncabezado },
    { v: '', s: estiloVerdeEncabezado }
  );
  rows.push(h1);

  const h2 = [
    { v: '', s: estiloVerdeEncabezado },
    { v: '', s: { ...estiloVerdeEncabezado, fill: { fgColor: { rgb: 'BE185D' } } } },
    { v: '', s: { ...estiloVerdeEncabezado, fill: { fgColor: { rgb: '334155' } } } }
  ];
  competencias.forEach(() => {
    ['D1', 'D2', 'D3', 'D4', 'PROM'].forEach((t) =>
      h2.push({ v: t, s: t === 'PROM' ? estiloPromEncabezado : estiloVerdeEncabezado })
    );
  });
  h2.push(
    { v: '', s: estiloNaranjaLogro },
    { v: '', s: {} },
    { v: 'NIVELES', s: estiloVerdeEncabezado },
    { v: 'NOTAS', s: estiloVerdeEncabezado },
    { v: 'CANT.', s: estiloVerdeEncabezado },
    { v: '%', s: estiloVerdeEncabezado }
  );
  rows.push(h2);

  // --- CUERPO ---
  alumnosValidos.forEach((nombreRaw, idx) => {
    const { nombreFull, dniAlumno } = obtenerDatosAlumno(nombreRaw);
    const valSexo = String(generos[nombreFull] || '-').toUpperCase();
    const colorSexo = valSexo === 'M' ? 'FF00FF' : valSexo === 'H' ? '0000FF' : '000000';

    const row = [
      { v: idx + 1, s: { ...estiloBase, fill: { fgColor: { rgb: 'ECFDF5' } }, font: { sz: 8, bold: true, color: { rgb: '065F46' } } } },
      { v: valSexo, s: { ...estiloBase, font: { sz: 8, bold: true, color: { rgb: colorSexo } } } },
      { v: nombreFull, s: { ...estiloBase, alignment: { horizontal: 'left', vertical: 'center', wrapText: true } } }
    ];

    competencias.forEach((_, cIdx) => {
      [1, 2, 3, 4].forEach((d) => {
        const raw = notas[`${dniAlumno}-${cIdx}-${d}`];
        const notaEntera = parsearNota20(raw);
        const val = notaEntera === null ? '-' : notaEntera;
        const colorNota = notaEntera === null ? '64748B' : normalizarRgb(getColorNota20(notaEntera), '0F172A');
        row.push({ v: val, s: { ...estiloBase, font: { sz: 8, color: { rgb: colorNota } } } });
      });

      const p = calcularPromedio(dniAlumno, cIdx);
      const tieneProm = p !== null && p !== undefined && String(p).trim() !== '-';
      const colorP = tieneProm ? normalizarRgb(getColorNota20(p), '065F46') : '64748B';
      row.push({
        v: tieneProm ? p : '-',
        s: {
          ...estiloBase,
          fill: { fgColor: { rgb: tieneProm ? 'DCFCE7' : 'F0FDF4' } },
          font: { sz: 8, bold: tieneProm, color: { rgb: colorP } }
        }
      });
    });

    const lf = nFinales[idx];
    const tieneLf = lf !== null && lf !== undefined;
    const colorLf = tieneLf ? normalizarRgb(getColorNota20(lf), '0F172A') : '64748B';
    row.push({
      v: tieneLf ? lf : '-',
      s: {
        ...estiloBase,
        fill: { fgColor: { rgb: tieneLf ? 'FEF08A' : 'FEF9C3' } },
        font: { sz: 8, bold: tieneLf, color: { rgb: colorLf } }
      }
    });
    row.push({ v: '', s: {} });

    if (idx < nivelesResumen.length) {
      const item = nivelesResumen[idx];
      const cant = stats[item.clave] || 0;
      const porc = porcentajesFinales[item.clave] ?? 0;

      row.push(
        {
          v: item.l,
          s: {
            ...estiloBase,
            fill: { fgColor: { rgb: normalizarRgb(item.c) } },
            font: { bold: true, sz: 8, color: { rgb: normalizarRgb(item.f) } },
            alignment: { horizontal: 'left', vertical: 'center' }
          }
        },
        {
          v: item.n,
          s: {
            ...estiloBase,
            fill: { fgColor: { rgb: normalizarRgb(item.c) } },
            font: { bold: true, sz: 7, color: { rgb: normalizarRgb(item.f) } }
          }
        },
        { v: cant, s: estiloBase },
        { v: `${porc}%`, s: estiloBase }
      );
    } else if (idx === nivelesResumen.length) {
      row.push(
        { v: 'TOTAL', s: estiloTotalGris },
        { v: '', s: estiloTotalGris },
        { v: totalRegistros, s: estiloTotalGris },
        { v: '100%', s: estiloTotalGris }
      );
    } else {
      row.push(
        { v: '', s: {} },
        { v: '', s: {} },
        { v: '', s: {} },
        { v: '', s: {} }
      );
    }
    rows.push(row);
  });

  // --- HOJA SIAGIE ---
  const filasSiagie = [];
  const filaCabSiagie = ['N° ORDEN', 'SEXO', 'APELLIDOS Y NOMBRES'];
  competencias.forEach((_, idxComp) => {
    const codigo = String(idxComp + 1).padStart(2, '0');
    filaCabSiagie.push(codigo, '');
  });
  filasSiagie.push(filaCabSiagie);

  const filaSubSiagie = ['', '', ''];
  competencias.forEach(() => {
    filaSubSiagie.push('NL', 'CONCLUSIÓN DESCRIPITIVA DE LA COMPETENCIA');
  });
  filasSiagie.push(filaSubSiagie);

  const calcularAltoFilaSiagie = (filaArr, anchosCols) => {
    let maxLineas = 1;
    filaArr.forEach((val, cIdx) => {
      const texto = String(val ?? '');
      if (!texto) return;
      const ancho = Math.max(8, (anchosCols[cIdx] || 12) - 3);
      const lineas = texto
        .split('\n')
        .reduce((acc, parte) => acc + Math.max(1, Math.ceil(parte.length / ancho)), 0);
      if (lineas > maxLineas) maxLineas = lineas;
    });
    return Math.max(26, maxLineas * 13 + 8);
  };

  alumnosValidos.forEach((nombreRaw, idxAlumno) => {
    const { nombreFull, dniAlumno } = obtenerDatosAlumno(nombreRaw);
    const valSexo = String(generos[nombreFull] || '-').toUpperCase();
    const filaAlumnoSiagie = [idxAlumno + 1, valSexo, nombreFull];

    competencias.forEach((_, cIdx) => {
      const promedioRaw = calcularPromedio(dniAlumno, cIdx);
      const nl =
        promedioRaw !== null &&
        promedioRaw !== undefined &&
        String(promedioRaw).trim() !== '-'
          ? String(promedioRaw).trim().toUpperCase()
          : '';

      const claveEditada = `${dniAlumno}-${cIdx}-${bimestreSeleccionado}`;
      const textoEditado =
        typeof conclusionesEditadas !== 'undefined'
          ? conclusionesEditadas?.[claveEditada] || ''
          : '';
      const conclusion = nl !== '' ? resolverConclusionSiagie(nl, textoEditado) : '';

      filaAlumnoSiagie.push(nl, conclusion);
    });

    filasSiagie.push(filaAlumnoSiagie);
  });

  const wsSiagie = XLSX.utils.aoa_to_sheet(filasSiagie);

  const estiloSiagieCab = {
    font: { bold: true, sz: 9, color: { rgb: 'FFFFFF' } },
    fill: { fgColor: { rgb: '0F766E' } },
    border: borderThin,
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
  };

  const estiloSiagieSub = {
    font: { bold: true, sz: 8, color: { rgb: 'FFFFFF' } },
    fill: { fgColor: { rgb: '16A34A' } },
    border: borderThin,
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
  };

  const estiloSiagieCentro = {
    font: { sz: 8, color: { rgb: '0F172A' } },
    border: borderThin,
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
  };

  const estiloSiagieOrdenCab = {
    ...estiloSiagieCab,
    fill: { fgColor: { rgb: '059669' } }
  };

  const estiloSiagieOrdenDato = {
    ...estiloSiagieCentro,
    fill: { fgColor: { rgb: 'ECFDF5' } },
    font: { sz: 8, bold: true, color: { rgb: '065F46' } }
  };

  const estiloSiagieNombre = {
    font: { sz: 8, bold: true, color: { rgb: '0F172A' } },
    border: borderThin,
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true }
  };

  const estiloSiagieConclusion = {
    font: { sz: 8.5, color: { rgb: '0F172A' } },
    border: borderThin,
    alignment: { horizontal: 'left', vertical: 'center', wrapText: true }
  };

  const anchosSiagie = [
    7,
    7,
    37,
    ...competencias.flatMap(() => [7, competencias.length > 2 ? 44 : 56])
  ];

  for (let r = 0; r < filasSiagie.length; r++) {
    for (let c = 0; c < filasSiagie[r].length; c++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (!wsSiagie[ref]) wsSiagie[ref] = { t: 's', v: '' };

      if (r === 0) {
        wsSiagie[ref].s = c === 0 ? estiloSiagieOrdenCab : estiloSiagieCab;
      } else if (r === 1) {
        wsSiagie[ref].s = c === 0 ? estiloSiagieOrdenCab : estiloSiagieSub;
      } else if (c === 0) {
        wsSiagie[ref].s = estiloSiagieOrdenDato;
      } else if (c === 1) {
        const valSexoCelda = String(wsSiagie[ref].v || '').trim().toUpperCase();
        const colorSexo = valSexoCelda === 'M' ? 'FF00FF' : valSexoCelda === 'H' ? '0000FF' : '000000';
        wsSiagie[ref].s = {
          ...estiloSiagieCentro,
          font: { sz: 8, bold: true, color: { rgb: colorSexo } }
        };
      } else if (c === 2) {
        wsSiagie[ref].s = estiloSiagieNombre;
      } else if (c >= 3 && (c - 3) % 2 === 0) {
        const notaRaw = wsSiagie[ref].v;
        const notaCelda = notaRaw === 0 ? '0' : String(notaRaw ?? '').trim().toUpperCase();
        const colorNota = notaCelda ? normalizarRgb(getColorNota20(notaCelda), '0F172A') : '64748B';
        wsSiagie[ref].s = {
          ...estiloSiagieCentro,
          fill: { fgColor: { rgb: notaCelda ? 'DCFCE7' : 'F8FAFC' } },
          font: { sz: 8, bold: Boolean(notaCelda), color: { rgb: colorNota } }
        };
      } else {
        wsSiagie[ref].s = estiloSiagieConclusion;
      }
    }
  }

  wsSiagie['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } },
    { s: { r: 0, c: 2 }, e: { r: 1, c: 2 } }
  ];
  competencias.forEach((_, idxComp) => {
    const colInicio = 3 + idxComp * 2;
    wsSiagie['!merges'].push({
      s: { r: 0, c: colInicio },
      e: { r: 0, c: colInicio + 1 }
    });
  });

  wsSiagie['!cols'] = anchosSiagie.map((wch) => ({ wch }));

  wsSiagie['!rows'] = filasSiagie.map((filaArr, rIdx) => {
    if (rIdx === 0) return { hpt: 24 };
    if (rIdx === 1) return { hpt: 28 };
    return { hpt: calcularAltoFilaSiagie(filaArr, anchosSiagie) };
  });

  wsSiagie['!pageSetup'] = { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 };
  wsSiagie['!sheetViews'] = [{ showGridLines: true }];

  const ws = XLSX.utils.aoa_to_sheet(rows);

  // 4. MERGES ESTRATÉGICOS HOJA REGISTRO
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: totalCols - 1 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: Math.max(0, colGradoStart - 1) } },
    { s: { r: 1, c: colGradoStart }, e: { r: 1, c: colGradoEnd } },
    { s: { r: 1, c: colDocenteStart }, e: { r: 1, c: colDocenteEnd } },
    { s: { r: 3, c: 0 }, e: { r: 4, c: 0 } },
    { s: { r: 3, c: 1 }, e: { r: 4, c: 1 } },
    { s: { r: 3, c: 2 }, e: { r: 4, c: 2 } },
    { s: { r: 3, c: colLogroIdx }, e: { r: 4, c: colLogroIdx } },
    { s: { r: 3, c: colLogroIdx + 2 }, e: { r: 3, c: colLogroIdx + 5 } }
  ];

  let currCol = 3;
  competencias.forEach(() => {
    ws['!merges'].push({ s: { r: 3, c: currCol }, e: { r: 3, c: currCol + 4 } });
    currCol += 5;
  });

  ws['!cols'] = [
    { wch: 4 },
    { wch: 4 },
    { wch: 32 },
    ...Array(competencias.length * 5).fill({ wch: 4.5 }),
    { wch: 6 },
    { wch: 2 },
    { wch: 15 },
    { wch: 6 },
    { wch: 6 },
    { wch: 6 }
  ];

  ws['!rows'] = rows.map((filaArr, rIdx) => {
    if (rIdx === 0) return { hpt: 30 };
    if (rIdx === 1) return { hpt: 20 };
    if (rIdx === 3) return { hpt: 38 };
    if (rIdx === 4) return { hpt: 22 };
    if (rIdx >= 5) {
      const nombreLen = String(filaArr?.[2]?.v || '').length;
      const lineas = Math.max(1, Math.ceil(nombreLen / 30));
      return { hpt: Math.max(18, lineas * 13 + 4) };
    }
    return {};
  });

  if (alumnosValidos.length >= 5) {
    const filaResumenTotal = 5 + 4;
    ws['!merges'].push({
      s: { r: filaResumenTotal, c: colLogroIdx + 2 },
      e: { r: filaResumenTotal, c: colLogroIdx + 3 }
    });
  }

  ws['!pageSetup'] = { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 };
  ws['!sheetViews'] = [{ showGridLines: true }];

  // 5. CONSOLIDADO ESTADÍSTICO DINÁMICO DESDE SUPABASE
  const normalizarTexto = (txt) =>
    String(txt || '')
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[,;.]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const normalizarSeccionKey = (gRaw, sRaw) => {
    const combinado = `${String(gRaw || '')} ${String(sRaw || '')}`.trim();
    const match = combinado.match(/(\d+)\s*°?\s*([A-ZÑ]*)/i);
    if (match) {
      const num = match[1];
      const letra = (match[2] || '').toUpperCase();
      return letra ? `${num}°${letra}` : `${num}°`;
    }
    return combinado ? combinado.toUpperCase() : '';
  };

  const ordenarSeccionesDinamico = (a, b) => {
    const matchA = String(a).match(/(\d+)\s*°?\s*([A-ZÑ]*)/i);
    const matchB = String(b).match(/(\d+)\s*°?\s*([A-ZÑ]*)/i);
    const gradoA = matchA ? parseInt(matchA[1], 10) : 99;
    const gradoB = matchB ? parseInt(matchB[1], 10) : 99;
    if (gradoA !== gradoB) return gradoA - gradoB;
    const secA = matchA ? (matchA[2] || '').toUpperCase() : String(a);
    const secB = matchB ? (matchB[2] || '').toUpperCase() : String(b);
    return secA.localeCompare(secB, 'es');
  };

  const generarTextoGradosYSecciones = (seccionesLista) => {
    if (!Array.isArray(seccionesLista) || seccionesLista.length === 0) return '-';
    const porGrado = {};
    seccionesLista.forEach((secKey) => {
      const match = String(secKey).match(/(\d+)\s*°?\s*([A-ZÑ]+)/i);
      if (!match) return;
      const g = `${match[1]}°`;
      const s = match[2].toUpperCase();
      if (!porGrado[g]) porGrado[g] = [];
      if (!porGrado[g].includes(s)) porGrado[g].push(s);
    });
    const gradosKeys = Object.keys(porGrado).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
    if (gradosKeys.length === 0) return seccionesLista.join(', ');
    return gradosKeys
      .map((g) => `${g} (${porGrado[g].sort().join('-')})`)
      .join(', ');
  };

  const formatearNombreCompetencia = (rawComp, idx) => {
    const base = String(rawComp || `Competencia ${idx + 1}`).trim();
    if (!base) return `Competencia ${idx + 1}`;
    const esTodoMayus = base === base.toLocaleUpperCase('es') && /[A-ZÁÉÍÓÚÑ]/i.test(base);
    const normalizado = esTodoMayus ? base.toLocaleLowerCase('es') : base;
    return normalizado.charAt(0).toLocaleUpperCase('es') + normalizado.slice(1);
  };

  const construirTextoCualitativo = ({
    secKey,
    tituloBim,
    totalEvalComp,
    nAprobados = 0,
    nDesaprobados = 0,
    pAprobados = 0,
    pDesaprobados = 0
  }) => {
    if (totalEvalComp === 0) {
      return `No se registran calificaciones consolidadas en ${tituloBim} para esta competencia en ${secKey}.`;
    }

    const partes = [];
    if (nAprobados > 0) partes.push(`${pAprobados}% se encuentra aprobado (11–20)`);
    if (nDesaprobados > 0) partes.push(`${pDesaprobados}% se encuentra desaprobado (0–10)`);

    let descripcion = '';
    if (partes.length === 0) {
      descripcion = `Los resultados en ${secKey} (${tituloBim}) no muestran calificaciones registradas.`;
    } else if (partes.length === 1) {
      descripcion = `Los resultados muestran que el ${partes[0]}.`;
    } else {
      const ultimo = partes.pop();
      descripcion = `Los resultados muestran que el ${partes.join(', ')} y el ${ultimo}.`;
    }

    if (nDesaprobados > 0) {
      return `${descripcion} Se requiere fortalecer las estrategias pedagógicas para reducir el porcentaje en el rango 0–10.`;
    }
    return `${descripcion} Se evidencia un avance favorable en los aprendizajes previstos para ${secKey} (${tituloBim}).`;
  };

  const extraerNotaCompetenciaFila = (filaCalif, cIdx) => {
    if (!filaCalif || typeof filaCalif !== 'object') return null;
    const numCompC = cIdx + 1;

    const candidatos = [
      filaCalif[`promedio_c${numCompC}`],
      filaCalif[`prom_c${numCompC}`],
      filaCalif[`comp_${numCompC}_prom`],
      filaCalif[`nota_c${numCompC}`],
      filaCalif[`c${numCompC}_prom`],
      competencias.length === 1 ? filaCalif.logro_bimestral : undefined,
      filaCalif[`c${numCompC}_d4`],
      filaCalif[`c${numCompC}_d3`],
      filaCalif[`c${numCompC}_d2`],
      filaCalif[`c${numCompC}_d1`]
    ];

    for (const val of candidatos) {
      if (val !== undefined && val !== null) {
        const str = String(val).replace(',', '.').trim();
        if (str === '' || str === '-') continue;

        const num = Number(str);
        if (!Number.isNaN(num) && num >= 0 && num <= 20) {
          return Math.round(num * 10) / 10;
        }
      }
    }
    return null;
  };

  const consultarDatosConsolidadoSupabase = async (bimSel) => {
    if (typeof supabase === 'undefined' || !supabase) return null;
    try {
      const idDocenteActual =
        perfilUsuario?.id ||
        perfilUsuario?.id_usuario ||
        (typeof usuarioActual !== 'undefined' ? usuarioActual?.id : null) ||
        null;

      let qAsignaciones = supabase
        .from('docente_asignaciones')
        .select('id_usuario, area, grado, seccion');

      if (idDocenteActual) {
        qAsignaciones = qAsignaciones.eq('id_usuario', idDocenteActual);
      }
      if (area) {
        qAsignaciones = qAsignaciones.ilike('area', String(area).trim());
      }

      const { data: asignacionesData, error: errAsig } = await qAsignaciones;
      if (errAsig) console.warn('Error en docente_asignaciones:', errAsig);

      const { data: matriculasData, error: errMat } = await supabase
        .from('matriculas')
        .select('id_usuario, grado, seccion, anio_lectivo, dni_estudiante, apellido_paterno, apellido_materno, nombres, estado_estudiante')
        .eq('anio_lectivo', anioExport);

      if (errMat) console.warn('Error en matriculas:', errMat);

      let qCalif = supabase
        .from('calificaciones')
        .select('*')
        .eq('bimestre', Number(bimSel) || bimSel);

      if (area) {
        qCalif = qCalif.ilike('area', String(area).trim());
      }

      const { data: califData, error: errCal } = await qCalif;
      if (errCal) console.warn('Error en calificaciones:', errCal);

      return {
        asignaciones: Array.isArray(asignacionesData) ? asignacionesData : [],
        matriculas: Array.isArray(matriculasData) ? matriculasData : [],
        calificaciones: Array.isArray(califData) ? califData : []
      };
    } catch (err) {
      console.error('Error consultando Supabase para CONSOLIDADO:', err);
      return null;
    }
  };

  const construirHojaConsolidado = async () => {
    const tituloBim = String(textoBimestre || bimestreSeleccionado || '').toUpperCase();
    const gradoSafe = typeof grado !== 'undefined' ? grado : '';
    const seccionSafe = typeof seccion !== 'undefined' ? seccion : '';

    const datosSupa = await consultarDatosConsolidadoSupabase(bimestreSeleccionado);
    const seccionesSet = new Set();

    if (datosSupa?.asignaciones?.length > 0) {
      datosSupa.asignaciones.forEach((asig) => {
        const clave = normalizarSeccionKey(asig.grado, asig.seccion);
        if (clave) seccionesSet.add(clave);
      });
    }

    if (seccionesSet.size === 0 && datosSupa?.calificaciones?.length > 0) {
      datosSupa.calificaciones.forEach((c) => {
        const clave = normalizarSeccionKey(c.grado, c.seccion);
        if (clave) seccionesSet.add(clave);
      });
    }

    if (seccionesSet.size === 0) {
      const clavePantalla = normalizarSeccionKey(gradoSafe, seccionSafe);
      if (clavePantalla) seccionesSet.add(clavePantalla);
    }

    const seccionesActivas = Array.from(seccionesSet).sort(ordenarSeccionesDinamico);
    if (seccionesActivas.length === 0) {
      seccionesActivas.push('GENERAL');
    }

    const porSeccion = {};
    seccionesActivas.forEach((secKey) => {
      porSeccion[secKey] = {
        secKey,
        totalEstudiantes: 0,
        totalEvaluados: 0,
        noEvaluados: 0,
        trasladados: 0,
        evaluadosDetalle: []
      };
    });

    if (datosSupa && (datosSupa.matriculas.length > 0 || datosSupa.calificaciones.length > 0)) {
      const mapaCalifPorSecNombre = {};
      const mapaCalifPorSec = {};

      datosSupa.calificaciones.forEach((fila) => {
        const secKey = normalizarSeccionKey(fila.grado, fila.seccion);
        if (!secKey || !porSeccion[secKey]) return;
        const nomNorm = normalizarTexto(fila.nombre_estudiante);
        if (!mapaCalifPorSecNombre[secKey]) mapaCalifPorSecNombre[secKey] = {};
        mapaCalifPorSecNombre[secKey][nomNorm] = fila;
        if (!mapaCalifPorSec[secKey]) mapaCalifPorSec[secKey] = [];
        mapaCalifPorSec[secKey].push(fila);
      });

      const matriculasPorSec = {};
      datosSupa.matriculas.forEach((m) => {
        const secKey = normalizarSeccionKey(m.grado, m.seccion);
        if (!secKey || !porSeccion[secKey]) return;
        if (!matriculasPorSec[secKey]) matriculasPorSec[secKey] = [];
        matriculasPorSec[secKey].push(m);
      });

      seccionesActivas.forEach((secKey) => {
        const grupo = porSeccion[secKey];
        const listaMat = matriculasPorSec[secKey] || [];
        const califSec = mapaCalifPorSec[secKey] || [];

        if (listaMat.length > 0) {
          listaMat.forEach((m) => {
            const nombreFull = `${m.apellido_paterno || ''} ${m.apellido_materno || ''} ${m.nombres || ''}`
              .replace(/\s+/g, ' ')
              .trim()
              .toUpperCase();
            const nomNorm = normalizarTexto(nombreFull);
            const estadoEst = String(m.estado_estudiante || 'Activo').toLowerCase().trim();

            grupo.totalEstudiantes += 1;
            if (estadoEst.includes('traslad')) {
              grupo.trasladados += 1;
              return;
            }

            const filaCal = mapaCalifPorSecNombre[secKey]?.[nomNorm] || null;
            const notasComp = competencias.map((_, cIdx) => extraerNotaCompetenciaFila(filaCal, cIdx));
            const tieneNota = notasComp.some((n) => n !== null && n !== undefined);

            if (tieneNota) {
              grupo.totalEvaluados += 1;
              grupo.evaluadosDetalle.push({
                nombreFull,
                dniAlumno: String(m.dni_estudiante || ''),
                notasComp
              });
            } else {
              grupo.noEvaluados += 1;
            }
          });
        } else {
          califSec.forEach((filaCal) => {
            const nombreFull = String(filaCal.nombre_estudiante || '').toUpperCase().trim();
            const notasComp = competencias.map((_, cIdx) => extraerNotaCompetenciaFila(filaCal, cIdx));
            const tieneNota = notasComp.some((n) => n !== null && n !== undefined);

            grupo.totalEstudiantes += 1;
            if (tieneNota) {
              grupo.totalEvaluados += 1;
              grupo.evaluadosDetalle.push({
                nombreFull,
                dniAlumno: '',
                notasComp
              });
            } else {
              grupo.noEvaluados += 1;
            }
          });
        }
      });
    } else {
      const secKey = normalizarSeccionKey(gradoSafe, seccionSafe) || seccionesActivas[0];
      const grupo = porSeccion[secKey];
      alumnosValidos.forEach((nombreRaw) => {
        const { nombreFull, dniAlumno } = obtenerDatosAlumno(nombreRaw);
        const notasComp = competencias.map((_, cIdx) => {
          const rawProm = calcularPromedio(dniAlumno, cIdx);
          if (rawProm === null || rawProm === undefined) return null;
          const str = String(rawProm).replace(',', '.').trim();
          if (str === '' || str === '-') return null;
          const num = Number(str);
          if (Number.isNaN(num) || num < 0 || num > 20) return null;
          return Math.round(num * 10) / 10;
        });
        grupo.totalEstudiantes += 1;
        if (notasComp.some((n) => n !== null && n !== undefined)) {
          grupo.totalEvaluados += 1;
          grupo.evaluadosDetalle.push({ nombreFull, dniAlumno, notasComp });
        } else {
          grupo.noEvaluados += 1;
        }
      });
    }

    const anchoResumen = 1 + seccionesActivas.length * 2;
    const totalColsCons = Math.max(12, anchoResumen);
    const rowsCons = [];
    const mergesCons = [];
    const estiloFilaCons = {};
    const filaVaciaC = () => Array.from({ length: totalColsCons }, () => '');

    const estInst = { font: { sz: 8, color: { rgb: '6B7280' } }, alignment: { horizontal: 'left', vertical: 'center' } };
    const estTit = { font: { bold: true, underline: true, sz: 12, color: { rgb: '000000' } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
    const estSub = { font: { bold: true, underline: true, sz: 11, color: { rgb: '000000' } }, alignment: { horizontal: 'center', vertical: 'center' } };
    const estRom = { font: { bold: true, sz: 10, color: { rgb: '0F766E' } }, alignment: { horizontal: 'left', vertical: 'center' } };
    const estDat = { font: { sz: 10, color: { rgb: '0F172A' } }, alignment: { horizontal: 'left', vertical: 'center', wrapText: true } };
    const estResRojo = { font: { bold: true, sz: 10, color: { rgb: 'DC2626' } }, alignment: { horizontal: 'left', vertical: 'center' } };
    const estSecTit = { font: { bold: true, sz: 10, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '16A34A' } }, alignment: { horizontal: 'left', vertical: 'center' } };

    const r0 = filaVaciaC();
    r0[0] = 'I.E. 2079 ANTONIO RAIMONDI';
    rowsCons.push(r0);
    estiloFilaCons[rowsCons.length - 1] = estInst;

    const r1 = filaVaciaC();
    r1[0] = 'CONSOLIDADO DE LOS RESULTADOS DE LOS APRENDIZAJES POR ÁREA, GRADO Y SECCIÓN';
    rowsCons.push(r1);
    estiloFilaCons[rowsCons.length - 1] = estTit;
    mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });

    const r2 = filaVaciaC();
    r2[0] = `${tituloBim}-${anioExport}`;
    rowsCons.push(r2);
    estiloFilaCons[rowsCons.length - 1] = estSub;
    mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });

    rowsCons.push(filaVaciaC());

    const rI = filaVaciaC();
    rI[0] = 'I. DATOS GENERALES:';
    rowsCons.push(rI);
    estiloFilaCons[rowsCons.length - 1] = estRom;

    const datosGen = [
      ['1.1 Institución educativa', ':', 'I.E. 2079 Antonio Raimondi'],
      ['1.2. Nivel', ':', 'Secundaria'],
      ['1.3. Área', ':', String(area || '').trim()],
      ['4. Docente', ':', String(docenteReal || '').trim()],
      ['5. Grados y secciones', ':', generarTextoGradosYSecciones(seccionesActivas)]
    ];

    datosGen.forEach(([lbl, sep, val]) => {
      const r = filaVaciaC();
      r[0] = lbl;
      r[1] = sep;
      r[2] = val;
      rowsCons.push(r);
      estiloFilaCons[rowsCons.length - 1] = estDat;
      if (totalColsCons - 1 > 2) {
        mergesCons.push({ s: { r: rowsCons.length - 1, c: 2 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });
      }
    });

    rowsCons.push(filaVaciaC());

    const rII = filaVaciaC();
    rII[0] = 'II. RESULTADOS CUANTITATIVOS Y CUALITATIVOS:';
    rowsCons.push(rII);
    estiloFilaCons[rowsCons.length - 1] = estRom;
    mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });

    const rResLbl = filaVaciaC();
    rResLbl[0] = 'RESUMEN';
    rowsCons.push(rResLbl);
    estiloFilaCons[rowsCons.length - 1] = estResRojo;

    const filaGradoIdx = rowsCons.length;
    const rGrado = filaVaciaC();
    rGrado[0] = 'GRADO';
    seccionesActivas.forEach((secKey, idx) => {
      const cStart = 1 + idx * 2;
      rGrado[cStart] = secKey;
      mergesCons.push({ s: { r: filaGradoIdx, c: cStart }, e: { r: filaGradoIdx, c: cStart + 1 } });
    });
    rowsCons.push(rGrado);
    estiloFilaCons[filaGradoIdx] = 'RES_CAB';

    const filaCantIdx = rowsCons.length;
    const rCant = filaVaciaC();
    rCant[0] = 'CANTIDAD';
    seccionesActivas.forEach((_, idx) => {
      const cStart = 1 + idx * 2;
      rCant[cStart] = 'N°';
      rCant[cStart + 1] = '%';
    });
    rowsCons.push(rCant);
    estiloFilaCons[filaCantIdx] = 'RES_CAB';

    const indicesResumen = {};
    const filasResumenDef = [
      { key: 'totalEstudiantes', label: 'Total de estudiantes' },
      { key: 'totalEvaluados', label: 'Total de evaluados' },
      { key: 'noEvaluados', label: 'No evaluados' },
      { key: 'trasladados', label: 'Trasladados' }
    ];

    filasResumenDef.forEach((def) => {
      const rIdx = rowsCons.length;
      indicesResumen[def.key] = rIdx;

      const r = filaVaciaC();
      r[0] = def.label;
      seccionesActivas.forEach((secKey, idx) => {
        const cN = 1 + idx * 2;
        const cP = cN + 1;
        const g = porSeccion[secKey];
        const base = g?.totalEstudiantes || 0;

        if (def.key === 'noEvaluados') {
          const valCalc = Math.max(
            0,
            (g?.totalEstudiantes || 0) - (g?.totalEvaluados || 0) - (g?.trasladados || 0)
          );
          const pctCalc = base > 0 ? Math.round((valCalc / base) * 100) : 0;
          r[cN] = valCalc;
          r[cP] = `${pctCalc}%`;
        } else {
          const valN = g?.[def.key] || 0;
          const valP = base > 0 ? Math.round((valN / base) * 100) : 0;
          r[cN] = valN;
          r[cP] = `${valP}%`;
        }
      });
      rowsCons.push(r);
      estiloFilaCons[rIdx] = 'RES_DATO';
    });

    rowsCons.push(filaVaciaC());

    const rDetSec = filaVaciaC();
    rDetSec[0] = 'III. DETALLADO POR COMPETENCIA';
    rowsCons.push(rDetSec);
    estiloFilaCons[rowsCons.length - 1] = estRom;

    // Gráfico de barras/columnas + leyenda limpia (más nítido y legible que el pastel apretado)
    const generarGraficoLogroPNG = (
    titulo,
    { destacado = 0, logrado = 0, proceso = 0, inicio = 0 } = {}
   ) => {
   if (typeof document === 'undefined') return null;
   const canvas = document.createElement('canvas');
   canvas.width = 520;
   canvas.height = 240;
   const ctx = canvas.getContext('2d');
   if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 13px Arial';
  ctx.textAlign = 'center';
  ctx.fillText(titulo || 'REPRESENTACIÓN GRÁFICA DE LOS RESULTADOS', canvas.width / 2, 22);

  const series = [
    { label: '18 - 20 (Logro destacado)', val: Math.max(0, Number(destacado) || 0), color: '#16A34A', txt: '#FFFFFF' },
    { label: '14 - 17 (Logrado)',          val: Math.max(0, Number(logrado) || 0),   color: '#2563EB', txt: '#FFFFFF' },
    { label: '11 - 13 (En proceso)',       val: Math.max(0, Number(proceso) || 0),   color: '#FACC15', txt: '#0F172A' },
    { label: '0 - 10 (En inicio)',         val: Math.max(0, Number(inicio) || 0),    color: '#DC2626', txt: '#FFFFFF' }
  ];

  const total = series.reduce((acc, s) => acc + s.val, 0);
  const cx = 135;
  const cy = 132;
  const radio = 78;

  if (total > 0) {
    let anguloInicio = -Math.PI / 2;
    series.forEach((s) => {
      if (s.val <= 0) return;
      const slice = (s.val / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radio, anguloInicio, anguloInicio + slice);
      ctx.closePath();
      ctx.fillStyle = s.color;
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      const pct = Math.round((s.val / total) * 100);
      if (pct >= 5) {
        const mid = anguloInicio + slice / 2;
        ctx.fillStyle = s.txt;
        ctx.font = 'bold 11px Arial';
        ctx.textAlign = 'center';
        ctx.fillText(
          `${pct}%`,
          cx + Math.cos(mid) * (radio * 0.62),
          cy + Math.sin(mid) * (radio * 0.62) + 4
        );
      }
      anguloInicio += slice;
    });
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, radio, 0, Math.PI * 2);
    ctx.fillStyle = '#E5E7EB';
    ctx.fill();
    ctx.strokeStyle = '#CBD5E1';
    ctx.stroke();
  }

  // Leyenda lateral
  ctx.textAlign = 'left';
  series.forEach((s, i) => {
    const y = 82 + i * 32;
    ctx.fillStyle = s.color;
    ctx.fillRect(248, y - 11, 16, 16);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(248, y - 11, 16, 16);

    const pct = total > 0 ? Math.round((s.val / total) * 100) : 0;
    ctx.fillStyle = '#0F172A';
    ctx.font = '11.5px Arial';
    ctx.fillText(`${s.label}: ${s.val} (${pct}%)`, 272, y + 1);
   });

    return canvas.toDataURL('image/png');
   };

    const listaRecuperacion = [];
    const graficosConsolidado = [];
    const filasAlturaCons = {};

    seccionesActivas.forEach((secKey) => {
      const grupo = porSeccion[secKey];
      const evaluados = grupo?.evaluadosDetalle || [];

      rowsCons.push(filaVaciaC());
      const rSecCab = filaVaciaC();
      rSecCab[0] = `SECCIÓN ${secKey} (${tituloBim})`;
      rowsCons.push(rSecCab);
      const filaSecIdx = rowsCons.length - 1;
      estiloFilaCons[filaSecIdx] = estSecTit;
      filasAlturaCons[filaSecIdx] = 24;
      mergesCons.push({ s: { r: filaSecIdx, c: 0 }, e: { r: filaSecIdx, c: totalColsCons - 1 } });

      const filaGrp1Idx = rowsCons.length;
      const rGrp1 = filaVaciaC();
      rGrp1[0] = 'Competencia';
      rGrp1[1] = 'RESULTADOS CUANTITATIVOS';
      rGrp1[11] = 'RESULTADOS CUALITATIVOS';
      rowsCons.push(rGrp1);
      estiloFilaCons[filaGrp1Idx] = 'DET_CAB';

      const filaGrp2Idx = rowsCons.length;
      const rGrp2 = filaVaciaC();
      [
        ['LOGRO DESTACADO', 1],
        ['LOGRO ESPERADO', 3],
        ['EN PROCESO', 5],
        ['EN INICIO', 7],
        ['Total', 9]
      ].forEach(([tituloNivel, cStart]) => {
        rGrp2[cStart] = tituloNivel;
        mergesCons.push({ s: { r: filaGrp2Idx, c: cStart }, e: { r: filaGrp2Idx, c: cStart + 1 } });
      });
      rowsCons.push(rGrp2);
      estiloFilaCons[filaGrp2Idx] = 'DET_CAB';

      const filaGrp3Idx = rowsCons.length;
      const rGrp3 = filaVaciaC();
      for (let cStart = 1; cStart <= 9; cStart += 2) {
        rGrp3[cStart] = 'N°';
        rGrp3[cStart + 1] = '%';
      }
      rowsCons.push(rGrp3);
      estiloFilaCons[filaGrp3Idx] = 'DET_CAB';

      mergesCons.push(
        { s: { r: filaGrp1Idx, c: 0 }, e: { r: filaGrp3Idx, c: 0 } },
        { s: { r: filaGrp1Idx, c: 1 }, e: { r: filaGrp1Idx, c: 10 } },
        { s: { r: filaGrp1Idx, c: 11 }, e: { r: filaGrp3Idx, c: totalColsCons - 1 } }
      );

      competencias.forEach((nombreComp, cIdx) => {
        const compFormateada = formatearNombreCompetencia(nombreComp, cIdx);
        const notasNum = evaluados
          .map((est) => parsearNota20Estad(est.notasComp?.[cIdx]))
          .filter((n) => n !== null);

        evaluados.forEach((est) => {
          const valRaw = est.notasComp?.[cIdx];
          if (valRaw === 'C' || (typeof valRaw === 'number' && valRaw <= 10)) {
            listaRecuperacion.push({
              apellidosNombres: est.nombreFull,
              competencia: compFormateada,
              gradoSeccion: secKey
            });
          }
        });

        const nDest = notasNum.filter((n) => n >= 18).length;
        const nEsp = notasNum.filter((n) => n >= 14 && n <= 17).length;
        const nProc = notasNum.filter((n) => n >= 11 && n <= 13).length;
        const nIni = notasNum.filter((n) => n <= 10).length;
        const totalEvalComp = notasNum.length;

        const pct = (v) => (totalEvalComp > 0 ? `${Math.round((v / totalEvalComp) * 100)}%` : '0%');
        const nAprobados = nDest + nEsp + nProc;
        const nDesaprobados = nIni;
        const pAprobados = totalEvalComp > 0 ? Math.round((nAprobados / totalEvalComp) * 100) : 0;
        const pDesaprobados = totalEvalComp > 0 ? Math.round((nDesaprobados / totalEvalComp) * 100) : 0;

        const textoCualitativo = construirTextoCualitativo({
          secKey,
          tituloBim,
          totalEvalComp,
          nAprobados,
          nDesaprobados,
          pAprobados,
          pDesaprobados
        });

        const rowComp = filaVaciaC();
        rowComp[0] = compFormateada;
        rowComp[1] = nDest;
        rowComp[2] = pct(nDest);
        rowComp[3] = nEsp;
        rowComp[4] = pct(nEsp);
        rowComp[5] = nProc;
        rowComp[6] = pct(nProc);
        rowComp[7] = nIni;
        rowComp[8] = pct(nIni);
        rowComp[9] = totalEvalComp;
        rowComp[10] = totalEvalComp > 0 ? '100%' : '0%';
        rowComp[11] = textoCualitativo;
        rowsCons.push(rowComp);
        const filaCompIdx = rowsCons.length - 1;
        estiloFilaCons[filaCompIdx] = 'DET_DATO';

        const colsConc = Math.max(1, totalColsCons - 11);
        const lineasConc = Math.max(1, Math.ceil(textoCualitativo.length / (colsConc * 12)));
        const lineasComp = Math.max(1, Math.ceil(compFormateada.length / 26));
        filasAlturaCons[filaCompIdx] = Math.max(36, Math.max(lineasConc, lineasComp) * 14 + 10);

        if (totalColsCons - 1 > 11) {
          mergesCons.push({
            s: { r: filaCompIdx, c: 11 },
            e: { r: filaCompIdx, c: totalColsCons - 1 }
          });
        }

        const filaTitGrafIdx = rowsCons.length;
        const rTitGraf = filaVaciaC();
        rTitGraf[0] = 'REPRESENTACIÓN GRÁFICA DE LOS RESULTADOS';
        rowsCons.push(rTitGraf);
        estiloFilaCons[filaTitGrafIdx] = {
          font: { bold: true, sz: 9, color: { rgb: '0F766E' } },
          alignment: { horizontal: 'left', vertical: 'center' }
        };
        mergesCons.push({
          s: { r: filaTitGrafIdx, c: 0 },
          e: { r: filaTitGrafIdx, c: totalColsCons - 1 }
        });

        const filaGrafInicio = rowsCons.length;
        const filasReservadasGraf = 11;
        for (let k = 0; k < filasReservadasGraf; k++) {
          rowsCons.push(filaVaciaC());
          estiloFilaCons[rowsCons.length - 1] = 'GRAF_ESPACIO';
        }
        mergesCons.push({
          s: { r: filaGrafInicio, c: 0 },
          e: { r: filaGrafInicio + filasReservadasGraf - 1, c: totalColsCons - 1 }
        });

        graficosConsolidado.push({
          secKey,
          cIdx,
          filaIdx: filaGrafInicio,
          filasReservadas: filasReservadasGraf,
          dataUrl: generarGraficoLogroPNG(`${secKey} - C${cIdx + 1}`, {
            destacado: nDest,
            logrado: nEsp,
            proceso: nProc,
            inicio: nIni
          })
        });
      });
    });

   rowsCons.push(filaVaciaC());
    const rAnexoTit = filaVaciaC();
    rAnexoTit[0] = 'ANEXO: RELACIÓN DE ESTUDIANTES QUE REQUIEREN RECUPERACIÓN POR COMPETENCIA';
    rowsCons.push(rAnexoTit);
    estiloFilaCons[rowsCons.length - 1] = estRom;

    const rAnexoInfo = filaVaciaC();
    rAnexoInfo[0] = `INSTITUCIÓN EDUCATIVA: 2079-Antonio Raimondi   |   ÁREA: ${String(area || '').trim()}   |   DOCENTE: ${String(docenteReal || '').trim()}   |   BIMESTRE: ${tituloBim}`;
    rowsCons.push(rAnexoInfo);
    estiloFilaCons[rowsCons.length - 1] = estDat;
    mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });

    const rAnexoCab = filaVaciaC();
    rAnexoCab[0] = 'NRO';
    rAnexoCab[1] = 'APELLIDOS Y NOMBRES';
    rAnexoCab[6] = 'NOMBRE DE LA COMPETENCIA';
    rAnexoCab[11] = 'GRADO Y SECCIÓN';
    rowsCons.push(rAnexoCab);
    const filaAnexoCabIdx = rowsCons.length - 1;
    estiloFilaCons[filaAnexoCabIdx] = 'DET_CAB';
    mergesCons.push(
      { s: { r: filaAnexoCabIdx, c: 1 }, e: { r: filaAnexoCabIdx, c: 5 } },
      { s: { r: filaAnexoCabIdx, c: 6 }, e: { r: filaAnexoCabIdx, c: 10 } },
      { s: { r: filaAnexoCabIdx, c: 11 }, e: { r: filaAnexoCabIdx, c: totalColsCons - 1 } }
    );

    if (listaRecuperacion.length === 0) {
      const rVacioRec = filaVaciaC();
      rVacioRec[0] = `No hay estudiantes con nivel "C" / desaprobados en ${tituloBim}.`;
      rowsCons.push(rVacioRec);
      estiloFilaCons[rowsCons.length - 1] = estDat;
      mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });
    } else {
      listaRecuperacion.forEach((item, idx) => {
        const rRec = filaVaciaC();
        rRec[0] = String(idx + 1).padStart(2, '0');
        rRec[1] = item.apellidosNombres;
        rRec[6] = item.competencia;
        rRec[11] = item.gradoSeccion;
        rowsCons.push(rRec);
        const idxFila = rowsCons.length - 1;
        estiloFilaCons[idxFila] = 'ANEXO_DATO';
        mergesCons.push(
          { s: { r: idxFila, c: 1 }, e: { r: idxFila, c: 5 } },
          { s: { r: idxFila, c: 6 }, e: { r: idxFila, c: 10 } },
          { s: { r: idxFila, c: 11 }, e: { r: idxFila, c: totalColsCons - 1 } }
        );
      });
    }

    const wsCons = XLSX.utils.aoa_to_sheet(rowsCons);
    wsCons['!merges'] = mergesCons;

    const estCabLimpio = {
      font: { bold: true, sz: 9, color: { rgb: 'FFFFFF' } },
      fill: { fgColor: { rgb: '0F766E' } },
      border: borderThin,
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
    };

    const estNumCLimpio = {
      font: { sz: 9, bold: true, color: { rgb: '0F172A' } },
      border: borderThin,
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
    };

    const estPctCLimpio = {
      font: { sz: 9, color: { rgb: '2563EB' } },
      border: borderThin,
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true }
    };

    const estConcLimpio = {
      font: { sz: 9, color: { rgb: '0F172A' } },
      border: borderThin,
      alignment: { horizontal: 'left', vertical: 'center', wrapText: true }
    };

    for (let r = 0; r < rowsCons.length; r++) {
      const tipo = estiloFilaCons[r];
      const limiteCol = tipo === 'RES_CAB' || tipo === 'RES_DATO' ? anchoResumen : totalColsCons;

      for (let c = 0; c < limiteCol; c++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (!wsCons[ref]) wsCons[ref] = { t: 's', v: '' };
        const celdaActual = wsCons[ref];

        const estiloBaseCelda =
          tipo === 'RES_CAB' || tipo === 'DET_CAB' ? estCabLimpio :
          tipo === 'RES_DATO' ? (c === 0 ? estConcLimpio : (c % 2 === 1 ? estNumCLimpio : estPctCLimpio)) :
          tipo === 'DET_DATO' ? ((c === 0 || c >= 11) ? estConcLimpio : ((c % 2 === 1) ? estNumCLimpio : estPctCLimpio)) :
          tipo === 'ANEXO_DATO' ? ((c === 0 || c >= 11) ? estNumCLimpio : estConcLimpio) :
          tipo === 'GRAF_ESPACIO' ? estDat :
          tipo;

        if (estiloBaseCelda && typeof estiloBaseCelda === 'object') {
          wsCons[ref] = {
            ...celdaActual,
            s: estiloBaseCelda,
            ...(celdaActual.z ? { z: celdaActual.z } : {})
          };
        }
      }
    }

    // Anchos cómodos para evitar desbordes en conclusiones y anexo
    wsCons['!cols'] = Array.from({ length: totalColsCons }, (_, cIdx) => {
      if (cIdx === 0) return { wch: 30 };
      if (cIdx >= 11) return { wch: 16 };
      return { wch: cIdx % 2 === 1 ? 8 : 8.5 };
    });

    wsCons['!rows'] = rowsCons.map((filaArr, rIdx) => {
      const tipo = estiloFilaCons[rIdx];
      if (rIdx === 1) return { hpt: 28 };
      if (tipo === 'DET_DATO') {
        const largoTexto = String(filaArr[11] || '').length;
        const colsTexto = Math.max(1, totalColsCons - 11);
        const lineas = Math.max(2, Math.ceil(largoTexto / (colsTexto * 13)));
        return { hpt: Math.max(54, lineas * 15 + 10) };
      }
      if (tipo === 'GRAF_ESPACIO') return { hpt: 20 };
      if (tipo === 'ANEXO_DATO') {
        const textoLargo = Math.max(
          String(filaArr[1] || '').length,
          String(filaArr[6] || '').length
        );
        return { hpt: textoLargo > 48 ? 34 : 24 };
      }
      if (tipo === 'RES_CAB' || tipo === 'DET_CAB') return { hpt: 24 };
      if (tipo === 'RES_DATO') return { hpt: 21 };
      return { hpt: 18 };
    });

    wsCons['!pageSetup'] = { fitToWidth: 1, fitToHeight: 0, orientation: 'landscape' };
    wsCons['!sheetViews'] = [{ showGridLines: true }];
    wsCons['!graficos'] = graficosConsolidado;
    return wsCons;
  };

  const wsConsolidado = await construirHojaConsolidado();
  const graficos = wsConsolidado['!graficos'] || [];
  const nombreArchivo = `Registro Auxiliar ${anioExport} - ${textoBimestre || ''} - ${grado || ''} - ${area || ''}.xlsx`;

  const excelWb = new ExcelJS.Workbook();
  excelWb.calcProperties.fullCalcOnLoad = true;

  // Dentro del bucle de seccionesActivas -> competencias:
  const compActual =
  typeof nombreComp !== 'undefined'
    ? nombreComp
    : typeof comp !== 'undefined'
      ? comp
      : typeof competencia !== 'undefined'
        ? competencia
        : '';

  const claveComp = String(compActual ?? '').trim();
  const idxComp =
    typeof cIdx === 'number'
      ? cIdx
      : (typeof indicePorComp !== 'undefined' ? indicePorComp.get(claveComp) : -1);

  if (
  typeof acumuladoPorComp !== 'undefined' &&
  idxComp !== undefined &&
  idxComp >= 0 &&
  acumuladoPorComp[idxComp]
  ) {
  acumuladoPorComp[idxComp].nDest += Number(nDest) || 0;
  acumuladoPorComp[idxComp].nEsp += Number(nEsp) || 0;
  acumuladoPorComp[idxComp].nProc += Number(nProc) || 0;
  acumuladoPorComp[idxComp].nIni += Number(nIni) || 0;
  }

  const convertirColorARGB = (rgb) => {
    if (!rgb) return undefined;
    const limpio = String(rgb).replace(/^#/, '').trim().toUpperCase();
    if (limpio.length === 8) return limpio;
    if (limpio.length === 6) return `FF${limpio}`;
    return undefined;
  };

  const mapearBorde = (b) => {
    if (!b || !b.style) return undefined;
    return {
      style: b.style,
      color: { argb: convertirColorARGB(b.color?.rgb) || 'FFCBD5E1' }
    };
  };

  const aplicarEstiloSheetJSaExcelJS = (cellEj, estiloS) => {
    if (!estiloS || typeof estiloS !== 'object') return;

    if (estiloS.font) {
      cellEj.font = {
        name: 'Calibri',
        size: estiloS.font.sz || 9,
        bold: Boolean(estiloS.font.bold),
        italic: Boolean(estiloS.font.italic),
        underline: Boolean(estiloS.font.underline),
        color: { argb: convertirColorARGB(estiloS.font.color?.rgb) || 'FF0F172A' }
      };
    }

    const fg = convertirColorARGB(estiloS.fill?.fgColor?.rgb);
    if (fg) {
      cellEj.fill = {
        type: 'pattern',
        pattern: estiloS.fill?.patternType || 'solid',
        fgColor: { argb: fg }
      };
    }

    if (estiloS.border) {
      cellEj.border = {
        top: mapearBorde(estiloS.border.top),
        bottom: mapearBorde(estiloS.border.bottom),
        left: mapearBorde(estiloS.border.left),
        right: mapearBorde(estiloS.border.right)
      };
    }

    if (estiloS.alignment) {
      cellEj.alignment = {
        horizontal: estiloS.alignment.horizontal || 'left',
        vertical: estiloS.alignment.vertical || 'middle',
        wrapText: Boolean(estiloS.alignment.wrapText)
      };
    }
  };

  const agregarHojaDesdeSheetJS = (sheetJS, nombreHoja) => {
    const wsEj = excelWb.addWorksheet(nombreHoja, {
      pageSetup: { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 },
      views: [{ showGridLines: true }]
    });

    const refRange = sheetJS['!ref'];
    if (!refRange) return wsEj;

    const rango = XLSX.utils.decode_range(refRange);

    for (let r = rango.s.r; r <= rango.e.r; r++) {
      const rowEj = wsEj.getRow(r + 1);
      const hpt = sheetJS['!rows']?.[r]?.hpt;
      if (hpt) rowEj.height = hpt;

      for (let c = rango.s.c; c <= rango.e.c; c++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        const cellS = sheetJS[ref];
        const cellEj = rowEj.getCell(c + 1);

        if (cellS) {
          if (cellS.f) {
            cellEj.value = { formula: cellS.f, result: cellS.v };
          } else {
            cellEj.value = cellS.v ?? '';
          }
          if (cellS.z) cellEj.numFmt = cellS.z;
          aplicarEstiloSheetJSaExcelJS(cellEj, cellS.s);
        } else {
          cellEj.value = '';
        }
      }
    }

    (sheetJS['!cols'] || []).forEach((colDef, cIdx) => {
      if (colDef?.wch) wsEj.getColumn(cIdx + 1).width = Math.max(colDef.wch, 4.5);
    });

    (sheetJS['!merges'] || []).forEach((m) => {
      try {
        wsEj.mergeCells(m.s.r + 1, m.s.c + 1, m.e.r + 1, m.e.c + 1);
      } catch (_) {
        // Evita fallos si algún merge se superpone
      }
    });

    return wsEj;
  };

  const aplicarAjustesProfesionalesExcelJS = (wsEj, sheetJS, nombreHoja) => {
  const totalCols = wsEj.columnCount || 12;

  const extraerTextoCelda = (cell) => {
    const rawVal = cell?.value;
    if (typeof rawVal === 'object' && rawVal !== null) {
      return String(rawVal.result ?? rawVal.text ?? '');
    }
    return String(rawVal ?? '');
  };

  const limpiarRellenoCelda = (cell) => {
    cell.fill = { type: 'pattern', pattern: 'none' };
  };

  const anchoRangoCombinado = (colStart, colEnd) => {
    const inicio = Math.max(1, Math.min(colStart, colEnd));
    const fin = Math.min(wsEj.columnCount || colEnd, Math.max(colStart, colEnd));
    let suma = 0;
    for (let c = inicio; c <= fin; c++) {
      suma += wsEj.getColumn(c).width || 8;
    }
    return Math.max(suma, wsEj.getColumn(inicio).width || 8);
  };

  const calcularLineasTexto = (texto, anchoEfectivo, factor = 1.08) => {
    const limpio = String(texto ?? '').replace(/\r\n/g, '\n').trim();
    if (!limpio) return 1;
    const charsPorLinea = Math.max(10, Math.floor(anchoEfectivo * factor));
    return limpio
      .split('\n')
      .reduce((acc, linea) => acc + Math.max(1, Math.ceil(linea.length / charsPorLinea)), 0);
  };

  const anchoQual = anchoRangoCombinado(12, Math.min(totalCols, 25));

   if (nombreHoja === 'REGISTRO') {
      const extraerTextoReg = (cell) => {
        const rawVal = cell?.value;
        if (typeof rawVal === 'object' && rawVal !== null) {
          return String(rawVal.result ?? rawVal.text ?? '');
        }
        return String(rawVal ?? '');
      };

      const thinColor = 'FFCBD5E1';
      const outerColor = 'FF334155';

      const borderThinReg = {
        top: { style: 'thin', color: { argb: thinColor } },
        bottom: { style: 'thin', color: { argb: thinColor } },
        left: { style: 'thin', color: { argb: thinColor } },
        right: { style: 'thin', color: { argb: thinColor } }
      };

      // Anchos base para columnas fijas y dinámicas de REGISTRO
      const anchoSexoProm = 7.0;
      wsEj.getColumn(1).width = Math.max(wsEj.getColumn(1).width || 6, 6.5); // A: N°
      wsEj.getColumn(2).width = anchoSexoProm; // B: SEXO
      wsEj.getColumn(3).width = Math.max(wsEj.getColumn(3).width || 32, 36); // C: APELLIDOS Y NOMBRES

      // Detectar dinámicamente PROM, LOGRO y el bloque RESUMEN ESTADÍSTICO
      let colProm = 9;
      let colLogro = 10;
      for (let c = 4; c <= totalCols; c++) {
        const txt4 = extraerTextoReg(wsEj.getRow(4).getCell(c)).trim().toUpperCase();
        const txt5 = extraerTextoReg(wsEj.getRow(5).getCell(c)).trim().toUpperCase();
        if (txt5 === 'PROM' || txt4 === 'PROM') colProm = c;
        if (txt4 === 'LOGRO') {
          colLogro = c;
          break;
        }
      }

      const colResumenStart = colLogro + 2;
      const colResumenEnd = Math.min(totalCols, colLogro + 5);

      for (let c = 4; c < colLogro; c++) {
        wsEj.getColumn(c).width = c === colProm ? anchoSexoProm : Math.max(wsEj.getColumn(c).width || 6, 6.2);
      }
      wsEj.getColumn(colProm).width = anchoSexoProm;
      wsEj.getColumn(colLogro).width = Math.max(wsEj.getColumn(colLogro).width || 8, 9.0);
      if (colLogro + 1 <= totalCols) {
        wsEj.getColumn(colLogro + 1).width = 3.0; // Separador limpio
      }

      if (colResumenStart <= totalCols) wsEj.getColumn(colResumenStart).width = 15.5; // NIVELES
      if (colResumenStart + 1 <= totalCols) wsEj.getColumn(colResumenStart + 1).width = 9.5; // NOTAS
      if (colResumenStart + 2 <= totalCols) wsEj.getColumn(colResumenStart + 2).width = 8.5; // CANT.
      if (colResumenStart + 3 <= totalCols) wsEj.getColumn(colResumenStart + 3).width = 8.5; // %

      // Encabezado principal (fila 1)
      const fila1 = wsEj.getRow(1);
      fila1.height = 30;
      for (let c = 1; c <= colLogro; c++) {
        fila1.getCell(c).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      }

      // Fila 2: ÁREA / GRADO / DOCENTE (alineación uniforme en todo el ancho de la hoja)
      const fila2 = wsEj.getRow(2);
      fila2.height = 24;
      for (let c = 1; c <= colResumenEnd; c++) {
        const cell = fila2.getCell(c);
        const esGrado = c >= 5 && c <= 7; // ajusta si tu merge de GRADO usa otro rango
        cell.alignment = {
          horizontal: esGrado ? 'center' : 'left',
          vertical: 'middle',
          wrapText: true
        };
      }

      // Fila 3: separador compacto
      wsEj.getRow(3).height = 10;

      // Cabeceras de tablas (filas 4 y 5) + slate en subcabecera del resumen
      const fila4 = wsEj.getRow(4);
      const fila5 = wsEj.getRow(5);
      fila4.height = 38;
      fila5.height = 23;

      for (let c = 1; c <= colLogro; c++) {
        [fila4.getCell(c), fila5.getCell(c)].forEach((cell) => {
          cell.border = borderThinReg;
          cell.alignment = {
            horizontal: c === 3 && cell === fila4.getCell(c) ? 'center' : 'center',
            vertical: 'middle',
            wrapText: true
          };
        });
      }

      for (let c = colResumenStart; c <= colResumenEnd; c++) {
        const c4 = fila4.getCell(c);
        const c5 = fila5.getCell(c);
        c4.border = borderThinReg;
        c5.border = borderThinReg;
        c4.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        c5.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } };
        c5.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
        c5.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      }

      // Filas de datos y resumen estadístico dinámico
      const nivelesClave = [
        'DESTACADO',
        'ESPERADO',
        'LOGRADO',
        'PROCESO',
        'EN PROCESO',
        'INICIO',
        'EN INICIO',
        'TOTAL'
      ];

      let ultimaFilaPrincipal = 5;
      let primeraFilaResumen = null;
      let ultimaFilaResumen = null;

      wsEj.eachRow((row, rowNumber) => {
        if (rowNumber <= 5) return;

        const valA = extraerTextoReg(row.getCell(1)).trim();
        const nombreAlumno = extraerTextoReg(row.getCell(3)).trim();
        const esFilaAlumno = /^\d+$/.test(valA) || nombreAlumno.length > 0;

        const nivelTxt = colResumenStart <= totalCols
          ? extraerTextoReg(row.getCell(colResumenStart)).trim().toUpperCase()
          : '';
        const esFilaResumen = nivelesClave.includes(nivelTxt);

        if (!esFilaAlumno && !esFilaResumen) {
          row.height = Math.min(row.height || 18, 18);
          return;
        }

        if (esFilaAlumno) {
          ultimaFilaPrincipal = Math.max(ultimaFilaPrincipal, rowNumber);
          const lineasNombre = Math.max(1, Math.ceil(nombreAlumno.length / 34));
          row.height = Math.max(22, lineasNombre * 14 + 6);

          for (let c = 1; c <= colLogro; c++) {
            const cell = row.getCell(c);
            cell.border = borderThinReg;
            cell.alignment = {
              horizontal: c === 3 ? 'left' : 'center',
              vertical: 'middle',
              wrapText: c === 3
            };
          }
        }

        if (esFilaResumen && colResumenStart <= totalCols) {
          primeraFilaResumen = primeraFilaResumen === null ? rowNumber : Math.min(primeraFilaResumen, rowNumber);
          ultimaFilaResumen = Math.max(ultimaFilaResumen || rowNumber, rowNumber);
          row.height = Math.max(row.height || 22, 22);

          for (let c = colResumenStart; c <= colResumenEnd; c++) {
            row.getCell(c).border = borderThinReg;
          }

          const cellNivel = row.getCell(colResumenStart);
          const cellNotas = colResumenStart + 1 <= totalCols ? row.getCell(colResumenStart + 1) : null;
          const cellCant = colResumenStart + 2 <= totalCols ? row.getCell(colResumenStart + 2) : null;
          const cellPct = colResumenStart + 3 <= totalCols ? row.getCell(colResumenStart + 3) : null;

          cellNivel.alignment = {
            horizontal: nivelTxt === 'TOTAL' ? 'center' : 'left',
            vertical: 'middle',
            wrapText: false
          };

          if (cellNotas) {
            cellNotas.alignment = { horizontal: 'center', vertical: 'middle', wrapText: false };
          }

          if (cellCant) {
            const cantRaw = extraerTextoReg(cellCant).replace(/[^\d.-]/g, '').trim();
            const cantNum = Number(cantRaw);
            if (cantRaw !== '' && !Number.isNaN(cantNum)) {
              cellCant.value = cantNum;
              cellCant.numFmt = '0';
            }
            cellCant.alignment = { horizontal: 'center', vertical: 'middle', wrapText: false };
          }

          if (cellPct) {
            const pctRaw = extraerTextoReg(cellPct).replace('%', '').trim();
            const pctNum = Number(pctRaw);
            if (pctRaw !== '' && !Number.isNaN(pctNum)) {
              cellPct.value = pctNum / 100;
              cellPct.numFmt = '0%';
            }
            cellPct.alignment = { horizontal: 'center', vertical: 'middle', wrapText: false };
          }
        }
      });
     }

   if (nombreHoja === 'SIAGIE') {
      const borderSiagie = {
        top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
        right: { style: 'thin', color: { argb: 'FFD1D5DB' } }
      };

      const numCompetencias = Math.max(1, Math.floor((totalCols - 3) / 2));

      // Anchos compactos, adaptados si el área tiene más de 2 competencias
      wsEj.getColumn(1).width = 8.2; // A: N° ORDEN
      wsEj.getColumn(2).width = 6.8; // B: SEXO
      wsEj.getColumn(3).width = numCompetencias > 2 ? 30 : 33; // C: APELLIDOS Y NOMBRES

      const anchoDesc =
        numCompetencias <= 1 ? 52 :
        numCompetencias === 2 ? 42 :
        numCompetencias === 3 ? 35 : 31;

      for (let c = 4; c <= totalCols; c++) {
        const esColNL = (c - 4) % 2 === 0;
        wsEj.getColumn(c).width = esColNL ? 6.8 : anchoDesc;
      }

      wsEj.eachRow((row, rowNumber) => {
        if (rowNumber === 1) {
          row.height = 20;
        } else if (rowNumber === 2) {
          row.height = 18;
        }

        row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
          cell.border = borderSiagie;

          if (rowNumber <= 2) {
            cell.alignment = {
              horizontal: 'center',
              vertical: 'middle',
              wrapText: true
            };
            return;
          }

          const esColNL = colNumber >= 4 && (colNumber - 4) % 2 === 0;
          const esColDesc = colNumber >= 5 && (colNumber - 4) % 2 === 1;
          const txt = extraerTextoCelda(cell).trim();

          if (esColNL && txt !== '') {
            if (/^\d+(\.\d+)?$/.test(txt)) {
              const n = Number(txt);
              cell.value = n;
              cell.numFmt = Number.isInteger(n) ? '0' : '0.0';
            }
            cell.alignment = {
              horizontal: 'center',
              vertical: 'middle',
              wrapText: false
            };
          } else if (colNumber === 1 || colNumber === 2) {
            cell.alignment = {
              horizontal: 'center',
              vertical: 'middle',
              wrapText: false
            };
          } else if (colNumber === 3 || esColDesc) {
            cell.alignment = {
              horizontal: 'left',
              vertical: 'middle',
              wrapText: true
            };
          }
        });

        if (rowNumber >= 3) {
          let maxLineas = 1;
          for (let c = 3; c <= totalCols; c++) {
            const esColDesc = c >= 5 && (c - 4) % 2 === 1;
            if (c !== 3 && !esColDesc) continue;

            const txt = extraerTextoCelda(row.getCell(c));
            if (!txt.trim()) continue;

            const ancho = wsEj.getColumn(c).width || 30;
            // Factor conservador para evitar desborde cuando hay 3+ competencias
            const lineas = calcularLineasTexto(txt, ancho, c === 3 ? 0.95 : 0.98);
            if (lineas > maxLineas) maxLineas = lineas;
          }

          // Alto compacto en 1 línea (18 pt) y crecimiento proporcional sin tope que recorte
          const altoLinea = 10.5;
          row.height = maxLineas <= 1 ? 18 : Math.ceil(maxLineas * altoLinea + 7);
        }
      });
     }

 if (nombreHoja === 'CONSOLIDADO') {
  const anexoCols = Math.min(totalCols, 16);

  // 1. Medidas por bloque (compactas, con margen suficiente para LOGRO DESTACADO)
  for (let c = 1; c <= totalCols; c++) {
    if (c === 1) {
      wsEj.getColumn(c).width = 24; // antes 20: evita doble línea en "1.1 Institución educativa"
    } else if (c >= 2 && c <= 11) {
      wsEj.getColumn(c).width = c % 2 === 0 ? 5.6 : 6.0;
    } else if (c >= 12 && c <= 20) {
      wsEj.getColumn(c).width = 5.6;
    } else {
      wsEj.getColumn(c).width = 5.4;
    }
  }

  const cellLabelIE = wsEj.getCell('A6');
  cellLabelIE.alignment = {
    ...(cellLabelIE.alignment || {}),
    wrapText: false,
    vertical: 'middle',
    horizontal: 'left',
  };
  wsEj.getRow(6).height = 20;

  const mergesLista = (sheetJS['!merges'] || []).map((m) => ({
    r1: m.s.r + 1,
    r2: m.e.r + 1,
    c1: m.s.c + 1,
    c2: m.e.c + 1
  }));

  // Tope real de RESUMEN (cubre hasta 5°B si mergesLista lo trae; si no, usa totalCols)
  const maxColResumen = Math.max(
    20,
    ...mergesLista
      .filter((m) => m.r1 >= 14 && m.r2 <= 19)
      .map((m) => m.c2)
  );
  const maxColCons = Math.min(totalCols, maxColResumen);

  const anchoQual = (() => {
    let total = 0;
    for (let c = 12; c <= maxColCons; c++) total += wsEj.getColumn(c).width || 8;
    return total;
  })();

  const colToLetter = (colIdx) => {
    let n = colIdx;
    let s = '';
    while (n > 0) {
      const m = (n - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  };

  // Paleta unificada (teal primario + verde claro para N°/% + blanco en encabezados oscuros)
  const fillTeal = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  const fillSubVerde = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCCFBF1' } };
  const fillFranja = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDFA' } };

  const fontBlanco = { name: 'Calibri', size: 8.6, bold: true, color: { argb: 'FFFFFFFF' } };
  const fontNivel = { name: 'Calibri', size: 6.8, bold: true, color: { argb: 'FFFFFFFF' } };
  const fontSub = { name: 'Calibri', size: 8.0, bold: true, color: { argb: 'FF065F46' } };
  const fontFranja = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F766E' } };
  const fontRojo = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFDC2626' } };

  const bordeSuave = {
  top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  right: { style: 'thin', color: { argb: 'FFD1D5DB' } }
};

const aplicarBordeSuaveRango = (ws, r1, r2, c1, c2, colorHex = 'FFD1D5DB') => {
  const edge = { style: 'thin', color: { argb: colorHex } };
  for (let r = r1; r <= r2; r++) {
    const row = ws.getRow(r);
    for (let c = c1; c <= c2; c++) {
      const cell = row.getCell(c);
      cell.border = {
        top: r === r1 ? edge : (cell.border?.top || edge),
        bottom: r === r2 ? edge : (cell.border?.bottom || edge),
        left: c === c1 ? edge : (cell.border?.left || edge),
        right: c === c2 ? edge : (cell.border?.right || edge)
      };
    }
  }
};

  const esGrado = (txt) => /^[1-5]°\s*[A-Z]$/i.test(String(txt ?? '').trim());

  const normalizarTextoEncabezado = (txt) => {
    const limpio = String(txt ?? '').trim();
    if (!limpio) return '';
    const u = limpio.toUpperCase();
    if (u === 'TOTAL') return 'TOTAL';
    if (u.includes('LOGRO DESTACA')) return 'LOGRO DESTACADO';
    if (u === 'COMPETENCIA') return 'COMPETENCIA';
    return limpio;
  };

  const esEncabezadoDetallado = (textoFila) => {
    const u = textoFila.toUpperCase();
    return (
      u.includes('RESULTADOS CUANTITATIVOS') ||
      u.includes('LOGRO DESTACADO') ||
      u.includes('LOGRO DESTACA') ||
      u.includes('LOGRO ESPERADO') ||
      u.includes('EN PROCESO') ||
      u.includes('EN INICIO') ||
      u.includes('RESULTADOS CUALITATIVOS') ||
      u === 'COMPETENCIA' ||
      u === 'N°' ||
      u === '%'
    );
  };

  const convertirNumericosFila = (row, colInicio, colFin, forzarPorcentaje = false) => {
    for (let c = colInicio; c <= colFin; c++) {
      const cell = row.getCell(c);
      const raw = extraerTextoCelda(cell).trim();
      if (!raw) continue;
      if (/^\d+%$/.test(raw)) {
        cell.value = Number(raw.replace('%', '')) / 100;
        cell.numFmt = '0%';
      } else if (/^\d+(\.\d+)?$/.test(raw)) {
        const n = Number(raw);
        cell.value = n;
        cell.numFmt = forzarPorcentaje ? '0%' : Number.isInteger(n) ? '0' : '0.0';
      }
    }
  };

  const filasGrafico = new Set();
  mergesLista.forEach((m) => {
    if (m.r2 - m.r1 >= 6 && m.c2 - m.c1 >= 10) {
      for (let r = m.r1; r <= m.r2; r++) filasGrafico.add(r);
    }
  });

  // 2. Encabezado superior y DATOS GENERALES (sin bordes)
  wsEj.getRow(1).height = Math.min(wsEj.getRow(1).height || 42, 42);
  [2, 3].forEach((rNum) => {
    const row = wsEj.getRow(rNum);
    row.height = rNum === 2 ? 22 : 18;
    for (let c = 1; c <= totalCols; c++) row.getCell(c).border = {};
    const cell = row.getCell(1);
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.font = {
      name: 'Calibri',
      size: rNum === 2 ? 12 : 10.5,
      bold: true,
      underline: true,
      color: { argb: 'FF0F172A' }
    };
  });
  wsEj.getRow(4).height = 7;

  for (let r = 5; r <= 10; r++) {
    const row = wsEj.getRow(r);
    row.height = r === 5 ? 19 : 20;
    for (let c = 1; c <= totalCols; c++) row.getCell(c).border = {};
    row.getCell(1).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    row.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(3).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  }
  wsEj.getRow(11).height = 7;

  // 3. Detectar rango del ANEXO (A:P)
  let filaAnexoTit = null;
  let filaAnexoInfo = null;
  let filaAnexoCab = null;
  const filasAnexoAlumnos = [];

  wsEj.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const valA = extraerTextoCelda(row.getCell(1)).trim();
    const textos = [];
    for (let c = 1; c <= totalCols; c++) {
      const s = extraerTextoCelda(row.getCell(c)).trim();
      if (s) textos.push(s);
    }
    const joined = textos.join(' ').toUpperCase();

    if (valA.toUpperCase().startsWith('ANEXO:') || joined.includes('ANEXO: RELACIÓN')) {
      filaAnexoTit = rowNumber;
    } else if (
      filaAnexoTit &&
      !filaAnexoInfo &&
      (joined.includes('INSTITUCIÓN EDUCATIVA') || joined.includes('INSTITUCION EDUCATIVA'))
    ) {
      filaAnexoInfo = rowNumber;
    } else if (
      filaAnexoTit &&
      !filaAnexoCab &&
      joined.includes('APELLIDOS Y NOMBRES') &&
      joined.includes('NOMBRE DE LA COMPETENCIA')
    ) {
      filaAnexoCab = rowNumber;
    } else if (filaAnexoCab && /^\d{1,3}$/.test(valA)) {
      filasAnexoAlumnos.push(rowNumber);
    }
  });

  // 4. Formateo limpio de RESUMEN y DETALLADO
  wsEj.eachRow({ includeEmpty: true }, (row, rowNumber) => {
    if (rowNumber <= 11) return;
    if (filaAnexoTit && rowNumber >= filaAnexoTit) return;

    const valA = extraerTextoCelda(row.getCell(1)).trim();
    const upperA = valA.toUpperCase();

    for (let c = maxColCons + 1; c <= totalCols; c++) {
      row.getCell(c).border = {};
    }

    if (upperA === 'RESUMEN') {
      row.getCell(1).font = fontRojo;
      row.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
      row.height = 20;
      return;
    }

    if (
      filasGrafico.has(rowNumber) ||
      upperA.startsWith('REPRESENTACIÓN GRÁFICA') ||
      upperA.startsWith('REPRESENTACION GRAFICA')
    ) {
      for (let c = 1; c <= totalCols; c++) {
        const cell = row.getCell(c);
        cell.border = {};
        if (filasGrafico.has(rowNumber)) limpiarRellenoCelda(cell);
      }
      if (!filasGrafico.has(rowNumber)) {
        row.getCell(1).font = fontFranja;
        row.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
        row.height = 20;
      }
      return;
    }

    if (upperA.startsWith('II. RESULTADOS') || upperA.startsWith('III. DETALLADO')) {
      try { wsEj.unMergeCells(rowNumber, 1, rowNumber, totalCols); } catch (_) {}
      try { wsEj.mergeCells(rowNumber, 1, rowNumber, maxColCons); } catch (_) {}
      for (let c = 1; c <= maxColCons; c++) {
        const cell = row.getCell(c);
        cell.fill = fillFranja;
        cell.font = fontFranja;
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
          bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } }
        };
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      }
      row.height = 20;
      return;
    }

    if (upperA.startsWith('SECCIÓN ') || upperA.startsWith('RESUMEN GENERAL')) {
      for (let c = 1; c <= totalCols; c++) {
        const cell = row.getCell(c);
        limpiarRellenoCelda(cell);
        cell.border = {};
      }
      row.getCell(1).font = fontFranja;
      row.getCell(1).alignment = { horizontal: 'left', vertical: 'middle' };
      row.height = 21;
      return;
    }

    // Tabla RESUMEN
    const filasResumen = new Set([
      'GRADO',
      'CANTIDAD',
      'Total de estudiantes',
      'Total de evaluados',
      'No evaluados',
      'Trasladados'
    ]);

    if (filasResumen.has(valA)) {
      const esCabRes = valA === 'GRADO' || valA === 'CANTIDAD';
      if (!esCabRes) convertirNumericosFila(row, 2, maxColCons, false);

      for (let c = 1; c <= maxColCons; c++) {
        const cell = row.getCell(c);
        const txt = extraerTextoCelda(cell).trim();
        const hasVal = cell.value !== '' && cell.value !== null && cell.value !== undefined;
        if (!hasVal && !cell.border?.top) continue;

        cell.border = bordeSuave;
        if (valA === 'GRADO') {
          cell.fill = fillTeal;
          cell.font = fontBlanco;
        } else if (valA === 'CANTIDAD' || txt === 'N°' || txt === '%') {
          cell.fill = fillSubVerde;
          cell.font = fontSub;
        } else if (esGrado(txt)) {
          cell.fill = fillTeal;
          cell.font = fontBlanco;
        }
        cell.alignment = {
          horizontal: c === 1 ? 'left' : 'center',
          vertical: 'middle',
          wrapText: c === 1 || esCabRes
        };
      }
      row.height = esCabRes ? 20 : 18;
      return;
    }

    // Encabezados de DETALLADO
    const textosFila = [];
    for (let c = 1; c <= maxColCons; c++) {
      const s = extraerTextoCelda(row.getCell(c)).trim();
      if (s) textosFila.push(s);
    }
    const filaTexto = textosFila.join(' ');

    if (esEncabezadoDetallado(filaTexto)) {
      const esFilaNroPct = textosFila.includes('N°') && textosFila.includes('%');
      const esFilaNiveles =
        /LOGRO|EN PROCESO|EN INICIO/i.test(filaTexto);

      for (let c = 1; c <= maxColCons; c++) {
        const cell = row.getCell(c);
        const norm = normalizarTextoEncabezado(extraerTextoCelda(cell));
        if (norm) cell.value = norm;
        const tieneBorde = cell.border?.top || cell.border?.bottom || cell.border?.left || cell.border?.right;
        if (tieneBorde || norm) {
          const esCualitativo = c >= 12 && !esFilaNroPct && !esFilaNiveles;
          cell.fill = esFilaNroPct ? fillSubVerde : fillTeal;

          if (esFilaNroPct) {
            cell.font = fontSub;
          } else if (esFilaNiveles && !esCualitativo) {
            cell.font = fontNivel;
          } else {
            cell.font = fontBlanco;
          }

          cell.border = bordeSuave;
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        }
      }
      row.height = esFilaNroPct ? 19 : esFilaNiveles ? 28 : 21;
      return;
    }

    // Filas de competencias
    const qual = extraerTextoCelda(row.getCell(12)).trim();
    if (qual.length > 0 || (valA && row.getCell(2).value !== '' && row.getCell(2).value !== null)) {
      convertirNumericosFila(row, 2, 11);
      for (let c = 1; c <= maxColCons; c++) {
        const cell = row.getCell(c);
        limpiarRellenoCelda(cell);
        cell.border = bordeSuave;
        cell.alignment = {
          horizontal: c === 1 || c >= 12 ? 'left' : 'center',
          vertical: 'middle',
          wrapText: c === 1 || c >= 12
        };
      }
      const lineasQual = calcularLineasTexto(qual, anchoQual, 1.12);
      const lineasComp = calcularLineasTexto(valA, wsEj.getColumn(1).width || 26, 1.0);
      row.height = Math.max(38, Math.max(lineasQual, lineasComp) * 14 + 8);
      return;
    }

    const esFilaGrafico =
      sheetJS?.['!rows']?.[rowNumber - 1]?.hpt === 20 &&
      !valA &&
      mergesLista.some((m) => rowNumber >= m.r1 && rowNumber <= m.r2 && m.r2 - m.r1 >= 8);

    if (esFilaGrafico) {
      for (let c = 1; c <= totalCols; c++) row.getCell(c).border = {};
      row.height = 20;
      return;
    }

    row.height = Math.min(Math.max(row.height || 18, 18), 110);
  });

  // Propagar fill/font/alineación a celdas esclavas de rangos combinados en DETALLADO
  const refsAllMerges = new Set([
    ...Object.keys(wsEj._merges || {}),
    ...(Array.isArray(wsEj.model?.merges) ? wsEj.model.merges : [])
  ]);
  refsAllMerges.forEach((ref) => {
    const m = String(ref).match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
    if (!m) return;
    const colToNum = (s) => s.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
    const c1 = colToNum(m[1]);
    const c2 = colToNum(m[3]);
    const r1 = Number(m[2]);
    const r2 = Number(m[4]);
    if (r1 <= 11 || (filaAnexoTit && r1 >= filaAnexoTit)) return;

    const master = wsEj.getRow(r1).getCell(c1);
    const masterUp = extraerTextoCelda(master).trim().toUpperCase();
    if (masterUp.includes('RESULTADOS CUALITATIVOS') || masterUp === 'COMPETENCIA' || esGrado(masterUp)) {
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          const cell = wsEj.getRow(r).getCell(c);
          cell.fill = fillTeal;
          cell.font = fontBlanco;
          cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        }
      }
    }
  });

  // Limpiar bordes residuales alrededor de imágenes ancladas
  (wsEj.getImages?.() || []).forEach((img) => {
    const rIni = Math.floor((img.range?.tl?.nativeRow ?? 0) + 1);
    const rFin = Math.ceil((img.range?.br?.nativeRow ?? 0) + 1);
    for (let r = rIni - 1; r <= rFin + 1; r++) {
      if (r < 1) continue;
      const row = wsEj.getRow(r);
      for (let c = 1; c <= totalCols; c++) row.getCell(c).border = {};
    }
  });

  aplicarBordeSuaveRango(wsEj, 14, 19, 1, maxColCons, 'FFCBD5E1');

  // 5. ANEXO acotado a A:P (con encabezado teal + texto blanco)
  if (filaAnexoTit) {
    const filaAnexoFin =
      filasAnexoAlumnos.length > 0
        ? filasAnexoAlumnos[filasAnexoAlumnos.length - 1]
        : (filaAnexoCab || filaAnexoTit);

    refsAllMerges.forEach((ref) => {
      const match = String(ref).match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
      if (!match) return;
      const r1 = Number(match[2]);
      const r2 = Number(match[4]);
      if (r1 >= filaAnexoTit && r2 <= filaAnexoFin) {
        try { wsEj.unMergeCells(ref); } catch (_) {}
      }
    });

    try { wsEj.mergeCells(filaAnexoTit, 1, filaAnexoTit, anexoCols); } catch (_) {}
    const rowTit = wsEj.getRow(filaAnexoTit);
    const cellTit = rowTit.getCell(1);
    cellTit.value = 'ANEXO: RELACIÓN DE ESTUDIANTES QUE REQUIEREN RECUPERACIÓN';
    cellTit.font = fontFranja;
    cellTit.alignment = { horizontal: 'left', vertical: 'middle', wrapText: false };
    rowTit.height = 22;

    if (filaAnexoInfo) {
      const rowInfo = wsEj.getRow(filaAnexoInfo);
      const textoInfoOriginal =
        extraerTextoCelda(rowInfo.getCell(1)).trim() ||
        `INSTITUCIÓN EDUCATIVA: 2079-Antonio Raimondi   |   ÁREA: ${String(area || '').trim()}   |   DOCENTE: ${String(docenteReal || '').trim()}   |   BIMESTRE: ${tituloBim}`;
      try { wsEj.mergeCells(filaAnexoInfo, 1, filaAnexoInfo, anexoCols); } catch (_) {}
      const cellInfo = rowInfo.getCell(1);
      cellInfo.value = textoInfoOriginal;
      cellInfo.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF0F172A' } };
      cellInfo.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      rowInfo.height = 20;
      for (let c = 1; c <= anexoCols; c++) rowInfo.getCell(c).border = bordeSuave;
    }

    const filasACerrar = [...(filaAnexoCab ? [filaAnexoCab] : []), ...filasAnexoAlumnos];
    filasACerrar.forEach((rNum) => {
      const esCab = rNum === filaAnexoCab;
      const row = wsEj.getRow(rNum);

      let valorGradoRescatado = extraerTextoCelda(row.getCell(12)).trim();
      if (!valorGradoRescatado) {
        for (let c = 13; c <= totalCols; c++) {
          const v = extraerTextoCelda(row.getCell(c)).trim();
          if (v) { valorGradoRescatado = v; break; }
        }
      }

      if (anexoCols >= 16) {
        try { wsEj.mergeCells(rNum, 2, rNum, 6); } catch (_) {}
        try { wsEj.mergeCells(rNum, 7, rNum, 11); } catch (_) {}
        try { wsEj.mergeCells(rNum, 12, rNum, 16); } catch (_) {}
      }
      if (valorGradoRescatado) row.getCell(12).value = valorGradoRescatado;

      for (let c = 1; c <= anexoCols; c++) {
        const cell = row.getCell(c);
        cell.border = bordeSuave;
        if (esCab) {
          cell.fill = fillTeal;
          cell.font = fontBlanco;
        } else {
          limpiarRellenoCelda(cell);
          cell.font = { name: 'Calibri', size: 8.5, bold: false, color: { argb: 'FF0F172A' } };
        }
        cell.alignment = {
          horizontal: c === 1 || c >= 12 ? 'center' : 'left',
          vertical: 'middle',
          wrapText: true
        };
      }

      const maxLargo = Math.max(
        extraerTextoCelda(row.getCell(2)).length,
        extraerTextoCelda(row.getCell(7)).length
      );
      row.height = esCab ? 24 : Math.max(21, Math.ceil(maxLargo / 44) * 14 + 6);
    });

    filasAnexoAlumnos.forEach((rNum, i) => {
      const cNro = wsEj.getRow(rNum).getCell(1);
      cNro.value = i + 1;
      cNro.numFmt = '00';
    });

    [filaAnexoTit, filaAnexoInfo].filter(Boolean).forEach((rNum) => {
      const row = wsEj.getRow(rNum);
      for (let c = anexoCols + 1; c <= totalCols; c++) {
        const cell = row.getCell(c);
        cell.value = null;
        limpiarRellenoCelda(cell);
        cell.border = {};
       }
      });

      void colToLetter(anexoCols);
     }
    }
  }

  // Instanciación única (sin duplicar variables con el tramo anterior)
  const wsRegEj = agregarHojaDesdeSheetJS(ws, 'REGISTRO');
  const wsSiaEj = agregarHojaDesdeSheetJS(wsSiagie, 'SIAGIE');
  const wsConsEj = agregarHojaDesdeSheetJS(wsConsolidado, 'CONSOLIDADO');

  aplicarAjustesProfesionalesExcelJS(wsRegEj, ws, 'REGISTRO');
  aplicarAjustesProfesionalesExcelJS(wsSiaEj, wsSiagie, 'SIAGIE');
  aplicarAjustesProfesionalesExcelJS(wsConsEj, wsConsolidado, 'CONSOLIDADO');

  // Gráficos PNG del CONSOLIDADO alineados al bloque reservado
  graficos.forEach((g) => {
    if (!g?.dataUrl || !String(g.dataUrl).startsWith('data:image/png;base64,')) return;
    const base64 = g.dataUrl.split(',')[1];
    if (!base64) return;

   const filaGrafico = Math.max(0, Number(g.filaIdx) || 0);
      const filasReservadas = Math.max(13, Number(g.filasReservadas) || 13);
      for (let r = filaGrafico + 1; r <= filaGrafico + filasReservadas; r++) {
      const rowImg = wsConsEj.getRow(r);
      if (!rowImg.height || rowImg.height < 20) rowImg.height = 20;
    }

    try {
      const imageId = excelWb.addImage({ base64, extension: 'png' });
      const anchoImg = 520;
      const altoImg = 240; // Mantiene la proporción exacta del canvas (520x240)
      wsConsEj.addImage(imageId, {
        tl: { col: 0.2, row: filaGrafico + 0.15 },
        ext: { width: anchoImg, height: altoImg }
       });
     } catch (_) {
      // Continúa si el entorno no admite imágenes
     }
   });

  // Logo institucional en A1 de CONSOLIDADO (si existe cargarLogoBase64)
  if (typeof cargarLogoBase64 === 'function') {
    try {
      const logoInfo = await cargarLogoBase64('/logo.png');
      if (logoInfo?.base64) {
        const celdaA1 = wsConsEj.getCell('A1');
        celdaA1.value = '';

        const row1 = wsConsEj.getRow(1);
        row1.height = Math.max(row1.height || 20, 45);

        const ext = (logoInfo.extension || 'png').toLowerCase();
        const logoId = excelWb.addImage({
          base64: logoInfo.base64,
          extension: ext === 'jpg' ? 'jpeg' : ext
        });

        wsConsEj.addImage(logoId, {
          tl: { col: 0.08, row: 0.08 },
          ext: { width: 54, height: 54 }
        });
      }
     } catch (_) {
      // Si no se puede cargar el logo, conserva el encabezado textual
     }
   }

  const buffer = await excelWb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo.replace(/[\\/:*?"<>|]/g, '_');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
 };

 const handleGuardarTodo = async () => {
  if (!grado || !area || !bimestre || loading) return;
  setLoading(true);
  const batchCalificaciones = [];
  const alumnosOmitidos = []; 

  try {
    const { data: { user } } = await supabase.auth.getUser();
    const correo_electronicoResponsable = user?.email || 'usuario_desconocido';

    const partes = grado.trim().split(" "); 
    let numGrado = partes[0]?.trim().toUpperCase() || "";
    if (numGrado && !numGrado.includes("°")) {
        numGrado = `${numGrado}°`;
    }
    const seccionFinal = partes[1]?.trim().toUpperCase() || "A";
    
    const areaNormalizada = area.toUpperCase().trim();
    const bimestreInt = parseInt(bimestre);

    alumnos.forEach((nombre) => {
      const nombreKey = (nombre || "").toUpperCase().trim();
      const dni = dnis[nombreKey];
      
      if (!dni) {
        alumnosOmitidos.push({ nombre: nombreKey, razon: "DNI no vinculado" });
        return;
      }

      const gen = generos[nombreKey] || ""; 
      const situacionAcademica = estadosAlumnos[dni] || 'ACTIVO';

      // 1. Recopilamos los desempeños y verificamos si el docente dejó alguna nota
      const desempenos = {};
      let tieneAlgunaNotaEnFrontend = false;

      for (let c = 1; c <= 4; c++) {
        for (let d = 1; d <= 4; d++) {
          const valor = notas[`${dni}-${c - 1}-${d}`];
          if (valor && valor !== '-') tieneAlgunaNotaEnFrontend = true;
          
          // Convertimos los vacíos a null para la BD
          desempenos[`c${c}_d${d}`] = (valor === '-' || !valor) ? null : valor;
        }
      }

      if (!tieneAlgunaNotaEnFrontend && (situacionAcademica === 'ACTIVO' || situacionAcademica === 'INGRESANTE')) {
        alumnosOmitidos.push({ nombre: nombreKey, razon: "Sin calificaciones" });
        return;
      }

      const obtenerUltimaNota = (compIdx) => {
        const notasValidas = [1, 2, 3, 4]
          .map(d => notas[`${dni}-${compIdx}-${d}`])
          .filter(n => n && n !== '-' && n !== '');
        return notasValidas.length > 0 ? notasValidas[notasValidas.length - 1] : null; // Cambiado a null
      };

      // 3. Forzamos la limpieza extrema si es Trasladado/Retirado
      const esInactivo = situacionAcademica === 'RETIRADO' || situacionAcademica === 'TRASLADADO';

      const p1 = esInactivo ? null : obtenerUltimaNota(0);
      const p2 = esInactivo ? null : obtenerUltimaNota(1);
      const p3 = esInactivo ? null : obtenerUltimaNota(2);
      const p4 = esInactivo ? null : obtenerUltimaNota(3);

      let logroFinal = calcularLogroBimestral(dni);
      logroFinal = (logroFinal === '-' || esInactivo) ? null : logroFinal;

      // 4. Si es inactivo, forzamos también todos los desempeños a null por seguridad
      if (esInactivo) {
          Object.keys(desempenos).forEach(key => desempenos[key] = null);
      }

      batchCalificaciones.push({
        dni_estudiante: dni,
        nombre_estudiante: nombreKey,
        grado: numGrado,
        seccion: seccionFinal,
        area: areaNormalizada,
        bimestre: bimestreInt,
        genero: gen,
        ...desempenos, // Aquí viajan las notas o los nulls
        promedio_c1: p1,
        promedio_c2: p2,
        promedio_c3: p3,
        promedio_c4: p4,
        logro_bimestral: logroFinal,
        estado_estudiante: situacionAcademica,
        correo_electronico: correo_electronicoResponsable
      });
    });

    if (batchCalificaciones.length === 0) {
      Swal.fire({ icon: 'info', title: 'SIN DATOS', text: 'No hay calificaciones válidas para guardar.' });
      setLoading(false);
      return;
    }

    // 2. MODAL DE CONFIRMACIÓN
    const result = await Swal.fire({
      title: '<span style="color:#1e293b; font-weight:800; font-size:22px;">CONFIRMAR REGISTRO</span>',
      html: `
        <div style="text-align: left; font-size: 14px; color: #475569; padding: 0 10px;">
          <p style="margin-bottom: 15px;">Se enviará la información oficial de <b>${areaNormalizada}</b> al servidor central.</p>
          <div style="background: #f1f5f9; padding: 20px; border-radius: 24px; border: 1px solid #e2e8f0; margin-bottom: 10px;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 10px;">
              <span style="font-weight: 500;">✅ Estudiantes listos:</span>
              <span style="font-weight: 800; color: #10b981; background: #d1fae5; padding: 4px 15px; border-radius: 50px;">${batchCalificaciones.length}</span>
            </div>
            <div style="display: flex; justify-content: space-between;">
              <span style="font-weight: 500;">⚠️ Registros omitidos:</span>
              <span style="font-weight: 800; color: #f43f5e; background: #fee2e2; padding: 4px 15px; border-radius: 50px;">${alumnosOmitidos.length}</span>
            </div>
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
      borderRadius: '30px'
    });

    if (result.isConfirmed) {
      // 3. ENVÍO A TABLA PRINCIPAL
      const { data, error } = await supabase
        .from('calificaciones')
        .upsert(batchCalificaciones, { onConflict: 'dni_estudiante,area,bimestre' })
        .select();

      if (error) throw error;

      // 4. GENERACIÓN DE BACKUP HISTÓRICO
      const nombreParaBackup = (typeof nombreDocenteAsignado !== 'undefined' && nombreDocenteAsignado) 
    ? nombreDocenteAsignado 
    : (perfilUsuario?.nombre_completo || user?.email || "DOCENTE NO IDENTIFICADO");

    // 2. Ejecución del Backup con datos forzados
    const { error: errorBackup } = await supabase
        .from('registro_backups')
        .insert([{
           docente_id: user?.id,
           nombre_docente: nombreParaBackup.toUpperCase(), // Asegura que no llegue EMPTY
           grado: grado || "SIN GRADO",
           area: areaNormalizada || "SIN AREA",
           bimestre: `${bimestreInt}° BIMESTRE`,
           datos_notas: notas, // El JSON que contiene el "fiel reflejo"
           // ENVIAMOS LA HORA EXACTA DE TU PC
           fecha_registro_lima: new Date().toISOString(),
           metadatos: {
               correo_electronico: correo_electronicoResponsable,
               version: "2.0-LIMA"
          }
       }]);

      if (errorBackup) console.warn("Backup fallido:", errorBackup.message);

      // 5. ÉXITO FINAL
      Swal.fire({
        icon: 'success',
        title: '<span style="color:#10b981; font-weight:800">¡REGISTRO EXITOSO!</span>',
        text: `Se actualizaron ${data.length} registros y se generó un respaldo en la nube.`,
        timer: 2500,
        showConfirmButton: false,
        timerProgressBar: true
      });

      if (typeof setShowConfirm === 'function') setShowConfirm(false);
    }

   } catch (error) {
     console.error("Error crítico:", error);
     Swal.fire({ icon: 'error', title: 'ERROR DE CARGA', text: error.message, confirmButtonColor: '#f43f5e' });
   } finally {
     setLoading(false);
   }
   };
        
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
            Registro 2027
          </h1>
            {/* Selectores con mejor espaciado y responsividad */}
          <div className="flex flex-wrap gap-2">
          <select 
            value={grado} 
               onChange={(e) => setGrado(e.target.value)}
               disabled={esEstudiante} 
               className="bg-green-50 border-slate-100 text-[10px] font-bold px-3 py-2 rounded-xl outline-none focus:ring-2 focus:ring-green-500 transition-all">
              {opcionesPermitidas.grados.length > 0 ? (
              opcionesPermitidas.grados.map(g => <option key={g} value={g}>{g}</option>)
           ) : (
       <option value="">Cargando grados...</option>
      )}
     </select>
     <select 
       value={area}
        onChange={(e) => setArea(e.target.value)}
        disabled={esEstudiante}
         className="bg-green-50 text-green-700 border border-green-200 text-[10px] font-bold px-3 py-2 rounded-xl outline-none focus:ring-2 focus:ring-green-500 transition-all">
          {opcionesPermitidas.areas.length > 0 ? (
           opcionesPermitidas.areas.map(a => <option key={a} value={a}>{a}</option>)
            ) : (
            <option value="">Cargando áreas...</option>
            )}
          </select>
          {/* Selector de ESTADOS (Estadística eliminada como solicitaste) */}
          {!localStorage.getItem('dni_estudiante') && (
           <div className="flex items-center bg-slate-900 border border-pink-400 rounded-2xl h-[40px] overflow-hidden shadow-lg">
              <select
               value={filtroEstado}
               onChange={(e) => setFiltroEstado(e.target.value)}
                 className="bg-pink-600 hover:bg-pink-400 text-white text-[10px] font-bold px-4 outline-none cursor-pointer uppercase tracking-tight h-full transition-colors">
                   <option value="TODOS" className="bg-slate-800">TODOS</option>
                   <option value="ACTIVO" className="bg-slate-800">ACTIVO</option>
                   <option value="RETIRADO" className="bg-slate-800">RETIRADO</option>
                   <option value="TRASLADADO" className="bg-slate-800">TRASLADADO</option>
                   <option value="INGRESANTE" className="bg-slate-800">INGRESANTE</option>
              </select>
               </div>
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
                 onClick={() => setShowConfirm(true)} 
                  disabled={loading} 
                   className="bg-gray-900 hover:bg-slate-800 text-white px-7 py-4 rounded-xl text-[10px] font-black flex items-center justify-center gap-2 transition-all active:scale-95 shadow-xl shadow-slate-200 disabled:bg-slate-400 flex-1 sm:flex-none"
                    >
                    {loading ? <Loader2 className="w-2 h-2 animate-spin" /> : <Save className="w-4 h-4 text-green-100" />} 
                    <span>GUARDAR</span>
                   </button>
                  </>
                 )}
              </div>
            </div>
          </div>
         </div>
         {/* TABLA: SOLUCIÓN AL DESPLAZAMIENTO */}
            <div className="p-4 flex-1">
              <div className="bg-white border border-slate-200 shadow-2xl rounded-[1.5rem] overflow-hidden">
                {/* Contenedor con scroll horizontal SOLAMENTE */}
                <div className="overflow-x-auto custom-scrollbar shadow-xl rounded-lg">
                  <table className="w-max md:w-full border-collapse table-auto">
                  <thead>
                 <tr className="bg-slate-600 text-white text-[9px] uppercase font-bold h-10">
               {/* N° - Ancho fijo w-7 coincide con left-7 de los nombres */}
             <th rowSpan="2" className="p-1 w-10 sticky left-0 z-50 bg-emerald-700 border-r border-b border-green-500 text-center">
            N°
          </th>
          {/* SEXO - Solo escritorio */}
          <th rowSpan="2" className="hidden md:table-cell p-1 w-8 sticky left-7 z-50 bg-pink-700 border-r border-b border-green-500 text-center">
           SEXO
            </th>
             {/* APELLIDOS Y NOMBRES - Desplazamiento coordinado */}
              <th rowSpan="2" className="w-[100px] md:w-[300px] sticky left-7 md:left-15 z-40 bg-slate-600 border-r border-b border-slate-400 text-center px-1 shadow-[3px_0_3px_-2px_rgba(0,0,0,0.3)]">
               <div className="text-[10px] md:text-[10px] leading-tight whitespace-normal md:whitespace-nowrap flex items-center justify-center h-full">
              APELLIDOS Y NOMBRES
            </div>
          </th>
          {competencias.map((c, i) => (
          <th key={i} colSpan="5" className="p-1 border-r border-b border-slate-400 bg-slate-600 text-center min-w-[60px] text-[8px]">
            {c}
             </th>
              ))}
             <th rowSpan="2" className="p-0.5 w-10 sticky right-0 z-50 bg-yellow-400 text-slate-800 font-black border-l border-b border-yellow-500 text-center text-[9px]">
            LOGRO
          </th>
        </tr>
        <tr className="bg-slate-800 text-white text-[9px] text-center uppercase h-7">
          {competencias.map((_, i) => (
            <React.Fragment key={i}>
             {/* Columnas D1-D4 más anchas en escritorio */}
              <th className="w-8 border-r border-green-600/50">D1</th>
              <th className="w-8 border-r border-green-600/50">D2</th>
              <th className="w-8 border-r border-green-600/50">D3</th>
              <th className="w-8 border-r border-green-600/50">D4</th>
              <th className="w-8 bg-emerald-500 font-bold border-r border-green-600">PROM</th>
            </React.Fragment>
            ))}
          </tr>
          </thead>
        <tbody className={`text-[10px] ${perfilUsuario?.rol_id === 6 ? 'pointer-events-none' : ''}`}>
       {alumnosOrdenados
       .filter(({ nombre }) => {
       const rolUsuario = Number(perfilUsuario?.rol_id);
       const nombreKey = (nombre || "").toUpperCase().trim();
       const dniEst = dnis[nombreKey];

        let coincideDocente = (rolUsuario === 1 || rolUsuario === 3);
         if (!coincideDocente) {
         const idFila = normalizarID(nombre);
         const idUsuario = normalizarID(perfilUsuario?.nombre_completo);
         coincideDocente = idFila.includes(idUsuario) || idUsuario.includes(idFila);
         }

        const filtroNorm = String(filtroEstado || 'TODOS').trim().toUpperCase();
        if (filtroNorm === 'TODOS' || filtroNorm === 'TODO') {
         return coincideDocente;
        }

       const estadoEst = String(estadosAlumnos[dniEst] || 'ACTIVO').trim().toUpperCase();
      return coincideDocente && estadoEst === filtroNorm;
      })
      .map(({ nombre, originalIdx }, displayIdx) => {
      const nombreEst = (nombre || "").toUpperCase().trim();
      const dniEst = dnis[nombreEst];
      const generoActual = generos[nombreEst] || "";
      const estadoActual = String(estadosAlumnos[dniEst] || 'ACTIVO').trim().toUpperCase();

      return (
        <tr key={`${dniEst || originalIdx}-${originalIdx}`} className="border-b border-slate-200 hover:bg-green-50/50 h-10 md:h-8">
          {/* N° ORDEN - ESTÁTICO (Sticky left-0) */}
          <td className="text-center sticky left-0 z-[40] bg-green-200 font-bold border-r border-slate-300 text-gray-600 w-6 min-w-[24px] text-[9px]">
            {displayIdx + 1}
          </td>
          {/* COLUMNA SEXO */}
          <td className="hidden md:table-cell p-0 sticky left-7 z-20 bg-gray-200 border-r border-slate-300 w-8">
            <select
              disabled={esEstudiante}
              value={generoActual}
              onChange={(e) => setGeneros(prev => ({ ...prev, [nombreEst]: e.target.value }))}
              className={`w-full h-full text-center font-bold outline-none appearance-none bg-transparent ${
                generoActual === 'H' ? 'text-blue-600' :
                generoActual === 'M' ? 'text-pink-500' : 'text-gray-400'
              }`}>
              <option value="">-</option>
              <option value="M">M</option>
              <option value="H">H</option>
            </select>
           </td>
          {/* COLUMNA NOMBRE - ESTÁTICO */}
          <td className="p-0 sticky left-8 md:left-14 z-[35] bg-white border-r border-slate-200 min-w-[115px] md:min-w-[250px] shadow-[4px_0_4px_-2px_rgba(0,0,0,0.15)]">
            <div className="flex flex-col px-2 justify-center h-full min-h-[40px] md:min-h-0 leading-tight">
              <span className="font-bold uppercase text-[7.5px] md:text-[9px] text-slate-700 whitespace-normal break-words line-clamp-2">
                {nombre}
              </span>
              <span className={`text-[7px] font-black uppercase tracking-tighter ${
                estadoActual === 'ACTIVO' ? 'text-emerald-500' :
                estadoActual === 'TRASLADADO' ? 'text-amber-500' :
                estadoActual === 'INGRESANTE' ? 'text-blue-500' :
                estadoActual === 'RETIRADO' ? 'text-red-500' : 'text-amber-500'
                }`}>
                {estadoActual}
              </span>
            </div>
          </td>
          {/* ÁREA DE NOTAS (ENTERO 0 - 20) */}
          {competencias.map((_, cIdx) => {
          const promComp = calcularPromedio(dniEst, cIdx);
          return (
          <React.Fragment key={`comp-${dniEst}-${cIdx}`}>
          {[1, 2, 3, 4].map((dIdx) => {
           const notaKey = `${dniEst}-${cIdx}-${dIdx}`;
           const rawNota = notas[notaKey];
           const notaEntera = parsearNota20(rawNota);
           const valorSelect = notaEntera === null ? "" : String(notaEntera);

          return (
             <td
               key={`celda-${notaKey}`}
               className="p-0 border-r border-slate-200 w-8 min-w-[30px] h-[34px] bg-white">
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
                          color: valorSelect === '' ? '#334155' : getEstiloOpcionNota(Number(valorSelect)).color,
                         }}
                      className={`w-full h-9 text-center text-[10px] md:text-[11px] font-bold bg-transparent outline-none appearance-none cursor-pointer focus:bg-emerald-50 ${getColorNota(
                      valorSelect
                        )}`}>
                          <option value="" style={{ color: '#181f29', backgroundColor: '#eee0e0', fontWeight: 700 }}>-</option>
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
               className={`text-center bg-green-50 border-r border-slate-200 text-[11px] w-7 min-w-[26px] ${getColorNota(promComp)}`}>
              {promComp !== null && promComp !== undefined ? promComp : "-"}
              </td>
            </React.Fragment>
            );
           })}

          {/* LOGRO FINAL */}
          {(() => {
            const logroFinal = calcularLogroBimestral(dniEst);
            return (
              <td className={`text-center font-semibold bg-yellow-200 sticky right-0 z-[30] border-l border-yellow-300 text-[12px] w-8 min-w-[32px] ${getColorNota(logroFinal)}`}>
                {logroFinal !== null && logroFinal !== undefined ? logroFinal : ""}
              </td>
                );
               })()}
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

export default RegistroCompetencias;