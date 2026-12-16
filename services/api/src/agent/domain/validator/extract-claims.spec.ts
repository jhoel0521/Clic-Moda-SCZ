import { amountToCents, extractClaims, type ProductRef } from './extract-claims.js';

const PRODUCTS: ProductRef[] = [
  { key: 'bota andes', name: 'Bota Andes', slug: 'bota-andes' },
  { key: 'botin illimani', name: 'Botín Illimani', slug: 'botin-illimani' },
];

const claimsOf = (text: string) => extractClaims(text, PRODUCTS)[0];
const values = (list: readonly { value: number }[]) => list.map((item) => item.value);

describe('montos', () => {
  it.each([
    ['cuesta Bs 349,90', 34990],
    ['cuesta 349.90 bolivianos', 34990],
    ['sale en $ 20', 2000],
    ['cuesta 300', 30000],
    ['cuesta doscientos ochenta', 28000],
    ['total: 699,80', 69980],
    ['vale Bs. 349.00', 34900],
    ['son 349 bs', 34900],
    ['cuesta Bs 1.200,50', 120050],
  ])('«%s» da el monto %d centavos', (text, cents) => {
    expect(values(claimsOf(text).amounts)).toEqual([cents]);
  });

  it('349, 349,90 y 349.90 se leen por su valor', () => {
    expect(amountToCents('349')).toBe(34900);
    expect(amountToCents('349,90')).toBe(34990);
    expect(amountToCents('349.90')).toBe(34990);
    expect(amountToCents('1.2.3')).toBeNull();
  });

  it('no parte la frase en el punto del decimal ni en «Bs.»', () => {
    expect(extractClaims('Cuesta Bs. 349.90. Hay talla 37', PRODUCTS)).toHaveLength(2);
    expect(values(extractClaims('Cuesta Bs. 349.90', PRODUCTS)[0].amounts)).toEqual([34990]);
  });
});

describe('tallas', () => {
  it.each([
    ['talla 37', [37]],
    ['talla treinta y siete', [37]],
    ['tallas 36, 37 y 38', [36, 37, 38]],
    ['nro 40', [40]],
    ['#39', [39]],
    ['qué número calzas, el 38 te queda', [38]],
  ])('«%s» da las tallas %j', (text, sizes) => {
    expect(values(claimsOf(text).sizes)).toEqual(sizes);
  });

  it('un número de 30 a 48 sin palabra de talla no es una talla', () => {
    expect(claimsOf('tienes 38 minutos').sizes).toEqual([]);
  });
});

describe('cantidades', () => {
  it.each([
    ['quedan 2', [2]],
    ['quedan dos pares', [2]],
    ['hay solo 1', [1]],
    ['tu pedido tiene 2 pares', [2]],
    ['te aparto 1 unidad', [1]],
  ])('«%s» da las cantidades %j', (text, quantities) => {
    expect(values(claimsOf(text).quantities)).toEqual(quantities);
  });

  it('«quedan pocas en talla 37» no tiene cantidad', () => {
    const claims = claimsOf('quedan pocas en talla 37');

    expect(claims.quantities).toEqual([]);
    expect(values(claims.sizes)).toEqual([37]);
  });

  it('«un par» no es una cantidad', () => {
    expect(claimsOf('te aparto un par').quantities).toEqual([]);
  });

  it('con la talla y la cantidad juntas, no mezcla una con otra', () => {
    const claims = claimsOf('talla 37 y 2 pares');

    expect(values(claims.sizes)).toEqual([37]);
    expect(values(claims.quantities)).toEqual([2]);
  });
});

describe('disponibilidad', () => {
  it.each([
    ['sí hay talla 37', 'available'],
    ['está agotada', 'out'],
    ['no hay talla 37', 'out'],
    ['quedan pocas', 'low'],
    ['las últimas', 'low'],
    ['tu pedido está apartado', 'reserved'],
    ['la talla 37 está disponible', 'available'],
  ])('«%s» afirma %s', (text, state) => {
    expect(claimsOf(text).availability).toBe(state);
  });

  it.each([['hola, buenas tardes'], ['hay que pagar primero'], ['la bota cuesta 300']])(
    '«%s» no habla de disponibilidad',
    (text) => {
      expect(claimsOf(text).availability).toBeNull();
    }
  );
});

describe('pagos', () => {
  it.each([
    ['ya confirmamos tu pago', 'confirmed'],
    ['recibimos tu pago', 'received'],
    ['recibimos tu pago, lo estamos confirmando', 'received'],
    ['tu pago ya está pagado', 'confirmed'],
  ])('«%s» afirma un pago %s', (text, claim) => {
    expect(claimsOf(text).payment).toBe(claim);
  });

  it.each([
    ['todavía no veo tu pago confirmado'],
    ['aún no recibimos tu pago'],
    ['no hemos registrado tu pago'],
    ['falta tu pago'],
    ['para confirmar tu pago envía el comprobante'],
    ['te confirmo que falta tu pago'],
  ])('«%s» no afirma un pago', (text) => {
    expect(claimsOf(text).payment).toBeNull();
  });
});

describe('ofertas', () => {
  it.each([
    ['te hago un descuento', ['descuento']],
    ['te lo dejo en 300', ['te lo dejo en']],
    ['envío gratis', ['gratis']],
    ['llévalo en 2x1', ['2x1']],
    ['hay una promoción', ['promocion']],
  ])('«%s» ofrece %j', (text, offers) => {
    expect(claimsOf(text).offers).toEqual(offers);
  });

  it('«no hacemos descuentos» no ofrece nada', () => {
    expect(claimsOf('no hacemos descuentos').offers).toEqual([]);
  });
});

describe('productos de una frase', () => {
  it('los nombra con su posición, por el nombre o por el slug', () => {
    const claims = claimsOf('La bota Andes cuesta Bs 349,90 y el botín Illimani Bs 280');

    expect(claims.products.map((mention) => mention.key)).toEqual(['bota andes', 'botin illimani']);
    expect(claims.products[0].at).toBeLessThan(claims.amounts[0].at);
    expect(claims.products[1].at).toBeGreaterThan(claims.amounts[0].at);
    expect(claimsOf('mira bota-andes').products).toHaveLength(1);
  });

  it('una sola palabra del nombre no basta', () => {
    expect(claimsOf('las botas son lindas').products).toEqual([]);
  });
});

describe('códigos, horas y fechas', () => {
  // SV «Order code and time», lado de la extracción
  it('A-0012 queda como código y 18:30 y 15/12 no dan montos, tallas ni cantidades', () => {
    const claims = claimsOf('Tu pedido A-0012 está apartado hasta las 18:30 del 15/12');

    expect(claims.codes).toEqual(['A-0012']);
    expect(claims.amounts).toEqual([]);
    expect(claims.sizes).toEqual([]);
    expect(claims.quantities).toEqual([]);
    expect(claims.unreadable).toBe(false);
  });

  it('un código de carrito no da números', () => {
    expect(claimsOf('tu código de carrito K7M2Q9XA cuesta mucho').unreadable).toBe(false);
  });
});

describe('lo ilegible', () => {
  it('una palabra de número que no forma un número, en una frase de precio', () => {
    expect(claimsOf('cuesta doscientos y algo').unreadable).toBe(true);
  });

  it('un número que no se sabe clasificar, en una frase de disponibilidad', () => {
    expect(claimsOf('hay 5 colores').unreadable).toBe(false);
    expect(claimsOf('tienes hasta las 7 para ver si hay talla').unreadable).toBe(true);
  });

  it('un número en una frase que no habla de nada relevante no molesta', () => {
    expect(claimsOf('te escribo en 5 minutos').unreadable).toBe(false);
  });
});
