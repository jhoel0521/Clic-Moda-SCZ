declare namespace App {
  interface Locals {
    /** Código de referencia de la visita (`?ref=`), o null. */
    ref: string | null;
    /** Pares en el carrito de la clienta (suma de unidades de la cookie `carrito`). */
    cartCount: number;
    /** IP de la clienta según el proxy (último valor de X-Forwarded-For), o null si no se conoce. */
    clientIp: string | null;
    /** Hay cookie de sesión de clienta (`cuenta`). No se comprueba con la API. */
    signedIn: boolean;
  }
}
