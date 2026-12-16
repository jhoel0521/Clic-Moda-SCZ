# admin-customers Specification

## Purpose

La pantalla de clientas del panel: buscar a una clienta por nombre o WhatsApp y ver sus pedidos y su chat.

## Requirements

### Requirement: Staff search customers
`GET /customers?q=&page=` SHALL buscar clientas por nombre, sin importar mayúsculas ni tildes, o por los dígitos de su WhatsApp, 20 por página, con su nombre, WhatsApp, cantidad de pedidos, fecha del último pedido y su chat si lo tiene. Solo Gerente y Atención; Despacho MUST recibir 403.

#### Scenario: Search by name
- **WHEN** Atención busca «jose» y existe la clienta «José Pérez» con 2 pedidos
- **THEN** la ve con su WhatsApp, «2 pedidos» y la fecha del último

#### Scenario: Search by WhatsApp digits
- **WHEN** Atención busca «71234567»
- **THEN** ve a la clienta de `+59171234567`

#### Scenario: Dispatch cannot search
- **WHEN** Despacho pide `GET /customers`
- **THEN** recibe 403

### Requirement: The customers screen shows history and chat
La pantalla «Clientas» SHALL mostrar los resultados y, al abrir una clienta, sus pedidos del más nuevo al más viejo y «Ver chat» si tiene uno, que abre su caso en el tablero. Sin resultados, MUST decirlo en palabras.

#### Scenario: Open a customer
- **WHEN** Atención abre a «José Pérez»
- **THEN** ve sus 2 pedidos con su código, estado y total, y «Ver chat» abre su caso

#### Scenario: No results
- **WHEN** Atención busca «zzz»
- **THEN** ve «No hay clientas con ese nombre o WhatsApp»
