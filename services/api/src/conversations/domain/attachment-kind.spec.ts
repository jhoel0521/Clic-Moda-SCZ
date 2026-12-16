import { attachmentKind } from './attachment-kind.js';

const bytes = (...values: number[]): Uint8Array => Uint8Array.from(values);
const ascii = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));

describe('attachmentKind', () => {
  it('reconoce JPEG, PNG, WebP y PDF por sus primeros bytes', () => {
    expect(attachmentKind(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe('image/jpeg');
    expect(attachmentKind(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe(
      'image/png'
    );
    expect(attachmentKind(bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBPVP8 ')))).toBe(
      'image/webp'
    );
    expect(attachmentKind(bytes(...ascii('%PDF-1.7\n')))).toBe('application/pdf');
  });

  // CC «Other file type» (la parte de dominio)
  it('un ejecutable (MZ) da nulo aunque el nombre diga .jpg', () => {
    expect(attachmentKind(bytes(0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0))).toBeNull();
  });

  it('un RIFF que no es WebP (un WAV) da nulo', () => {
    expect(attachmentKind(bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVEfmt ')))).toBeNull();
  });

  it('vacío o demasiado corto da nulo', () => {
    expect(attachmentKind(new Uint8Array())).toBeNull();
    expect(attachmentKind(bytes(0xff, 0xd8))).toBeNull();
  });
});
