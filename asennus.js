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

let focusMode = false;
let focusProducts = [];
let focusFiles = [];
let activeProduct = null;
let activePage = null;
let pageBox = { w: 1, h: 1 };
let cameraEl = null;
let ringEl = null;
let focusView = null;
let renderedView = null;
let renderToken = 0;
let paintGeneration = 0;
let renderTimer = 0;
let renderTask = null;
const pdfDocs = new Map();
const pointers = new Map();
let gesture = null;

function productNames(product) {
    const names = [];
    const add = (value) => {
        const name = String(value || "").trim();
        if (name && !names.includes(name)) names.push(name);
    };
    add(product.gradusName);
    (Array.isArray(product.gradusNames) ? product.gradusNames : []).forEach(add);
    add(product.name);
    return names;
}

function mapProduct(product, index) {
    return {
        id: String(product.id || `p${index}`),
        number: index + 1,
        label: productLabel(product),
        names: productNames(product),
        file: String(product.file || ""),
        page: Number(product.page) || 1,
        x: Number(product.x) || 0,
        y: Number(product.y) || 0,
        w: Number(product.w) || 0,
        h: Number(product.h) || 0
    };
}

function copyView(view) {
    return view ? { left: view.left, top: view.top, worldW: view.worldW, worldH: view.worldH } : null;
}

function viewportSize() {
    const rect = viewport.getBoundingClientRect();
    return { vw: Math.max(rect.width, 1), vh: Math.max(rect.height, 1) };
}

function pageFit(vw, vh) {
    const aspect = vw / vh;
    let worldW = pageBox.w;
    let worldH = worldW / aspect;
    if (worldH < pageBox.h) {
        worldH = pageBox.h;
        worldW = worldH * aspect;
    }
    return {
        left: (pageBox.w - worldW) / 2,
        top: (pageBox.h - worldH) / 2,
        worldW,
        worldH
    };
}

function nameBox(product) {
    return {
        x: product.x * pageBox.w,
        y: product.y * pageBox.h,
        w: Math.max(product.w * pageBox.w, 4),
        h: Math.max(product.h * pageBox.h, 4)
    };
}

function clampView(view) {
    const next = copyView(view);
    next.left = Math.max(-next.worldW * 0.8, Math.min(pageBox.w - next.worldW * 0.2, next.left));
    next.top = Math.max(-next.worldH * 0.8, Math.min(pageBox.h - next.worldH * 0.2, next.top));
    return next;
}

function focusForProduct(product) {
    const box = nameBox(product);
    const size = viewportSize();
    const aspect = size.vw / size.vh;
    const fit = pageFit(size.vw, size.vh);
    let worldH = Math.max(24, Math.min(box.h, box.w) / 0.1, box.h / 0.4, box.w / (aspect * 0.4));
    if (worldH > fit.worldH) worldH = fit.worldH;
    const worldW = worldH * aspect;
    return clampView({
        left: box.x + box.w / 2 - worldW / 2,
        top: box.y + box.h / 2 - worldH / 2,
        worldW,
        worldH
    });
}

function zoomAround(view, factor, fx, fy) {
    const anchorX = view.left + fx * view.worldW;
    const anchorY = view.top + fy * view.worldH;
    const fit = pageFit(viewportSize().vw, viewportSize().vh);
    let worldH = view.worldH / factor;
    worldH = Math.max(24, Math.min(fit.worldH, worldH));
    const worldW = worldH * (view.worldW / view.worldH);
    return clampView({
        left: anchorX - fx * worldW,
        top: anchorY - fy * worldH,
        worldW,
        worldH
    });
}

function placeRing() {
    if (!ringEl || !activeProduct || !renderedView) return;
    const box = nameBox(activeProduct);
    ringEl.style.left = `${(box.x - renderedView.left) / renderedView.worldW * 100}%`;
    ringEl.style.top = `${(box.y - renderedView.top) / renderedView.worldH * 100}%`;
    ringEl.style.width = `${box.w / renderedView.worldW * 100}%`;
    ringEl.style.height = `${box.h / renderedView.worldH * 100}%`;
}

function applyPreviewTransform() {
    if (!cameraEl || !renderedView || !focusView) return;
    const size = viewportSize();
    const x = (renderedView.left - focusView.left) * size.vw / focusView.worldW;
    const y = (renderedView.top - focusView.top) * size.vh / focusView.worldH;
    cameraEl.style.transform =
        `translate(${x}px, ${y}px) scale(${renderedView.worldW / focusView.worldW}, ${renderedView.worldH / focusView.worldH})`;
}

function scheduleFocusRender() {
    applyPreviewTransform();
    clearTimeout(renderTimer);
    const view = copyView(focusView);
    const generation = ++paintGeneration;
    renderTimer = setTimeout(() => paintFocus(view, generation), 120);
}

async function paintFocus(view, generation) {
    if (!activePage || !cameraEl || generation !== paintGeneration) return;
    const size = viewportSize();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const canvasW = Math.max(1, Math.round(size.vw * dpr));
    const canvasH = Math.max(1, Math.round(size.vh * dpr));
    const scale = canvasW / view.worldW;
    if (!Number.isFinite(scale) || scale <= 0) return;
    if (renderTask && typeof renderTask.cancel === "function") {
        try { renderTask.cancel(); } catch (error) { /* edellinen piirto saa keskeytyä */ }
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvasW, canvasH);
    try {
        const task = activePage.render({
            canvasContext: context,
            viewport: activePage.getViewport({ scale: 1 }),
            transform: [scale, 0, 0, scale, -view.left * scale, -view.top * scale]
        });
        renderTask = task;
        await task.promise;
        if (renderTask === task) renderTask = null;
        if (generation !== paintGeneration) return;
        cameraEl.replaceChildren(canvas, ringEl);
        cameraEl.style.transform = "";
        renderedView = view;
        placeRing();
        setStatus("");
    } catch (error) {
        if (error && error.name === "RenderingCancelledException") return;
        console.error(error);
        setStatus(planErrorText(error));
    }
}

async function pdfFor(fileName) {
    if (pdfDocs.has(fileName)) return pdfDocs.get(fileName);
    const file = focusFiles.find((item) => item.name === fileName);
    if (!file || !file.path) throw new Error("Pohjapiirustuksen PDF-tiedostoa ei löytynyt Storagesta.");
    setStatus("Ladataan pohjapiirustusta…");
    const bytes = await fileBytes(file.path);
    ensurePdfWorker();
    const pdf = await window.pdfjsLib.getDocument({ data: bytes }).promise;
    pdfDocs.set(fileName, pdf);
    return pdf;
}

async function selectProduct(id) {
    const product = focusProducts.find((item) => item.id === id);
    if (!product) return;
    activeProduct = product;
    document.querySelectorAll(".products button").forEach((node) => {
        node.classList.toggle("active", node.dataset.id === id);
    });
    renderToken += 1;
    const token = renderToken;
    const generation = ++paintGeneration;
    clearTimeout(renderTimer);
    setStatus("Piirretään pohjapiirustusta…");
    try {
        const pdf = await pdfFor(product.file);
        if (token !== renderToken) return;
        activePage = await pdf.getPage(product.page);
        if (token !== renderToken) return;
        const base = activePage.getViewport({ scale: 1 });
        pageBox = { w: base.width, h: base.height };
        focusView = focusForProduct(product);
        renderedView = null;
        if (cameraEl) cameraEl.style.transform = "";
        await paintFocus(focusView, generation);
    } catch (error) {
        if (token !== renderToken) return;
        console.error(error);
        setStatus(planErrorText(error));
    }
}

function beginFocus(products, files) {
    focusMode = true;
    focusProducts = products;
    focusFiles = files;
    viewport.classList.add("is-focus");
    viewport.replaceChildren();
    cameraEl = document.createElement("div");
    cameraEl.className = "camera";
    ringEl = document.createElement("div");
    ringEl.className = "ring";
    cameraEl.appendChild(ringEl);
    viewport.appendChild(cameraEl);
    productList.replaceChildren();
    products.forEach((product) => {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.id = product.id;
        button.textContent = `${product.number}. ${product.label}`;
        button.addEventListener("click", () => selectProduct(product.id));
        productList.appendChild(button);
    });
    selectProduct(products[0].id);
}

async function loadPlan(job) {
    jobList.hidden = true;
    planView.hidden = false;
    viewport.replaceChildren();
    viewport.classList.remove("is-focus");
    productList.replaceChildren();
    viewScale = 1;
    focusMode = false;
    activeProduct = null;
    renderToken += 1;
    jobTitle.textContent = job;
    jobNote.textContent = packageNumber ? `Paketti ${packageNumber}` : "";
    setStatus("Avataan pohjapiirustusta…");
    try {
        const snap = await getDoc(doc(db, "arkTiedostot", jobDocId(job)));
        if (!snap.exists()) {
            setStatus("Tälle työnumerolle ei ole pohjapiirustusta.");
            return;
        }
        const data = snap.data() || {};
        const files = Array.isArray(data.files) ? data.files : [];
        let products = (Array.isArray(data.products) ? data.products : []).map(mapProduct);

        if (packageNumber) {
            const packages = data.packages;
            const names = packages && Array.isArray(packages[packageNumber]) ? packages[packageNumber] : null;
            if (!names) {
                setStatus("Tämän paketin tuotelistaa ei ole vielä pohjapiirustuksessa.");
                return;
            }
            const allowed = new Set(names.map((name) => String(name || "").trim()).filter(Boolean));
            const order = new Map([...allowed].map((name, index) => [name, index]));
            products = products.filter((product) => product.names.some((name) => allowed.has(name)));
            products.sort((a, b) => {
                const rank = (product) => Math.min(...product.names.map((name) => order.has(name) ? order.get(name) : 9999));
                return rank(a) - rank(b);
            });
            products.forEach((product, index) => { product.number = index + 1; });
            if (!products.length) {
                setStatus("Tässä paketissa ei ole pohjapiirustukseen merkittyjä tuotteita.");
                return;
            }
            beginFocus(products, files);
            return;
        }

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
    if (focusMode && focusView) {
        scheduleFocusRenderView(zoomAround(focusView, delta > 0 ? 1.35 : 1 / 1.35, 0.5, 0.5));
        return;
    }
    viewScale = Math.min(4, Math.max(1, viewScale + delta));
    document.querySelectorAll(".sheet").forEach(applyZoom);
}

function scheduleFocusRenderView(view) {
    focusView = view;
    scheduleFocusRender();
}

zoomIn.addEventListener("click", () => changeZoom(0.5));
zoomOut.addEventListener("click", () => changeZoom(-0.5));

function pointerFraction(x, y) {
    const rect = viewport.getBoundingClientRect();
    return {
        fx: Math.min(1, Math.max(0, (x - rect.left) / rect.width)),
        fy: Math.min(1, Math.max(0, (y - rect.top) / rect.height))
    };
}

viewport.addEventListener("pointerdown", (event) => {
    if (!focusMode || !focusView) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    viewport.setPointerCapture(event.pointerId);
    const points = [...pointers.values()];
    if (points.length === 2) {
        const mid = pointerFraction((points[0].x + points[1].x) / 2, (points[0].y + points[1].y) / 2);
        gesture = {
            type: "pinch",
            dist: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y),
            fx: mid.fx,
            fy: mid.fy,
            view: copyView(focusView)
        };
    } else if (points.length === 1) {
        gesture = { type: "pan", id: event.pointerId, x: event.clientX, y: event.clientY, view: copyView(focusView) };
    }
});

viewport.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId) || !gesture) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointers.values()];
    if (gesture.type === "pinch" && points.length >= 2) {
        event.preventDefault();
        const dist = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
        if (!gesture.dist) return;
        scheduleFocusRenderView(zoomAround(gesture.view, dist / gesture.dist, gesture.fx, gesture.fy));
        return;
    }
    if (gesture.type === "pan" && gesture.id === event.pointerId) {
        event.preventDefault();
        const view = copyView(gesture.view);
        const size = viewportSize();
        view.left -= (event.clientX - gesture.x) * view.worldW / size.vw;
        view.top -= (event.clientY - gesture.y) * view.worldH / size.vh;
        scheduleFocusRenderView(clampView(view));
    }
}, { passive: false });

function endPointer(event) {
    pointers.delete(event.pointerId);
    if (pointers.size === 0) gesture = null;
    else if (pointers.size === 1 && focusView) {
        const point = [...pointers.entries()][0];
        gesture = { type: "pan", id: point[0], x: point[1].x, y: point[1].y, view: copyView(focusView) };
    }
}

viewport.addEventListener("pointerup", endPointer);
viewport.addEventListener("pointercancel", endPointer);
