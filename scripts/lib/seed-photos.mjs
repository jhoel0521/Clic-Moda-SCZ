// Lógica del script de fotos de desarrollo (sin tocar el disco ni la red salvo por lo que se inyecta).
// Sube cada foto por la API (POST /media: la API la guarda en el almacenamiento y registra su enlace en la
// base de datos) y la asigna al producto (PUT /catalog/products/:id/photos), igual que el panel.
export const MAX_PHOTOS = 8;
const FILE = /^(?<slug>[a-z0-9]+(?:-[a-z0-9]+)*)-(?<order>\d{1,2})\.(?<ext>jpe?g|png|webp)$/i;
const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

// "bota-andes-2.jpg" → { slug: 'bota-andes', order: 2 }; cualquier otro nombre se ignora (null).
export function parseName(name) {
  const match = FILE.exec(name);
  if (!match?.groups) return null;
  const { slug, order, ext } = match.groups;
  return { name, slug: slug.toLowerCase(), order: Number(order), type: TYPES[ext.toLowerCase()] };
}

// Agrupa los archivos por producto, en orden (la primera foto es la principal), hasta 8.
export function groupBySlug(names) {
  const groups = new Map();
  for (const file of names.map(parseName).filter(Boolean)) {
    groups.set(file.slug, [...(groups.get(file.slug) ?? []), file]);
  }
  for (const [slug, files] of groups) {
    groups.set(slug, files.sort((a, b) => a.order - b.order).slice(0, MAX_PHOTOS));
  }
  return groups;
}

// Qué se hace con cada producto: subir, o saltarlo con el motivo (no existe, ya tiene fotos).
export function plan(groups, products, { force = false } = {}) {
  const bySlug = new Map(products.map((product) => [product.slug, product]));
  return [...groups].map(([slug, files]) => {
    const product = bySlug.get(slug);
    if (!product) return { slug, files, skip: 'no existe ese producto' };
    if (product.photos.length > 0 && !force) return { slug, files, skip: 'ya tiene fotos (usa --force)' };
    return { slug, files, product };
  });
}

// Cómo se identifica la llamada: con el token de la API (directo) o con la cookie y el Origin del panel
// (`ctx.headers`, ver loginPanel). El panel exige el Origin en las subidas multipart.
const authOf = (ctx) => ctx.headers ?? { Authorization: `Bearer ${ctx.token}` };

const json = (ctx, body) => ({
  headers: { ...authOf(ctx), 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

async function ok(response, what) {
  if (response.ok) return response.json();
  throw new Error(`${what}: HTTP ${response.status} ${await response.text()}`);
}

export async function login({ api, fetcher, email, password }) {
  const response = await fetcher(`${api}/auth/login`, { method: 'POST', ...json({}, { email, password }) });
  return (await ok(response, 'Inicio de sesión')).accessToken;
}

// Entrada por el panel (la API no se abre a internet): el panel guarda el token en una cookie y reenvía a la
// API las rutas de catálogo e imágenes. Devuelve las cabeceras para las demás llamadas, con `api` = `<panel>/api`.
export async function loginPanel({ panel, fetcher, email, password }) {
  const origin = new URL(panel).origin;
  const response = await fetcher(`${origin}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ email, password }),
  });
  await ok(response, 'Inicio de sesión en el panel');
  const cookie = (response.headers.getSetCookie?.() ?? []).map((line) => line.split(';')[0]).join('; ');
  if (!cookie) throw new Error('El panel no devolvió la sesión');
  return { api: `${origin}/api`, headers: { Cookie: cookie, Origin: origin } };
}

// Cierra la sesión que abrió la carga, para no dejar una abierta en cada corrida. Por el panel: POST /api/logout;
// directo: POST /auth/logout. Si falla lanza el error; quien la llama decide qué hacer (el script solo avisa).
export async function logout(ctx) {
  const { api, fetcher } = ctx;
  const path = ctx.headers ? '/logout' : '/auth/logout';
  const response = await fetcher(`${api}${path}`, { method: 'POST', ...json(ctx, { everywhere: false }) });
  if (!response.ok) throw new Error(`Cierre de sesión: HTTP ${response.status} ${await response.text()}`);
}

export async function listProducts(ctx) {
  const { api, fetcher } = ctx;
  const response = await fetcher(`${api}/catalog/products?pageSize=100`, { headers: authOf(ctx) });
  return (await ok(response, 'Listado de productos')).items;
}

export async function uploadPhoto(ctx, file, bytes, alt) {
  const { api, fetcher } = ctx;
  const form = new FormData();
  form.set('file', new Blob([bytes], { type: file.type }), file.name);
  form.set('alt', alt);
  const response = await fetcher(`${api}/media`, { method: 'POST', headers: authOf(ctx), body: form });
  return (await ok(response, `Subida de ${file.name}`)).id;
}

// `photos` es `[{ mediaId, color }]`; color `null` = la foto vale para todos los colores.
export async function setPhotos(ctx, productId, photos) {
  const { api, fetcher } = ctx;
  const response = await fetcher(`${api}/catalog/products/${productId}/photos`, { method: 'PUT', ...json(ctx, { photos }) });
  return ok(response, 'Asignación de fotos');
}

// Sube las fotos de un producto en orden y las asigna de una vez (si algo falla no queda a medias asignado).
export async function applyPlan(ctx, item, read) {
  const { product, files } = item;
  const photos = [];
  for (const [index, file] of files.entries()) {
    const mediaId = await uploadPhoto(ctx, file, await read(file.name), `${product.name}, foto ${index + 1}`);
    photos.push({ mediaId, color: file.color ?? null });
  }
  await setPhotos(ctx, product.id, photos);
  return photos.length;
}
