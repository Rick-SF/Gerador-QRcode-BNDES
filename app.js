const NETWORKS = [
  { ssid: "Administrativo", label: "Administrativo" },
  { ssid: "Pedagogico", label: "Pedagogico" },
  { ssid: "Visitantes", label: "Visitantes" },
];

const cardControllers = [];
let inepDataMap = new Map();
let inepSearchInput = null;
let comboWrapper = null;
let comboListEl = null;
let comboToggleBtn = null;
let inepEntries = [];
let filteredEntries = [];
let dropdownOpen = false;
let highlightedIndex = -1;
let currentInep = "";

// Monta string padrão Wi-Fi QR
function wifiPayload(ssid, password) {
  const esc = (s) =>
    String(s ?? "")
      .trim()
      .replace(/([\\;,:"])/g, "\\$1");

  const cleanSsid = esc(ssid);
  const cleanPassword = esc(password);
  return `WIFI:T:WPA;S:${cleanSsid};P:${cleanPassword};;`;
}

function clearNode(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function getCanvasFromQr(container) {
  return container.querySelector("canvas") || null;
}

function buildSsid(baseName) {
  if (!baseName) return currentInep || "";
  if (!currentInep) return baseName;
  return `${currentInep}-${baseName}`;
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(
    x + width,
    y + height,
    x + width - r,
    y + height
  );
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function createCanvasWithLabel(canvas, labelText) {
  const label = String(labelText ?? "").trim();
  const qrSize = canvas.width;
  const frameMargin = 20;
  const frameRadius = 24;
  const outline = 10;
  const hasLabel = Boolean(label);
  const labelHeight = hasLabel ? 72 : 0;
  const labelGap = hasLabel ? 14 : 0;
  const frameWidth = qrSize + frameMargin * 2;
  const totalWidth = frameWidth + outline * 2;
  const totalHeight = frameWidth + outline * 2 + labelGap + labelHeight;

  const result = document.createElement("canvas");
  result.width = totalWidth;
  result.height = totalHeight;

  const ctx = result.getContext("2d");
  ctx.fillStyle = "#0f0f16";
  ctx.fillRect(0, 0, totalWidth, totalHeight);

  const frameX = outline;
  const frameY = outline;

  ctx.save();
  drawRoundedRect(ctx, frameX, frameY, frameWidth, frameWidth, frameRadius);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 12;
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  const qrX = frameX + frameMargin;
  const qrY = frameY + frameMargin;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(canvas, qrX, qrY, qrSize, qrSize);

  if (hasLabel) {
    const labelX = frameX;
    const labelY = frameY + frameWidth + labelGap;
    ctx.save();
    drawRoundedRect(ctx, labelX, labelY, frameWidth, labelHeight, 16);
    ctx.fillStyle = "#000000";
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "#ffffff";
    ctx.font = "600 26px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, totalWidth / 2, labelY + labelHeight / 2);
  }

  return result;
}

async function copyCanvasPNGToClipboard(canvas, labelText = "") {
  if (!navigator.clipboard?.write || !window.ClipboardItem) {
    throw new Error("Clipboard de imagem não suportado neste navegador.");
  }

  const targetCanvas = createCanvasWithLabel(canvas, labelText);

  return new Promise((resolve, reject) => {
    targetCanvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error("Falha ao gerar imagem do QR."));
      try {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": blob }),
        ]);
        resolve();
      } catch (err) {
        reject(err);
      }
    }, "image/png");
  });
}

function normalizeInep(value) {
  return (value ?? "").replace(/[^\d]/g, "");
}

function setDropdownState(isOpen) {
  dropdownOpen = Boolean(isOpen && filteredEntries.length);
  if (comboWrapper) {
    comboWrapper.classList.toggle("open", dropdownOpen);
  }
  if (comboListEl) {
    comboListEl.hidden = !dropdownOpen;
  }
  if (inepSearchInput) {
    inepSearchInput.setAttribute("aria-expanded", dropdownOpen ? "true" : "false");
  }
  if (!dropdownOpen) {
    highlightDropdownItem(-1);
  }
}

function renderInepDropdown(filterText = "") {
  if (!comboListEl) return;
  const query = (filterText ?? "").trim().toLowerCase();
  const limit = 23;

  filteredEntries = inepEntries
    .filter((entry) => {
      if (!query) return true;
      return (
        entry.inep.toLowerCase().includes(query) ||
        entry.nameLower.includes(query)
      );
    })
    .slice(0, limit);

  comboListEl.innerHTML = "";

  if (!filteredEntries.length) {
    const empty = document.createElement("div");
    empty.className = "comboEmpty";
    empty.textContent = inepEntries.length
      ? "Nenhuma escola encontrada."
      : "Carregando opções...";
    comboListEl.appendChild(empty);
    return;
  }

  filteredEntries.forEach((entry, index) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "comboOption";
    btn.dataset.index = index;
    btn.innerHTML = `<strong>${entry.inep}</strong><small>${entry.name}</small>`;
    btn.addEventListener("click", () => handleInepPick(entry.inep));
    btn.addEventListener("mouseenter", () => highlightDropdownItem(index));
    comboListEl.appendChild(btn);
  });

  highlightDropdownItem(-1);
}

function highlightDropdownItem(index) {
  highlightedIndex = index;
  if (!comboListEl) return;
  const options = comboListEl.querySelectorAll(".comboOption");
  options.forEach((opt, idx) => {
    opt.classList.toggle("isActive", idx === highlightedIndex);
    if (idx === highlightedIndex) {
      opt.scrollIntoView({ block: "nearest" });
    }
  });
}

function moveHighlight(delta) {
  if (!filteredEntries.length) return;
  let next = highlightedIndex + delta;
  if (next < 0) next = filteredEntries.length - 1;
  if (next >= filteredEntries.length) next = 0;
  highlightDropdownItem(next);
}

function handleInepPick(inep) {
  applyInepSelection(inep);
  setDropdownState(false);
}

function createCard(net) {
  const card = document.createElement("article");
  card.className = "card";

  card.innerHTML = `
    <h2>${net.label}</h2>

    <div class="row">
      <label>Senha</label>
      <input type="text" placeholder="Selecione o INEP acima" autocomplete="off" />
    </div>

    <div class="qrWrap">
      <div class="qrFrame"><div class="qrTarget"></div></div>
      <div class="qrLabel">${net.label}</div>
    </div>

    <div class="actions">
      <button type="button" class="copyBtn">Copiar QR Code</button>
      <p class="copyStatus" aria-live="polite"></p>
    </div>
  `;

  const input = card.querySelector("input");

  const qrTarget = card.querySelector(".qrTarget");
  const copyBtn = card.querySelector(".copyBtn");
  const copyStatus = card.querySelector(".copyStatus");

  function render() {
    const payload = wifiPayload(buildSsid(net.ssid), input.value);
    clearNode(qrTarget);
    new QRCode(qrTarget, {
      text: payload,
      width: 210,
      height: 210,
      correctLevel: QRCode.CorrectLevel.M,
    });
  }

  const setCopyStatus = (msg) => {
    if (!copyStatus) return;
    copyStatus.textContent = msg;
  };

  const setPassword = (value) => {
    input.value = value ?? "";
    setCopyStatus("");
    render();
  };

  let manualTimer = null;
  input.addEventListener("input", () => {
    clearTimeout(manualTimer);
    manualTimer = setTimeout(() => {
      setCopyStatus("");
      render();
    }, 160);
  });

  copyBtn.addEventListener("click", async () => {
    const canvas = getCanvasFromQr(qrTarget);
    if (!canvas || !input.value) {
      setCopyStatus("Selecione um INEP para preencher a senha antes de copiar.");
      return;
    }

    setCopyStatus("Copiando QR...");
    try {
      await copyCanvasPNGToClipboard(canvas, net.label || net.ssid);
      setCopyStatus("Pronto! QR copiado para a área de transferência.");
    } catch (err) {
      setCopyStatus(
        "Não foi possível copiar neste navegador. Tente no Chrome/Edge."
      );
      console.error(err);
    }
  });

  render();

  return {
    element: card,
    setPassword,
  };
}

function parseInepBlock(block) {
  const lines = block
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines.length) return null;

  const header = lines.shift();
  const match = header.match(/^(\d+)\s*-\s*(.+)$/);
  if (!match) return null;

  const inep = match[1];
  const name = match[2];
  const passwords = {};

  for (let i = 0; i < lines.length; i++) {
    const ssidMatch = lines[i].match(/^SSID:\s*(.+)$/i);
    if (ssidMatch && lines[i + 1]) {
      const senhaMatch = lines[i + 1].match(/^Senha:\s*(.+)$/i);
      if (senhaMatch) {
        const key = ssidMatch[1].trim().toLowerCase();
        passwords[key] = senhaMatch[1].trim();
      }
      i++;
    }
  }

  return { inep, name, passwords };
}

async function loadInepData() {
  const response = await fetch("SSIDs.txt");
  if (!response.ok) {
    throw new Error("Não foi possível carregar o arquivo SSIDs.txt.");
  }

  const text = await response.text();
  const blocks = text.split(/-{5,}/g);
  const map = new Map();

  blocks.forEach((block) => {
    const parsed = parseInepBlock(block);
    if (parsed) {
      map.set(parsed.inep, parsed);
    }
  });

  return map;
}

function buildInepEntries(dataMap) {
  return Array.from(dataMap.values())
    .map((entry) => ({
      inep: entry.inep,
      name: entry.name,
      nameLower: entry.name.toLowerCase(),
    }))
    .sort((a, b) => a.inep.localeCompare(b.inep));
}

function attemptApplyFromSearch(value) {
  if (!inepDataMap || inepDataMap.size === 0) return;
  const raw = (value ?? "").trim();

  renderInepDropdown(raw);
  setDropdownState(Boolean(raw));

  if (!raw) {
    applyInepSelection("");
    return;
  }

  const normalized = normalizeInep(raw);
  const key = inepDataMap.has(raw) ? raw : normalized;

  if (inepDataMap.has(key)) {
    applyInepSelection(key);
  }
}

function applyInepSelection(inepValue) {
  const raw = (inepValue ?? "").trim();

  if (!raw) {
    currentInep = "";
    cardControllers.forEach(({ setPassword }) => setPassword(""));
    if (inepSearchInput) {
      inepSearchInput.value = "";
      delete inepSearchInput.dataset.selectedInep;
    }
    return;
  }

  const normalized = normalizeInep(raw);
  const key = inepDataMap.has(raw) ? raw : normalized;
  const info = inepDataMap.get(key);

  if (!info) {
    renderInepDropdown(raw);
    setDropdownState(true);
    return;
  }

  const display = `${key} - ${info.name}`;
  currentInep = key;
  if (inepSearchInput) {
    inepSearchInput.value = display;
    inepSearchInput.dataset.selectedInep = key;
  }

  cardControllers.forEach(({ net, setPassword }) => {
    const ssidKey = net.ssid.toLowerCase();
    const fallbackKey = net.label.toLowerCase();
    const pwd = info.passwords[ssidKey] ?? info.passwords[fallbackKey] ?? "";
    setPassword(pwd);
  });
}

async function init() {
  const root = document.getElementById("cards");
  comboWrapper = document.getElementById("inepCombo");
  inepSearchInput = document.getElementById("inepSearch");
  comboListEl = document.getElementById("inepDropdown");
  comboToggleBtn = document.getElementById("inepToggle");

  if (!root) {
    console.error("Elemento #cards não encontrado no DOM.");
    return;
  }

  NETWORKS.forEach((net) => {
    const controller = createCard(net);
    cardControllers.push({ net, setPassword: controller.setPassword });
    root.appendChild(controller.element);
  });

  if (inepSearchInput) {
    inepSearchInput.disabled = true;
    let searchTimeout = null;
    const triggerSearch = () => attemptApplyFromSearch(inepSearchInput.value);

    inepSearchInput.addEventListener("input", () => {
      clearTimeout(searchTimeout);
      searchTimeout = setTimeout(triggerSearch, 160);
    });

    inepSearchInput.addEventListener("change", triggerSearch);
    inepSearchInput.addEventListener("focus", () => {
      renderInepDropdown(inepSearchInput.value);
      if (inepEntries.length) setDropdownState(true);
    });

    inepSearchInput.addEventListener("paste", () => {
      setTimeout(triggerSearch, 0);
    });

    inepSearchInput.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (!dropdownOpen) renderInepDropdown(inepSearchInput.value);
        setDropdownState(true);
        moveHighlight(1);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (!dropdownOpen) renderInepDropdown(inepSearchInput.value);
        setDropdownState(true);
        moveHighlight(-1);
      } else if (event.key === "Enter") {
        if (dropdownOpen && highlightedIndex >= 0) {
          event.preventDefault();
          const picked = filteredEntries[highlightedIndex];
          if (picked) handleInepPick(picked.inep);
        }
      } else if (event.key === "Escape") {
        setDropdownState(false);
      }
    });
  }

  if (comboToggleBtn) {
    comboToggleBtn.disabled = true;
    comboToggleBtn.addEventListener("click", () => {
      if (dropdownOpen) {
        setDropdownState(false);
      } else {
        renderInepDropdown(inepSearchInput?.value || "");
        setDropdownState(true);
        inepSearchInput?.focus();
      }
    });
  }

  if (comboListEl) {
    comboListEl.addEventListener("mousedown", (event) => {
      event.preventDefault();
    });
  }

  if (typeof document !== "undefined") {
    document.addEventListener("click", (event) => {
      if (!comboWrapper) return;
      if (comboWrapper.contains(event.target)) return;
      setDropdownState(false);
    });
  }

  try {
    inepDataMap = await loadInepData();
    inepEntries = buildInepEntries(inepDataMap);
    renderInepDropdown(inepSearchInput?.value || "");
    if (inepSearchInput) {
      inepSearchInput.disabled = false;
      inepSearchInput.placeholder = "Digite ou cole o INEP";
    }
    if (comboToggleBtn) {
      comboToggleBtn.disabled = false;
    }
  } catch (err) {
    if (inepSearchInput) {
      inepSearchInput.disabled = true;
      inepSearchInput.placeholder = "Erro ao carregar SSIDs.txt";
    }
    if (comboToggleBtn) {
      comboToggleBtn.disabled = true;
    }
    console.error(err);
  }
}

init();
