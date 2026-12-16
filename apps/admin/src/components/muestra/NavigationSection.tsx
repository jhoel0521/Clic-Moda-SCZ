import { Menu, MenuItem } from '../ui/menu';
import { Table, Td, Th } from '../ui/table';
import { Tabs, TabsList, TabsPanel, TabsTab } from '../ui/tabs';
import { Group, Section } from './Section';

function Tabbed() {
  return (
    <Tabs defaultValue="pendientes">
      <TabsList aria-label="Estado de los pedidos">
        <TabsTab value="pendientes">Pendientes</TabsTab>
        <TabsTab value="pagados">Pagados</TabsTab>
        <TabsTab value="entregados">Entregados</TabsTab>
      </TabsList>
      <TabsPanel value="pendientes">3 pedidos esperan el comprobante de pago.</TabsPanel>
      <TabsPanel value="pagados">5 pedidos listos para preparar.</TabsPanel>
      <TabsPanel value="entregados">12 pedidos entregados esta semana.</TabsPanel>
    </Tabs>
  );
}

function Orders() {
  return (
    <Table aria-label="Pedidos recientes">
      <thead>
        <tr>
          <Th>Pedido</Th>
          <Th>Clienta</Th>
          <Th numeric>Total</Th>
          <Th>
            <span className="sr-only">Acciones</span>
          </Th>
        </tr>
      </thead>
      <tbody>
        <Row code="VS-1042" name="Lucía Rojas" total="Bs 580" />
        <Row code="VS-1041" name="Camila Vaca" total="Bs 250" />
      </tbody>
    </Table>
  );
}

function Row({ code, name, total }: { code: string; name: string; total: string }) {
  return (
    <tr>
      <Td className="font-semibold">{code}</Td>
      <Td>{name}</Td>
      <Td numeric>{total}</Td>
      <Td className="w-16 py-1">
        <Menu label={`Más acciones del pedido ${code}`}>
          <MenuItem icon="pencil">Ver detalle</MenuItem>
          <MenuItem icon="share">Compartir</MenuItem>
          <MenuItem icon="trash" tone="danger">
            Cancelar pedido
          </MenuItem>
        </Menu>
      </Td>
    </tr>
  );
}

export default function NavigationSection() {
  return (
    <Section
      id="navegacion"
      title="Pestañas, menú y tabla"
      description="Pestañas para cambiar de vista en la misma pantalla; menú «⋯» para acciones de una fila; tabla con encabezados reales y cifras a la derecha."
    >
      <Group title="Pestañas">
        <Tabbed />
      </Group>
      <Group title="Tabla con menú de acciones">
        <Orders />
      </Group>
    </Section>
  );
}
