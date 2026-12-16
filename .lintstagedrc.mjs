// Se ejecuta en cada commit (hook pre-commit de husky) sobre los archivos en staging.
// El orquestador solo conoce el escáner de secretos; lint, pruebas y build los resuelve cada
// subproyecto con sus propios scripts (ver scripts/verify-projects.mjs).
// Windows limita el largo de una línea de comandos: se reparten los archivos en tandas de 50
// para que todos sigan siendo revisados.
const TANDA = 50;
const quote = (files) => files.map((f) => JSON.stringify(f)).join(" ");

const enTandas = (files) => {
  const comandos = [];
  for (let i = 0; i < files.length; i += TANDA) {
    comandos.push(`secretlint ${quote(files.slice(i, i + TANDA))}`);
  }
  return comandos;
};

export default {
  "*": enTandas,
};
