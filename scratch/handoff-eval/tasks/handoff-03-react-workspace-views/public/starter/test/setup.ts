import { afterEach } from "bun:test";
import { Window } from "happy-dom";

const happyWindow = new Window({ url: "http://localhost/" });

const keys = [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "HTMLInputElement",
  "HTMLSelectElement",
  "HTMLButtonElement",
  "Element",
  "Node",
  "Text",
  "DocumentFragment",
  "Event",
  "CustomEvent",
  "MouseEvent",
  "KeyboardEvent",
  "MutationObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
] as const;

for (const key of keys) {
  if (!(key in globalThis)) {
    Object.defineProperty(globalThis, key, {
      value: (happyWindow as unknown as Record<string, unknown>)[key],
      configurable: true,
      writable: true,
    });
  }
}

const { cleanup } = await import("@testing-library/react");

afterEach(() => {
  cleanup();
});
