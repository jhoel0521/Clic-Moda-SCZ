import { caseBoardReaderContract } from './case-board.reader.contract.js';
import { makeInMemoryCaseBoard } from './in-memory-case-board.js';

caseBoardReaderContract('fake en memoria', () => makeInMemoryCaseBoard());
