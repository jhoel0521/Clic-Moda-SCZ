import {
  ModelOffError,
  type LanguageModelPort,
  type ModelResponse,
} from '../../application/ports/language-model.port.js';

// El modelo apagado: toda llamada lanza `ModelOffError` y la corrida deriva con `MODEL_OFF`.
export class OffLanguageModel implements LanguageModelPort {
  async complete(): Promise<ModelResponse> {
    throw new ModelOffError();
  }
}
