// Biblioteca cerrada (por defecto): ARIA responde SOLO con los documentos verificados de
// FRONTEND/scripts/corpus.json (Argentina y otros países: PDF de corpus/ o descargados de su fuente oficial). Desactiva la búsqueda de
// artículos científicos y el contexto web, impide subir documentos y archiva (sin borrar) el
// resto. Así cada consulta gasta menos cuota de los servicios gratuitos.
// Para volver a abrirla: BIBLIOTECA_CERRADA=off en BACKEND/.env
export const closedLibrary = () => String(process.env.BIBLIOTECA_CERRADA ?? "on").toLowerCase() !== "off";
