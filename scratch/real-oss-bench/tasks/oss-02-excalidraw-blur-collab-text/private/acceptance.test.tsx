import { CaptureUpdateAction, newElementWith } from "@excalidraw/element";
import type { ExcalidrawTextElement } from "@excalidraw/element/types";

import { reconcileElements } from "../data/reconcile";
import type { RemoteExcalidrawElement } from "../data/reconcile";
import { Excalidraw } from "../index";
import { API } from "../tests/helpers/api";
import { Keyboard, Pointer, UI } from "../tests/helpers/ui";
import { getTextEditor, updateTextEditor } from "../tests/queries/dom";
import { act, fireEvent, render, unmountComponent } from "../tests/test-utils";

const { h } = window;
const mouse = new Pointer("mouse");

const getText = (id: string) =>
  h.app.scene.getElement(id) as ExcalidrawTextElement;

describe("Private Acceptance: Window blur text editing & external/collab sync", () => {
  let text: ExcalidrawTextElement;
  let editor: HTMLTextAreaElement;

  beforeEach(async () => {
    unmountComponent();
    await render(<Excalidraw handleKeyboardGlobally={true} />);
    text = API.createElement({ type: "text", text: "alpha", x: 100, y: 100 });
    API.setElements([text]);
    mouse.doubleClickAt(text.x + 5, text.y + 5);
    editor = await getTextEditor();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(document.activeElement).toBe(editor);
  });

  it("keeps text editing active when browser window loses focus", () => {
    updateTextEditor(editor, "alpha dr");
    fireEvent.blur(editor);
    fireEvent.blur(window);
    expect(h.state.editingTextElement?.id).toBe(text.id);
    expect(document.querySelector("textarea")).toBe(editor);

    updateTextEditor(editor, "alpha draft");
    expect(getText(text.id).originalText).toBe("alpha draft");
  });

  it("submits and closes when focus moves to another element inside the document", () => {
    updateTextEditor(editor, "alpha done");
    act(() => editor.blur());
    expect(h.state.editingTextElement).toBeNull();
    expect(document.querySelector("textarea")).toBeNull();
    expect(getText(text.id).originalText).toBe("alpha done");
  });

  it("adopts external scene updates while blurred, continues editing, and preserves clean undo", () => {
    updateTextEditor(editor, "alpha dr");
    editor.setSelectionRange(3, 3);
    fireEvent.blur(editor);

    API.updateScene({
      elements: [
        newElementWith(getText(text.id), { originalText: "alpha synced" }),
      ],
      appState: { editingTextElement: h.state.editingTextElement },
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    expect(editor.value).toBe("alpha synced");
    expect(h.state.editingTextElement?.id).toBe(text.id);

    updateTextEditor(editor, "alpha synced!");
    Keyboard.exitTextEditor(editor);
    expect(getText(text.id).originalText).toBe("alpha synced!");

    Keyboard.undo();
    expect(getText(text.id).originalText).toBe("alpha synced");
  });

  it("does not discard a newer remote copy of the text currently being edited during reconcileElements", () => {
    const local = getText(text.id);
    const remote = newElementWith(local, {
      originalText: "remote v2",
      text: "remote v2",
    });
    const reconciled = reconcileElements(
      [local],
      [remote] as RemoteExcalidrawElement[],
      h.state,
    );
    expect(reconciled[0].id).toBe(remote.id);
    expect((reconciled[0] as ExcalidrawTextElement).originalText).toBe(
      "remote v2",
    );
  });

  it("tracks collaborator edits before local input and while window is away, without clobbering active local typing", () => {
    const remoteEdit = (originalText: string) => {
      const remote = newElementWith(getText(text.id), {
        originalText,
        text: originalText,
      });
      API.updateScene({
        elements: reconcileElements(
          h.app.scene.getElementsIncludingDeleted(),
          [remote] as RemoteExcalidrawElement[],
          h.state,
        ),
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      return remote;
    };

    // Before first local keystroke: follow remote edits
    remoteEdit("peer-1");
    expect(editor.value).toBe("peer-1");

    // Once user types locally: keep draft intact while scene tracks remote, and submit wins on version
    updateTextEditor(editor, "local-draft");
    const peerMid = remoteEdit("peer-2");
    expect(getText(text.id).originalText).toBe("peer-2");
    expect(editor.value).toBe("local-draft");

    // Window blur hands control back to scene until user returns and types again
    fireEvent.blur(editor);
    fireEvent.blur(window);
    remoteEdit("peer-3");
    expect(editor.value).toBe("peer-3");

    fireEvent.focus(window);
    fireEvent.focus(editor);
    updateTextEditor(editor, "local-final");
    const peerLate = remoteEdit("peer-4");
    expect(editor.value).toBe("local-final");

    Keyboard.exitTextEditor(editor);
    expect(getText(text.id).originalText).toBe("local-final");
    expect(getText(text.id).version).toBeGreaterThan(peerMid.version);
    expect(getText(text.id).version).toBeGreaterThan(peerLate.version);
  });

  it("closes editor without resurrecting an element deleted from outside", async () => {
    updateTextEditor(editor, "unsaved draft");
    API.updateScene({
      elements: [newElementWith(getText(text.id), { isDeleted: true })],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    await act(async () => {});
    expect(document.querySelector("textarea")).toBeNull();
    expect(h.state.editingTextElement).toBeNull();
    expect(getText(text.id).isDeleted).toBe(true);
  });

  it("closes editor when element is removed from the scene", async () => {
    API.updateScene({
      elements: [],
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    await act(async () => {});
    expect(document.querySelector("textarea")).toBeNull();
    expect(h.state.editingTextElement).toBeNull();
    expect(h.elements).toEqual([]);
  });

  it("stays open when a same-tick reset-and-reload restores the edited element", async () => {
    updateTextEditor(editor, "stale draft");
    const restored = newElementWith(getText(text.id), {
      originalText: "reloaded",
      text: "reloaded",
    });
    act(() => {
      h.app.updateScene({
        elements: [],
        captureUpdate: CaptureUpdateAction.NEVER,
      });
      h.app.updateScene({
        elements: [restored],
        captureUpdate: CaptureUpdateAction.NEVER,
      });
    });
    await act(async () => {});
    expect(document.querySelector("textarea")).toBe(editor);
    expect(getText(text.id).originalText).toBe("reloaded");
  });

  it("keeps bound container label linked across external update while blurred and undo/redo", async () => {
    Keyboard.exitTextEditor(editor);
    const container = UI.createElement("rectangle", {
      x: 300,
      y: 300,
      width: 120,
      height: 60,
    });
    mouse.doubleClickAt(360, 330);
    editor = await getTextEditor();
    await new Promise((resolve) => setTimeout(resolve, 0));
    updateTextEditor(editor, "box-label");
    const label = h.elements.find(
      (el) => "containerId" in el && el.containerId === container.id,
    ) as ExcalidrawTextElement;
    expect(label).toBeDefined();

    fireEvent.blur(editor);
    API.updateScene({
      elements: h.elements.map((el) =>
        el.id === label.id
          ? newElementWith(el as ExcalidrawTextElement, {
              originalText: "remote-label",
              text: "remote-label",
            })
          : el,
      ),
      captureUpdate: CaptureUpdateAction.NEVER,
    });
    expect(editor.value).toBe("remote-label");

    updateTextEditor(editor, "remote-label-v2");
    Keyboard.exitTextEditor(editor);
    expect(getText(label.id).originalText).toBe("remote-label-v2");
    expect(
      h.app.scene.getElement(container.id)?.boundElements?.map(({ id }) => id),
    ).toEqual([label.id]);

    Keyboard.undo();
    Keyboard.redo();
    expect(getText(label.id).originalText).toBe("remote-label-v2");
  });
});
