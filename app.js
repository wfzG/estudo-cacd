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

let unsubscribeNotas = null;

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
  document.getElementById("materia").value = subject;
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

function appendMessage(role, text) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  div.textContent = text;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return div;
}

geminiKeyInput.value = localStorage.getItem(GEMINI_STORAGE_KEY) || "";
updateAiStatus();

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
  const apiKey = localStorage.getItem(GEMINI_STORAGE_KEY);
  if (!apiKey) {
    appendMessage("ai", "Configure sua chave da API do Gemini na aba 'Configurações da IA' primeiro.");
    return;
  }
  const input = document.getElementById("prompt");
  const promptText = input.value.trim();
  if (!promptText) return;

  const materia = document.getElementById("materia").value;
  appendMessage("user", `[${materia}] ${promptText}`);
  input.value = "";
  const loadingMsg = appendMessage("ai", "Pensando...");

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          system_instruction: {
            parts: [{ text: `Você é um mentor especialista no CACD. Responda com rigor acadêmico, clareza e profundidade na disciplina: ${materia}.` }],
          },
          contents: [{ parts: [{ text: promptText }] }],
        }),
      }
    );
    const data = await res.json();
    loadingMsg.textContent =
      data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ||
      data?.error?.message ||
      "Sem resposta da API.";
  } catch (err) {
    loadingMsg.textContent = "Erro de conexão: " + err.message;
  }
});

document.getElementById("prompt").addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.getElementById("btn-ask").click();
});

onAuthStateChanged(auth, (user) => {
  if (unsubscribeNotas) {
    unsubscribeNotas();
    unsubscribeNotas = null;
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

  const q = query(
    collection(db, "notas"),
    where("uid", "==", user.uid),
    orderBy("criadoEm", "desc")
  );

  unsubscribeNotas = onSnapshot(q, (snap) => {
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
});