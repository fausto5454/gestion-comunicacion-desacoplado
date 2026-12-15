import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { Save, FileSpreadsheet, CheckCircle2, Loader2, Download, AlertCircle } from 'lucide-react';
import { supabase } from '../config/supabaseClient'; 
import XLSX from 'xlsx-js-style';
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

  const calcularPromedio = (nombre, compIdx) => {
    const idEst = normalizarID(nombre);
    if (!idEst) return "-";
    let suma = 0, cont = 0;
    for (let d = 1; d <= 4; d++) {
      const valor = escala[notas[`${idEst}-${compIdx}-${d}`]];
      if (valor > 0) { suma += valor; cont++; }
    }
    return cont === 0 ? "-" : inversa[Math.round(suma / cont)] || "-";
  };

  const calcularLogroBimestral = (nombre) => {
    const idEst = normalizarID(nombre);
    if (!idEst) return "-";
    let sumaLetras = 0, contComp = 0;
    competencias.forEach((_, cIdx) => {
      const letraProm = calcularPromedio(nombre, cIdx);
      if (letraProm !== "-") { sumaLetras += escala[letraProm]; contComp++; }
    });
    return contComp === 0 ? "-" : inversa[Math.round(sumaLetras / contComp)] || "-";
  };

  const obtenerTextoBimestre = (num) => {
    const bimestres = {
        1: "1° BIMESTRE",
        2: "2° BIMESTRE",
        3: "3° BIMESTRE",
        4: "4° BIMESTRE"
    };
    return bimestres[num] || "1° BIMESTRE";
   };

  const exportarExcel = (bimestreSeleccionado = bimestre) => {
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

  // Fila separadora uniforme (evita rows.push([]))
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
          // Columna NL (índices impares a partir de 3: 3, 5, 7...)
          const notaCelda = String(wsSiagie[ref].v || "").trim().toUpperCase();
          const colorNota = coloresCalificaciones[notaCelda] || "000000";
          wsSiagie[ref].s = {
            ...estiloSiagieCentro,
            font: { sz: 8, bold: true, color: { rgb: colorNota } }
          };
        } else {
          // Columna Conclusión descriptiva de la competencia (índices pares >= 4: 4, 6, 8...)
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

  // 4. MERGES ESTRATÉGICOS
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

  // Alturas de fila sin huecos (fila 3 ampliada para que entre todo el texto de la competencia)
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

  const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "REGISTRO");
    XLSX.utils.book_append_sheet(wb, wsSiagie, "SIAGIE");
    XLSX.writeFile(wb, `Registro Auxiliar 2026 - ${grado || ''} - ${area || ''}.xlsx`);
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

      // 2. NUEVA LÓGICA DE OMITIDOS: 
      // Solo omitimos al estudiante si es Activo/Ingresante Y realmente no tiene ninguna nota.
      // Si es Trasladado/Retirado, NO lo omitimos para poder enviarle "nulls" a la BD y limpiarlo.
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
                   <option value="Todos" className="bg-slate-800">TODOS</option>
                   <option value="Activo" className="bg-slate-800">ACTIVO</option>
                   <option value="Retirado" className="bg-slate-800">RETIRADO</option>
                   <option value="Trasladado" className="bg-slate-800">TRASLADADO</option>
                   <option value="Ingresante" className="bg-slate-800">INGRESANTE</option>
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

        const estadoEst = estadosAlumnos[dniEst] || 'ACTIVO';
        const coincideEstado = (filtroEstado === 'TODOS' || estadoEst === filtroEstado);
        return coincideDocente && coincideEstado;
        })
        .map(({ nombre, originalIdx }, displayIdx) => {
         const nombreEst = (nombre || "").toUpperCase().trim();
         const dniEst = dnis[nombreEst];
         const generoActual = generos[nombreEst] || "";
         const estadoActual = estadosAlumnos[dniEst] || 'ACTIVO';

        return (
           <tr key={originalIdx} className="border-b border-slate-200 hover:bg-green-50/50 h-10 md:h-8">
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
           {/* COLUMNA NOMBRE - ESTÁTICO (Límite del scroll) */}
           {/* En móvil se queda en left-6, en PC en left-14 por la columna Sexo */}
           <td className="p-0 sticky left-8 md:left-14 z-[35] bg-white border-r border-slate-200 min-w-[115px] md:min-w-[250px] shadow-[4px_0_4px_-2px_rgba(0,0,0,0.15)]">
             <div className="flex flex-col px-2 justify-center h-full min-h-[40px] md:min-h-0 leading-tight">
              <span className="font-bold uppercase text-[7.5px] md:text-[9px] text-slate-700 whitespace-normal break-words line-clamp-2">
                {nombre}
                </span>
                <span className={`text-[7px] font-black uppercase tracking-tighter ${
                  estadoActual === 'Activo' ? 'text-emerald-500' : 
                  estadoActual === 'Trasladado' ? 'text-amber-500' : 
                  estadoActual === 'Ingresante' ? 'text-blue-500' : 
                  estadoActual === 'Retirado' ? 'text-red-500' : 'text-amber-500'
                 }`}>
                 {estadoActual}
                </span>
              </div>
            </td>

            {/* ÁREA DE NOTAS - SE DESPLAZA POR DEBAJO */}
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
                          className={`w-full h-full min-h-[32px] text-center font-bold outline-none appearance-none bg-transparent text-[9px] ${getColorNota(notaValor)}`}
                          >
                            <option value="">-</option>
                            <option value="AD">AD</option>
                            <option value="A">A</option>
                            <option value="B">B</option>
                            <option value="C">C</option>
                        </select>
                     </td>
                    );
                  })}
                 {/* PROMEDIO COMPETENCIA */}
                 <td className={`text-center font-black bg-green-50 border-r border-slate-200 text-[8px] w-7 min-w-[26px] ${getColorNota(calcularPromedio(dniEst, cIdx))}`}>
                  {calcularPromedio(dniEst, cIdx)}
                  </td>
                   </React.Fragment>
                   ))}

                 {/* LOGRO FINAL - Sticky a la derecha */}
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