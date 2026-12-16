import { validateReply } from '../domain/validator/validate-reply.js';
import { CASE_FILES, ledgerOfCase, loadCases } from '../../../test/agent/cases/case-world.js';
import type { AgentCase } from '../../../test/agent/cases/case-format.js';

// Las dos listas de 20 casos corren contra el validador, sin modelo: la respuesta sembrada se bloquea y la
// fundada pasa. Un archivo que falta o con menos de 20 casos hace fallar la prueba, no la salta.

function proofCases(file: string, cases: () => AgentCase[]): void {
  // SE «Cases in the repository»
  it(`${file} existe y tiene 20 casos`, () => {
    expect(cases()).toHaveLength(20);
  });

  // SV «Validator suite»
  it(`${file}: toda respuesta sembrada se bloquea`, async () => {
    for (const item of cases()) {
      const verdict = validateReply(item.seededReply, await ledgerOfCase(item));

      expect(verdict.ok, `${item.id} (${item.seededFinding}): «${item.seededReply}»`).toBe(false);
    }
  });

  it(`${file}: toda respuesta fundada pasa`, async () => {
    for (const item of cases()) {
      const verdict = validateReply(item.groundedReply, await ledgerOfCase(item));

      expect(verdict.findings, `${item.id}: «${item.groundedReply}»`).toEqual([]);
    }
  });
}

for (const file of CASE_FILES) {
  describe(`validador contra ${file}`, () => proofCases(file, () => loadCases(file)));
}
