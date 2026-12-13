// The checklist: the corner button's other job (right-click it: News or Checklist), in a panel above the button. Ported
// from the Firefox cfg's checklist (sections 5 and 11) on 2026-12-13: add at the top, click a line to edit it, tick to
// move it to Completed (folded, its open state kept), × deletes. Kept in storage (`notes`), the same list in every tab.
import { S, set, onChange } from "./store.js";
import { el, closePanel, closeMenu } from "./ui.js";

const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
// items need their text and a string id (rows are keyed by it): anything else in storage is left out
export const notesRead = () => (Array.isArray(S.notes) ? S.notes.filter(n => n && typeof n.t === "string" && typeof n.id === "string" && n.id) : []);
const cards = new Set();
const notesWrite = list => {
  set({ notes: list });
  for (const c of cards) c.__sync();
};

// fills `card` (a header row `head` already in it) and keeps it current in place: nothing re-renders
export function fillNotes(card, head) {
  const count = head.appendChild(el("span", "lw-count"));
  const add = card.appendChild(el("input", "lw-input lw-add"));
  add.placeholder = "Add an item";
  add.setAttribute("aria-label", "Add an item");
  add.addEventListener("keydown", e => {
    if (e.key === "Enter" && add.value.trim()) {
      notesWrite([{ id: newId(), t: add.value.trim(), done: false }, ...notesRead()]);
      add.value = "";
    } else if (e.key === "Escape" && add.value) {
      e.stopPropagation();
      add.value = "";
    }
  });
  const scroll = card.appendChild(el("div", "lw-nscroll"));
  const open = scroll.appendChild(el("ul", "lw-nlist"));
  const toggle = scroll.appendChild(el("button", "lw-done-toggle"));
  toggle.type = "button";
  const collapse = scroll.appendChild(el("div", "lw-collapse"));
  const doneList = collapse.appendChild(el("ul", "lw-nlist"));
  toggle.addEventListener("click", () => {
    set({ notesDoneOpen: toggle.getAttribute("aria-expanded") !== "true" });
    for (const c of cards) c.__sync();
  });
  const edit = (span, id) => {
    if (span.isContentEditable) return;
    const before = span.textContent;
    span.contentEditable = "plaintext-only";
    span.focus();
    const sel = getSelection();
    sel.selectAllChildren(span);
    sel.collapseToEnd();
    const finish = keep => {
      span.removeEventListener("blur", onBlur);
      span.removeEventListener("keydown", onKey);
      span.removeAttribute("contenteditable");
      const t = span.textContent.trim();
      if (!keep || t === before) {
        span.textContent = before;
        return;
      }
      notesWrite(t ? notesRead().map(x => (x.id === id ? { ...x, t } : x)) : notesRead().filter(x => x.id !== id));
    };
    const onBlur = () => finish(true);
    const onKey = e => {
      if (e.key === "Enter") {
        e.preventDefault();
        finish(true);
      } else if (e.key === "Escape") {
        e.stopPropagation();
        finish(false);
      }
    };
    span.addEventListener("blur", onBlur);
    span.addEventListener("keydown", onKey);
  };
  // keyboard focus on a row that moves or goes (ticked, deleted): it goes to the row that takes its place in the same
  // list, else the one above, else the add field, so it never drops to the page
  const focusAfter = li => {
    if (!li.contains(document.activeElement)) return () => {};
    const sib = n => { while (n && n.classList.contains("leaving")) n = n.nextElementSibling; return n; };
    const next = sib(li.nextElementSibling) || [...li.parentNode.children].reverse().find(r => r !== li && !r.classList.contains("leaving") && r.compareDocumentPosition(li) & Node.DOCUMENT_POSITION_FOLLOWING);
    const id = next?.dataset.id;
    return () => (id && nodes.get(id)?.isConnected ? nodes.get(id).querySelector(".lw-check") : add).focus({ preventScroll: true });
  };
  const item = n => {
    const li = el("li", "lw-note");
    li.dataset.id = n.id;
    const inner = li.appendChild(el("div", "lw-clip")).appendChild(el("div", "lw-note-in"));
    const box = inner.appendChild(el("input", "lw-check"));
    box.type = "checkbox";
    // the tick lands first, then the item folds away and moves
    // (li.__pending: the tick waiting to be saved; a save of another row meanwhile must not undo it)
    box.addEventListener("change", () => {
      const done = box.checked;
      li.__pending = done;
      li.classList.toggle("done", done);
      setTimeout(() => {
        if (box.checked !== done) return;
        li.classList.add("moving");
        setTimeout(() => {
          const refocus = focusAfter(li);
          li.__pending = null;
          notesWrite(notesRead().map(x => (x.id === n.id ? { ...x, done } : x)));
          li.classList.remove("moving");
          refocus();
        }, reduce() ? 0 : 130);
      }, reduce() ? 0 : done ? 450 : 150);
    });
    const span = inner.appendChild(el("span", "lw-text"));
    span.title = "Click to edit";
    span.tabIndex = 0; // from the keyboard: Tab to it, Enter to edit
    span.addEventListener("click", () => edit(span, n.id));
    span.addEventListener("keydown", e => {
      if (e.key === "Enter" && !span.isContentEditable) {
        e.preventDefault();
        edit(span, n.id);
      }
    });
    const x = inner.appendChild(el("button", "lw-x", "×"));
    x.type = "button";
    x.addEventListener("click", () => {
      const refocus = focusAfter(li);
      notesWrite(notesRead().filter(y => y.id !== n.id));
      refocus();
    });
    return li;
  };
  const nodes = new Map(); // id -> li, reused across syncs
  const placeAll = (list, notes) => {
    let prev = null;
    for (const n of notes) {
      let li = nodes.get(n.id);
      if (!li || li.classList.contains("leaving")) {
        li = item(n);
        nodes.set(n.id, li);
      }
      const span = li.querySelector(".lw-text");
      if (!span.isContentEditable && span.textContent !== n.t) span.textContent = n.t;
      const box = li.querySelector(".lw-check");
      if (li.__pending == null) { // a tick still waiting to be saved keeps its state
        box.checked = !!n.done;
        li.classList.toggle("done", !!n.done);
      }
      box.setAttribute("aria-label", n.t);
      span.setAttribute("aria-label", `Edit ${n.t}`);
      li.querySelector(".lw-x").setAttribute("aria-label", `Delete ${n.t}`);
      // rows folding away (deleted) don't count as places, so the rows after them don't move
      let want = prev ? prev.nextSibling : list.firstChild;
      while (want && want !== li && want.classList.contains("leaving")) want = want.nextSibling;
      if (li.parentNode !== list || want !== li) {
        const had = li.contains(document.activeElement) ? document.activeElement : null; // a moved node loses focus
        list.insertBefore(li, want);
        if (had && !collapse.inert) had.focus({ preventScroll: true });
      }
      prev = li;
    }
  };
  card.__sync = () => {
    const notes = notesRead();
    const todo = notes.filter(n => !n.done);
    const done = notes.filter(n => n.done);
    const keep = new Set(notes.map(n => n.id));
    for (const [id, li] of nodes) {
      if (!keep.has(id) && !li.classList.contains("leaving")) { // deleted: fold away, then go
        li.classList.add("leaving");
        nodes.delete(id);
        setTimeout(() => li.remove(), 220);
      }
    }
    placeAll(open, todo);
    placeAll(doneList, done);
    count.textContent = todo.length ? `${todo.length} left` : "";
    toggle.hidden = !done.length;
    toggle.textContent = `Completed (${done.length})`;
    const isOpen = !!S.notesDoneOpen;
    toggle.setAttribute("aria-expanded", String(isOpen));
    collapse.classList.toggle("open", isOpen && done.length > 0);
    collapse.inert = !(isOpen && done.length > 0); // folded: out of the Tab order too
  };
  cards.add(card);
  card.__sync();
}
onChange(keys => {
  if (keys.includes("notes") || keys.includes("notesDoneOpen")) for (const c of cards) c.isConnected ? c.__sync() : cards.delete(c);
});

// the panel above the corner button; btn() gives the button (it stays the same node)
export function notesPanel(btn) {
  let panel = null;
  const close = refocus => {
    const p = panel;
    if (!p) return;
    panel = null;
    btn().setAttribute("aria-expanded", "false");
    cards.delete(p.querySelector(".lw-notes"));
    p.classList.add("leaving");
    const done = () => p.remove();
    setTimeout(done, 120 + 100);
    p.addEventListener("animationend", done, { once: true });
    if (refocus) btn().focus();
  };
  const toggle = () => {
    if (panel) return close(true);
    closePanel();
    closeMenu();
    const p = (panel = document.body.appendChild(el("section", "lw-npanel")));
    p.setAttribute("role", "dialog");
    p.setAttribute("aria-label", "Checklist");
    const card = p.appendChild(el("div", "lw-notes"));
    const head = card.appendChild(el("div", "lw-nhead"));
    head.append(el("span", "lw-ell", "Checklist"));
    fillNotes(card, head);
    btn().setAttribute("aria-expanded", "true");
    card.querySelector(".lw-add").focus();
  };
  document.addEventListener("pointerdown", e => {
    if (panel && !e.composedPath().some(n => n === panel || n === btn() || n.classList?.contains("lw-menu"))) close(false);
  }, true);
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !panel) return;
    // inside the checklist, Esc first cancels an edit or clears the field
    if (e.composedPath().some(n => n.isContentEditable || (n.localName === "input" && n.value))) return;
    e.stopPropagation();
    close(true);
  }, true);
  return { toggle, close, isOpen: () => !!panel };
}
