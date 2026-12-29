import {
  askPartQuestion,
  explainFailureMode,
  generateCustomTeardown,
  generateQuizQuestion,
} from "./api.js";
import { APP_KEY, DEFAULT_MODEL, OBJECTS } from "./config.js";

const $ = (id) => document.getElementById(id);

const state = {
  apiKey: null,
  model: DEFAULT_MODEL,
  objects: [...OBJECTS],
  activeObj: OBJECTS[0],
  selectedPartId: OBJECTS[0].parts[1].id,
  removedIds: new Set(),
  explodePct: 35,
  calls: 0,
  cost: 0,
  busy: false,
};

const els = {
  connect: $("polli-connect"),
  modelSelect: $("model-select"),
  costText: $("cost-text"),
  alertBar: $("alert-bar"),
  alertText: $("alert-text"),
  alertClose: $("alert-close"),
  authBanner: $("auth-banner"),
  objectTabs: $("object-tabs"),
  customForm: $("custom-form"),
  customInput: $("custom-input"),
  customBtn: $("custom-btn"),
  objTitle: $("obj-title"),
  objSub: $("obj-sub"),
  explodeRange: $("explode-range"),
  explodePct: $("explode-pct"),
  schematicSvg: $("schematic-svg"),
  customStack: $("custom-stack"),
  trayCount: $("tray-count"),
  trayChips: $("tray-chips"),
  reassembleBtn: $("reassemble-btn"),
  inspName: $("insp-name"),
  inspMaterial: $("insp-material"),
  inspRole: $("insp-role"),
  inspActions: $("insp-actions"),
  toggleRemoveBtn: $("toggle-remove-btn"),
  whatBreaksBtn: $("what-breaks-btn"),
  failureBox: $("failure-box"),
  askForm: $("ask-form"),
  askInput: $("ask-input"),
  askBtn: $("ask-btn"),
  answerBox: $("answer-box"),
  quizBtn: $("quiz-btn"),
  quizBox: $("quiz-box"),
};

function escapeHtml(s) {
  return String(s || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function showAlert(msg) {
  els.alertText.textContent = msg;
  els.alertBar.hidden = false;
}
function hideAlert() {
  els.alertBar.hidden = true;
}

function recordUsage({ calls, cost }) {
  state.calls += calls;
  state.cost += cost;
  els.costText.textContent = `${state.calls} ${state.calls === 1 ? "call" : "calls"} · $${state.cost.toFixed(4)}`;
}

function getSelectedPart() {
  return state.activeObj.parts.find((p) => p.id === state.selectedPartId) || null;
}

function renderTabs() {
  els.objectTabs.innerHTML = "";
  for (const obj of state.objects) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `obj-tab${obj.id === state.activeObj.id ? " active" : ""}`;
    btn.textContent = obj.name;
    btn.addEventListener("click", () => selectObject(obj.id));
    els.objectTabs.appendChild(btn);
  }
}

function selectObject(id) {
  const found = state.objects.find((o) => o.id === id);
  if (!found) return;
  state.activeObj = found;
  state.selectedPartId = found.parts[0]?.id || null;
  state.removedIds = new Set();
  els.failureBox.hidden = true;
  els.answerBox.hidden = true;
  els.quizBox.hidden = true;
  hideAlert();
  renderAll();
}

function drawPartShape(p) {
  const rx = p.svgType === "disc" ? p.w / 2 : 8;
  if (p.svgType === "funnel") {
    return `<polygon points="${p.x},${p.y} ${p.x + p.w},${p.y} ${p.x + p.w * 0.7},${p.y + p.h} ${p.x + p.w * 0.3},${p.y + p.h}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2"/>`;
  }
  if (p.svgType === "disc") {
    return `<ellipse cx="${p.x + p.w / 2}" cy="${p.y + p.h / 2}" rx="${rx}" ry="${p.h / 2}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2"/>`;
  }
  return `<rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="${p.svgType === "pipe" ? p.h / 2 : 8}" fill="${p.fill}" stroke="${p.stroke}" stroke-width="2"/>`;
}

function renderSchematic() {
  const obj = state.activeObj;
  els.objTitle.textContent = obj.name;
  els.objSub.textContent = obj.subtitle;
  els.explodePct.textContent = `${state.explodePct}%`;

  if (obj.isCustom) {
    els.schematicSvg.hidden = true;
    els.customStack.hidden = false;
    els.customStack.innerHTML = "";
    const gap = Math.round(6 + (state.explodePct / 100) * 18);
    els.customStack.style.gap = `${gap}px`;
    obj.parts.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `custom-part-btn${p.id === state.selectedPartId ? " is-selected" : ""}${state.removedIds.has(p.id) ? " is-removed" : ""}`;
      btn.innerHTML = `<span><strong>${escapeHtml(p.name)}</strong> — ${escapeHtml(p.material)}</span><small>LAYER ${p.layer}</small>`;
      btn.addEventListener("click", () => {
        state.selectedPartId = p.id;
        els.failureBox.hidden = true;
        els.answerBox.hidden = true;
        renderSchematic();
        renderInspector();
      });
      els.customStack.appendChild(btn);
    });
    return;
  }

  els.schematicSvg.hidden = false;
  els.customStack.hidden = true;
  const spread = (state.explodePct / 100) * 24;

  // Assembly guide lines
  const guides = `
    <line x1="300" y1="36" x2="300" y2="405" stroke="rgba(238,244,242,0.16)" stroke-dasharray="5 5" stroke-width="1.2"/>
    <text x="16" y="24" font-family="JetBrains Mono, monospace" font-size="10" fill="rgba(217,164,65,0.85)">VERIFIED ANATOMY · ${obj.parts.length} PARTS</text>
  `;

  const groups = obj.parts
    .map((p) => {
      const dy = (p.layer - 3) * spread;
      const sel = p.id === state.selectedPartId;
      const rem = state.removedIds.has(p.id);
      const labelX = p.x + p.w / 2;
      const labelY = p.y + p.h / 2 + 4;
      const short = p.name.split(" ").slice(0, 2).join(" ");
      const pillW = Math.max(96, short.length * 7.2 + 20);
      return `
        <g class="part-node${sel ? " is-selected" : ""}${rem ? " is-removed" : ""}" data-part="${p.id}" transform="translate(0, ${dy.toFixed(1)})">
          ${drawPartShape(p)}
          <rect x="${(labelX - pillW / 2).toFixed(1)}" y="${(labelY - 13).toFixed(1)}" width="${pillW.toFixed(1)}" height="20" rx="10" fill="rgba(11, 22, 21, 0.88)" stroke="rgba(238, 244, 242, 0.25)" stroke-width="1" pointer-events="none"/>
          <text x="${labelX}" y="${labelY}" text-anchor="middle" font-family="Inter, sans-serif" font-size="10" font-weight="600" fill="#eef4f2" pointer-events="none">${escapeHtml(short)}</text>
          ${sel ? `<circle cx="${p.x + p.w - 4}" cy="${p.y + 4}" r="6" fill="#e86f3d" stroke="#fff" stroke-width="1.6"/>` : ""}
        </g>
      `;
    })
    .join("");

  els.schematicSvg.innerHTML = guides + groups;
  els.schematicSvg.querySelectorAll(".part-node").forEach((node) => {
    node.addEventListener("click", () => {
      state.selectedPartId = node.dataset.part;
      els.failureBox.hidden = true;
      els.answerBox.hidden = true;
      renderSchematic();
      renderInspector();
    });
  });
}

function renderTray() {
  const removed = state.activeObj.parts.filter((p) => state.removedIds.has(p.id));
  els.trayCount.textContent = String(removed.length);
  els.reassembleBtn.hidden = removed.length === 0;
  if (removed.length === 0) {
    els.trayChips.innerHTML = `<span class="tray-empty">Click any part above to inspect or remove it onto the mat.</span>`;
    return;
  }
  els.trayChips.innerHTML = "";
  removed.forEach((p) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tray-chip";
    chip.textContent = `${p.name} ↩`;
    chip.title = "Put part back";
    chip.addEventListener("click", () => {
      state.removedIds.delete(p.id);
      renderSchematic();
      renderTray();
      renderInspector();
    });
    els.trayChips.appendChild(chip);
  });
}

function renderInspector() {
  const part = getSelectedPart();
  if (!part) {
    els.inspName.textContent = "Select a part";
    els.inspMaterial.textContent = "";
    els.inspRole.textContent = "Click any component on the exploded schematic to inspect it.";
    els.inspActions.hidden = true;
    els.askForm.hidden = true;
    return;
  }
  els.inspName.textContent = part.name;
  els.inspMaterial.textContent = `${part.material} · Layer ${part.layer}`;
  els.inspRole.textContent = part.role;
  els.inspActions.hidden = false;
  els.askForm.hidden = false;
  els.toggleRemoveBtn.textContent = state.removedIds.has(part.id) ? "Reinstall Part" : "Remove Part";
}

function renderAll() {
  renderTabs();
  renderSchematic();
  renderTray();
  renderInspector();
}

function syncConnect() {
  state.apiKey = els.connect?.apiKey || null;
  els.authBanner.hidden = Boolean(state.apiKey);
}

function init() {
  if (APP_KEY && els.connect) {
    els.connect.setAttribute("app-key", APP_KEY);
  }
  els.modelSelect.addEventListener("change", () => {
    state.model = els.modelSelect.value;
  });
  els.alertClose.addEventListener("click", hideAlert);

  els.explodeRange.addEventListener("input", () => {
    state.explodePct = Number(els.explodeRange.value);
    renderSchematic();
  });

  els.reassembleBtn.addEventListener("click", () => {
    state.removedIds.clear();
    renderSchematic();
    renderTray();
    renderInspector();
  });

  els.toggleRemoveBtn.addEventListener("click", () => {
    const part = getSelectedPart();
    if (!part) return;
    if (state.removedIds.has(part.id)) state.removedIds.delete(part.id);
    else state.removedIds.add(part.id);
    renderSchematic();
    renderTray();
    renderInspector();
  });

  els.whatBreaksBtn.addEventListener("click", async () => {
    const part = getSelectedPart();
    if (!part || state.busy) return;
    if (!state.apiKey) {
      showAlert("Connect Pollinations in the top-right first to run live failure analysis.");
      return;
    }
    hideAlert();
    state.busy = true;
    els.whatBreaksBtn.disabled = true;
    els.whatBreaksBtn.textContent = "Analyzing…";
    try {
      const removedNames = state.activeObj.parts
        .filter((p) => state.removedIds.has(p.id))
        .map((p) => p.name);
      const res = await explainFailureMode({
        apiKey: state.apiKey,
        model: state.model,
        objectName: state.activeObj.name,
        part,
        removedParts: removedNames,
        onUsage: recordUsage,
      });
      els.failureBox.hidden = false;
      els.failureBox.innerHTML = `<strong>Symptom:</strong> ${escapeHtml(res.symptom)}<br><strong>Why:</strong> ${escapeHtml(res.why)}<br><strong>Note:</strong> ${escapeHtml(res.safetyNote)}`;
    } catch (err) {
      showAlert(err.message || "Could not analyze failure mode.");
    } finally {
      state.busy = false;
      els.whatBreaksBtn.disabled = false;
      els.whatBreaksBtn.textContent = "What Breaks Without It?";
    }
  });

  els.askForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const part = getSelectedPart();
    const q = els.askInput.value.trim();
    if (!part || !q || state.busy) return;
    if (!state.apiKey) {
      showAlert("Connect Pollinations first to ask questions.");
      return;
    }
    hideAlert();
    state.busy = true;
    els.askBtn.disabled = true;
    try {
      const ans = await askPartQuestion({
        apiKey: state.apiKey,
        model: state.model,
        objectName: state.activeObj.name,
        part,
        question: q,
        onUsage: recordUsage,
      });
      els.answerBox.hidden = false;
      els.answerBox.innerHTML = `<strong>Engineer:</strong> ${escapeHtml(ans)}`;
      els.askInput.value = "";
    } catch (err) {
      showAlert(err.message || "Could not answer that question.");
    } finally {
      state.busy = false;
      els.askBtn.disabled = false;
    }
  });

  els.quizBtn.addEventListener("click", async () => {
    if (state.busy) return;
    if (!state.apiKey) {
      showAlert("Connect Pollinations first to generate a diagnostic quiz.");
      return;
    }
    hideAlert();
    state.busy = true;
    els.quizBtn.disabled = true;
    els.quizBtn.textContent = "Generating…";
    try {
      const q = await generateQuizQuestion({
        apiKey: state.apiKey,
        model: state.model,
        objectName: state.activeObj.name,
        parts: state.activeObj.parts,
        onUsage: recordUsage,
      });
      els.quizBox.hidden = false;
      els.quizBox.innerHTML = `<div><strong>${escapeHtml(q.question)}</strong></div>`;
      const exp = document.createElement("div");
      exp.className = "quiz-exp";
      exp.hidden = true;
      exp.textContent = q.explanation;

      q.options.forEach((optText, idx) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "quiz-opt";
        b.textContent = optText;
        b.addEventListener("click", () => {
          els.quizBox.querySelectorAll(".quiz-opt").forEach((other, j) => {
            other.disabled = true;
            if (j === q.correctIndex) other.classList.add("correct");
            else if (j === idx) other.classList.add("wrong");
          });
          exp.hidden = false;
        });
        els.quizBox.appendChild(b);
      });
      els.quizBox.appendChild(exp);
    } catch (err) {
      showAlert(err.message || "Could not generate quiz.");
    } finally {
      state.busy = false;
      els.quizBtn.disabled = false;
      els.quizBtn.textContent = "Generate Quiz";
    }
  });

  els.customForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = els.customInput.value.trim();
    if (name.length < 2 || state.busy) return;
    if (!state.apiKey) {
      showAlert("Connect Pollinations first to take apart a custom object.");
      return;
    }
    hideAlert();
    state.busy = true;
    els.customBtn.disabled = true;
    els.customBtn.textContent = "OPENING…";
    try {
      const obj = await generateCustomTeardown({
        apiKey: state.apiKey,
        model: state.model,
        objectName: name,
        onUsage: recordUsage,
      });
      state.objects.push(obj);
      els.customInput.value = "";
      selectObject(obj.id);
    } catch (err) {
      showAlert(err.message || "Could not generate teardown.");
    } finally {
      state.busy = false;
      els.customBtn.disabled = false;
      els.customBtn.textContent = "TAKE APART →";
    }
  });

  if (els.connect) {
    els.connect.addEventListener("change", syncConnect);
    els.connect.addEventListener("connect", syncConnect);
    els.connect.addEventListener("disconnect", syncConnect);
    customElements.whenDefined("polli-connect").then(syncConnect);
  }

  renderAll();
}

init();
