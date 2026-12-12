import { UIController } from '../../js/game/ui-controller.js';

// Rendering-only tests replace refs after construction; real focus behavior has
// separate DOM-contract tests in modal-focus.test.mjs and browser acceptance.
export function createUiControllerFixture() {
  const previous = globalThis.document;
  globalThis.document = { activeElement: null, querySelectorAll: () => [], getElementById: () => null, addEventListener() {} };
  try { return new UIController(); }
  finally { globalThis.document = previous; }
}
