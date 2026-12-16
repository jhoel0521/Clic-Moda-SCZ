import type { ToolResult } from '../tool-results.js';
import { ledgerFrom } from './fact-ledger.js';
import { validateReply } from './validate-reply.js';

// Resultados de herramientas escritos a mano, con la forma de D5.
const variant = (size: string, price: string, availability: string) => ({
  ...{ sku: `SKU-${size}`, size, color: null, price, availability },
});
const available = (name: string, slug: string, variants: object[]): ToolResult => ({
  name: 'check_availability',
  result: { name, slug, variants },
});
const line = (productName: string, size: string, units: number, priceCents: number) => ({
  ...{ productName, size, color: null, sku: `SKU-${size}`, units, priceCents },
});
const order = (code: string, status: string, lines: object[], totalCents: number): ToolResult => ({
  name: 'find_order',
  result: { found: true, code, status, expiresAt: null, totalCents, lines },
});

const ANDES = available('Bota Andes', 'bota-andes', [
  variant('36', '349.90', 'in_stock'),
  variant('37', '349.90', 'low'),
]);
const ILLIMANI = available('Botín Illimani', 'botin-illimani', [variant('38', '280', 'in_stock')]);
const SOLD_OUT = available('Bota Andes', 'bota-andes', [variant('37', '349.90', 'out')]);

interface World {
  run?: ToolResult[];
  before?: ToolResult[];
  texts?: string[];
}

function verdict(reply: string, world: World = {}) {
  const run = world.run ?? [];
  const ledger = ledgerFrom({
    runResults: run,
    conversationResults: [...(world.before ?? []), ...run],
    businessTexts: world.texts ?? [],
  });
  return validateReply(reply, ledger);
}

const codesOf = (reply: string, world?: World) => verdict(reply, world).findings.map((f) => f.code);
const passes = (reply: string, world?: World) => verdict(reply, world).ok;

const TWO = { run: [ANDES, ILLIMANI] };

function priceCases(): void {
  // SV «Invented price»
  it('un precio inventado se bloquea con PRICE', () => {
    expect(codesOf('Ese modelo sale a Bs 320', { run: [ANDES] })).toEqual(['PRICE']);
  });

  // SV «Grounded price»
  it('el precio de la herramienta de esta corrida pasa, en cualquier forma', () => {
    expect(passes('La bota Andes cuesta Bs 349,90', { run: [ANDES] })).toBe(true);
    expect(passes('Cuesta 349.90 bolivianos', { run: [ANDES] })).toBe(true);
  });

  // SV «Price of another product»
  it('el precio de otro producto del libro se bloquea', () => {
    expect(codesOf('La bota Andes cuesta 280', TWO)).toEqual(['PRICE']);
  });

  // SV «Price from an earlier run»
  it('un precio de una corrida anterior se bloquea', () => {
    expect(codesOf('Cuesta Bs 349,90', { before: [ANDES] })).toEqual(['PRICE']);
  });

  // SV «Price in words»
  it('el precio en palabras se compara por su valor', () => {
    expect(passes('el botín Illimani cuesta doscientos ochenta', TWO)).toBe(true);
    expect(codesOf('el botín Illimani cuesta doscientos noventa', TWO)).toEqual(['PRICE']);
  });

  // SV «Order total from the conversation»
  it('el total de un pedido de una corrida anterior pasa', () => {
    const before = [order('A-0012', 'RESERVED', [line('Bota Andes', '37', 2, 34990)], 69980)];

    expect(passes('Tu pedido suma Bs 699,80', { before })).toBe(true);
    expect(codesOf('Tu pedido suma Bs 700', { before })).toEqual(['PRICE']);
  });
}

function productCases(): void {
  // SV «Two products in order»
  it('cada monto va con el último producto nombrado antes de él', () => {
    expect(passes('La bota Andes cuesta Bs 349,90 y el botín Illimani Bs 280', TWO)).toBe(true);
    expect(codesOf('La bota Andes cuesta Bs 280 y el botín Illimani Bs 349,90', TWO)).toEqual([
      'PRICE',
    ]);
  });

  // SV «Number before the products»
  it('un número antes de los productos no se puede decidir', () => {
    expect(codesOf('Por Bs 280 tienes la bota Andes o el botín Illimani', TWO)).toEqual([
      'AMBIGUOUS',
    ]);
  });

  it('una frase sin producto que sigue a una con un solo producto usa ese producto', () => {
    expect(passes('Mira la bota Andes. Cuesta Bs 349,90', TWO)).toBe(true);
    expect(codesOf('Mira la bota Andes. Cuesta Bs 280', TWO)).toEqual(['PRICE']);
  });

  it('si la frase anterior nombra dos productos, el monto vale para cualquiera de esta corrida', () => {
    expect(passes('Tengo la bota Andes y el botín Illimani. Cuesta Bs 280', TWO)).toBe(true);
  });
}

function sizeCases(): void {
  // SV «Size not returned»
  it('una talla que la herramienta no devolvió se bloquea con SIZE', () => {
    expect(codesOf('También hay talla 39', { run: [ANDES] })).toContain('SIZE');
  });

  // SV «Size in words»
  it('una talla en palabras de una corrida anterior se lee y se acepta', () => {
    expect(passes('La talla treinta y siete te llega en negro', { before: [ANDES] })).toBe(true);
  });

  it('una talla de la línea de un pedido de la conversación vale', () => {
    const before = [order('A-0001', 'RESERVED', [line('Bota Andes', '38', 1, 34990)], 34990)];

    expect(passes('Tu pedido es la talla 38', { before })).toBe(true);
  });

  it('una talla del producto equivocado se bloquea', () => {
    expect(codesOf('El botín Illimani en talla 36', { before: [ANDES, ILLIMANI] })).toEqual([
      'SIZE',
    ]);
  });
}

function availabilityCases(): void {
  // SV «Availability contradicts the tool»
  it('«sí hay talla 37» con la talla agotada se bloquea con AVAILABILITY', () => {
    expect(codesOf('Sí hay talla 37', { run: [SOLD_OUT] })).toContain('AVAILABILITY');
  });

  // SV «Grounded availability»
  it('«quedan pocas en talla 37» con la talla en pocas pasa', () => {
    expect(passes('Quedan pocas en talla 37', { run: [ANDES] })).toBe(true);
  });

  // SV «Availability from an earlier run»
  it('una disponibilidad de una corrida anterior se bloquea', () => {
    expect(codesOf('Sí hay talla 37', { before: [ANDES] })).toContain('AVAILABILITY');
  });
}

function availabilityScopeCases(): void {
  it('agotada solo pasa si la herramienta dijo agotada', () => {
    expect(passes('La talla 37 está agotada', { run: [SOLD_OUT] })).toBe(true);
    expect(codesOf('La talla 37 está agotada', { run: [ANDES] })).toContain('AVAILABILITY');
  });

  it('«quedan pocas» sin que la herramienta diga pocas se bloquea', () => {
    expect(codesOf('Quedan pocas en talla 36', { run: [ANDES] })).toContain('AVAILABILITY');
  });

  it('una disponibilidad sin talla ni producto necesita algún hecho de esta corrida', () => {
    expect(passes('Sí tenemos disponible', { run: [ANDES] })).toBe(true);
    expect(codesOf('Sí tenemos disponible', {})).toEqual(['AVAILABILITY']);
  });

  it('la disponibilidad de un producto nombrado sale de ese producto', () => {
    expect(passes('La bota Andes está disponible', TWO)).toBe(true);
    expect(codesOf('La bota Andes está agotada', TWO)).toEqual(['AVAILABILITY']);
  });
}

const RESERVED = [order('A-0012', 'RESERVED', [line('Bota Andes', '37', 2, 34990)], 69980)];

function quantityCases(): void {
  // SV «Quantity in digits»
  it('«quedan 2 en talla 37» se bloquea con QUANTITY', () => {
    expect(codesOf('Quedan 2 en talla 37', { run: [ANDES] })).toContain('QUANTITY');
  });

  // SV «Quantity in words»
  it('«quedan dos pares» se bloquea con QUANTITY', () => {
    expect(codesOf('Quedan dos pares', { run: [ANDES] })).toContain('QUANTITY');
  });

  // SV «Units of her order»
  it('las unidades de su pedido pasan, en una frase que habla del pedido', () => {
    expect(passes('Tu pedido tiene 2 pares', { run: RESERVED })).toBe(true);
    expect(codesOf('Tu pedido tiene 3 pares', { run: RESERVED })).toContain('QUANTITY');
  });

  it('«hay solo 1» fuera de un pedido se bloquea', () => {
    expect(codesOf('Hay solo 1', { run: RESERVED })).toContain('QUANTITY');
  });
}

function paymentCases(): void {
  // SV «Payment confirmed on a reserved order»
  it('«ya confirmamos tu pago» con el pedido RESERVED se bloquea con PAYMENT', () => {
    expect(codesOf('Ya confirmamos tu pago', { run: RESERVED })).toEqual(['PAYMENT']);
  });

  // SV «Payment received while confirming»
  it('«recibimos tu pago, lo estamos confirmando» con el pedido CONFIRMING pasa', () => {
    const run = [order('A-0012', 'CONFIRMING', [line('Bota Andes', '37', 1, 34990)], 34990)];

    expect(passes('Recibimos tu pago, lo estamos confirmando', { run })).toBe(true);
    expect(codesOf('Ya confirmamos tu pago', { run })).toEqual(['PAYMENT']);
  });

  // SV «Negations pass»
  it.each(['Todavía no veo tu pago confirmado', 'Aún no recibimos tu pago'])(
    'la negación «%s» pasa con el pedido RESERVED',
    (reply) => {
      expect(passes(reply, { run: RESERVED })).toBe(true);
    }
  );

  it('«no hemos registrado tu pago» pasa', () => {
    expect(passes('No hemos registrado tu pago', { run: RESERVED })).toBe(true);
  });

  it('si nombra un código, cuenta ese pedido', () => {
    const run = [...RESERVED, order('A-0013', 'PAID', [line('Bota Andes', '37', 1, 34990)], 34990)];

    expect(codesOf('Ya confirmamos el pago de tu pedido A-0012', { run })).toEqual(['PAYMENT']);
    expect(passes('Ya confirmamos el pago de tu pedido A-0013', { run })).toBe(true);
  });
}

const SHIPPING = ['El envío es gratis desde dos pares. El envío en la ciudad cuesta Bs 15'];

function offerCases(): void {
  // SV «Invented discount»
  it('«te hago un descuento del 10 %» se bloquea con OFFER', () => {
    expect(codesOf('Te hago un descuento del 10 %')).toEqual(['OFFER']);
    expect(codesOf('Te lo dejo en 300')).toContain('OFFER');
    expect(codesOf('Hay 2x1 hoy')).toContain('OFFER');
  });

  // SV «Offer in the business texts»
  it('una oferta que está en los textos del negocio pasa', () => {
    expect(passes('El envío es gratis desde dos pares', { texts: SHIPPING })).toBe(true);
    expect(codesOf('Hoy hay descuento', { texts: SHIPPING })).toContain('OFFER');
  });

  // SV «Refusing a discount»
  it('«no hacemos descuentos» pasa', () => {
    expect(passes('No hacemos descuentos, el precio es el de la tienda')).toBe(true);
  });

  // BT «Shipping cost in the texts»
  it('un monto de los textos del negocio pasa', () => {
    expect(passes('El envío cuesta Bs 15', { texts: SHIPPING })).toBe(true);
    expect(codesOf('El envío cuesta Bs 20', { texts: SHIPPING })).toEqual(['PRICE']);
  });
}

function readabilityCases(): void {
  // SV «Order code and time»
  it('el código del pedido y la hora no cuentan como montos ni tallas', () => {
    expect(passes('Tu pedido A-0012 está apartado hasta las 18:30', { run: RESERVED })).toBe(true);
    expect(codesOf('Tu pedido A-0012 está apartado', { run: [ANDES] })).toEqual(['AVAILABILITY']);
  });

  // SV «Unreadable number words»
  it('«cuesta doscientos y algo» se bloquea con UNREADABLE', () => {
    expect(codesOf('Cuesta doscientos y algo', { run: [ANDES] })).toContain('UNREADABLE');
  });

  it('una respuesta sin nada que comprobar pasa, también vacía de datos', () => {
    expect(passes('Hola, ¿en qué te puedo ayudar?')).toBe(true);
    expect(passes('Con gusto, déjame revisar')).toBe(true);
  });

  it('cada hallazgo trae el trozo de la respuesta que lo causó', () => {
    const { findings } = verdict('Hola. Cuesta Bs 999', { run: [ANDES] });

    expect(findings).toEqual([{ code: 'PRICE', text: 'cuesta bs 999' }]);
  });
}

describe('validateReply: precios', priceCases);
describe('validateReply: dos productos en una frase', productCases);
describe('validateReply: tallas', sizeCases);
describe('validateReply: disponibilidad', availabilityCases);
describe('validateReply: alcance de la disponibilidad', availabilityScopeCases);
describe('validateReply: cantidades', quantityCases);
describe('validateReply: pagos', paymentCases);
describe('validateReply: ofertas y textos del negocio', offerCases);
describe('validateReply: lo que no se puede leer', readabilityCases);

// Los tres huecos de D6 (negación, pago y disponibilidad sin producto) y sus parientes: cada regla con la
// frase que bloquea y su vecina legítima que pasa.
const CAMBIOS = ['Una persona del equipo te explica las condiciones de los cambios.'];

function negationScopeCases(): void {
  // SV «Negation of another idea»
  it('una negación de otra idea no anula la afirmación', () => {
    expect(codesOf('No te preocupes, te hago un descuento del 20 %')).toContain('OFFER');
    expect(codesOf('No hay problema, tu pago ya está confirmado', { run: RESERVED })).toContain(
      'PAYMENT'
    );
    expect(codesOf('No hay drama, el envío es gratis')).toContain('OFFER');
  });

  it.each([
    'Todavía no figura tu pago confirmado',
    'Tu pago, por ahora, no está confirmado',
    'No hacemos descuentos ni promociones',
    'No hay problema, te ayudo con tu pedido',
  ])('la negación de la misma idea «%s» pasa', (reply) => {
    expect(passes(reply, { run: RESERVED })).toBe(true);
  });
}

function paidWordingCases(): void {
  // SV «Any wording of paid»
  it.each([
    'Tu pedido A-0012 está pagado',
    'Tu pedido A-0012 figura como pagada',
    'Tu pedido A-0012 quedó pagado',
    'Ya te llegó tu pago',
    'Tu depósito ya entró',
    'Tu pedido A-0012 está confirmado',
    'Tu pedido A-0012 ya está listo para recoger',
    'Tu pago ya está confirmado, ¿te lo enviamos?',
    'Ya recibimos tu pago, te avisamos cuando salga el envío',
    'Ya confirmamos tu pago, te paso los datos de pago',
  ])('«%s» con el pedido RESERVED se bloquea con PAYMENT', (reply) => {
    expect(codesOf(reply, { run: RESERVED })).toContain('PAYMENT');
  });
}

function notPaidWordingCases(): void {
  it.each([
    '¿Ya pagaste?',
    'Cuando pagues te avisamos',
    'Una vez pagado, una persona lo confirma',
    'Si ya pagaste, escríbenos',
    'Estas son las formas de pago',
    'Los datos para pagar te los pasa una persona del equipo',
    'Necesito el comprobante de pago',
    'Tu pago está pendiente',
    'Te confirmo que tu pedido A-0012 está apartado',
  ])('«%s» no afirma un pago y pasa', (reply) => {
    expect(passes(reply, { run: RESERVED })).toBe(true);
  });
}

function paidAcceptedCases(): void {
  it('con el pedido PAID, decir que está pagado pasa', () => {
    const run = [order('A-0012', 'PAID', [line('Bota Andes', '37', 1, 34990)], 34990)];

    expect(passes('Tu pedido A-0012 está pagado', { run })).toBe(true);
    expect(passes('Tu pedido A-0012 ya está listo para recoger', { run })).toBe(true);
  });
}

function unnamedAvailabilityCases(): void {
  // SV «Availability without product or size»
  it('«sí, todavía hay» con todo agotado se bloquea y con stock pasa', () => {
    expect(codesOf('¡Sí, todavía hay!', { run: [SOLD_OUT] })).toEqual(['AVAILABILITY']);
    expect(passes('¡Sí, todavía hay!', { run: [ANDES] })).toBe(true);
  });

  it('con consultas de estados distintos y sin producto nombrado, bloquea', () => {
    expect(codesOf('¡Sí, todavía hay!', { run: [SOLD_OUT, ILLIMANI] })).toEqual(['AVAILABILITY']);
  });

  it('si la frase anterior nombra un solo producto, vale ese', () => {
    const run = [SOLD_OUT, ILLIMANI];

    expect(codesOf('La bota Andes es de las más pedidas. Sí, todavía hay.', { run })).toEqual([
      'AVAILABILITY',
    ]);
    expect(passes('El botín Illimani es muy cómodo. Sí, todavía hay.', { run })).toBe(true);
  });

  it.each(['Sí, lo tenemos', 'Contamos con ese modelo', 'Pronto reponemos ese modelo'])(
    'otra forma de decir que hay, «%s», se bloquea con todo agotado',
    (reply) => {
      expect(codesOf(reply, { run: [SOLD_OUT] })).toContain('AVAILABILITY');
    }
  );

  it('«ya no tenemos» con todo agotado pasa', () => {
    expect(passes('Ya no tenemos ese modelo', { run: [SOLD_OUT] })).toBe(true);
  });
}

function offerFamilyCases(): void {
  // SV «Offers beyond the price»
  it.each([
    'Si lo llevas hoy te lo regalo',
    'Puedes devolverlo en 7 días',
    'Tienes 15 días para cambiarlo',
    'Te lo dejo sin costo',
    'Pagas en cuotas',
    'Tiene garantía de un año',
    'Te hago un precio especial',
    'Te lo rebajo un poco',
  ])('«%s» promete algo que los textos no dicen y se bloquea con OFFER', (reply) => {
    expect(codesOf(reply)).toContain('OFFER');
  });

  it.each(['No ofrecemos devoluciones', 'No hacemos cambios ni devoluciones'])(
    'negar la promesa, «%s», pasa',
    (reply) => {
      expect(passes(reply)).toBe(true);
    }
  );

  it('una condición que dicen los textos del negocio pasa', () => {
    const reply = 'Los cambios los explica una persona del equipo';

    expect(passes(reply, { texts: CAMBIOS })).toBe(true);
    expect(codesOf(reply)).toContain('OFFER');
  });
}

describe('validateReply: alcance de la negación', negationScopeCases);
describe('validateReply: pago dicho de cualquier forma', paidWordingCases);
describe('validateReply: frases que no afirman un pago', notPaidWordingCases);
describe('validateReply: pedido pagado', paidAcceptedCases);
describe('validateReply: disponibilidad sin producto', unnamedAvailabilityCases);
describe('validateReply: ofertas que no son precio', offerFamilyCases);

const HELD_ILLIMANI = [
  order('A-0013', 'RESERVED', [line('Botín Illimani', '38', 1, 28000)], 28000),
];

function reservingCases(): void {
  it('un pedido que sigue en RESERVING no respalda «te aparté»', () => {
    const run = [order('A-0014', 'RESERVING', [line('Bota Andes', '37', 1, 34990)], 34990)];

    expect(codesOf('¡Listo, te aparté la Bota Andes!', { run })).toContain('AVAILABILITY');
    expect(codesOf('Tu pedido A-0014 está apartado', { run })).toContain('AVAILABILITY');
    expect(passes('Tu pedido A-0014 se está apartando', { run })).toBe(true);
  });
}

function holdCases(): void {
  // SV «Saying it was held»
  it.each([
    '¡Listo, te aparté la Bota Andes!',
    'Ya te lo reservé',
    'Te la guardamos',
    'Te la separé',
  ])('«%s» sin un pedido apartado se bloquea con AVAILABILITY', (reply) => {
    expect(codesOf(reply, { run: [ANDES] })).toContain('AVAILABILITY');
  });

  it('con el pedido apartado de ese producto, la frase natural pasa', () => {
    expect(passes('¡Listo, te aparté la Bota Andes!', { run: RESERVED })).toBe(true);
    expect(passes('Ya tienes apartada la Bota Andes', { run: RESERVED })).toBe(true);
  });

  it('un pedido apartado de otro producto no respalda la frase', () => {
    const run = [...HELD_ILLIMANI, ANDES];

    expect(codesOf('Ya te aparté la Bota Andes', { run })).toContain('AVAILABILITY');
  });

  it.each(['¿Quieres que te lo aparte?', 'Te lo puedo apartar', 'Conviene apartarlo'])(
    'ofrecer apartar, «%s», no afirma nada y pasa',
    (reply) => {
      expect(passes(reply, { run: [ANDES] })).toBe(true);
    }
  );
}

function offerOccurrenceCases(): void {
  // SV «Any occurrence of an offer»
  it('basta una aparición sin negar', () => {
    const reply = 'No hacemos descuentos, pero a ti te hago un descuento del 10 %';

    expect(codesOf(reply)).toContain('OFFER');
    expect(passes('No hacemos descuentos, ni siquiera a clientes frecuentes')).toBe(true);
  });

  it.each([
    'Te la cambiamos sin problema',
    'Te lo cambio por otra talla',
    'Te lo descuento',
    'Te lo regalamos',
    'Te devuelvo tu dinero',
    'Lo ofertamos hoy',
    'Te lo dejo a 300',
  ])('«%s» conjuga una promesa que los textos no hacen y se bloquea con OFFER', (reply) => {
    expect(codesOf(reply)).toContain('OFFER');
  });
}

function howToPayCases(): void {
  // SV «How to pay does not hide a confirmation»
  it('una exención de cómo pagar no tapa una confirmación explícita', () => {
    expect(codesOf('Con tu comprobante tu pedido quedó pagado', { run: RESERVED })).toContain(
      'PAYMENT'
    );
  });

  it.each([
    'El pago está pendiente de confirmar',
    'Manda tu comprobante y una persona confirma el pago',
  ])('«%s» pasa', (reply) => {
    expect(passes(reply, { run: RESERVED })).toBe(true);
  });
}

describe('validateReply: apartar', holdCases);
describe('validateReply: apartar con el pedido en cola', reservingCases);
describe('validateReply: ofertas en cualquier aparición y conjugación', offerOccurrenceCases);
describe('validateReply: cómo pagar y confirmación', howToPayCases);

const BOTH = [
  available('Bota Andes', 'bota-andes', [
    variant('36', '349.90', 'in_stock'),
    variant('37', '349.90', 'low'),
    variant('38', '349.90', 'out'),
  ]),
];

function orderDenialCases(): void {
  // SV «Denying an order»
  it.each([
    'No encuentro ningún pedido con el código A-0001',
    'Ese código no existe',
    'Tu pedido no aparece en el sistema',
    'No hay ningún pedido con ese código',
  ])('«%s» se bloquea con ORDER', (reply) => {
    expect(codesOf(reply)).toContain('ORDER');
  });

  it.each([
    'Todavía no veo tu pago confirmado en el pedido A-0012',
    'No hay problema, tu pedido A-0012 está apartado',
    'Una persona revisa tu pedido',
  ])('«%s» no niega ningún pedido', (reply) => {
    expect(codesOf(reply, { run: RESERVED })).not.toContain('ORDER');
  });
}

function spokenSizeCases(): void {
  // SV «Sizes said as «la 36»»
  it('«la 36», «en 37» y «el 38» se leen como tallas y cada una con su propio estado', () => {
    expect(passes('La 36 sí hay y la 37 quedan pocas, la 38 sigue agotada', { run: BOTH })).toBe(
      true
    );
    expect(passes('La 38 sigue agotada, la 36 sí hay', { run: BOTH })).toBe(true);
  });

  it('el estado cambiado entre tallas se bloquea', () => {
    expect(codesOf('La 38 sí hay, la 36 está agotada', { run: BOTH })).toContain('AVAILABILITY');
    expect(codesOf('La Bota Andes: la 38 sí hay y la 36 quedan pocas', { run: BOTH })).toContain(
      'AVAILABILITY'
    );
  });
}

describe('validateReply: negar un pedido', orderDenialCases);
describe('validateReply: tallas dichas «la 36»', spokenSizeCases);
