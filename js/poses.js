import { el, clear } from "./ui.js";
import { t } from "./i18n.js";

const ICON = (n) => `assets/pose_icons/${n}.png`;
const CATEGORIES = [
  ["Cool-Ink", ["PoseER0", "PhotoGroup13ER01", "PoseER02", "PoseER01"]],
  ["Charm-Ink", ["HeartER0", "PhotoGroup15ER0", "PhotoGroupER01"]],
  ["Fly-Ink", ["PhotoGroup6ER04", "DCInkling2Pose", "OTHInklin4Pose", "OTHInklin3Pose"]],
  ["Stand-Ink", [
    "PhotoGroup4ER01", "PhotoGroupER5NV", "PhotoGroupER4NV", "PhotoGroup9ER03",
    "PhotoGroup9ER01", "PhotoGroup8ER0", "PhotoGroup5ER03", "PhotoGroup5ER02"
  ]],
  ["Model-Ink", [
    "PhotoGroup9ER0", "PhotoGroup8ER03", "PhotoGroup8ER02", "PhotoGroup8ER01", "PhotoGroup5ER01",
    "PhotoGroup18ER01", "PhotoGroup18ER0", "PhotoGroup16ER0", "PhotoGroup15ER01", "ER0_SP"
  ]]
];
const erSuffix = (i) => (i === 0 ? "ER0" : `ER${String(i).padStart(2, "0")}`);
export const ALL = CATEGORIES.flatMap(([cat, ids]) =>
  ids.map((id, i) => ({ id, icon: id, category: cat, label: `${cat} ${erSuffix(i)}` })));
const byId = Object.fromEntries(ALL.map((p) => [p.id, p]));

const STEP = 15, VISIBLE = 4;

function paintDeck(deckBox, countEl, selected) {
  clear(deckBox);
  countEl.textContent = selected.length ? `${selected.length} ${t(selected.length === 1 ? "poses_one" : "poses_many")}` : t("poses_auto");
  if (!selected.length) {
    deckBox.append(el("div", { class: "edc-pose-slide edc-pose-slide-empty", style: "left:0;z-index:1" },
      el("span", { class: "edc-pose-plus" }, "+"), el("em", {}, t("poses_automatic"))));
    deckBox.style.width = "90px";
    return;
  }
  selected.slice(0, 16).forEach((id, i) => {
    const p = byId[id];
    if (!p) return;
    const pos = Math.min(i, VISIBLE);
    const deep = Math.max(0, i - VISIBLE);
    const style = [
      `left:${pos * STEP}px`,
      `z-index:${100 - i}`,
      i === 0 ? "" : `filter:brightness(${Math.max(.62, 1 - i * .07)}) blur(${deep ? Math.min(2.2, .5 + deep * .35) : 0}px)`,
      i === 0 || !deep ? "" : `opacity:${Math.max(.2, .85 - deep * .12)}`
    ].filter(Boolean).join(";");
    deckBox.append(el("div", { class: "edc-pose-slide" + (i === 0 ? " is-front" : ""), style, title: p.label },
      el("img", { src: ICON(p.icon), alt: p.label }),
      i === 0 ? el("em", {}, p.label) : null));
  });
  deckBox.style.width = `${90 + Math.min(selected.length - 1, VISIBLE) * STEP}px`;
}

function openModal(modal) {
  const overlay = el("div", { class: "edc-modal-overlay" }, modal);
  const close = () => overlay.remove();
  overlay.addEventListener("click", (e) => { if (e.target === overlay) close(); });
  document.body.append(overlay);
  return close;
}

function modalHead(title, close) {
  return el("div", { class: "edc-modal-head" },
    el("h3", {}, title),
    el("button", { class: "edc-modal-close", type: "button", "aria-label": t("poses_close"), onClick: close }, "×"));
}

export function openPoseView(selected) {
  const list = selected.map((id) => byId[id]).filter(Boolean);
  let close;
  const foot = el("div", { class: "edc-pose-foot" },
    el("span", { class: "edc-pose-footnote" }, t("poses_footnote")),
    el("button", { class: "edc-btn edc-btn-primary", type: "button", onClick: () => close() }, t("poses_close")));
  const cells = list.map((p, i) => el("div", { class: "edc-gallery-cell edc-pose-cell is-selected is-readonly" },
    el("span", { class: "edc-pose-order" }, String(i + 1)),
    el("img", { src: ICON(p.icon), alt: "" }),
    el("div", {}, p.label)));
  close = openModal(el("div", { class: "edc-modal edc-pose-modal edc-pose-modal-view", role: "dialog", "aria-modal": "true", "aria-label": t("poses_view_title") },
    modalHead(t("poses_view_title"), () => close()),
    el("div", { class: "edc-pose-bar" },
      el("p", {}, list.length > 1
        ? t("poses_view_many")
        : t("poses_view_one")),
      el("div", { class: "edc-pose-barrow" }, el("span", { class: "edc-pose-counter" }, `${list.length} / ${ALL.length}`))),
    el("div", { class: "edc-pose-scroll" }, el("div", { class: "edc-gallery-grid edc-pose-grid" }, ...cells)),
    foot));
}

export function openPosePicker(selected, onSave) {
  let draft = [...selected];
  let close;
  const count = el("span", { class: "edc-pose-counter" });
  const save = el("button", { class: "edc-btn edc-btn-primary", type: "button" }, t("poses_save"));
  const cells = new Map();
  const paint = () => {
    count.textContent = draft.length ? `${draft.length} / ${ALL.length} ${t("poses_selected_count")}` : t("poses_none");
    for (const [id, c] of cells) {
      const idx = draft.indexOf(id);
      c.classList.toggle("is-selected", idx >= 0);
      c.querySelector(".edc-pose-order").textContent = idx >= 0 ? String(idx + 1) : "";
      c.setAttribute("aria-pressed", String(idx >= 0));
    }
  };
  const cell = (p) => {
    const c = el("button", { class: "edc-gallery-cell edc-pose-cell", type: "button", "aria-pressed": "false" },
      el("span", { class: "edc-pose-order" }),
        el("img", { src: ICON(p.icon), alt: "" }),
      el("div", {}, p.label));
    c.addEventListener("click", () => {
      const i = draft.indexOf(p.id);
      if (i >= 0) draft.splice(i, 1); else draft.push(p.id);
      paint();
    });
    cells.set(p.id, c);
    return c;
  };
  const allBtn = el("button", { class: "edc-btn-link", type: "button" }, t("poses_select_all"));
  allBtn.addEventListener("click", () => { draft = draft.concat(ALL.map((p) => p.id).filter((id) => !draft.includes(id))); paint(); });
  const clearBtn = el("button", { class: "edc-btn-link", type: "button" }, t("poses_clear"));
  clearBtn.addEventListener("click", () => { draft = []; paint(); });
  save.addEventListener("click", () => { onSave(draft); close(); });
  close = openModal(el("div", { class: "edc-modal edc-pose-modal", role: "dialog", "aria-modal": "true", "aria-label": t("poses_picker_title") },
    modalHead(t("poses_picker_title"), () => close()),
    el("div", { class: "edc-pose-bar" },
      el("p", {}, t("poses_picker_intro")),
      el("div", { class: "edc-pose-barrow" }, count, el("span", { class: "edc-pose-barlinks" }, allBtn, clearBtn))),
    el("div", { class: "edc-pose-scroll" }, el("div", { class: "edc-gallery-grid edc-pose-grid" }, ...ALL.map(cell))),
    el("div", { class: "edc-pose-foot" },
      el("span", { class: "edc-pose-footnote" }, t("poses_footnote")),
      el("button", { class: "edc-btn", type: "button", onClick: () => close() }, t("poses_cancel")), save)));
  paint();
}

export function renderPoseCard({ selected, mode = "view", onChange } = {}) {
  let current = [...selected];
  const deckBox = el("div", { class: "edc-pose-deck" });
  const countEl = el("span", { class: "edc-pose-count" });
  const btn = el("button", { class: "edc-btn edc-btn-sm edc-pose-open", type: "button" },
    mode === "edit" ? t("poses_choose") : t("poses_selected"));
  const repaint = () => {
    paintDeck(deckBox, countEl, current);
    if (mode === "view") btn.disabled = !current.length;
  };
  btn.addEventListener("click", () => {
    if (mode === "edit") openPosePicker(current, (list) => { current = list; repaint(); onChange && onChange(list); });
    else openPoseView(current);
  });
  const card = el("div", { class: "edc-card edc-pose-card" },
    el("div", { class: "edc-pose-left" },
      el("div", {}, el("div", { class: "edc-section-title edc-pose-title" }, t("poses_title")), countEl),
      btn),
    el("div", { class: "edc-pose-deckwrap" }, deckBox));
  repaint();
  card.update = (list) => { current = [...list]; repaint(); };
  return card;
}
