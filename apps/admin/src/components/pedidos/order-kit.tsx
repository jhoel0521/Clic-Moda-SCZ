import { fireEvent, render, screen, within } from '@testing-library/react';
import type { FakeRequest } from '../../test/fake-api';
import { flushEffects } from '../../test/clock';
import { ID } from './order-fixtures';
import OrderPage from './OrderPage';

// Ayudas comunes de las pruebas de la página del pedido.
export const show = (canOperate = true) => render(<OrderPage id={ID} canOperate={canOperate} />);
export const click = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }));
export const posts = (calls: FakeRequest[]) => calls.filter((call) => call.method !== 'GET');
export const dialog = (name: string) => within(screen.getByRole('dialog', { name }));
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

// Con el reloj falso, las promesas pendientes necesitan varias vueltas para asentarse.
export async function settleAll(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await flushEffects();
}

export const steps = () => within(screen.getByRole('region', { name: 'Dónde está el pedido' }));
