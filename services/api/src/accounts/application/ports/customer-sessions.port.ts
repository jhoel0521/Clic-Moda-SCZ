// Puerto de servicio externo: la sesión de la clienta en el navegador que hace la petición.
// Se usa dentro de un controlador, que es donde el paquete conoce la petición y su cookie.
export interface CustomerSessionsPort {
  // Abre la sesión de la cuenta en este navegador (y pone su cookie). Reemplaza la anterior.
  open(accountId: string): Promise<void>;
  // Le da a la sesión de este navegador un id nuevo y renueva la cookie. Devuelve el id nuevo, o
  // `null` si este navegador no tiene sesión.
  rotateCurrent(): Promise<string | null>;
  // Cierra la sesión de este navegador y borra la cookie; sin sesión no hace nada.
  closeCurrent(): Promise<void>;
  // Cierra las demás sesiones de la cuenta y deja solo la indicada.
  closeOthers(accountId: string, exceptSessionId: string): Promise<void>;
  // Cierra todas las sesiones de la cuenta.
  closeAll(accountId: string): Promise<void>;
}

export const CUSTOMER_SESSIONS = Symbol('CustomerSessionsPort');
