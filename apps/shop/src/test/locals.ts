// `locals` que el middleware deja en cada petición; el contenedor de Astro no lo corre, así que las
// pruebas de página los pasan a mano.
export interface TestLocals {
  ref: string | null;
  cartCount: number;
  clientIp: string | null;
}

export const testLocals = (over: Partial<TestLocals> = {}): TestLocals => ({
  ref: null,
  cartCount: 0,
  clientIp: null,
  ...over,
});
