import { initializeApp } from "https://www.gstatic.com/firebasejs/12.8.0/firebase-app.js";
import {
    getAuth,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut,
    setPersistence,
    browserLocalPersistence
} from "https://www.gstatic.com/firebasejs/12.8.0/firebase-auth.js";
import {
    getFirestore,
    collection,
    getDocs,
    getDoc,
    doc
} from "https://www.gstatic.com/firebasejs/12.8.0/firebase-firestore.js";
import {
    getStorage,
    ref,
    getDownloadURL
} from "https://www.gstatic.com/firebasejs/12.8.0/firebase-storage.js";

const INSTALLER_EMAIL = "asentaja@teras.fi";

const firebaseConfig = {
    apiKey: "AIzaSyCCvsKLQz0jtjcC8ErY3sjBrDgUIxrCv1c",
    authDomain: "terasovi-laskin.firebaseapp.com",
    projectId: "terasovi-laskin",
    storageBucket: "terasovi-laskin.firebasestorage.app",
    messagingSenderId: "121591640136",
    appId: "1:121591640136:web:6e968d40c1589e5286687d"
};

const app = initializeApp(firebaseConfig, "asennus");
const auth = getAuth(app);
const db = getFirestore(app);
const storage = getStorage(app);

const loginView = document.getElementById("loginView");
const appView = document.getElementById("appView");
const loginForm = document.getElementById("loginForm");
const loginError = document.getElementById("loginError");
const loginButton = document.getElementById("loginButton");
const logoutButton = document.getElementById("logoutButton");
const jobTitle = document.getElementById("jobTitle");
const jobNote = document.getElementById("jobNote");
const statusEl = document.getElementById("status");
const jobList = document.getElementById("jobList");
const planView = document.getElementById("planView");
const viewport = document.getElementById("viewport");
const productList = document.getElementById("productList");
const zoomIn = document.getElementById("zoomIn");
const zoomOut = document.getElementById("zoomOut");

const params = new URLSearchParams(location.search);
const jobNumber = (params.get("tyo") || "").trim();
const packageNumber = (params.get("paketti") || "").trim();

let viewScale = 1;
const pdfBytes = new Map();

function showLoginError(text) {
    loginError.hidden = !text;
    loginError.textContent = text || "";
}

function setStatus(text) {
    statusEl.hidden = !text;
    statusEl.textContent = text || "";
}

function jobDocId(job) {
    return "job_" + encodeURIComponent(job);
}

function productLabel(product) {
    const gradus = String((product && product.gradusName) || "").trim();
    const drawing = String((product && product.name) || "").trim();
    return gradus || drawing || "Nimetön";
}

function showApp() {
    loginView.hidden = true;
    appView.hidden = false;
    if (jobNumber) loadPlan(jobNumber);
    else loadJobList();
}

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showLoginError("");
    loginButton.disabled = true;
    try {
        await setPersistence(auth, browserLocalPersistence);
        await signInWithEmailAndPassword(auth, INSTALLER_EMAIL, loginForm.password.value);
        loginForm.password.value = "";
    } catch (error) {
        const code = error && error.code;
        if (code === "auth/too-many-requests") {
            showLoginError("Liian monta yritystä. Odota hetki.");
        } else {
            showLoginError("Salasana ei kelpaa.");
        }
    } finally {
        loginButton.disabled = false;
    }
});

logoutButton.addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, (user) => {
    if (user) showApp();
    else {
        appView.hidden = true;
        loginView.hidden = false;
    }
});

async function loadJobList() {
    planView.hidden = true;
    jobList.hidden = false;
    jobTitle.textContent = "Pohjapiirustukset";
    jobNote.textContent = "";
    setStatus("Haetaan työnumeroita…");
    jobList.replaceChildren();
    try {
        const snap = await getDocs(collection(db, "arkTiedostot"));
        const jobs = [];
        snap.forEach((item) => {
            const job = String((item.data() || {}).jobNumber || "").trim();
            if (job) jobs.push(job);
        });
        jobs.sort((a, b) => a.localeCompare(b, "fi", { numeric: true }));
        setStatus(jobs.length ? "" : "Ei pohjapiirustuksia.");
        jobs.forEach((job) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = job;
            button.addEventListener("click", () => {
                const url = new URL(location.href);
                url.searchParams.set("tyo", job);
                location.href = url.toString();
            });
            jobList.appendChild(button);
        });
    } catch (error) {
        console.error(error);
        setStatus(planErrorText(error));
    }
}

function planErrorText(error) {
    const code = String((error && error.code) || "");
    const message = String((error && error.message) || "");
    if (code.includes("permission-denied") || message.includes("insufficient permissions")) {
        return "Firestore esti lukemisen. Julkaise Firestore-säännöt, joissa asentaja@teras.fi saa lukea arkTiedostot-kokoelman.";
    }
    if (code.includes("storage/unauthorized") || code.includes("storage/unauthenticated")) {
        return "Storage esti PDF:n latauksen. Julkaise Storage-säännöt, joissa asentaja@teras.fi saa lukea arkTiedostot-kansion.";
    }
    if (code.includes("object-not-found")) {
        return "Pohjapiirustuksen PDF-tiedostoa ei löytynyt Storagesta.";
    }
    if (code.includes("retry-limit-exceeded") || message.includes("Failed to fetch") || message.includes("NetworkError")) {
        return "Selain esti PDF:n latauksen. Storage-bucketille pitää sallia tämän sivun osoite (CORS), muuten piirustusta ei saa auki.";
    }
    const detail = message.replace(/\s+/g, " ").trim().slice(0, 180);
    return detail ? `Pohjapiirustusta ei saatu auki. ${detail}` : "Pohjapiirustusta ei saatu auki.";
}

async function fileBytes(path) {
    if (pdfBytes.has(path)) return pdfBytes.get(path).slice();
    const url = await getDownloadURL(ref(storage, path));
    const response = await fetch(url);
    if (!response.ok) throw new Error("PDF-lataus epäonnistui (" + response.status + ")");
    const bytes = new Uint8Array(await response.arrayBuffer());
    pdfBytes.set(path, bytes);
    return bytes.slice();
}

function ensurePdfWorker() {
    const lib = window.pdfjsLib;
    if (!lib) throw new Error("PDF-kirjasto puuttuu.");
    if (!lib.GlobalWorkerOptions.workerSrc) {
        lib.GlobalWorkerOptions.workerSrc =
            "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }
}

function applyZoom(sheet) {
    sheet.style.transform = `scale(${viewScale})`;
    const scaler = sheet.parentElement;
    scaler.style.width = `${sheet.offsetWidth * viewScale}px`;
    scaler.style.height = `${sheet.offsetHeight * viewScale}px`;
}

function highlight(id) {
    document.querySelectorAll(".marker, .products button").forEach((node) => {
        node.classList.toggle("active", node.dataset.id === id);
    });
    const marker = document.querySelector(`.marker[data-id="${CSS.escape(id)}"]`);
    if (marker) marker.scrollIntoView({ block: "center", inline: "center" });
}

async function drawPage(pdf, pageNumber, markers) {
    const block = document.createElement("div");
    block.className = "page-block";
    const label = document.createElement("p");
    label.className = "page-label";
    label.textContent = `Sivu ${pageNumber}`;
    const scaler = document.createElement("div");
    const sheet = document.createElement("div");
    sheet.className = "sheet";
    const canvas = document.createElement("canvas");
    const layer = document.createElement("div");
    layer.className = "markers";
    sheet.append(canvas, layer);
    scaler.appendChild(sheet);
    block.append(label, scaler);

    const page = await pdf.getPage(pageNumber);
    const base = page.getViewport({ scale: 1 });
    const cssWidth = Math.max(280, viewport.clientWidth - 24);
    const cssScale = cssWidth / base.width;
    const pixelRatio = window.devicePixelRatio || 1;
    const viewportPdf = page.getViewport({ scale: cssScale * pixelRatio });
    canvas.width = viewportPdf.width;
    canvas.height = viewportPdf.height;
    canvas.style.width = `${cssWidth}px`;
    canvas.style.height = `${viewportPdf.height / pixelRatio}px`;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport: viewportPdf }).promise;

    markers.forEach((marker) => {
        const box = document.createElement("div");
        box.className = "marker";
        box.dataset.id = marker.id;
        box.style.left = `${marker.x * 100}%`;
        box.style.top = `${marker.y * 100}%`;
        box.style.width = `${marker.w * 100}%`;
        box.style.height = `${marker.h * 100}%`;
        const badge = document.createElement("span");
        badge.textContent = String(marker.number);
        box.appendChild(badge);
        box.addEventListener("click", () => highlight(marker.id));
        layer.appendChild(box);
    });

    viewport.appendChild(block);
    applyZoom(sheet);
    return sheet;
}

async function loadPlan(job) {
    jobList.hidden = true;
    planView.hidden = false;
    viewport.replaceChildren();
    productList.replaceChildren();
    viewScale = 1;
    jobTitle.textContent = job;
    jobNote.textContent = packageNumber
        ? `Paketti ${packageNumber}. Kaikki tämän työn tuotteet näkyvät, kunnes paketin rajaus valmistuu.`
        : "";
    setStatus("Avataan pohjapiirustusta…");
    try {
        const snap = await getDoc(doc(db, "arkTiedostot", jobDocId(job)));
        if (!snap.exists()) {
            setStatus("Tälle työnumerolle ei ole pohjapiirustusta.");
            return;
        }
        const data = snap.data() || {};
        const files = Array.isArray(data.files) ? data.files : [];
        const products = (Array.isArray(data.products) ? data.products : [])
            .map((product, index) => ({
                id: String(product.id || `p${index}`),
                number: index + 1,
                label: productLabel(product),
                file: String(product.file || ""),
                page: Number(product.page) || 1,
                x: Number(product.x) || 0,
                y: Number(product.y) || 0,
                w: Number(product.w) || 0,
                h: Number(product.h) || 0
            }));

        products.forEach((product) => {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.id = product.id;
            button.textContent = `${product.number}. ${product.label}`;
            button.addEventListener("click", () => highlight(product.id));
            productList.appendChild(button);
        });

        const byFile = new Map();
        products.forEach((product) => {
            if (!byFile.has(product.file)) byFile.set(product.file, []);
            byFile.get(product.file).push(product);
        });

        let drew = false;
        for (const file of files) {
            const markers = byFile.get(file.name) || [];
            if (!file.path || !markers.length) continue;
            setStatus("Ladataan pohjapiirustusta…");
            const bytes = await fileBytes(file.path);
            setStatus("Piirretään pohjapiirustusta…");
            ensurePdfWorker();
            const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
            const pages = [...new Set(markers.map((item) => item.page))].sort((a, b) => a - b);
            for (const pageNumber of pages) {
                await drawPage(pdf, pageNumber, markers.filter((item) => item.page === pageNumber));
                drew = true;
            }
        }
        setStatus(drew ? "" : "Pohjapiirustuksessa ei ole sijoitettuja tuotteita.");
    } catch (error) {
        console.error(error);
        setStatus(planErrorText(error));
    }
}

function changeZoom(delta) {
    viewScale = Math.min(4, Math.max(1, viewScale + delta));
    document.querySelectorAll(".sheet").forEach(applyZoom);
}

zoomIn.addEventListener("click", () => changeZoom(0.5));
zoomOut.addEventListener("click", () => changeZoom(-0.5));

let pinchStart = 0;
let pinchScale = 1;
viewport.addEventListener("touchstart", (event) => {
    if (event.touches.length !== 2) return;
    pinchStart = Math.hypot(
        event.touches[0].clientX - event.touches[1].clientX,
        event.touches[0].clientY - event.touches[1].clientY
    );
    pinchScale = viewScale;
}, { passive: true });

viewport.addEventListener("touchmove", (event) => {
    if (event.touches.length !== 2 || !pinchStart) return;
    event.preventDefault();
    const dist = Math.hypot(
        event.touches[0].clientX - event.touches[1].clientX,
        event.touches[0].clientY - event.touches[1].clientY
    );
    viewScale = Math.min(4, Math.max(1, pinchScale * (dist / pinchStart)));
    document.querySelectorAll(".sheet").forEach(applyZoom);
}, { passive: false });
