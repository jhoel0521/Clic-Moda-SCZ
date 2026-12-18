import { dispatchBoardReaderContract } from './dispatch-board.reader.contract.js';
import { InMemoryDispatchBoardReader } from './in-memory-dispatch-board.reader.js';

dispatchBoardReaderContract('fake en memoria', () => {
  const reader = new InMemoryDispatchBoardReader();
  return { reader, seed: async (input) => reader.seed(input) };
});
