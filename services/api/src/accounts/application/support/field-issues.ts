import {
  FieldValidationError,
  type FieldIssue,
} from '../../../shared/domain/errors/domain.error.js';

// Junta los problemas de varios campos para lanzarlos juntos en un solo FieldValidationError.
export class FieldIssues {
  private readonly found: FieldIssue[] = [];

  // Valida un campo: devuelve el valor, o null y anota sus problemas.
  take<T>(make: () => T): T | null {
    try {
      return make();
    } catch (error) {
      if (!(error instanceof FieldValidationError)) throw error;
      this.found.push(...error.issues);
      return null;
    }
  }

  throwIfAny(): void {
    if (this.found.length) throw new FieldValidationError(this.found);
  }
}
