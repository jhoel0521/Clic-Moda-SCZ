// Publicado = producto activo, categoría activa y al menos una variante activa. Una sola definición para
// todas las consultas públicas, así el listado, el detalle, los filtros y el sitemap nunca discrepan.
// Usa los alias `p` (products) y `c` (categories).
export const PUBLISHED = `p.active AND c.active
  AND EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.active)`;
