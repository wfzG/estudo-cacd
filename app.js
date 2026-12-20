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

const authBox = document.getElementById("auth-box");
const appBox = document.getElementById("app-box");
const authStatus = document.getElementById("auth-status");
const userLabel = document.getElementById("user-label");
const geminiKeyInput = document.getElementById("gemini-key");
const aiOutput = document.getElementById("ai-output");
const notasLista = document.getElementById("notas-lista");

const GEMINI_STORAGE_KEY = "estudo_cacd_gemini_key";
geminiKeyInput.value = localStorage.getItem(GEMINI_STORAGE_KEY) || "";

let unsubscribeNotas = null;

document.getElementById("btn-login").addEventListener("click", async () => {
  authStatus.textContent = "Entrando...";
  try {
    await signInWithEmailAndPassword(auth, email.value, password.value);
    authStatus.textContent = "";
  } catch (err) {
    authStatus.textContent = err.message;
  }
});

document.getElementById("btn-register").addEventListener("click", async () => {
  authStatus.textContent = "Criando conta...";
  try {
    await createUserWithEmailAndPassword(auth, email.value, password.value);
    authStatus.textContent = "";
  } catch (err) {
    authStatus.textContent = err.message;
  }
});

document.getElementById("btn-logout").addEventListener("click", () => signOut(auth));

document.getElementById("btn-save-key").addEventListener("click", () => {
  localStorage.setItem(GEMINI_STORAGE_KEY, geminiKeyInput.value.trim());
  alert("Chave salva apenas neste navegador.");
});

document.getElementById("btn-ask").addEventListener("click", async () => {
  const apiKey = localStorage.getItem(GEMINI_STORAGE_KEY);
  if (!apiKey) {
    aiOutput.textContent = "Salve sua chave da API do Gemini acima primeiro.";
    return;
  }
  const materia = document.getElementById("materia").value;
  const promptText = document.getElementById("prompt").value.trim();
  if (!promptText) return;

  aiOutput.textContent = "Consultando o Gemini...";
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: `Você é um mentor especialista no CACD. Responda com rigor acadêmico na disciplina: ${materia}.` }],
        },
        contents: [{ parts: [{ text: promptText }] }],
      }),
    }
  );
  const data = await res.json();
  aiOutput.textContent =
    data?.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ||
    data?.error?.message ||
    "Sem resposta.";
});

onAuthStateChanged(auth, (user) => {
  if (unsubscribeNotas) {
    unsubscribeNotas();
    unsubscribeNotas = null;
  }

  if (!user) {
    authBox.classList.remove("hidden");
    appBox.style.display = "none";
    return;
  }

  authBox.classList.add("hidden");
  appBox.style.display = "grid";
  userLabel.textContent = `Logado como: ${user.email}`;

  document.getElementById("btn-save-nota").onclick = async () => {
    const texto = document.getElementById("nota-texto").value.trim();
    if (!texto) return;
    await addDoc(collection(db, "notas"), {
      uid: user.uid,
      materia: document.getElementById("materia").value,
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
    notasLista.innerHTML = "";
    snap.forEach((doc) => {
      const d = doc.data();
      const div = document.createElement("div");
      div.className = "nota";
      div.innerHTML = `<strong>${d.materia || "Geral"}</strong><p style="margin: 4px 0 0;">${d.texto}</p>`;
      notasLista.appendChild(div);
    });
  });
});