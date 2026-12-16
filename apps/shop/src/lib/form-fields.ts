import type { ApiErrorBody } from './account-api';

// Texto de un campo de formulario, recortado.
export const formText = (form: FormData, name: string): string =>
  String(form.get(name) ?? '').trim();

// Texto tal cual, sin recortar (las contraseñas).
export const formRaw = (form: FormData, name: string): string => String(form.get(name) ?? '');

// Los problemas 422 de la API por campo: el primer mensaje de cada uno.
export function issuesByField(body: unknown): Record<string, string> {
  const issues = (body as ApiErrorBody | null)?.issues ?? [];
  const found: Record<string, string> = {};
  for (const { field, message } of issues) {
    if (field && message && !(field in found)) found[field] = message;
  }
  return found;
}

// El mensaje general de un error de la API, si lo trae.
export const messageOf = (body: unknown): string | null =>
  (body as ApiErrorBody | null)?.message ?? null;
