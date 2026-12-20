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

const escala = { "AD": 4, "A": 3, "B": 2, "C": 1, "": 0 };
const inversa = { 4: "AD", 3: "A", 2: "B", 1: "C", 0: "-" };
const normalizarID = (t) => t ? String(t).trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") : "";

const CONCLUSIONES_DEFAULT = {
  AD: "Felicitaciones, lograste superar el nivel previsto y demostraste dominio destacado en la competencia.",
  A: "Felicitaciones, lograste la competencia prevista evidenciando el desempeño esperado.",
  B: "El estudiante está en proceso de lograr la competencia y requiere acompañamiento y mayor práctica.",
  C: "No cuenta con evidencia para determinar el logro"
};

const resolverConclusionSiagie = (nota, textoEditado = "") => {
  const personalizado = String(textoEditado || "").trim();
  if (personalizado) return personalizado;

  const nivel = String(nota || "").trim().toUpperCase();
  if (!nivel || nivel === "-") return "";
  return CONCLUSIONES_DEFAULT[nivel] || "";
};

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

      if (califData && califData.length > 0) {
        matriculados.forEach(m => {
          const dniBusqueda = String(m.dni_estudiante).trim();
          const reg = califData.find(r => String(r.dni_estudiante).trim() === dniBusqueda);
          
          if (reg) {
            for (let c = 1; c <= 4; c++) {
              for (let d = 1; d <= 4; d++) {
                const val = reg[`c${c}_d${d}`];
                if (val && val !== '-') {
                  // Mantenemos tu estructura de llaves para el estado 'notas'
                  nuevasNotas[`${dniBusqueda}-${c-1}-${d}`] = val;
                }
              }
            }
          }
        });
      }
      setNotas(nuevasNotas);
    }
  } catch (err) {
    console.error("❌ Error en sincronización por DNI:", err.message);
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
    }, [grado, area, bimestre]);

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
  if (!dniKey) return "-";
  let suma = 0, cont = 0;
  for (let d = 1; d <= 4; d++) {
    const valor = escala[notas[`${dniKey}-${compIdx}-${d}`]];
    if (valor > 0) { suma += valor; cont++; }
  }
  return cont === 0 ? "-" : inversa[Math.round(suma / cont)] || "-";
  }, [notas, obtenerDniPorNombre]);

  const calcularLogroBimestral = useCallback((nombreOrDni) => {
  const dniKey = obtenerDniPorNombre(nombreOrDni);
  if (!dniKey) return "-";
  let sumaLetras = 0, contComp = 0;
  competencias.forEach((_, cIdx) => {
    const letraProm = calcularPromedio(dniKey, cIdx);
    if (letraProm !== "-") { sumaLetras += escala[letraProm]; contComp++; }
   });
  return contComp === 0 ? "-" : inversa[Math.round(sumaLetras / contComp)] || "-";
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

  const numComp = competencias.length;
  const colLogroIdx = 3 + (numComp * 5);

  const colGradoStart = Math.max(6, colLogroIdx - 2);
  const colGradoEnd = colGradoStart + 2;
  const colDocenteStart = colLogroIdx + 2;
  const colDocenteEnd = colLogroIdx + 5;
  const totalCols = Math.max(colLogroIdx + 6, colDocenteEnd + 1);

  const filaVaciaUniforme = () => Array.from({ length: totalCols }, () => ({ v: "", s: {} }));

  // 2. ESTILOS BASE
  const estiloTituloPrincipal = {
    font: { bold: true, sz: 14, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "16A34A" } },
    alignment: { horizontal: "center", vertical: "center" }
  };
  const borderThin = {
    top: { style: "thin" },
    bottom: { style: "thin" },
    left: { style: "thin" },
    right: { style: "thin" }
  };
  const estiloBase = {
    font: { sz: 8 },
    border: borderThin,
    alignment: { vertical: "center", horizontal: "center" }
  };
  const estiloVerdeEncabezado = {
    ...estiloBase,
    font: { bold: true, color: { rgb: "FFFFFF" }, sz: 9 },
    fill: { fgColor: { rgb: "00A859" } }
  };
  const estiloCompetenciaEncabezado = {
    ...estiloVerdeEncabezado,
    font: { bold: true, color: { rgb: "FFFFFF" }, sz: 6 },
    alignment: { vertical: "center", horizontal: "center", wrapText: true }
  };
  const estiloNaranjaLogro = {
    ...estiloBase,
    font: { bold: true, sz: 8 },
    fill: { fgColor: { rgb: "F4A300" } }
  };
  const estiloTotalGris = {
    ...estiloBase,
    font: { bold: true, sz: 8 },
    fill: { fgColor: { rgb: "D1D5DB" } }
  };

  const coloresCalificaciones = {
    "AD": "00A859",
    "A": "0000FF",
    "B": "000000",
    "C": "FF0000"
  };

  const obtenerDatosAlumno = (nombreRaw) => {
    const nombreFull = String(nombreRaw).toUpperCase().trim();
    const dniAlumno = dnis[nombreFull] ? String(dnis[nombreFull]).trim() : normalizarID(nombreFull);
    return { nombreFull, dniAlumno };
  };

  // 3. CÁLCULO DE ESTADÍSTICAS (SOLO SOBRE alumnosValidos)
  const nFinales = alumnosValidos.map((nombreRaw) => {
    const { dniAlumno } = obtenerDatosAlumno(nombreRaw);
    return calcularLogroBimestral(dniAlumno);
  });

  const totalRegistros = alumnosValidos.length;
  const stats = {
    AD: nFinales.filter(n => n === 'AD').length,
    A: nFinales.filter(n => n === 'A').length,
    B: nFinales.filter(n => n === 'B').length,
    C: nFinales.filter(n => n === 'C').length
  };

  const calcularPorcentajesExactos = () => {
    if (totalRegistros === 0) return { AD: 0, A: 0, B: 0, C: 0 };

    const notasClaves = ['AD', 'A', 'B', 'C'];
    let sumaRedondeada = 0;

    const datos = notasClaves.map(n => {
      const real = ((stats[n] || 0) / totalRegistros) * 100;
      const redondeado = Math.round(real);
      sumaRedondeada += redondeado;
      return { n, real, redondeado, diferencia: real - redondeado };
    });

    const diferenciaTotal = 100 - sumaRedondeada;

    if (diferenciaTotal !== 0) {
      datos.sort((a, b) => diferenciaTotal > 0
        ? b.diferencia - a.diferencia
        : a.diferencia - b.diferencia
      );
      datos[0].redondeado += diferenciaTotal;
    }

    return datos.reduce((acc, curr) => ({ ...acc, [curr.n]: curr.redondeado }), {});
  };

  const porcentajesFinales = calcularPorcentajesExactos();
  const nivelesResumen = [
    { l: "DESTACADO", n: "AD", c: "32CD32", f: "000000" },
    { l: "LOGRADO",   n: "A",  c: "0000FF", f: "FFFFFF" },
    { l: "EN PROCESO", n: "B",  c: "FFFF00", f: "000000" },
    { l: "EN INICIO",  n: "C",  c: "FF0000", f: "FFFFFF" }
  ];

  const rows = [];

  // --- ENCABEZADOS DINÁMICOS ---
  const textoBimestre = obtenerTextoBimestre(bimestreSeleccionado);
  const filaTitulo = filaVaciaUniforme();
  filaTitulo[0] = { v: `REGISTRO AUXILIAR 2026 - ${textoBimestre}`, s: estiloTituloPrincipal };
  rows.push(filaTitulo);

  const filaInfo = filaVaciaUniforme();
  filaInfo[0] = { v: `ÁREA: ${String(area || '').toUpperCase()}`, s: { font: { bold: true, sz: 8 } } };
  filaInfo[colGradoStart] = { v: `GRADO: ${grado || ''}`, s: { font: { bold: true, sz: 8 } } };

  const docenteReal = (typeof nombreDocenteAsignado !== 'undefined' && nombreDocenteAsignado
    ? nombreDocenteAsignado
    : (perfilUsuario?.nombre_completo || "SIN ASIGNAR")).toUpperCase();
  filaInfo[colDocenteStart] = { v: `DOCENTE: ${docenteReal}`, s: { font: { bold: true, sz: 8 } } };
  rows.push(filaInfo);

  // Fila separadora uniforme
  rows.push(filaVaciaUniforme());

  const h1 = [
    { v: "N°", s: estiloVerdeEncabezado },
    { v: "SEXO", s: estiloVerdeEncabezado },
    { v: "APELLIDOS Y NOMBRES", s: estiloVerdeEncabezado }
  ];

  competencias.forEach(c => {
    h1.push(
      { v: String(c || "").toUpperCase(), s: estiloCompetenciaEncabezado },
      { v: "", s: estiloCompetenciaEncabezado },
      { v: "", s: estiloCompetenciaEncabezado },
      { v: "", s: estiloCompetenciaEncabezado },
      { v: "", s: estiloCompetenciaEncabezado }
    );
  });
  h1.push(
    { v: "LOGRO", s: estiloNaranjaLogro },
    { v: "", s: {} },
    { v: "RESUMEN ESTADÍSTICO", s: estiloVerdeEncabezado },
    { v: "", s: estiloVerdeEncabezado },
    { v: "", s: estiloVerdeEncabezado },
    { v: "", s: estiloVerdeEncabezado }
  );
  rows.push(h1);

  const h2 = [
    { v: "", s: estiloVerdeEncabezado },
    { v: "", s: estiloVerdeEncabezado },
    { v: "", s: estiloVerdeEncabezado }
  ];
  competencias.forEach(() => {
    ["D1", "D2", "D3", "D4", "PROM"].forEach(t => h2.push({ v: t, s: estiloVerdeEncabezado }));
  });
  h2.push(
    { v: "", s: estiloNaranjaLogro },
    { v: "", s: {} },
    { v: "NIVELES", s: estiloVerdeEncabezado },
    { v: "NOTAS", s: estiloVerdeEncabezado },
    { v: "CANT.", s: estiloVerdeEncabezado },
    { v: "%", s: estiloVerdeEncabezado }
  );
  rows.push(h2);

  // --- CUERPO ---
  alumnosValidos.forEach((nombreRaw, idx) => {
    const { nombreFull, dniAlumno } = obtenerDatosAlumno(nombreRaw);
    const valSexo = String(generos[nombreFull] || "-").toUpperCase();
    const colorSexo = valSexo === 'M' ? "FF00FF" : (valSexo === 'H' ? "0000FF" : "000000");

    const row = [
      { v: idx + 1, s: estiloBase },
      { v: valSexo, s: { ...estiloBase, font: { sz: 8, bold: true, color: { rgb: colorSexo } } } },
      { v: nombreFull, s: { ...estiloBase, alignment: { horizontal: "left" } } }
    ];

    competencias.forEach((_, cIdx) => {
      [1, 2, 3, 4].forEach(d => {
        const val = notas[`${dniAlumno}-${cIdx}-${d}`] || "-";
        const colorNota = coloresCalificaciones[val] || "000000";
        row.push({ v: val, s: { ...estiloBase, font: { sz: 8, color: { rgb: colorNota } } } });
      });
      const p = calcularPromedio(dniAlumno, cIdx);
      const colorP = coloresCalificaciones[p] || "000000";
      row.push({
        v: p,
        s: { ...estiloBase, fill: { fgColor: { rgb: "DCFCE7" } }, font: { sz: 8, bold: true, color: { rgb: colorP } } }
      });
    });

    const lf = nFinales[idx];
    const colorLf = coloresCalificaciones[lf] || "000000";
    row.push({
      v: lf,
      s: { ...estiloBase, fill: { fgColor: { rgb: "FEF08A" } }, font: { sz: 8, bold: true, color: { rgb: colorLf } } }
    });
    row.push({ v: "", s: {} });

    if (idx < 4) {
      const item = nivelesResumen[idx];
      const cant = stats[item.n] || 0;
      const porc = porcentajesFinales[item.n];
      const colorLetraNota = coloresCalificaciones[item.n] || "000000";

      row.push(
        {
          v: item.l,
          s: {
            ...estiloBase,
            fill: { fgColor: { rgb: item.c } },
            font: { bold: true, sz: 8, color: { rgb: item.f } },
            alignment: { horizontal: "left" }
          }
        },
        { v: item.n, s: { ...estiloBase, font: { bold: true, sz: 7, color: { rgb: colorLetraNota } } } },
        { v: cant, s: estiloBase },
        { v: `${porc}%`, s: estiloBase }
      );
    } else if (idx === 4) {
      row.push(
        { v: "TOTAL", s: estiloTotalGris },
        { v: "", s: estiloTotalGris },
        { v: totalRegistros, s: estiloTotalGris },
        { v: "100%", s: estiloTotalGris }
      );
    } else {
      row.push(
        { v: "", s: {} },
        { v: "", s: {} },
        { v: "", s: {} },
        { v: "", s: {} }
      );
    }

    rows.push(row);
  });

  // --- HOJA SIAGIE ---
  const filasSiagie = [];
  const filaCabSiagie = ["N° ORDEN", "SEXO", "APELLIDOS Y NOMBRES"];
  competencias.forEach((_, idxComp) => {
    const codigo = String(idxComp + 1).padStart(2, "0");
    filaCabSiagie.push(codigo, "");
  });
  filasSiagie.push(filaCabSiagie);

  const filaSubSiagie = ["", "", ""];
  competencias.forEach(() => {
    filaSubSiagie.push("NL", "Conclusión descriptiva de la competencia");
  });
  filasSiagie.push(filaSubSiagie);

  const indicesResumen = {};
    const filasResumenDef = [
      { key: "totalEstudiantes", label: "Total de estudiantes" },
      { key: "totalEvaluados", label: "Total de evaluados" },
      { key: "noEvaluados", label: "No evaluados" },
      { key: "trasladados", label: "Trasladados" }
    ];

  alumnosValidos.forEach((nombreRaw, idxAlumno) => {
    const { nombreFull, dniAlumno } = obtenerDatosAlumno(nombreRaw);
    const valSexo = String(generos[nombreFull] || "-").toUpperCase();
    const filaAlumnoSiagie = [idxAlumno + 1, valSexo, nombreFull];

    competencias.forEach((_, cIdx) => {
      const promedioRaw = calcularPromedio(dniAlumno, cIdx);
      const nl = promedioRaw && String(promedioRaw).trim() !== "-"
        ? String(promedioRaw).trim().toUpperCase()
        : "";

      const claveEditada = `${dniAlumno}-${cIdx}-${bimestreSeleccionado}`;
      const textoEditado = typeof conclusionesEditadas !== "undefined"
        ? conclusionesEditadas?.[claveEditada] || ""
        : "";
      const conclusion = nl ? resolverConclusionSiagie(nl, textoEditado) : "";

      filaAlumnoSiagie.push(nl, conclusion);
    });

    filasSiagie.push(filaAlumnoSiagie);
  });

  const wsSiagie = XLSX.utils.aoa_to_sheet(filasSiagie);

  const estiloSiagieCab = {
    font: { bold: true, sz: 9, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "00A859" } },
    border: borderThin,
    alignment: { horizontal: "center", vertical: "center", wrapText: true }
  };

  const estiloSiagieSub = {
    font: { bold: true, sz: 8, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "047857" } },
    border: borderThin,
    alignment: { horizontal: "center", vertical: "center", wrapText: true }
  };

  const estiloSiagieCentro = {
    font: { sz: 8 },
    border: borderThin,
    alignment: { horizontal: "center", vertical: "center" }
  };

  const estiloSiagieOrdenCab = {
    ...estiloSiagieCab,
    fill: { fgColor: { rgb: "059669" } }
  };

  const estiloSiagieOrdenDato = {
    ...estiloSiagieCentro,
    fill: { fgColor: { rgb: "E6F4EA" } },
    font: { sz: 8, bold: true, color: { rgb: "065F46" } }
  };

  const estiloSiagieNombre = {
    font: { sz: 8, bold: true },
    border: borderThin,
    alignment: { horizontal: "left", vertical: "center" }
  };

  const estiloSiagieConclusion = {
    font: { sz: 9 },
    border: borderThin,
    alignment: { horizontal: "left", vertical: "center", wrapText: true }
  };

  for (let r = 0; r < filasSiagie.length; r++) {
    for (let c = 0; c < filasSiagie[r].length; c++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (!wsSiagie[ref]) wsSiagie[ref] = { t: "s", v: "" };

      if (r === 0) {
        wsSiagie[ref].s = c === 0 ? estiloSiagieOrdenCab : estiloSiagieCab;
      } else if (r === 1) {
        wsSiagie[ref].s = c === 0 ? estiloSiagieOrdenCab : estiloSiagieSub;
      } else if (c === 0) {
        wsSiagie[ref].s = estiloSiagieOrdenDato;
      } else if (c === 1) {
        const valSexoCelda = String(wsSiagie[ref].v || "").trim().toUpperCase();
        const colorSexo = valSexoCelda === "M" ? "FF00FF" : (valSexoCelda === "H" ? "0000FF" : "000000");
        wsSiagie[ref].s = {
          ...estiloSiagieCentro,
          font: { sz: 8, bold: true, color: { rgb: colorSexo } }
        };
      } else if (c === 2) {
        wsSiagie[ref].s = estiloSiagieNombre;
      } else if (c % 2 === 1) {
        const notaCelda = String(wsSiagie[ref].v || "").trim().toUpperCase();
        const colorNota = coloresCalificaciones[notaCelda] || "000000";
        wsSiagie[ref].s = {
          ...estiloSiagieCentro,
          font: { sz: 8, bold: true, color: { rgb: colorNota } }
        };
      } else {
        wsSiagie[ref].s = estiloSiagieConclusion;
      }
    }
  }

  wsSiagie["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 1, c: 0 } },
    { s: { r: 0, c: 1 }, e: { r: 1, c: 1 } },
    { s: { r: 0, c: 2 }, e: { r: 1, c: 2 } }
  ];
  competencias.forEach((_, idxComp) => {
    const colInicio = 3 + idxComp * 2;
    wsSiagie["!merges"].push({
      s: { r: 0, c: colInicio },
      e: { r: 0, c: colInicio + 1 }
    });
  });

  wsSiagie["!cols"] = [
    { wch: 7 },
    { wch: 7 },
    { wch: 37 },
    ...competencias.flatMap(() => [{ wch: 6 }, { wch: 56 }])
  ];

  wsSiagie["!rows"] = Array.from({ length: filasSiagie.length }, (_, rIdx) => {
    if (rIdx === 0) return { hpt: 24 };
    if (rIdx === 1) return { hpt: 26 };
    return { hpt: 26 };
  });

  const ws = XLSX.utils.aoa_to_sheet(rows);

  // 4. MERGES ESTRATÉGICOS HOJA REGISTRO
  ws['!merges'] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: colLogroIdx + 5 } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: Math.min(4, colGradoStart - 1) } },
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
    ...Array(competencias.length * 5).fill({ wch: 4 }),
    { wch: 6 },
    { wch: 2 },
    { wch: 15 },
    { wch: 5 },
    { wch: 5 },
    { wch: 5 }
  ];

  ws['!rows'] = Array.from({ length: rows.length }, (_, rIdx) => {
    if (rIdx === 0) return { hpt: 30 };
    if (rIdx === 3) return { hpt: 38 };
    if (rIdx === 4) return { hpt: 22 };
    return {};
  });

  if (alumnosValidos.length >= 5) {
    const filaResumenTotal = 5 + 4;
    ws['!merges'].push({
      s: { r: filaResumenTotal, c: colLogroIdx + 2 },
      e: { r: filaResumenTotal, c: colLogroIdx + 3 }
    });
  }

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
    const esTodoMayus = base === base.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(base);
    const normalizado = esTodoMayus ? base.toLowerCase() : base;
    return normalizado.charAt(0).toUpperCase() + normalizado.slice(1);
  };

  const construirTextoCualitativo = ({
    secKey,
    tituloBim,
    totalEvalComp,
    nAD,
    nA,
    nB,
    nC,
    pAD,
    pA,
    pB,
    pC
  }) => {
    if (totalEvalComp === 0) {
      return `No se registran calificaciones consolidadas en ${tituloBim} para esta competencia en ${secKey}.`;
    }

    const partes = [];
    if (nAD > 0) partes.push(`${pAD} % de los estudiantes alcanza el logro destacado`);
    if (nA > 0) partes.push(`${pA} % el logro esperado`);
    if (nB > 0) partes.push(`${pB} % se encuentra en proceso`);
    if (nC > 0) partes.push(`${pC} % se encuentra en inicio`);

    let descripcion = "";
    if (partes.length === 0) {
      descripcion = `Los resultados en ${secKey} (${tituloBim}) no muestran niveles registrados.`;
    } else if (partes.length === 1) {
      descripcion = `Los resultados muestran que el ${partes[0]}.`;
    } else {
      const ultimo = partes.pop();
      descripcion = `Los resultados muestran que el ${partes.join(", ")} y el ${ultimo}.`;
    }

    if (nC > 0) {
      return `${descripcion} Por lo que se requiere fortalecer las estrategias pedagógicas para reducir este último porcentaje.`;
    }
    return `${descripcion} Se evidencia un avance favorable en los aprendizajes previstos para ${secKey} (${tituloBim}).`;
  };

  const extraerNotaCompetenciaFila = (filaCalif, cIdx) => {
    if (!filaCalif || typeof filaCalif !== 'object') return '';
    const numCompC = cIdx + 1;

    const candidatos = [
      filaCalif[`promedio_c${numCompC}`],
      filaCalif[`prom_c${numCompC}`],
      filaCalif[`comp_${numCompC}_prom`],
      filaCalif[`nota_c${numCompC}`],
      filaCalif[`c${numCompC}_prom`],
      // Si el área tiene 1 sola competencia, también acepta logro_bimestral
      competencias.length === 1 ? filaCalif.logro_bimestral : undefined,
      filaCalif[`c${numCompC}_d4`],
      filaCalif[`c${numCompC}_d3`],
      filaCalif[`c${numCompC}_d2`],
      filaCalif[`c${numCompC}_d1`]
    ];

    for (const val of candidatos) {
      if (val !== undefined && val !== null) {
        const nl = String(val).trim().toUpperCase();
        if (['AD', 'A', 'B', 'C'].includes(nl)) return nl;
      }
    }
    return '';
  };

  const consultarDatosConsolidadoSupabase = async (bimSel) => {
    if (typeof supabase === "undefined" || !supabase) return null;
    try {
      const idDocenteActual =
        perfilUsuario?.id ||
        perfilUsuario?.id_usuario ||
        (typeof usuarioActual !== "undefined" ? usuarioActual?.id : null) ||
        null;

      let qAsignaciones = supabase
        .from("docente_asignaciones")
        .select("id_usuario, area, grado, seccion");

      if (idDocenteActual) {
        qAsignaciones = qAsignaciones.eq("id_usuario", idDocenteActual);
      }
      if (area) {
        qAsignaciones = qAsignaciones.ilike("area", String(area).trim());
      }

      const { data: asignacionesData, error: errAsig } = await qAsignaciones;
      if (errAsig) console.warn("Error en docente_asignaciones:", errAsig);

      const anioActual = typeof anioLectivo !== "undefined" ? anioLectivo : 2026;
      const { data: matriculasData, error: errMat } = await supabase
        .from("matriculas")
        .select("id_usuario, grado, seccion, anio_lectivo, dni_estudiante, apellido_paterno, apellido_materno, nombres, estado_estudiante")
        .eq("anio_lectivo", anioActual);

      if (errMat) console.warn("Error en matriculas:", errMat);

      let qCalif = supabase
        .from("calificaciones")
        .select("*")
        .eq("bimestre", Number(bimSel) || bimSel);

      if (area) {
        qCalif = qCalif.ilike("area", String(area).trim());
      }

      const { data: califData, error: errCal } = await qCalif;
      if (errCal) console.warn("Error en calificaciones:", errCal);

      return {
        asignaciones: Array.isArray(asignacionesData) ? asignacionesData : [],
        matriculas: Array.isArray(matriculasData) ? matriculasData : [],
        calificaciones: Array.isArray(califData) ? califData : []
      };
    } catch (err) {
      console.error("Error consultando Supabase para CONSOLIDADO:", err);
      return null;
    }
  };

  const construirHojaConsolidado = async () => {
    const tituloBim = String(textoBimestre || bimestreSeleccionado || "").toUpperCase();
    const gradoSafe = typeof grado !== "undefined" ? grado : "";
    const seccionSafe = typeof seccion !== "undefined" ? seccion : "";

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
      seccionesActivas.push("GENERAL");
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
            const nombreFull = `${m.apellido_paterno || ""} ${m.apellido_materno || ""} ${m.nombres || ""}`
              .replace(/\s+/g, " ")
              .trim()
              .toUpperCase();
            const nomNorm = normalizarTexto(nombreFull);
            const estadoEst = String(m.estado_estudiante || "Activo").toLowerCase().trim();

            grupo.totalEstudiantes += 1;
            if (estadoEst.includes("traslad")) {
              grupo.trasladados += 1;
              return;
            }

            const filaCal = mapaCalifPorSecNombre[secKey]?.[nomNorm] || null;
            const notasComp = competencias.map((_, cIdx) => extraerNotaCompetenciaFila(filaCal, cIdx));
            const tieneNota = notasComp.some((n) => Boolean(n));

            if (tieneNota) {
              grupo.totalEvaluados += 1;
              grupo.evaluadosDetalle.push({
                nombreFull,
                dniAlumno: String(m.dni_estudiante || ""),
                notasComp
              });
            } else {
              grupo.noEvaluados += 1;
            }
          });
        } else {
          califSec.forEach((filaCal) => {
            const nombreFull = String(filaCal.nombre_estudiante || "").toUpperCase().trim();
            const notasComp = competencias.map((_, cIdx) => extraerNotaCompetenciaFila(filaCal, cIdx));
            const tieneNota = notasComp.some((n) => Boolean(n));

            grupo.totalEstudiantes += 1;
            if (tieneNota) {
              grupo.totalEvaluados += 1;
              grupo.evaluadosDetalle.push({
                nombreFull,
                dniAlumno: "",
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
          const nl = rawProm ? String(rawProm).trim().toUpperCase() : "";
          return ["AD", "A", "B", "C"].includes(nl) ? nl : "";
        });
        grupo.totalEstudiantes += 1;
        if (notasComp.some((n) => Boolean(n))) {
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
    const filaVaciaC = () => Array.from({ length: totalColsCons }, () => "");

    const estInst = { font: { sz: 8, color: { rgb: "6B7280" } }, alignment: { horizontal: "left", vertical: "center" } };
    const estTit = { font: { bold: true, underline: true, sz: 12, color: { rgb: "000000" } }, alignment: { horizontal: "center", vertical: "center", wrapText: true } };
    const estSub = { font: { bold: true, underline: true, sz: 11, color: { rgb: "000000" } }, alignment: { horizontal: "center", vertical: "center" } };
    const estRom = { font: { bold: true, sz: 10, color: { rgb: "000000" } }, alignment: { horizontal: "left", vertical: "center" } };
    const estDat = { font: { sz: 10, color: { rgb: "000000" } }, alignment: { horizontal: "left", vertical: "center" } };
    const estResRojo = { font: { bold: true, sz: 10, color: { rgb: "DC2626" } }, alignment: { horizontal: "left", vertical: "center" } };
    const estConc = { font: { sz: 9, color: { rgb: "000000" } }, border: borderThin, alignment: { horizontal: "left", vertical: "center", wrapText: true } };
    const estNumC = { font: { sz: 9, color: { rgb: "000000" } }, border: borderThin, alignment: { horizontal: "center", vertical: "center" } };
    const estPctC = { font: { sz: 9, color: { rgb: "2563EB" } }, border: borderThin, alignment: { horizontal: "center", vertical: "center" } };
    const estSecTit = { font: { bold: true, sz: 10, color: { rgb: "000000" } }, alignment: { horizontal: "left", vertical: "center" } };

    const r0 = filaVaciaC();
    r0[0] = "I.E. 2079 ANTONIO RAIMONDI";
    rowsCons.push(r0);
    estiloFilaCons[rowsCons.length - 1] = estInst;

    const r1 = filaVaciaC();
    r1[0] = "CONSOLIDADO DE LOS RESULTADOS DE LOS APRENDIZAJES POR ÁREA, GRADO Y SECCIÓN";
    rowsCons.push(r1);
    estiloFilaCons[rowsCons.length - 1] = estTit;
    mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });

    const r2 = filaVaciaC();
    r2[0] = `${tituloBim}-2026`;
    rowsCons.push(r2);
    estiloFilaCons[rowsCons.length - 1] = estSub;
    mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });

    rowsCons.push(filaVaciaC());

    const rI = filaVaciaC();
    rI[0] = "I. DATOS GENERALES:";
    rowsCons.push(rI);
    estiloFilaCons[rowsCons.length - 1] = estRom;

    const datosGen = [
      ["1.1 Institución educativa", ":", "I.E. 2079 Antonio Raimondi"],
      ["1.2. Nivel", ":", "Secundaria"],
      ["1.3. Área", ":", String(area || "").trim()],
      ["4. Docente", ":", String(docenteReal || "").trim()],
      ["5. Grados y secciones", ":", generarTextoGradosYSecciones(seccionesActivas)]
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
    rII[0] = "II. RESULTADOS CUANTITATIVOS Y CUALITATIVOS:";
    rowsCons.push(rII);
    estiloFilaCons[rowsCons.length - 1] = estRom;
    mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });

    const rResLbl = filaVaciaC();
    rResLbl[0] = "RESUMEN";
    rowsCons.push(rResLbl);
    estiloFilaCons[rowsCons.length - 1] = estResRojo;

    const filaGradoIdx = rowsCons.length;
    const rGrado = filaVaciaC();
    rGrado[0] = "GRADO";
    seccionesActivas.forEach((secKey, idx) => {
      const cStart = 1 + idx * 2;
      rGrado[cStart] = secKey;
      mergesCons.push({ s: { r: filaGradoIdx, c: cStart }, e: { r: filaGradoIdx, c: cStart + 1 } });
    });
    rowsCons.push(rGrado);
    estiloFilaCons[filaGradoIdx] = "RES_CAB";

    const filaCantIdx = rowsCons.length;
    const rCant = filaVaciaC();
    rCant[0] = "CANTIDAD";
    seccionesActivas.forEach((_, idx) => {
      const cStart = 1 + idx * 2;
      rCant[cStart] = "N°";
      rCant[cStart + 1] = "%";
    });
    rowsCons.push(rCant);
    estiloFilaCons[filaCantIdx] = "RES_CAB";

    const indicesResumen = {};
    const filasResumenDef = [
      { key: "totalEstudiantes", label: "Total de estudiantes" },
      { key: "totalEvaluados", label: "Total de evaluados" },
      { key: "noEvaluados", label: "No evaluados" },
      { key: "trasladados", label: "Trasladados" }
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

        if (def.key === "noEvaluados") {
          const valCalc = Math.max(
            0,
            (g?.totalEstudiantes || 0) - (g?.totalEvaluados || 0) - (g?.trasladados || 0)
          );
          const pctCalc = base > 0 ? Math.round((valCalc / base) * 100) : 0;
          r[cN] = valCalc;
          r[cP] = pctCalc;
        } else {
          const valN = g?.[def.key] || 0;
          const valP = base > 0 ? Math.round((valN / base) * 100) : 0;
          r[cN] = valN;
          r[cP] = valP;
        }
      });
      rowsCons.push(r);
      estiloFilaCons[rIdx] = "RES_DATO";
    });

    rowsCons.push(filaVaciaC());

    const rDetSec = filaVaciaC();
    rDetSec[0] = "III. DETALLADO POR COMPETENCIA";
    rowsCons.push(rDetSec);
    estiloFilaCons[rowsCons.length - 1] = estRom;

    const generarGraficoLogroPNG = (titulo, { AD = 0, A = 0, B = 0, C = 0 }) => {
      if (typeof document === "undefined") return null;
      const canvas = document.createElement("canvas");
      canvas.width = 420;
      canvas.height = 220;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = "#DC2626";
      ctx.font = "bold 12px Arial";
      ctx.textAlign = "center";
      ctx.fillText(titulo || "NIVEL DEL LOGRO", canvas.width / 2, 20);

      const series = [
        { label: "AD (Logro destacado)", val: AD, color: "#06b833", txt: "#FFFFFF" },
        { label: "A (Logro esperado)", val: A, color: "#0000FF", txt: "#FFFFFF" },
        { label: "B (En proceso)", val: B, color: "#FFFF00", txt: "#000000" },
        { label: "C (En inicio)", val: C, color: "#fd0f07", txt: "#FFFFFF" }
      ];

      const total = series.reduce((acc, s) => acc + s.val, 0);
      const cx = 125;
      const cy = 126;
      const radio = 68;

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
          ctx.strokeStyle = "#111827";
          ctx.lineWidth = 1;
          ctx.stroke();

          const pct = Math.round((s.val / total) * 100);
          if (pct >= 6) {
            const mid = anguloInicio + slice / 2;
            ctx.fillStyle = s.txt;
            ctx.font = "bold 11px Arial";
            ctx.fillText(
              `${pct}%`,
              cx + Math.cos(mid) * (radio * 0.65),
              cy + Math.sin(mid) * (radio * 0.65) + 4
            );
          }
          anguloInicio += slice;
        });
      } else {
        ctx.beginPath();
        ctx.arc(cx, cy, radio, 0, Math.PI * 2);
        ctx.fillStyle = "#E5E7EB";
        ctx.fill();
      }

      ctx.textAlign = "left";
      series.forEach((s, i) => {
        const y = 76 + i * 28;
        ctx.fillStyle = s.color;
        ctx.fillRect(225, y - 10, 14, 14);
        ctx.strokeStyle = "#111827";
        ctx.strokeRect(225, y - 10, 14, 14);
        ctx.fillStyle = "#111827";
        ctx.font = "11px Arial";
        const pct = total > 0 ? Math.round((s.val / total) * 100) : 0;
        ctx.fillText(`${s.label}: ${s.val} (${pct}%)`, 246, y + 2);
      });

      return canvas.toDataURL("image/png");
    };

    const listaRecuperacion = [];
    const graficosConsolidado = [];

    seccionesActivas.forEach((secKey) => {
      const grupo = porSeccion[secKey];
      const evaluados = grupo?.evaluadosDetalle || [];

      rowsCons.push(filaVaciaC());
      const rSecCab = filaVaciaC();
      rSecCab[0] = `SECCIÓN ${secKey} (${tituloBim})`;
      rowsCons.push(rSecCab);
      estiloFilaCons[rowsCons.length - 1] = estSecTit;
      mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });

      const filaGrp1Idx = rowsCons.length;
      const rGrp1 = filaVaciaC();
      rGrp1[0] = "Competencia";
      rGrp1[1] = "RESULTADOS CUANTITATIVOS";
      rGrp1[11] = "RESULTADOS CUALITATIVOS";
      rowsCons.push(rGrp1);
      estiloFilaCons[filaGrp1Idx] = "DET_CAB";

      const filaGrp2Idx = rowsCons.length;
      const rGrp2 = filaVaciaC();
      [
        ["LOGRO DESTACADO", 1],
        ["LOGRO ESPERADO", 3],
        ["EN PROCESO", 5],
        ["EN INICIO", 7],
        ["Total", 9]
      ].forEach(([tituloNivel, cStart]) => {
        rGrp2[cStart] = tituloNivel;
        mergesCons.push({ s: { r: filaGrp2Idx, c: cStart }, e: { r: filaGrp2Idx, c: cStart + 1 } });
      });
      rowsCons.push(rGrp2);
      estiloFilaCons[filaGrp2Idx] = "DET_CAB";

      const filaGrp3Idx = rowsCons.length;
      const rGrp3 = filaVaciaC();
      for (let cStart = 1; cStart <= 9; cStart += 2) {
        rGrp3[cStart] = "N°";
        rGrp3[cStart + 1] = "%";
      }
      rowsCons.push(rGrp3);
      estiloFilaCons[filaGrp3Idx] = "DET_CAB";

      mergesCons.push(
        { s: { r: filaGrp1Idx, c: 0 }, e: { r: filaGrp3Idx, c: 0 } },
        { s: { r: filaGrp1Idx, c: 1 }, e: { r: filaGrp1Idx, c: 10 } },
        { s: { r: filaGrp1Idx, c: 11 }, e: { r: filaGrp3Idx, c: totalColsCons - 1 } }
      );

      competencias.forEach((nombreComp, cIdx) => {
        const compFormateada = formatearNombreCompetencia(nombreComp, cIdx);
        const notas = evaluados
          .map((est) => est.notasComp[cIdx])
          .filter((n) => ["AD", "A", "B", "C"].includes(n));

        evaluados.forEach((est) => {
          if (est.notasComp[cIdx] === "C") {
            listaRecuperacion.push({
              apellidosNombres: est.nombreFull,
              competencia: compFormateada,
              gradoSeccion: secKey
            });
          }
        });

        const nAD = notas.filter((n) => n === "AD").length;
        const nA = notas.filter((n) => n === "A").length;
        const nB = notas.filter((n) => n === "B").length;
        const nC = notas.filter((n) => n === "C").length;
        const totalEvalComp = notas.length;

        const pAD = totalEvalComp > 0 ? Math.round((nAD / totalEvalComp) * 100) : 0;
        const pA = totalEvalComp > 0 ? Math.round((nA / totalEvalComp) * 100) : 0;
        const pB = totalEvalComp > 0 ? Math.round((nB / totalEvalComp) * 100) : 0;
        const pC = totalEvalComp > 0 ? Math.round((nC / totalEvalComp) * 100) : 0;
        const pTot = totalEvalComp > 0 ? 100 : 0;

        const textoCualitativo = construirTextoCualitativo({
          secKey,
          tituloBim,
          totalEvalComp,
          nAD,
          nA,
          nB,
          nC,
          pAD,
          pA,
          pB,
          pC
        });

        const rowComp = filaVaciaC();
        rowComp[0] = compFormateada;
        rowComp[1] = nAD;
        rowComp[2] = pAD;
        rowComp[3] = nA;
        rowComp[4] = pA;
        rowComp[5] = nB;
        rowComp[6] = pB;
        rowComp[7] = nC;
        rowComp[8] = pC;
        rowComp[9] = totalEvalComp;
        rowComp[10] = pTot;
        rowComp[11] = textoCualitativo;
        rowsCons.push(rowComp);
        const filaCompIdx = rowsCons.length - 1;
        estiloFilaCons[filaCompIdx] = "DET_DATO";

        if (totalColsCons - 1 > 11) {
          mergesCons.push({
            s: { r: filaCompIdx, c: 11 },
            e: { r: filaCompIdx, c: totalColsCons - 1 }
          });
        }

        const filaTitGrafIdx = rowsCons.length;
        const rTitGraf = filaVaciaC();
        rTitGraf[0] = "REPRESENTACION GRAFICA DE LOS RESULTADOS";
        rowsCons.push(rTitGraf);
        estiloFilaCons[filaTitGrafIdx] = {
          font: { bold: true, sz: 9, color: { rgb: "DC2626" } },
          alignment: { horizontal: "left", vertical: "center" }
        };
        mergesCons.push({
          s: { r: filaTitGrafIdx, c: 0 },
          e: { r: filaTitGrafIdx, c: totalColsCons - 1 }
        });

        const filaGrafInicio = rowsCons.length;
        const filasReservadasGraf = 9;
        for (let k = 0; k < filasReservadasGraf; k++) {
          rowsCons.push(filaVaciaC());
          estiloFilaCons[rowsCons.length - 1] = "GRAF_ESPACIO";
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
            AD: nAD,
            A: nA,
            B: nB,
            C: nC
          })
        });
      });
    });

    rowsCons.push(filaVaciaC());
    const rAnexoTit = filaVaciaC();
    rAnexoTit[0] = "ANEXO: RELACIÓN DE ESTUDIANTES QUE REQUIEREN RECUPERACIÓN POR COMPETENCIA";
    rowsCons.push(rAnexoTit);
    estiloFilaCons[rowsCons.length - 1] = estRom;

    const rAnexoInfo = filaVaciaC();
    rAnexoInfo[0] = `INSTITUCIÓN EDUCATIVA: 2079-Antonio Raimondi   |   ÁREA: ${String(area || "").trim()}   |   DOCENTE: ${String(docenteReal || "").trim()}   |   BIMESTRE: ${tituloBim}`;
    rowsCons.push(rAnexoInfo);
    estiloFilaCons[rowsCons.length - 1] = estDat;
    mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });

    const rAnexoCab = filaVaciaC();
    rAnexoCab[0] = "NRO";
    rAnexoCab[1] = "APELLIDOS Y NOMBRES";
    rAnexoCab[6] = "NOMBRE DE LA COMPETENCIA";
    rAnexoCab[11] = "GRADO Y SECCIÓN";
    rowsCons.push(rAnexoCab);
    estiloFilaCons[rowsCons.length - 1] = "DET_CAB";
    mergesCons.push(
      { s: { r: rowsCons.length - 1, c: 1 }, e: { r: rowsCons.length - 1, c: 5 } },
      { s: { r: rowsCons.length - 1, c: 6 }, e: { r: rowsCons.length - 1, c: 10 } },
      { s: { r: rowsCons.length - 1, c: 11 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } }
    );

    if (listaRecuperacion.length === 0) {
      const rVacioRec = filaVaciaC();
      rVacioRec[0] = `No hay estudiantes con nivel "C" en ${tituloBim}.`;
      rowsCons.push(rVacioRec);
      estiloFilaCons[rowsCons.length - 1] = estDat;
      mergesCons.push({ s: { r: rowsCons.length - 1, c: 0 }, e: { r: rowsCons.length - 1, c: totalColsCons - 1 } });
    } else {
      listaRecuperacion.forEach((item, idx) => {
        const rRec = filaVaciaC();
        rRec[0] = String(idx + 1).padStart(2, "0");
        rRec[1] = item.apellidosNombres;
        rRec[6] = item.competencia;
        rRec[11] = item.gradoSeccion;
        rowsCons.push(rRec);
        const idxFila = rowsCons.length - 1;
        estiloFilaCons[idxFila] = "ANEXO_DATO";
        mergesCons.push(
          { s: { r: idxFila, c: 1 }, e: { r: idxFila, c: 5 } },
          { s: { r: idxFila, c: 6 }, e: { r: idxFila, c: 10 } },
          { s: { r: idxFila, c: 11 }, e: { r: idxFila, c: totalColsCons - 1 } }
        );
      });
    }

    const wsCons = XLSX.utils.aoa_to_sheet(rowsCons);
    wsCons["!merges"] = mergesCons;

    const estCabLimpio = {
      font: { bold: true, sz: 9, color: { rgb: "000000" } },
      border: borderThin,
      alignment: { horizontal: "center", vertical: "center", wrapText: true }
    };

    for (let r = 0; r < rowsCons.length; r++) {
      const tipo = estiloFilaCons[r];
      const limiteCol = tipo === "RES_CAB" || tipo === "RES_DATO" ? anchoResumen : totalColsCons;

      for (let c = 0; c < limiteCol; c++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (!wsCons[ref]) wsCons[ref] = { t: "s", v: "" };
        const celdaActual = wsCons[ref];

        const estiloBaseCelda =
          tipo === "RES_CAB" || tipo === "DET_CAB" ? estCabLimpio :
          tipo === "RES_DATO" ? (c === 0 ? estConc : (c % 2 === 1 ? estNumC : estPctC)) :
          tipo === "DET_DATO" ? ((c === 0 || c >= 11) ? estConc : ((c % 2 === 1) ? estNumC : estPctC)) :
          tipo === "ANEXO_DATO" ? ((c === 0 || c >= 11) ? estNumC : estConc) :
          tipo === "GRAF_ESPACIO" ? estDat :
          tipo;

        if (estiloBaseCelda) {
          wsCons[ref] = {
            ...celdaActual,
            s: estiloBaseCelda,
            ...(celdaActual.z ? { z: celdaActual.z } : {})
          };
        }
      }
    }

    wsCons["!cols"] = Array.from({ length: totalColsCons }, (_, cIdx) => {
      if (cIdx === 0) return { wch: 20 };
      return { wch: cIdx % 2 === 1 ? 4.2 : 4.6 };
    });

    wsCons["!rows"] = rowsCons.map((filaArr, rIdx) => {
      const tipo = estiloFilaCons[rIdx];
      if (rIdx === 1) return { hpt: 26 };
      if (tipo === "DET_DATO") {
        const largoTexto = String(filaArr[11] || "").length;
        return { hpt: largoTexto > 190 ? 64 : 52 };
      }
      if (tipo === "GRAF_ESPACIO") return { hpt: 20 };
      if (tipo === "ANEXO_DATO") {
        const textoLargo = Math.max(
          String(filaArr[1] || "").length,
          String(filaArr[6] || "").length
        );
        return { hpt: textoLargo > 34 ? 30 : 22 };
      }
      if (tipo === "RES_CAB" || tipo === "DET_CAB") return { hpt: 24 };
      if (tipo === "RES_DATO") return { hpt: 20 };
      return { hpt: 18 };
    });

    wsCons["!pageSetup"] = { fitToWidth: 1, fitToHeight: 0, orientation: "landscape" };
    wsCons["!graficos"] = graficosConsolidado;
    return wsCons;
  };

 const wsConsolidado = await construirHojaConsolidado();
  const graficos = wsConsolidado["!graficos"] || [];
  const nombreArchivo = `Registro Auxiliar 2026 - ${textoBimestre || ""} - ${grado || ""} - ${area || ""}.xlsx`;

  const excelWb = new ExcelJS.Workbook();
  excelWb.calcProperties.fullCalcOnLoad = true;

  const convertirColorARGB = (rgb) => {
    if (!rgb) return undefined;
    const limpio = String(rgb).replace(/^#/, "").trim().toUpperCase();
    if (limpio.length === 8) return limpio;
    if (limpio.length === 6) return `FF${limpio}`;
    return undefined;
  };

  const mapearBorde = (b) => {
    if (!b || !b.style) return undefined;
    return {
      style: b.style,
      color: { argb: convertirColorARGB(b.color?.rgb) || "FF000000" }
    };
  };

  const aplicarEstiloSheetJSaExcelJS = (cellEj, estiloS) => {
    if (!estiloS || typeof estiloS !== "object") return;

    if (estiloS.font) {
      cellEj.font = {
        name: "Calibri",
        size: estiloS.font.sz || 9,
        bold: Boolean(estiloS.font.bold),
        italic: Boolean(estiloS.font.italic),
        underline: Boolean(estiloS.font.underline),
        color: { argb: convertirColorARGB(estiloS.font.color?.rgb) || "FF000000" }
      };
    }

    const fg = convertirColorARGB(estiloS.fill?.fgColor?.rgb);
    if (fg) {
      cellEj.fill = {
        type: "pattern",
        pattern: estiloS.fill?.patternType || "solid",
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
        horizontal: estiloS.alignment.horizontal || "left",
        vertical: estiloS.alignment.vertical || "middle",
        wrapText: Boolean(estiloS.alignment.wrapText)
      };
    }
  };

  const agregarHojaDesdeSheetJS = (sheetJS, nombreHoja) => {
    const wsEj = excelWb.addWorksheet(nombreHoja, {
      pageSetup: { orientation: "landscape", fitToWidth: 1, fitToHeight: 0 },
      views: [{ showGridLines: true }]
    });

    const refRange = sheetJS["!ref"];
    if (!refRange) return wsEj;

    const rango = XLSX.utils.decode_range(refRange);

    for (let r = rango.s.r; r <= rango.e.r; r++) {
      const rowEj = wsEj.getRow(r + 1);
      const hpt = sheetJS["!rows"]?.[r]?.hpt;
      if (hpt) rowEj.height = hpt;

      for (let c = rango.s.c; c <= rango.e.c; c++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        const cellS = sheetJS[ref];
        const cellEj = rowEj.getCell(c + 1);

        if (cellS) {
          if (cellS.f) {
            cellEj.value = { formula: cellS.f, result: cellS.v };
          } else {
            cellEj.value = cellS.v ?? "";
          }
          if (cellS.z) cellEj.numFmt = cellS.z;
          aplicarEstiloSheetJSaExcelJS(cellEj, cellS.s);
        } else {
          cellEj.value = "";
        }
      }
    }

    (sheetJS["!cols"] || []).forEach((colDef, cIdx) => {
      if (colDef?.wch) wsEj.getColumn(cIdx + 1).width = Math.max(colDef.wch, 4.5);
    });

    (sheetJS["!merges"] || []).forEach((m) => {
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

  const anchoRangoCombinado = (colStart, colEnd) => {
    let suma = 0;
    for (let c = colStart; c <= colEnd; c++) {
      suma += wsEj.getColumn(c).width || 8;
    }
    return Math.max(suma, wsEj.getColumn(colStart).width || 8);
  };

  const calcularLineasTexto = (texto, anchoEfectivo, factor = 1.08) => {
    const limpio = String(texto ?? "").replace(/\r\n/g, "\n").trim();
    if (!limpio) return 1;
    const charsPorLinea = Math.max(10, Math.floor(anchoEfectivo * factor));
    return limpio
      .split("\n")
      .reduce((acc, linea) => acc + Math.max(1, Math.ceil(linea.length / charsPorLinea)), 0);
  };

  const limpiarRellenoCelda = (cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "none"
    };
  };

  if (nombreHoja === "CONSOLIDADO") {
    // 1. Medidas exactas por bloque (A: competencia, B:K pares N°/%, L:Y cualitativos)
    for (let c = 1; c <= totalCols; c++) {
      if (c === 1) {
        wsEj.getColumn(c).width = 27;
      } else if (c >= 2 && c <= 11) {
        wsEj.getColumn(c).width = c % 2 === 0 ? 5.6 : 6.2;
      } else if (c >= 12 && c <= 25) {
        wsEj.getColumn(c).width = 6.2;
      } else {
        wsEj.getColumn(c).width = c % 2 === 0 ? 5.8 : 6.4;
      }
    }

    const mergesLista = (sheetJS["!merges"] || []).map((m) => ({
      r1: m.s.r + 1,
      r2: m.e.r + 1,
      c1: m.s.c + 1,
      c2: m.e.c + 1
    }));

    // 2. Auto-ajuste de wrapText y altura base compacta
    wsEj.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const valA = String(row.getCell(1).value || "").trim();
      let maxLineas = 1;
      let tamFuenteMax = 8.5;

      row.eachCell({ includeEmpty: false }, (cell) => {
        const rawVal = cell.value;
        const txt =
          typeof rawVal === "object" && rawVal !== null
            ? rawVal.result ?? rawVal.text ?? ""
            : rawVal ?? "";

        const sz = cell.font?.size || 8.5;
        if (sz > tamFuenteMax) tamFuenteMax = sz;

        const wrapActivo = Boolean(cell.alignment?.wrapText);
        if (!wrapActivo || String(txt).trim() === "") return;

        const mergeMatch = mergesLista.find(
          (m) => cell.col >= m.c1 && cell.col <= m.c2 && rowNumber >= m.r1 && rowNumber <= m.r2
        );

        const anchoEfectivo = mergeMatch
          ? anchoRangoCombinado(mergeMatch.c1, mergeMatch.c2)
          : wsEj.getColumn(cell.col).width || 10;

        const factor = mergeMatch && mergeMatch.c2 - mergeMatch.c1 >= 4 ? 1.18 : 1.02;
        const lineas = calcularLineasTexto(txt, anchoEfectivo, factor);
        const spanFilas = mergeMatch ? Math.max(1, mergeMatch.r2 - mergeMatch.r1 + 1) : 1;
        const lineasPorFila = Math.ceil(lineas / spanFilas);

        if (lineasPorFila > maxLineas) maxLineas = lineasPorFila;
      });

      let alturaBase = 19;
      if (rowNumber === 2) alturaBase = 24;
      else if (rowNumber === 3) alturaBase = 20;
      else if (valA === "GRADO" || valA === "CANTIDAD") alturaBase = 21;
      else if (valA.startsWith("SECCIÓN ")) alturaBase = 22;
      else if (valA.startsWith("REPRESENTACION GRAFICA")) alturaBase = 20;

      const altoLinea = Math.max(12.5, tamFuenteMax * 1.5);
      const alturaCalculada =
        maxLineas > 1 ? Math.max(alturaBase, maxLineas * altoLinea + 5) : alturaBase;

      row.height = Math.min(Math.round(alturaCalculada), 62);
    });

    // 3. Alineación en RESUMEN (concepto justificado, datos centrados, sin relleno extra)
    const refRange = sheetJS["!ref"];
    if (refRange) {
      const rango = XLSX.utils.decode_range(refRange);
      for (let r = rango.s.r; r <= rango.e.r; r++) {
        const rowEj = wsEj.getRow(r + 1);
        const v0 = String(sheetJS[XLSX.utils.encode_cell({ r, c: 0 })]?.v || "");
        const esFilaResumen = [
          "GRADO",
          "CANTIDAD",
          "Total de estudiantes",
          "Total de evaluados",
          "No evaluados",
          "Trasladados"
        ].includes(v0);

        if (esFilaResumen) {
          for (let c = 1; c <= totalCols; c++) {
            const cell = rowEj.getCell(c);
            if (cell.value !== "" && cell.value !== null && cell.value !== undefined) {
              cell.alignment = {
                ...(cell.alignment || {}),
                horizontal: c === 1 ? "justify" : "center",
                vertical: "middle",
                wrapText: c === 1
              };
            }
          }
        }
      }
    }

    // 4. Fondo claro SOLO en encabezados + "TOTAL" en mayúsculas + filas de datos limpias
    const tonoEncabezado = "FFEAF3EE";
    const tonoSubEncabezado = "FFF4F8F6";
    const tonoBorde = "FF9FB3A8";

    const normalizarTextoEncabezado = (txt) => {
      const limpio = String(txt ?? "").trim();
      if (!limpio) return "";
      if (limpio.toLowerCase() === "total") return "TOTAL";
      return limpio;
    };

    const esEncabezadoDetallado = (textoFila) => {
      const u = textoFila.toUpperCase();
      return (
        u.includes("RESULTADOS CUANTITATIVOS") ||
        u.includes("LOGRO DESTACADO") ||
        u.includes("LOGRO ESPERADO") ||
        u.includes("EN PROCESO") ||
        u.includes("EN INICIO") ||
        u.includes("RESULTADOS CUALITATIVOS") ||
        u === "COMPETENCIA" ||
        u === "N°" ||
        u === "%"
      );
    };

    const colToLetter = (colIdx) => {
      let n = colIdx;
      let s = "";
      while (n > 0) {
        const m = (n - 1) % 26;
        s = String.fromCharCode(65 + m) + s;
        n = Math.floor((n - 1) / 26);
      }
      return s;
    };

    // Detectar rango de filas del ANEXO para acotarlo a A:P (1..16) sin perder info ni grado
    const anexoCols = Math.min(totalCols, 16); // A:P
    let filaAnexoTit = null;
    let filaAnexoInfo = null;
    let filaAnexoCab = null;
    const filasAnexoAlumnos = [];

    wsEj.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const valA = String(row.getCell(1).value || "").trim();
      const textos = [];
      for (let c = 1; c <= totalCols; c++) {
        const v = row.getCell(c).value;
        const s = typeof v === "object" && v !== null ? (v.result ?? v.text ?? "") : (v ?? "");
        if (String(s).trim()) textos.push(String(s).trim());
      }
      const joined = textos.join(" ").toUpperCase();

      if (valA.toUpperCase().startsWith("ANEXO:") || joined.includes("ANEXO: RELACIÓN")) {
        filaAnexoTit = rowNumber;
      } else if (
        filaAnexoTit &&
        !filaAnexoInfo &&
        (joined.includes("INSTITUCIÓN EDUCATIVA") || joined.includes("INSTITUCION EDUCATIVA"))
      ) {
        filaAnexoInfo = rowNumber;
      } else if (
        filaAnexoTit &&
        !filaAnexoCab &&
        joined.includes("APELLIDOS Y NOMBRES") &&
        joined.includes("NOMBRE DE LA COMPETENCIA")
      ) {
        filaAnexoCab = rowNumber;
      } else if (filaAnexoCab && /^\d{1,3}$/.test(valA)) {
        filasAnexoAlumnos.push(rowNumber);
      }
    });

    if (filaAnexoTit) {
      const filaAnexoFin =
        filasAnexoAlumnos.length > 0
          ? filasAnexoAlumnos[filasAnexoAlumnos.length - 1]
          : (filaAnexoCab || filaAnexoTit);

      // Desarmar merges previos tanto en _merges como en model.merges dentro del Anexo
      const refsMerges = new Set([
        ...Object.keys(wsEj._merges || {}),
        ...(Array.isArray(wsEj.model?.merges) ? wsEj.model.merges : [])
      ]);

      refsMerges.forEach((ref) => {
        const match = String(ref).match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/);
        if (!match) return;
        const r1 = Number(match[2]);
        const r2 = Number(match[4]);
        if (r1 >= filaAnexoTit && r2 <= filaAnexoFin) {
          try {
            wsEj.unMergeCells(ref);
          } catch (_) {}
        }
      });

      const bordeAnexo = {
        top: { style: "thin", color: { argb: tonoBorde } },
        bottom: { style: "thin", color: { argb: tonoBorde } },
        left: { style: "thin", color: { argb: tonoBorde } },
        right: { style: "thin", color: { argb: tonoBorde } }
      };

      // 1. Título del Anexo (A:P)
      try {
        wsEj.mergeCells(filaAnexoTit, 1, filaAnexoTit, anexoCols);
      } catch (_) {}
      const rowTit = wsEj.getRow(filaAnexoTit);
      const cellTit = rowTit.getCell(1);
      cellTit.value = "ANEXO: RELACIÓN DE ESTUDIANTES QUE REQUIEREN RECUPERACIÓN";
      cellTit.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF1F3A2D" } };
      cellTit.alignment = { horizontal: "left", vertical: "middle", wrapText: false };
      rowTit.height = 24;
      for (let c = anexoCols + 1; c <= totalCols; c++) {
        const cell = rowTit.getCell(c);
        cell.value = null;
        limpiarRellenoCelda(cell);
        cell.border = {};
      }

      // 2. Línea de datos institucionales (A:P) - conservando su texto
      if (filaAnexoInfo) {
        const rowInfo = wsEj.getRow(filaAnexoInfo);
        const textoInfoOriginal =
          String(rowInfo.getCell(1).value || "").trim() ||
          `INSTITUCIÓN EDUCATIVA: 2079-Antonio Raimondi   |   ÁREA: ${String(area || "").trim()}   |   DOCENTE: ${String(docenteReal || "").trim()}   |   BIMESTRE: ${tituloBim}`;

        try {
          wsEj.mergeCells(filaAnexoInfo, 1, filaAnexoInfo, anexoCols);
        } catch (_) {}

        const cellInfo = rowInfo.getCell(1);
        cellInfo.value = textoInfoOriginal;
        cellInfo.font = { name: "Calibri", size: 8.5, bold: true, color: { argb: "FF1E293B" } };
        cellInfo.alignment = { horizontal: "left", vertical: "middle", wrapText: true };
        rowInfo.height = 22;

        for (let c = 1; c <= totalCols; c++) {
          const cell = rowInfo.getCell(c);
          if (c > anexoCols) {
            cell.value = null;
            limpiarRellenoCelda(cell);
            cell.border = {};
          } else {
            cell.border = bordeAnexo;
          }
        }
      }

      // 3. Cabecera y filas de alumnos (A: NRO, B:F NOMBRES, G:K COMPETENCIA, L:P GRADO Y SECCIÓN)
      const filasACerrar = [
        ...(filaAnexoCab ? [filaAnexoCab] : []),
        ...filasAnexoAlumnos
      ];

      filasACerrar.forEach((rNum) => {
        const esCab = rNum === filaAnexoCab;
        const row = wsEj.getRow(rNum);

        // Rescatar valor de GRADO Y SECCIÓN si estaba en columnas > 12 antes de descombinar
        let valorGradoRescatado = String(row.getCell(12).value || "").trim();
        if (!valorGradoRescatado) {
          for (let c = 13; c <= totalCols; c++) {
            const v = String(row.getCell(c).value || "").trim();
            if (v) {
              valorGradoRescatado = v;
              break;
            }
          }
        }

        if (!esCab && anexoCols >= 16) {
          try { wsEj.mergeCells(rNum, 2, rNum, 6); } catch (_) {}
          try { wsEj.mergeCells(rNum, 7, rNum, 11); } catch (_) {}
          try { wsEj.mergeCells(rNum, 12, rNum, 16); } catch (_) {}
        } else if (esCab && anexoCols >= 16) {
          try { wsEj.mergeCells(rNum, 2, rNum, 6); } catch (_) {}
          try { wsEj.mergeCells(rNum, 7, rNum, 11); } catch (_) {}
          try { wsEj.mergeCells(rNum, 12, rNum, 16); } catch (_) {}
        }

        if (valorGradoRescatado) {
          row.getCell(12).value = valorGradoRescatado;
        }

        for (let c = 1; c <= totalCols; c++) {
          const cell = row.getCell(c);
          if (c > anexoCols) {
            cell.value = null;
            limpiarRellenoCelda(cell);
            cell.border = {};
          } else {
            cell.border = bordeAnexo;
            if (esCab) {
              cell.fill = {
                type: "pattern",
                pattern: "solid",
                fgColor: { argb: tonoEncabezado }
              };
              cell.font = {
                name: "Calibri",
                size: 8.5,
                bold: true,
                color: { argb: "FF1E293B" }
              };
              cell.alignment = {
                horizontal: c === 1 || c >= 12 ? "center" : "justify",
                vertical: "middle",
                wrapText: true
              };
            } else {
              limpiarRellenoCelda(cell);
              cell.font = {
                name: "Calibri",
                size: 8.5,
                bold: false,
                color: { argb: "FF1E293B" }
              };
              cell.alignment = {
                horizontal: c === 1 || c >= 12 ? "center" : "justify",
                vertical: "middle",
                wrapText: true
              };
            }
          }
        }
        row.height = esCab ? 22 : 26;
      });

      // Limpiar bordes/rellenos sobrantes a la derecha en título e info
      [filaAnexoTit, filaAnexoInfo].filter(Boolean).forEach((rNum) => {
        const row = wsEj.getRow(rNum);
        for (let c = anexoCols + 1; c <= totalCols; c++) {
          const cell = row.getCell(c);
          cell.value = null;
          limpiarRellenoCelda(cell);
          cell.border = {};
        }
        const cellA = row.getCell(1);
        if (rNum === filaAnexoTit) {
          cellA.value = "ANEXO: RELACIÓN DE ESTUDIANTES QUE REQUIEREN RECUPERACIÓN";
          cellA.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFDC2626" } };
          cellA.alignment = { horizontal: "left", vertical: "middle", wrapText: false };
          row.height = 24;
        }
      });

      // Evitar que merges residuales fuera de A:P queden en el modelo
      const limiteLetra = colToLetter(anexoCols);
      void limiteLetra;
    }

    // 5. Encabezados DETALLADO y filas de datos limpias (sin tocar el ANEXO ya cerrado)
    wsEj.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (filaAnexoTit && rowNumber >= filaAnexoTit) return;

      const valA = String(row.getCell(1).value || "").trim();
      const textosFila = [];
      for (let c = 1; c <= Math.min(totalCols, 25); c++) {
        const v = row.getCell(c).value;
        const s = typeof v === "object" && v !== null ? (v.result ?? v.text ?? "") : (v ?? "");
        if (String(s).trim()) textosFila.push(String(s).trim());
      }
      const filaTexto = textosFila.join(" ");

      if (esEncabezadoDetallado(filaTexto)) {
        const esFilaNroPct = textosFila.includes("N°") && textosFila.includes("%");
        const fillColor = esFilaNroPct ? tonoSubEncabezado : tonoEncabezado;

        for (let c = 1; c <= Math.min(totalCols, 25); c++) {
          const cell = row.getCell(c);
          const rawVal = cell.value;
          const currentTxt =
            typeof rawVal === "object" && rawVal !== null
              ? (rawVal.result ?? rawVal.text ?? "")
              : (rawVal ?? "");

          const normalizado = normalizarTextoEncabezado(currentTxt);
          if (normalizado) cell.value = normalizado;

          const tieneBorde =
            cell.border?.top || cell.border?.bottom || cell.border?.left || cell.border?.right;

          if (tieneBorde || normalizado) {
            cell.fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: fillColor }
            };
            cell.font = {
              name: "Calibri",
              size: 8.5,
              bold: true,
              color: { argb: "FF1E293B" }
            };
            cell.alignment = {
              horizontal: "justify",
              vertical: "middle",
              wrapText: true
            };
            cell.border = {
              top: { style: "thin", color: { argb: tonoBorde } },
              bottom: { style: "thin", color: { argb: tonoBorde } },
              left: { style: "thin", color: { argb: tonoBorde } },
              right: { style: "thin", color: { argb: tonoBorde } }
            };
          }
        }
        row.height = esFilaNroPct ? 20 : 22;
        return;
      }

      if (valA.startsWith("SECCIÓN ")) {
        for (let c = 1; c <= Math.min(totalCols, 25); c++) {
          limpiarRellenoCelda(row.getCell(c));
        }
        row.getCell(1).font = {
          name: "Calibri",
          size: 9.5,
          bold: true,
          color: { argb: "FF1F3A2D" }
        };
        row.height = Math.max(row.height || 22, 23);
      }
    });

    wsEj.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (filaAnexoTit && rowNumber >= filaAnexoTit) return;
      const valA = String(row.getCell(1).value || "").trim();
      const qual = String(row.getCell(12).value || "").trim();
      if (valA.toLowerCase().startsWith("gestiona proyectos") || qual.length > 140) {
        for (let c = 1; c <= Math.min(totalCols, 25); c++) {
          limpiarRellenoCelda(row.getCell(c));
        }
        row.getCell(1).alignment = { horizontal: "justify", vertical: "middle", wrapText: true };
        for (let c = 12; c <= Math.min(totalCols, 25); c++) {
          const cell = row.getCell(c);
          if (cell.value !== "" && cell.value !== null && cell.value !== undefined) {
            cell.alignment = { horizontal: "justify", vertical: "middle", wrapText: true };
          }
        }
        row.height = Math.max(row.height || 38, 44);
       }
      });
    }

    if (nombreHoja === "SIAGIE") {
      wsEj.getColumn(1).width = 8.5;
      wsEj.getColumn(2).width = 7.5;
      wsEj.getColumn(3).width = 36;
      for (let c = 4; c <= totalCols; c++) {
        wsEj.getColumn(c).width = c % 2 === 0 ? 6.5 : 52;
      }
      wsEj.eachRow((row, rowNumber) => {
        if (rowNumber <= 2) {
          row.height = 24;
        } else {
          const maxLen = Math.max(
            ...Array.from({ length: totalCols }, (_, i) =>
              String(row.getCell(i + 1).value || "").length
            )
          );
          row.height = maxLen > 100 ? 40 : 25;
        }
      });
    }

   if (nombreHoja === "REGISTRO") {
      // Ajuste de anchos para columnas clave de REGISTRO (SEXO y PROM uniformizados)
      const anchoSexoProm = 6.5; // Ajusta a 7.2 - 7.8 según prefieras
      wsEj.getColumn(1).width = Math.max(wsEj.getColumn(1).width || 6, 6.5); // A: N°
      wsEj.getColumn(2).width = anchoSexoProm; // B: SEXO
      wsEj.getColumn(10).width = Math.max(wsEj.getColumn(10).width || 9, 9.0); // J: LOGRO

      // Detecta dinámicamente la columna PROM en fila 4/5 (fallback a columna 9 / I)
      let colProm = 9;
      for (let c = 4; c <= Math.min(totalCols, 12); c++) {
        const txt4 = String(wsEj.getRow(4).getCell(c).value || "").trim().toUpperCase();
        const txt5 = String(wsEj.getRow(5).getCell(c).value || "").trim().toUpperCase();
        if (txt4 === "PROM" || txt5 === "PROM") {
          colProm = c;
          break;
        }
      }
      wsEj.getColumn(colProm).width = anchoSexoProm;

      // Alineación uniforme en cabecera y datos de SEXO y PROM
      [2, colProm].forEach((colIdx) => {
        [4, 5].forEach((rNum) => {
          const c = wsEj.getRow(rNum).getCell(colIdx);
          if (c.value !== "") {
            c.alignment = {
              ...(c.alignment || {}),
              horizontal: "center",
              vertical: "middle",
              wrapText: true
            };
          }
        });
      });

      // Amplía columnas del bloque DOCENTE (K:N) para evitar recorte del nombre
      for (let c = 11; c <= Math.min(totalCols, 14); c++) {
        wsEj.getColumn(c).width = Math.max(wsEj.getColumn(c).width || 10, 12.5);
      }

      // Compacta ligeramente el RESUMEN ESTADÍSTICO (K:N) manteniendo legibilidad
      wsEj.getColumn(11).width = Math.min(wsEj.getColumn(11).width || 14, 14); // K: NIVELES
      wsEj.getColumn(12).width = 7; // L: NOTAS
      wsEj.getColumn(13).width = 7; // M: CANT.
      wsEj.getColumn(14).width = 7; // N: %

      // Encabezado principal centrado y alineado
      const fila1 = wsEj.getRow(1);
      fila1.height = 30;
      const cellA1 = fila1.getCell(1);
      if (cellA1.value) {
        cellA1.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      }

      // Fila 2: ÁREA / GRADO / DOCENTE alineados en vertical
      const fila2 = wsEj.getRow(2);
      fila2.height = 24;
      [1, 5, 11].forEach((colIdx) => {
        const c = fila2.getCell(colIdx);
        if (c.value) {
          c.alignment = {
            ...(c.alignment || {}),
            horizontal: "left",
            vertical: "middle",
            wrapText: true
          };
        }
      });

      // Cabeceras de tablas (filas 4 y 5) centradas y uniformes
      [4, 5].forEach((rNum) => {
        const r = wsEj.getRow(rNum);
        r.height = rNum === 4 ? 36 : 23;
        r.eachCell((cell) => {
          if (cell.value !== "") {
            cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
          }
        });
      });

      wsEj.eachRow((row, rowNumber) => {
        if (rowNumber === 1) row.height = 30;
        else if (rowNumber === 2) {
          row.height = 24;
          const cellDoc = row.getCell(11);
          if (cellDoc?.value) {
            cellDoc.alignment = {
              ...(cellDoc.alignment || {}),
              horizontal: "left",
              vertical: "middle",
              wrapText: true
            };
          }
        } else if (rowNumber === 4) row.height = 36;
        else if (rowNumber === 5) row.height = 23;
        else if (!row.height) row.height = 19;

        const valK = String(row.getCell(11).value || "").trim().toUpperCase();
        if (["DESTACADO", "LOGRADO", "EN PROCESO", "EN INICIO", "TOTAL"].includes(valK)) {
          row.height = 22;
          [12, 13, 14].forEach((colIdx) => {
            const c = row.getCell(colIdx);
            c.alignment = { horizontal: "center", vertical: "middle", wrapText: false };
          });
        }
      });
    }

    if (nombreHoja === "SIAGIE") {
      wsEj.getColumn(1).width = 8.5;
      wsEj.getColumn(2).width = 7.5;
      wsEj.getColumn(3).width = 36;
      wsEj.getColumn(4).width = 7.5;
      wsEj.getColumn(5).width = 56;
      for (let c = 6; c <= totalCols; c++) {
        wsEj.getColumn(c).width = c % 2 === 0 ? 7.5 : 56;
      }

      wsEj.eachRow((row, rowNumber) => {
        if (rowNumber === 1) {
          row.height = 28;
          row.eachCell((cell) => {
            if (cell.value !== "") {
              cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
            }
          });
        } else if (rowNumber === 2) {
          row.height = 24;
          row.eachCell((cell) => {
            if (cell.value !== "") {
              cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
            }
          });
        } else {
          // Uniformiza altura de filas de alumnos (incluidas las que tienen "AD")
          const textoE = String(row.getCell(5).value || "").trim();
          const lineasE = Math.max(1, Math.ceil(textoE.length / 66));
          row.height = lineasE > 1 ? 30 : 24;

          row.eachCell((cell, colNumber) => {
            if (cell.value === "") return;
            const esCentrado = colNumber === 1 || colNumber === 2 || colNumber === 4;
            cell.alignment = {
              horizontal: esCentrado ? "center" : "left",
              vertical: "middle",
              wrapText: colNumber === 5
            };
          });
        }
      });
    }
  };

  const wsRegEj = agregarHojaDesdeSheetJS(ws, "REGISTRO");
  const wsSiaEj = agregarHojaDesdeSheetJS(wsSiagie, "SIAGIE");
  const wsConsEj = agregarHojaDesdeSheetJS(wsConsolidado, "CONSOLIDADO");

  aplicarAjustesProfesionalesExcelJS(wsRegEj, ws, "REGISTRO");
  aplicarAjustesProfesionalesExcelJS(wsSiaEj, wsSiagie, "SIAGIE");
  aplicarAjustesProfesionalesExcelJS(wsConsEj, wsConsolidado, "CONSOLIDADO");

  graficos.forEach((g) => {
    if (!g?.dataUrl || !g.dataUrl.startsWith("data:image/png;base64,")) return;
    const base64 = g.dataUrl.split(",")[1];
    if (!base64) return;

    const filaGrafico = Math.max(0, (Number(g.filaIdx) || 0) + 2);
    for (let r = filaGrafico + 1; r <= filaGrafico + 9; r++) {
      const rowImg = wsConsEj.getRow(r);
      if (!rowImg.height || rowImg.height < 22) rowImg.height = 22;
    }

    const imageId = excelWb.addImage({ base64, extension: "png" });
    wsConsEj.addImage(imageId, {
      tl: { col: 0, row: filaGrafico },
      ext: { width: 415, height: 210 }
    });
  });

  const logoInfo = await cargarLogoBase64("/logo.png");
  if (logoInfo?.base64) {
    const celdaA1 = wsConsEj.getCell("A1");
    celdaA1.value = "";

    const row1 = wsConsEj.getRow(1);
    row1.height = Math.max(row1.height || 20, 45);

    const logoId = excelWb.addImage({
      base64: logoInfo.base64,
      extension: logoInfo.extension
    });

    wsConsEj.addImage(logoId, {
      tl: { col: 0.08, row: 0.08 },
      ext: { width: 54, height: 54 }
    });
  }

  const buffer = await excelWb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivo;
  a.click();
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
        
  const getColorNota = (nota) => {
    if (nota === 'C') return 'text-red-600';
    if (nota === 'A') return 'text-blue-600';
    if (nota === 'AD') return 'text-green-600';
    return 'text-slate-700';
  };
 
  useEffect(() => {
  if (esEstudiante && perfilUsuario?.asignaciones?.length > 0) {
    const miAsignacion = perfilUsuario.asignaciones[0];
    setGrado(`${miAsignacion.grado} ${miAsignacion.seccion}`);
  }
  }, [esEstudiante, perfilUsuario]);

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
            Registro 2026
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
         enabled={esEstudiante} 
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
          {/* ÁREA DE NOTAS */}
          {competencias.map((_, cIdx) => (
            <React.Fragment key={cIdx}>
              {[1, 2, 3, 4].map(dIdx => {
                const notaKey = `${dniEst}-${cIdx}-${dIdx}`;
                const notaValor = notas[notaKey] || "";
                return (
                  <td key={dIdx} className="p-0 border-r border-slate-200 w-6 min-w-[22px]">
                    <select
                      disabled={esEstudiante}
                      value={notaValor}
                      onChange={(e) => setNotas(prev => ({ ...prev, [notaKey]: e.target.value }))}
                      className={`w-full h-full min-h-[32px] text-center font-bold outline-none appearance-none bg-transparent text-[9px] ${getColorNota(notaValor)}`}>
                      <option value="">-</option>
                      <option value="AD">AD</option>
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                    </select>
                   </td>
                 );
               })}
                <td className={`text-center font-black bg-green-50 border-r border-slate-200 text-[8px] w-7 min-w-[26px] ${getColorNota(calcularPromedio(dniEst, cIdx))}`}>
                 {calcularPromedio(dniEst, cIdx)}
                </td>
                </React.Fragment>
               ))}

               {/* LOGRO FINAL */}
              <td className={`text-center font-black bg-yellow-200 sticky right-0 z-[30] border-l border-yellow-300 text-[9px] w-8 min-w-[32px] ${getColorNota(calcularLogroBimestral(dniEst))}`}>
              {calcularLogroBimestral(dniEst)}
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

export default RegistroCompetencias;