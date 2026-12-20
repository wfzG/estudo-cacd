import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  addDoc,
  deleteDoc,
  doc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBUC7QPadJcomRK-oiGNV2Q6X7bwENWrFg",
  authDomain: "estudocacd-70e13.firebaseapp.com",
  projectId: "estudocacd-70e13",
  storageBucket: "estudocacd-70e13.firebasestorage.app",
  messagingSenderId: "1047168812419",
  appId: "1:1047168812419:web:4f678d17a365d691b062b6",
  measurementId: "G-90DXNSEBZ7",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const GEMINI_STORAGE_KEY = "estudo_cacd_gemini_key";
const RADAR_CACHE_KEY = "lexis_prep_radar_cache";

const authBox = document.getElementById("auth-box");
const appBox = document.getElementById("app-box");
const authStatus = document.getElementById("auth-status");
const userLabel = document.getElementById("user-label");
const geminiKeyInput = document.getElementById("gemini-key");
const keyStatus = document.getElementById("key-status");
const statAiBadge = document.getElementById("stat-ai-badge");
const statNotas = document.getElementById("stat-notas");
const chatMessages = document.getElementById("chat-messages");
const notasLista = document.getElementById("notas-lista");
const editaisLista = document.getElementById("editais-lista");
const editalStatusMsg = document.getElementById("edital-status-msg");
const radarStatusMsg = document.getElementById("radar-status-msg");
const radarUpdated = document.getElementById("radar-updated");
const radarSources = document.getElementById("radar-sources");

const DEFAULT_EDITAIS = [
  {
    id: "seed-cacd",
    titulo: "CACD — Concurso de Admissão à Carreira de Diplomata",
    banca: "CEBRASPE · Referência base Lexis Prep",
    status: "previsto",
    resumo: "Clique em 'Atualizar Radar com Gemini' acima para buscar as notícias e datas mais recentes na web.",
    seeded: true,
  },
];

let unsubscribeNotas = null;
let unsubscribeEditais = null;
let userEditais = [];
let aiEditais = [];
let currentEditalFilter = "todos";

try {
  const cached = JSON.parse(localStorage.getItem(RADAR_CACHE_KEY) || "null");
  if (cached && Array.isArray(cached.items)) {
    aiEditais = cached.items;
    if (cached.updatedAt) radarUpdated.textContent = `Última busca IA: ${cached.updatedAt}`;
  }
} catch {
  // ignora cache inválido
}

function updateAiStatus() {
  const hasKey = Boolean(localStorage.getItem(GEMINI_STORAGE_KEY));
  statAiBadge.textContent = hasKey ? "Gemini pronto" : "Chave pendente";
  statAiBadge.className = hasKey ? "badge" : "badge warn";
}

window.switchTab = function (tabName) {
  document.querySelectorAll(".tab-pane").forEach((el) => el.classList.add("hidden"));
  document.querySelectorAll(".nav-item").forEach((el) => el.classList.remove("active"));
  document.getElementById(`tab-${tabName}`)?.classList.remove("hidden");
  document.querySelector(`.nav-item[data-tab="${tabName}"]`)?.classList.add("active");
};

window.startSubject = function (subject) {
  const select = document.getElementById("materia");
  const exists = Array.from(select.options).some((opt) => opt.value === subject);
  if (!exists) {
    const opt = document.createElement("option");
    opt.value = subject;
    opt.textContent = subject;
    select.appendChild(opt);
  }
  select.value = subject;
  window.switchTab("tutor");
};

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => window.switchTab(btn.dataset.tab));
});

document.querySelectorAll(".quick-prompts .chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.getElementById("prompt").value = btn.dataset.prompt;
    document.getElementById("btn-ask").click();
  });
});

document.querySelectorAll(".filter-row .chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".filter-row .chip-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentEditalFilter = btn.dataset.status;
    renderEditais();
  });
});

function appendMessage(role, text) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return div;
}

async function callGemini(systemPrompt, userPrompt, useSearch = false) {
  const apiKey = localStorage.getItem(GEMINI_STORAGE_KEY);
  if (!apiKey) {
    throw new Error("Configure sua chave da API do Gemini na aba 'Configurações da IA' primeiro.");
  }

  const body = {
    system_instruction: { parts: [{ text: systemPrompt }] },
    contents: [{ parts: [{ text: userPrompt }] }],
  };
  if (useSearch) {
    body.tools = [{ google_search: {} }];
  }

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  const data = await res.json();
  if (data?.error?.message) throw new Error(data.error.message);

  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
  const chunks = data?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
  const sources = chunks
    .map((c) => c.web)
    .filter((w) => w && w.uri)
    .slice(0, 6);

  return { text, sources };
}

function statusBadge(status) {
  if (status === "aberto") return `<span class="badge">Aberto</span>`;
  if (status === "encerrado") return `<span class="badge closed">Encerrado</span>`;
  return `<span class="badge warn">A abrir / Previsto</span>`;
}

function renderEditais() {
  const all = [...aiEditais, ...userEditais, ...(aiEditais.length || userEditais.length ? [] : DEFAULT_EDITAIS)];
  const filtered =
    currentEditalFilter === "todos"
      ? all
      : all.filter((item) => item.status === currentEditalFilter);

  editaisLista.innerHTML = "";
  if (!filtered.length) {
    editaisLista.innerHTML = `<div class="card" style="color:var(--muted);">Nenhum concurso nesse filtro.</div>`;
    return;
  }

  filtered.forEach((item) => {
    const card = document.createElement("div");
    card.className = "edital-card";
    const originTag = item.fromAi ? `<span class="badge ai">IA · Web</span>` : "";
    const delBtnHtml = item.seeded || item.fromAi ? "" : `<button class="btn btn-danger" data-id="${item.id}">Excluir</button>`;
    card.innerHTML = `
      <div class="nota-head">
        <div>
          <strong>${item.titulo}</strong>
          <div style="font-size:12px;color:var(--muted);margin-top:2px;">${item.banca || "Sem banca informada"}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
          ${originTag}
          ${statusBadge(item.status)}
          ${delBtnHtml}
        </div>
      </div>
      <p style="margin:6px 0 0;font-size:14px;color:var(--text);line-height:1.5;">${item.resumo || ""}</p>
    `;
    const delBtn = card.querySelector("button[data-id]");
    if (delBtn) {
      delBtn.addEventListener("click", () => deleteDoc(doc(db, "editais", item.id)));
    }
    editaisLista.appendChild(card);
  });
}

function extractJsonArray(raw) {
  const cleaned = raw.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

document.getElementById("btn-sync-ia").addEventListener("click", async () => {
  const btn = document.getElementById("btn-sync-ia");
  const foco = document.getElementById("radar-foco").value.trim() || "CACD e principais concursos nacionais";
  btn.disabled = true;
  radarStatusMsg.textContent = "Pesquisando concursos atualizados na web com o Gemini...";
  radarSources.classList.add("hidden");

  try {
    const today = new Date().toLocaleDateString("pt-BR");
    const prompt = `Hoje é ${today}. Pesquise na web os concursos públicos no Brasil com foco em: ${foco}.
Traga pelo menos 6 concursos reais (misturando status "aberto", "previsto" e "encerrado").
Responda EXCLUSIVAMENTE com um array JSON válido, sem texto fora do JSON, neste formato:
[{"titulo":"Nome do concurso","banca":"Banca ou órgão","status":"aberto|previsto|encerrado","resumo":"Resumo curto com vagas, prazo ou situação atual."}]`;

    const { text, sources } = await callGemini(
      "Você é um radar de concursos públicos brasileiros. Use a busca na web para verificar informações atuais e retorne apenas JSON válido.",
      prompt,
      true
    );

    const parsed = extractJsonArray(text);
    if (!parsed || !parsed.length) {
      radarStatusMsg.textContent = "A IA respondeu, mas fora do formato esperado. Resposta: " + text.slice(0, 220);
      return;
    }

    aiEditais = parsed.map((item, idx) => ({
      id: `ai-${idx}`,
      titulo: item.titulo || "Concurso",
      banca: item.banca || "Órgão público",
      status: ["aberto", "previsto", "encerrado"].includes(item.status) ? item.status : "previsto",
      resumo: item.resumo || "",
      fromAi: true,
    }));

    const stamp = new Date().toLocaleString("pt-BR");
    radarUpdated.textContent = `Última busca IA: ${stamp}`;
    localStorage.setItem(RADAR_CACHE_KEY, JSON.stringify({ items: aiEditais, updatedAt: stamp }));
    radarStatusMsg.textContent = `${aiEditais.length} concursos atualizados via busca do Gemini.`;
    renderEditais();

    if (sources.length) {
      radarSources.classList.remove("hidden");
      radarSources.innerHTML =
        `<strong style="display:block;margin-bottom:6px;color:var(--gold);">Fontes consultadas pelo Gemini:</strong>` +
        sources.map((s) => `<div>• <a href="${s.uri}" target="_blank" rel="noopener noreferrer">${s.title || s.uri}</a></div>`).join("");
    }
  } catch (err) {
    radarStatusMsg.textContent = "Erro ao atualizar com IA: " + err.message;
  } finally {
    btn.disabled = false;
  }
});

geminiKeyInput.value = localStorage.getItem(GEMINI_STORAGE_KEY) || "";
updateAiStatus();
renderEditais();

document.getElementById("btn-login").addEventListener("click", async () => {
  authStatus.textContent = "Autenticando...";
  try {
    await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
    authStatus.textContent = "";
  } catch (err) {
    authStatus.textContent = "Erro ao entrar: " + err.message;
  }
});

document.getElementById("btn-register").addEventListener("click", async () => {
  authStatus.textContent = "Criando conta...";
  try {
    await createUserWithEmailAndPassword(auth, email.value.trim(), password.value);
    authStatus.textContent = "";
  } catch (err) {
    authStatus.textContent = "Erro ao cadastrar: " + err.message;
  }
});

document.getElementById("btn-logout").addEventListener("click", () => signOut(auth));

document.getElementById("btn-save-key").addEventListener("click", () => {
  localStorage.setItem(GEMINI_STORAGE_KEY, geminiKeyInput.value.trim());
  keyStatus.textContent = "Chave salva localmente com sucesso.";
  updateAiStatus();
});

document.getElementById("btn-ask").addEventListener("click", async () => {
  const input = document.getElementById("prompt");
  const promptText = input.value.trim();
  if (!promptText) return;

  const materia = document.getElementById("materia").value;
  appendMessage("user", `[${materia}] ${promptText}`);
  input.value = "";
  const loadingMsg = appendMessage("ai", "Pensando...");

  try {
    const { text } = await callGemini(
      `Você é um mentor especialista no Lexis Prep (CACD e multiconcursos). Responda com rigor acadêmico na disciplina: ${materia}.`,
      promptText,
      false
    );
    loadingMsg.textContent = text || "Sem resposta da API.";
  } catch (err) {
    loadingMsg.textContent = "Erro: " + err.message;
  }
});

document.getElementById("prompt").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("btn-ask").click();
});

document.getElementById("btn-ia-edital").addEventListener("click", async () => {
  const titulo = document.getElementById("edital-titulo").value.trim();
  const banca = document.getElementById("edital-banca").value.trim();
  const resumo = document.getElementById("edital-resumo").value.trim();
  const alvo = titulo || "CACD";

  window.switchTab("tutor");
  const pergunta = `Faça um checklist estratégico de preparação para o concurso "${alvo}" (${banca || "banca a confirmar"}). Observação: ${resumo || "sem observações"}.`;
  appendMessage("user", `[Radar de Concursos] ${pergunta}`);
  const loading = appendMessage("ai", "Analisando edital...");
  try {
    const { text } = await callGemini(
      "Você é um estrategista de concursos públicos e CACD. Seja objetivo e lembre de verificar fontes oficiais.",
      pergunta,
      true
    );
    loading.textContent = text || "Sem resposta da API.";
  } catch (err) {
    loading.textContent = "Erro: " + err.message;
  }
});

document.getElementById("btn-multi-plano").addEventListener("click", async () => {
  const alvo = document.getElementById("multi-alvo").value.trim();
  if (!alvo) return;
  window.switchTab("tutor");
  const pergunta = `Monte um plano de estudo cruzado aproveitando a base do CACD para também concorrer a: ${alvo}.`;
  appendMessage("user", `[Multiconcursos] ${pergunta}`);
  const loading = appendMessage("ai", "Montando plano...");
  try {
    const { text } = await callGemini(
      "Você é um mentor de preparação cruzada para CACD e multiconcursos.",
      pergunta,
      false
    );
    loading.textContent = text || "Sem resposta da API.";
  } catch (err) {
    loading.textContent = "Erro: " + err.message;
  }
});

onAuthStateChanged(auth, (user) => {
  if (unsubscribeNotas) {
    unsubscribeNotas();
    unsubscribeNotas = null;
  }
  if (unsubscribeEditais) {
    unsubscribeEditais();
    unsubscribeEditais = null;
  }

  if (!user) {
    authBox.classList.remove("hidden");
    appBox.classList.add("hidden");
    return;
  }

  authBox.classList.add("hidden");
  appBox.classList.remove("hidden");
  userLabel.textContent = user.email;
  if (window.lucide) window.lucide.createIcons();

  document.getElementById("btn-save-nota").onclick = async () => {
    const texto = document.getElementById("nota-texto").value.trim();
    if (!texto) return;
    await addDoc(collection(db, "notas"), {
      uid: user.uid,
      materia: document.getElementById("nota-materia").value,
      texto,
      criadoEm: serverTimestamp(),
    });
    document.getElementById("nota-texto").value = "";
  };

  document.getElementById("btn-save-edital").onclick = async () => {
    const titulo = document.getElementById("edital-titulo").value.trim();
    if (!titulo) {
      editalStatusMsg.textContent = "Informe o nome do concurso.";
      return;
    }
    await addDoc(collection(db, "editais"), {
      uid: user.uid,
      titulo,
      banca: document.getElementById("edital-banca").value.trim(),
      status: document.getElementById("edital-status").value,
      resumo: document.getElementById("edital-resumo").value.trim(),
      criadoEm: serverTimestamp(),
    });
    document.getElementById("edital-titulo").value = "";
    document.getElementById("edital-banca").value = "";
    document.getElementById("edital-resumo").value = "";
    editalStatusMsg.textContent = "Edital salvo no Firestore.";
  };

  const qNotas = query(
    collection(db, "notas"),
    where("uid", "==", user.uid),
    orderBy("criadoEm", "desc")
  );
  unsubscribeNotas = onSnapshot(qNotas, (snap) => {
    statNotas.textContent = snap.size;
    notasLista.innerHTML = "";
    snap.forEach((d) => {
      const data = d.data();
      const card = document.createElement("div");
      card.className = "nota-item";
      card.innerHTML = `
        <div class="nota-head">
          <span class="nota-tag">${data.materia || "Geral"}</span>
          <button class="btn btn-danger" data-id="${d.id}">Excluir</button>
        </div>
        <div style="font-size:14px;line-height:1.6;white-space:pre-wrap;">${data.texto}</div>
      `;
      card.querySelector("button").addEventListener("click", () => deleteDoc(doc(db, "notas", d.id)));
      notasLista.appendChild(card);
    });
  });

  const qEditais = query(
    collection(db, "editais"),
    where("uid", "==", user.uid),
    orderBy("criadoEm", "desc")
  );
  unsubscribeEditais = onSnapshot(qEditais, (snap) => {
    userEditais = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderEditais();
  });
});