// Global state
let currentCalculator = '';
let mergeMode = false;
let frozenFirstResult = null;
let lastRawResult = null;
let mergeCount = 0;
let mergeLiveCommitted = false;
let settings = {
    gapOption: 8,
    paneCount: 1,
    kickPlateEnabled: true,
    sealThresholdEnabled: false,
    umpioviEnabled: false,
    umpivasikkaEnabled: false
};
const calculatorInputCache = {};

// Firebase state
let firebaseInitialized = false;
let currentUser = null;
let isAdmin = false;
let isCoordinator = false;
let isWarehouseUser = false;
let formulaSetsUnsubscribe = null;
let mitatStateUnsubscribe = null;
let mitatInputsUnsubscribe = null;
let mitatStateLoaded = false;
let lastKnownJobCount = -1;
let tuotantoJobCopyDone = false;
let paketitIndexUnsubscribe = null;
let kokoonpanijatUnsubscribe = null;
let kokoonpanijatLoaded = false;
let maaliVarastoUnsubscribe = null;
let maaliVarastoLoaded = false;
let maaliVarastoApplyingRemote = false;
let maaliVarastoSyncQueued = false;
let lasilistaVarastoUnsubscribe = null;
let lasilistaVarastoLoaded = false;
let lasilistaVarastoApplyingRemote = false;
let lasilistaVarastoSyncQueued = false;
let lapivientiUnsubscribe = null;
let lapivientiLoaded = false;
let lapivientiApplyingRemote = false;
let lapivientiCloudReady = false;
let lapivientiSyncQueued = false;
let lapivientiSyncing = false;
let lapivientiSyncAttempts = 0;
let lapivientiPendingOps = [];
let paketitIndexJobs = [];
let paketitIndexLoaded = false;
let paketitIndexCopyDone = false;
const paketitJobCache = new Map();
const PAKETIT_HEADER_LIMIT = 300;
const PAKETIT_JOB_CACHE_LIMIT = 50;
const PAKETIT_PREFETCH_COUNT = 10;
let pendingJobDeepLink = null;
let skipNextPaketitViewReload = false;
// Työnumero → Firestore-dokumentin ID. Dokumentti-ID on pysyvä eikä sitä
// johdeta työnumerosta kirjoituksissa; kartta täyttyy snapshoteista ja hauista.
const mitatJobDocIds = new Map();
// Viimeksi active-snapshotista localStorageen kirjoitettu tuotenimijoukko.
// Puuttuva avain = työ ei ole ladattuna (kokonaan pakattu arkisto).
const loadedActiveItemNames = new Map();
const pendingJobSyncs = new Set();
const jobSyncChains = new Map();
let koeStateLoaded = false;
let koeJobsPrimed = false;
let lastKnownKoeJobCount = -1;
let koeJobsUnsubscribe = null;
let koeAsetuksetUnsubscribe = null;
let koeKapasiteettiUnsubscribe = null;
let koeAjoitusUnsubscribe = null;
let koePaketitIndexUnsubscribe = null;
let koePaketitIndexJobs = [];
let koeAsetuksetLoaded = false;
let koeKapasiteettiLoaded = false;
let koeAjoitusLoaded = false;
let koeApplyingShared = false;
let lastKoeAsetukset = null;
let lastKoeKapasiteetti = null;
let lastKoeAjoitus = null;
const koeJobDocIds = new Map();
const pendingKoeSyncs = new Set();
const koeSyncChains = new Map();
const KOE_DEPARTMENTS = ['saha', 'hitsaus', 'maalaus', 'kokoonpano'];

let deepLinkHighlightTimer = null;
let tuotantoDisplayMode = 'katselu';
let isTuotantoContentView = false;
let isLapivientiView = false;
let isMateriaaliVarastoView = false;
let isKuormaKapasiteettiView = false;
let isYleistaulukkoView = false;
let isTuotantoketjuView = false;
let ketjuQueueFilter = null;
let ketjuPaketitReturn = false;
let selectedLapivientiWeek = null;
let lapivientiShowIdentifiers = false;
let selectedMaaliVarastoWeek = null;
let selectedLasilistaVarastoWeek = null;

// Admin email addresses
const ADMIN_EMAILS = [
    'admin@teras.fi',
    'admin@terasovi.local',
    'admin01@teras.local',
    'admin02@teras.local'
];
const COORDINATOR_EMAILS = [
    'koordinaattori@teras.fi',
    'logistiikka@teras.fi',
    'arttu@teras.fi'
];
const WAREHOUSE_EMAILS = [
    'varasto@teras.fi'
];

// ========== UTILITY FUNCTIONS ==========

// Show toast notification (textContent only — no HTML from message/title)
function showToast(message, type = 'info', title = null) {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const icons = {
        success: '✅',
        error: '❌',
        warning: '⚠️',
        info: 'ℹ️'
    };

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    // Assertive announcement for errors, polite otherwise (matches container).
    toast.setAttribute('role', type === 'error' ? 'alert' : 'status');

    const icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = icons[type] || icons.info;

    const content = document.createElement('div');
    content.className = 'toast-content';

    if (title) {
        const titleEl = document.createElement('div');
        titleEl.className = 'toast-title';
        titleEl.textContent = title;
        content.appendChild(titleEl);
    }

    const messageEl = document.createElement('div');
    messageEl.className = 'toast-message';
    messageEl.textContent = message == null ? '' : String(message);
    content.appendChild(messageEl);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'toast-close';
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Sulje ilmoitus');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => toast.remove());

    toast.appendChild(icon);
    toast.appendChild(content);
    toast.appendChild(closeBtn);
    container.appendChild(toast);

    // Auto remove after 4 seconds
    setTimeout(() => {
        toast.classList.add('hiding');
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

// Update sync status indicator
function updateSyncStatus(online) {
    const statusEl = document.getElementById('syncStatus');
    if (!statusEl) return;
    
    const indicator = statusEl.querySelector('.sync-indicator');
    const text = statusEl.querySelector('.sync-text');
    
    if (online) {
        statusEl.classList.remove('offline');
        statusEl.classList.add('online');
        indicator.textContent = '🟢';
        text.textContent = 'Online';
    } else {
        statusEl.classList.remove('online');
        statusEl.classList.add('offline');
        indicator.textContent = '🔴';
        text.textContent = 'Offline';
    }
}

// Check if user is admin
function checkIsAdmin(email) {
    return ADMIN_EMAILS.includes(email);
}

function checkIsCoordinator(email) {
    return COORDINATOR_EMAILS.includes(email);
}

function checkIsWarehouseUser(email) {
    return WAREHOUSE_EMAILS.includes(email);
}

// Wait for Firebase to be ready
function waitForFirebase() {
    return new Promise((resolve) => {
        if (window.firebaseReady) {
            resolve();
        } else {
            window.addEventListener('firebaseReady', () => resolve(), { once: true });
        }
    });
}

// ============================================
// MITAT FIREBASE SYNC HELPERS
// ============================================

function getMitatStateFromLocalStorage() {
    return {
        mittatData: JSON.parse(localStorage.getItem('mittatData') || '{}'),
        checkedMitat: JSON.parse(localStorage.getItem('checkedMitat') || '{}'),
        checkedKulmalistat: JSON.parse(localStorage.getItem('checkedKulmalistat') || '{}'),
        checkedPaneelit: JSON.parse(localStorage.getItem('checkedPaneelit') || '{}'),
        checkedSahattu: JSON.parse(localStorage.getItem('checkedSahattu') || '{}'),
        checkedHitsattu: JSON.parse(localStorage.getItem('checkedHitsattu') || '{}'),
        checkedMaalattu: JSON.parse(localStorage.getItem('checkedMaalattu') || '{}'),
        doneMitat: JSON.parse(localStorage.getItem('doneMitat') || '{}'),
        packedMitat: JSON.parse(localStorage.getItem('packedMitat') || '{}'),
        packedPackageNumbers: JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}'),
        sahaKarryt: JSON.parse(localStorage.getItem('sahaKarryt') || '{}'),
        hiddenMitatItems: JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}'),
        mittatNotes: JSON.parse(localStorage.getItem('mittatNotes') || '{}'),
        packedTimestamps: JSON.parse(localStorage.getItem('packedTimestamps') || '{}'),
        jobBlocks: JSON.parse(localStorage.getItem('jobBlocks') || '{}'),
        itemBlocks: JSON.parse(localStorage.getItem('itemBlocks') || '{}'),
        jobShipDates: JSON.parse(localStorage.getItem('jobShipDates') || '{}')
    };
}

function applyMitatStateToLocalStorage(state) {
    localStorage.setItem('mittatData', JSON.stringify(state.mittatData || {}));
    localStorage.setItem('checkedMitat', JSON.stringify(state.checkedMitat || {}));
    localStorage.setItem('checkedKulmalistat', JSON.stringify(state.checkedKulmalistat || {}));
    localStorage.setItem('checkedPaneelit', JSON.stringify(state.checkedPaneelit || {}));
    localStorage.setItem('checkedSahattu', JSON.stringify(state.checkedSahattu || {}));
    localStorage.setItem('checkedHitsattu', JSON.stringify(state.checkedHitsattu || {}));
    localStorage.setItem('checkedMaalattu', JSON.stringify(state.checkedMaalattu || {}));
    localStorage.setItem('doneMitat', JSON.stringify(state.doneMitat || {}));
    localStorage.setItem('packedMitat', JSON.stringify(state.packedMitat || {}));
    localStorage.setItem('packedPackageNumbers', JSON.stringify(state.packedPackageNumbers || {}));
    localStorage.setItem('sahaKarryt', JSON.stringify(state.sahaKarryt || {}));
    localStorage.setItem('hiddenMitatItems', JSON.stringify(state.hiddenMitatItems || {}));
    localStorage.setItem('mittatNotes', JSON.stringify(state.mittatNotes || {}));
    localStorage.setItem('packedTimestamps', JSON.stringify(state.packedTimestamps || {}));
    localStorage.setItem('jobBlocks', JSON.stringify(state.jobBlocks || {}));
    localStorage.setItem('itemBlocks', JSON.stringify(state.itemBlocks || {}));
    localStorage.setItem('jobShipDates', JSON.stringify(state.jobShipDates || {}));
}

function mergePrefixedJobChecks(target, jobNumber, itemMap) {
    Object.entries(itemMap || {}).forEach(([itemName, val]) => {
        if (val == null || val === false) return;
        target[`${jobNumber}-${itemName}`] = val;
    });
}

function emptyMitatState() {
    return {
        mittatData: {},
        checkedMitat: {},
        checkedKulmalistat: {},
        checkedPaneelit: {},
        checkedSahattu: {},
        checkedHitsattu: {},
        checkedMaalattu: {},
        doneMitat: {},
        packedMitat: {},
        packedPackageNumbers: {},
        sahaKarryt: {},
        hiddenMitatItems: {},
        mittatNotes: {},
        packedTimestamps: {},
        jobBlocks: {},
        itemBlocks: {},
        jobShipDates: {}
    };
}

const JOB_ITEM_STATE_MAPS = [
    'checkedMitat',
    'checkedKulmalistat',
    'checkedPaneelit',
    'checkedSahattu',
    'checkedHitsattu',
    'checkedMaalattu',
    'doneMitat',
    'packedMitat',
    'packedPackageNumbers',
    'sahaKarryt',
    'hiddenMitatItems',
    'itemBlocks'
];

function stripJobFromMitatState(state, jobNumber) {
    const key = String(jobNumber);
    const names = Object.keys((state.mittatData && state.mittatData[key]) || {});
    names.forEach((itemName) => {
        const checkKey = `${key}-${itemName}`;
        JOB_ITEM_STATE_MAPS.forEach((mapName) => {
            if (state[mapName]) delete state[mapName][checkKey];
        });
        if (state.mittatNotes) delete state.mittatNotes[`item-${key}-${itemName}`];
    });
    const tsPrefix = `${key}-`;
    Object.keys(state.packedTimestamps || {}).forEach((tsKey) => {
        if (!tsKey.startsWith(tsPrefix)) return;
        if (/^\d+$/.test(tsKey.slice(tsPrefix.length))) delete state.packedTimestamps[tsKey];
    });
    if (state.mittatNotes) delete state.mittatNotes[`job-${key}`];
    if (state.mittatData) delete state.mittatData[key];
    if (state.jobBlocks) delete state.jobBlocks[key];
    if (state.jobShipDates) delete state.jobShipDates[key];
}

function copyJobSliceIntoState(target, source, jobNumber) {
    const key = String(jobNumber);
    const items = source.mittatData && source.mittatData[key];
    if (!items) return;
    stripJobFromMitatState(target, key);
    target.mittatData[key] = items;
    Object.keys(items).forEach((itemName) => {
        const checkKey = `${key}-${itemName}`;
        JOB_ITEM_STATE_MAPS.forEach((mapName) => {
            if (source[mapName] && Object.prototype.hasOwnProperty.call(source[mapName], checkKey)) {
                target[mapName][checkKey] = source[mapName][checkKey];
            }
        });
        const noteKey = `item-${key}-${itemName}`;
        if (source.mittatNotes && source.mittatNotes[noteKey]) {
            target.mittatNotes[noteKey] = source.mittatNotes[noteKey];
        }
    });
    const jobNote = source.mittatNotes && source.mittatNotes[`job-${key}`];
    if (jobNote) target.mittatNotes[`job-${key}`] = jobNote;
    if (Array.isArray(source.jobBlocks && source.jobBlocks[key])) {
        target.jobBlocks[key] = source.jobBlocks[key];
    }
    if (source.jobShipDates && source.jobShipDates[key]) {
        target.jobShipDates[key] = source.jobShipDates[key];
    }
    const tsPrefix = `${key}-`;
    Object.entries(source.packedTimestamps || {}).forEach(([tsKey, ts]) => {
        if (!ts || !tsKey.startsWith(tsPrefix)) return;
        if (!/^\d+$/.test(tsKey.slice(tsPrefix.length))) return;
        target.packedTimestamps[tsKey] = ts;
    });
}

function absorbJobPayload(state, payload) {
    if (!payload || !payload.jobNumber) return;
    const jobNumber = String(payload.jobNumber);
    const items = payload.items && typeof payload.items === 'object' ? payload.items : {};
    state.mittatData[jobNumber] = JSON.parse(JSON.stringify(items));
    const checks = payload.checks || {};
    mergePrefixedJobChecks(state.checkedMitat, jobNumber, checks.lasilistat);
    mergePrefixedJobChecks(state.checkedKulmalistat, jobNumber, checks.kulmalistat);
    mergePrefixedJobChecks(state.checkedPaneelit, jobNumber, checks.paneelit);
    mergePrefixedJobChecks(state.checkedSahattu, jobNumber, checks.sahattu);
    mergePrefixedJobChecks(state.checkedHitsattu, jobNumber, checks.hitsattu);
    mergePrefixedJobChecks(state.checkedMaalattu, jobNumber, checks.maalattu);
    mergePrefixedJobChecks(state.doneMitat, jobNumber, checks.done);
    mergePrefixedJobChecks(state.packedMitat, jobNumber, checks.packed);
    mergePrefixedJobChecks(state.packedPackageNumbers, jobNumber, checks.packageNumbers);
    mergePrefixedJobChecks(state.sahaKarryt, jobNumber, checks.karryt);
    mergePrefixedJobChecks(state.hiddenMitatItems, jobNumber, checks.hidden);
    if (payload.notes && payload.notes.job) {
        state.mittatNotes[`job-${jobNumber}`] = payload.notes.job;
    }
    Object.entries((payload.notes && payload.notes.items) || {}).forEach(([itemName, note]) => {
        if (note) state.mittatNotes[`item-${jobNumber}-${itemName}`] = note;
    });
    if (Array.isArray(payload.jobBlocks)) {
        state.jobBlocks[jobNumber] = payload.jobBlocks;
    }
    const shipDate = normalizeShipDate(payload.shipDate);
    if (shipDate) state.jobShipDates[jobNumber] = shipDate;
    mergePrefixedJobChecks(state.itemBlocks, jobNumber, payload.itemBlocks);
    Object.entries(payload.packedTimestamps || {}).forEach(([pkg, ts]) => {
        if (ts) state.packedTimestamps[`${jobNumber}-${pkg}`] = ts;
    });
}

function rememberLoadedActiveItems(state) {
    const present = new Set(Object.keys((state && state.mittatData) || {}));
    Array.from(loadedActiveItemNames.keys()).forEach((jobNumber) => {
        if (!present.has(jobNumber)) loadedActiveItemNames.delete(jobNumber);
    });
    present.forEach((jobNumber) => {
        loadedActiveItemNames.set(jobNumber, new Set(Object.keys(state.mittatData[jobNumber] || {})));
    });
}

function applyActiveJobPayloadsToLocalStorage(payloads) {
    const koeJobs = loadKuormaKoeJobs();
    const prev = (pendingJobSyncs.size > 0 || koeJobs.length > 0) ? getMitatStateFromLocalStorage() : null;
    const state = emptyMitatState();
    const remoteJobNumbers = new Set();
    (payloads || []).forEach((payload) => {
        absorbJobPayload(state, payload);
        if (payload && payload.jobNumber) remoteJobNumbers.add(String(payload.jobNumber));
    });
    if (prev) {
        pendingJobSyncs.forEach((jobNumber) => {
            if (prev.mittatData && prev.mittatData[jobNumber]) {
                copyJobSliceIntoState(state, prev, jobNumber);
            } else {
                stripJobFromMitatState(state, jobNumber);
            }
        });
        koeJobs.forEach((jobNumber) => {
            if (remoteJobNumbers.has(jobNumber)) {
                forgetKuormaKoeJob(jobNumber);
                return;
            }
            if (pendingJobSyncs.has(jobNumber)) return;
            if (prev.mittatData && prev.mittatData[jobNumber]) {
                copyJobSliceIntoState(state, prev, jobNumber);
            }
        });
    }
    applyMitatStateToLocalStorage(state);
    rememberLoadedActiveItems(state);
    loadKuormaKoeJobs().forEach((jobNumber) => loadedActiveItemNames.delete(String(jobNumber)));
}

function applyJobPayloadIntoLocalStorage(payload) {
    if (!payload || !payload.jobNumber) return;
    if (isKuormaKoeJob(payload.jobNumber)) forgetKuormaKoeJob(payload.jobNumber);
    const state = getMitatStateFromLocalStorage();
    stripJobFromMitatState(state, payload.jobNumber);
    absorbJobPayload(state, payload);
    applyMitatStateToLocalStorage(state);
    loadedActiveItemNames.set(String(payload.jobNumber), new Set(Object.keys(payload.items || {})));
}

function removeJobFromLocalStorage(jobNumber) {
    const state = getMitatStateFromLocalStorage();
    stripJobFromMitatState(state, jobNumber);
    applyMitatStateToLocalStorage(state);
    loadedActiveItemNames.delete(String(jobNumber));
}

function paketitIndexRowsEqual(a, b) {
    if (!a && !b) return true;
    if (!a || !b) return false;
    return String(a.jobNumber) === String(b.jobNumber)
        && String(a.lastPackedAt || '') === String(b.lastPackedAt || '')
        && Number(a.itemCount) === Number(b.itemCount)
        && Number(a.packageCount) === Number(b.packageCount)
        && JSON.stringify(a.itemNames || []) === JSON.stringify(b.itemNames || [])
        && Number(a.rev || 0) === Number(b.rev || 0);
}

function preservePaketitIndexRev(jobNumber, row) {
    if (!row) return row;
    const existing = paketitIndexJobs.find((job) => String(job.jobNumber) === String(jobNumber));
    if (existing && existing.rev != null) row.rev = existing.rev;
    return row;
}

function invalidatePaketitJobCacheForIndexChanges(prevJobs, nextJobs) {
    const prevByJob = new Map((prevJobs || []).map((job) => [String(job.jobNumber), job]));
    const nextByJob = new Map((nextJobs || []).map((job) => [String(job.jobNumber), job]));
    nextByJob.forEach((row, key) => {
        if (!paketitIndexRowsEqual(prevByJob.get(key), row)) {
            paketitJobCache.delete(key);
        }
    });
    prevByJob.forEach((_, key) => {
        if (!nextByJob.has(key)) paketitJobCache.delete(key);
    });
}

function paketitPayloadMatchesIndex(jobNumber, payload) {
    const row = paketitIndexJobs.find((job) => String(job.jobNumber) === String(jobNumber));
    if (!row) return true;
    return paketitIndexRowsEqual(buildPaketitIndexRowFromPayload(payload), row);
}

async function syncMitatStateToFirestore() {
    // global-katkaisu: blobia ei kirjoiteta. Vanha dokumentti jää Firestoren varaksi.
    return;
}

function downloadBackup(source) {
    if (!isAdmin) {
        showToast('Vain admin voi ladata varmuuskopion.', 'warning');
        return;
    }
    const state = getMitatStateFromLocalStorage();
    const inputs = JSON.parse(localStorage.getItem('mitatInputs') || '{}');
    const backup = {
        exportedAt: new Date().toISOString(),
        exportedBy: currentUser?.email || 'tuntematon',
        source,
        version: 1,
        mittatState: state,
        inputs,
        paketitIndex: paketitIndexJobs.slice()
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const date = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `${source}-varmuuskopio-${date}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Varmuuskopio ladattu', 'success');
}

async function syncMitatInputsToFirestore(jobNumberOrNumbers) {
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return;
    }
    const jobs = Array.isArray(jobNumberOrNumbers)
        ? jobNumberOrNumbers.filter(Boolean).map(String)
        : (jobNumberOrNumbers ? [String(jobNumberOrNumbers)] : []);
    if (jobs.length === 0) return;

    try {
        const { db, doc, setDoc, updateDoc, deleteField, getDoc } = window.firebase;
        const ref = doc(db, 'mitatState', 'inputs');
        const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');

        for (const jobNumber of jobs) {
            if (isKuormaKoeJob(jobNumber)) continue;
            const jobItems = mittatData[jobNumber];
            const jobInputs = {};
            if (jobItems && typeof jobItems === 'object') {
                for (const itemName of Object.keys(jobItems)) {
                    const item = jobItems[itemName];
                    if (item && (item.inputs || item.inputsHistory)) {
                        jobInputs[itemName] = {
                            inputs: item.inputs || null,
                            inputsHistory: item.inputsHistory || null
                        };
                    }
                }
            }
            if (Object.keys(jobInputs).length > 0) {
                await setDoc(ref, { inputs: { [jobNumber]: jobInputs } }, { merge: true });
            } else if (!loadedActiveItemNames.has(String(jobNumber))
                && paketitIndexJobs.some((job) => String(job.jobNumber) === String(jobNumber))) {
                // Tyhjä local ei saa pyyhkiä arkistoidun työn syötteitä.
            } else {
                const snap = await getDoc(ref);
                if (!snap.exists()) continue;
                await updateDoc(ref, { [`inputs.${jobNumber}`]: deleteField() });
            }
        }
    } catch (error) {
        console.error('❌ Inputs-synkronointi Firestoreen epäonnistui:', error);
    }
}

async function syncJobItemInputsToFirestore(jobNumber, itemName, item) {
    if (isKuormaKoeJob(jobNumber)) return;
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return;
    }
    if (!jobNumber || !itemName || !item) return;
    try {
        const { db, doc, setDoc } = window.firebase;
        await setDoc(doc(db, 'mitatState', 'inputs'), {
            inputs: {
                [jobNumber]: {
                    [itemName]: {
                        inputs: item.inputs || null,
                        inputsHistory: item.inputsHistory || null
                    }
                }
            }
        }, { merge: true });
    } catch (error) {
        console.error('❌ Tuotekohtainen inputs-synkka epäonnistui:', jobNumber, itemName, error);
    }
}

// ========== JOB DEEP LINK (?tyo=) ==========

function readJobDeepLinkFromUrl() {
    try {
        const tyo = new URLSearchParams(window.location.search).get('tyo');
        if (tyo && String(tyo).trim()) {
            pendingJobDeepLink = String(tyo).trim();
        }
    } catch (error) {
        console.warn('Deep link URL-luku epäonnistui:', error);
    }
}

function jobDomId(prefix, jobNumber) {
    return `${prefix}-${String(jobNumber).replace(/[^a-zA-Z0-9]/g, '_')}`;
}

function isJobFullyPacked(jobNumber) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
    const itemNames = Object.keys(mittatData[jobNumber] || {});
    return itemNames.length > 0 &&
        itemNames.every((itemName) => packedMitat[`${jobNumber}-${itemName}`]);
}

const MITAT_JOB_DOC_PREFIX = 'job_';

// Vain uusien dokumenttien luontinimi. Olemassa oleviin dokumentteihin
// viitataan aina resolveMitatJobDocId:n kautta, koska työnumeron muokkaus
// muuttaa jobNumber-kenttää mutta ei dokumentin ID:tä.
function getTuotantoJobDocId(jobNumber) {
    return MITAT_JOB_DOC_PREFIX + encodeURIComponent(String(jobNumber));
}

function resolveMitatJobDocId(jobNumber) {
    return mitatJobDocIds.get(String(jobNumber)) || getTuotantoJobDocId(jobNumber);
}

function jobNumberFromCheckKey(checkKey) {
    const key = String(checkKey || '');
    if (!key) return '';
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    for (const jobNumber of Object.keys(mittatData)) {
        const prefix = `${jobNumber}-`;
        if (!key.startsWith(prefix)) continue;
        const itemName = key.slice(prefix.length);
        if (Object.prototype.hasOwnProperty.call(mittatData[jobNumber] || {}, itemName)) {
            return jobNumber;
        }
    }
    return '';
}

function mapJobItemValues(storeMap, jobNumber, itemNames) {
    const out = {};
    const prefix = `${jobNumber}-`;
    (itemNames || []).forEach((itemName) => {
        const storeKey = prefix + itemName;
        if (!Object.prototype.hasOwnProperty.call(storeMap || {}, storeKey)) return;
        const val = storeMap[storeKey];
        if (val == null || val === false) return;
        out[itemName] = val;
    });
    return out;
}

function buildTuotantoJobPayload(jobNumber) {
    const state = getMitatStateFromLocalStorage();
    const items = state.mittatData && state.mittatData[jobNumber];
    if (!items || typeof items !== 'object') return null;
    const itemNames = Object.keys(items);
    if (itemNames.length === 0) return null;

    const notes = { items: {} };
    const jobNote = state.mittatNotes[`job-${jobNumber}`];
    if (jobNote) notes.job = jobNote;
    itemNames.forEach((itemName) => {
        const note = state.mittatNotes[`item-${jobNumber}-${itemName}`];
        if (note) notes.items[itemName] = note;
    });

    const packedTimestamps = {};
    const tsPrefix = `${jobNumber}-`;
    Object.entries(state.packedTimestamps || {}).forEach(([key, ts]) => {
        if (!key.startsWith(tsPrefix)) return;
        const suffix = key.slice(tsPrefix.length);
        if (!/^\d+$/.test(suffix)) return;
        packedTimestamps[suffix] = ts;
    });

    const itemBlocks = mapJobItemValues(state.itemBlocks, jobNumber, itemNames);

    const payload = {
        jobNumber: String(jobNumber),
        status: 'active',
        items: JSON.parse(JSON.stringify(items)),
        checks: {
            lasilistat: mapJobItemValues(state.checkedMitat, jobNumber, itemNames),
            kulmalistat: mapJobItemValues(state.checkedKulmalistat, jobNumber, itemNames),
            paneelit: mapJobItemValues(state.checkedPaneelit, jobNumber, itemNames),
            sahattu: mapJobItemValues(state.checkedSahattu, jobNumber, itemNames),
            hitsattu: mapJobItemValues(state.checkedHitsattu, jobNumber, itemNames),
            maalattu: mapJobItemValues(state.checkedMaalattu, jobNumber, itemNames),
            done: mapJobItemValues(state.doneMitat, jobNumber, itemNames),
            packed: mapJobItemValues(state.packedMitat, jobNumber, itemNames),
            hidden: mapJobItemValues(state.hiddenMitatItems, jobNumber, itemNames),
            packageNumbers: mapJobItemValues(state.packedPackageNumbers, jobNumber, itemNames),
            karryt: mapJobItemValues(state.sahaKarryt, jobNumber, itemNames)
        },
        notes,
        jobBlocks: Array.isArray(state.jobBlocks[jobNumber]) ? state.jobBlocks[jobNumber] : [],
        itemBlocks,
        packedTimestamps
    };
    const shipDate = normalizeShipDate(state.jobShipDates && state.jobShipDates[jobNumber]);
    if (shipDate) payload.shipDate = shipDate;
    return payload;
}

function isMitatDataClearedAgainstKnownJobs() {
    const currentJobCount = Object.keys(
        JSON.parse(localStorage.getItem('mittatData') || '{}')
    ).length;
    return currentJobCount === 0 && lastKnownJobCount > 0;
}

function payloadIsFullyPacked(payload) {
    const names = Object.keys((payload && payload.items) || {});
    if (names.length === 0) return false;
    const packed = (payload.checks && payload.checks.packed) || {};
    return names.every((name) => !!packed[name]);
}

function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
}

// Yhdistää local-payloadin olemassa olevaan job-dokumenttiin.
// Ladatusta työstä puuttuva tuote on poisto. Arkiston tuote, jota ei ole
// ladattu tähän selaimeen, säilyy.
function mergeReopenedJobPayload(localPayload, remote, jobNumber) {
    const jobKey = String(jobNumber);
    const local = localPayload || {
        jobNumber: jobKey,
        items: {},
        checks: {},
        notes: { items: {} },
        jobBlocks: [],
        itemBlocks: {},
        packedTimestamps: {}
    };
    const remoteItems = remote && remote.items && typeof remote.items === 'object' ? remote.items : null;
    if (!remoteItems || Object.keys(remoteItems).length === 0) {
        const solo = cloneJson(local);
        solo.jobNumber = String(local.jobNumber || jobKey);
        solo.status = payloadIsFullyPacked(solo) ? 'packed' : 'active';
        return solo;
    }

    const loaded = loadedActiveItemNames.get(jobKey);
    const jobLoaded = !!loaded;
    const localItems = local.items && typeof local.items === 'object' ? local.items : {};
    const localNames = new Set(Object.keys(localItems));
    const keptRemoteNames = Object.keys(remoteItems).filter((name) => {
        if (localNames.has(name)) return false;
        if (loaded && loaded.has(name)) return false;
        return true;
    });

    const items = {};
    keptRemoteNames.forEach((name) => {
        items[name] = cloneJson(remoteItems[name]);
    });
    Object.keys(localItems).forEach((name) => {
        items[name] = cloneJson(localItems[name]);
    });

    const checkNames = ['lasilistat', 'kulmalistat', 'paneelit', 'done', 'packed', 'hidden', 'packageNumbers'];
    const checks = {};
    checkNames.forEach((checkName) => {
        const remoteMap = (remote.checks && remote.checks[checkName]) || {};
        const localMap = (local.checks && local.checks[checkName]) || {};
        const out = {};
        keptRemoteNames.forEach((name) => {
            if (remoteMap[name] != null && remoteMap[name] !== false) out[name] = remoteMap[name];
        });
        localNames.forEach((name) => {
            if (localMap[name] != null && localMap[name] !== false) out[name] = localMap[name];
        });
        checks[checkName] = out;
    });

    const notes = { items: {} };
    const remoteNotes = remote.notes || {};
    const localNotes = local.notes || {};
    keptRemoteNames.forEach((name) => {
        if (remoteNotes.items && remoteNotes.items[name]) notes.items[name] = remoteNotes.items[name];
    });
    Object.entries(localNotes.items || {}).forEach(([name, note]) => {
        if (note) notes.items[name] = note;
    });
    if (localNotes.job) notes.job = localNotes.job;
    else if (!jobLoaded && remoteNotes.job) notes.job = remoteNotes.job;

    const itemBlocks = {};
    const remoteBlocks = remote.itemBlocks || {};
    const localBlocks = local.itemBlocks || {};
    keptRemoteNames.forEach((name) => {
        if (remoteBlocks[name] != null && remoteBlocks[name] !== false) itemBlocks[name] = remoteBlocks[name];
    });
    localNames.forEach((name) => {
        if (localBlocks[name] != null && localBlocks[name] !== false) itemBlocks[name] = localBlocks[name];
    });

    const packedTimestamps = { ...(remote.packedTimestamps || {}) };
    Object.entries(local.packedTimestamps || {}).forEach(([pkg, ts]) => {
        if (ts) packedTimestamps[pkg] = ts;
    });

    const localJobBlocks = Array.isArray(local.jobBlocks) ? local.jobBlocks : [];
    const remoteJobBlocks = Array.isArray(remote.jobBlocks) ? remote.jobBlocks : [];
    const jobBlocks = (jobLoaded || localJobBlocks.length > 0)
        ? cloneJson(localJobBlocks)
        : cloneJson(remoteJobBlocks);

    const merged = {
        jobNumber: String(local.jobNumber || remote.jobNumber || jobKey),
        items,
        checks,
        notes,
        jobBlocks,
        itemBlocks,
        packedTimestamps
    };
    const shipDate = normalizeShipDate(local.shipDate || (!jobLoaded ? remote.shipDate : ''));
    if (shipDate) merged.shipDate = shipDate;
    merged.status = payloadIsFullyPacked(merged) ? 'packed' : 'active';
    return merged;
}

function payloadWithoutLoadedItems(remote, jobNumber) {
    const loaded = loadedActiveItemNames.get(String(jobNumber));
    if (!remote || !remote.items || !loaded || loaded.size === 0) return null;
    const names = Object.keys(remote.items);
    const dropping = names.filter((name) => loaded.has(name));
    if (dropping.length === 0) return null;
    if (dropping.length === names.length) return { deleteAll: true };

    const payload = {
        jobNumber: String(remote.jobNumber || jobNumber),
        items: cloneJson(remote.items),
        checks: cloneJson(remote.checks || {}),
        notes: cloneJson(remote.notes || { items: {} }),
        jobBlocks: Array.isArray(remote.jobBlocks) ? cloneJson(remote.jobBlocks) : [],
        itemBlocks: cloneJson(remote.itemBlocks || {}),
        packedTimestamps: cloneJson(remote.packedTimestamps || {})
    };
    if (!payload.notes.items) payload.notes.items = {};
    const shipDate = normalizeShipDate(remote.shipDate);
    if (shipDate) payload.shipDate = shipDate;
    dropping.forEach((name) => {
        delete payload.items[name];
        ['lasilistat', 'kulmalistat', 'paneelit', 'done', 'packed', 'hidden', 'packageNumbers'].forEach((checkName) => {
            if (payload.checks[checkName]) delete payload.checks[checkName][name];
        });
        if (payload.notes.items) delete payload.notes.items[name];
        delete payload.itemBlocks[name];
    });
    payload.status = payloadIsFullyPacked(payload) ? 'packed' : 'active';
    return { payload };
}

async function findMitatJobDocId(jobNumber) {
    const key = String(jobNumber);
    const mapped = mitatJobDocIds.get(key);
    if (mapped) return mapped;
    if (!window.firebase || !window.firebase.db) return null;
    const { db, doc, getDoc, collection, query, where, getDocs } = window.firebase;
    const legacyId = getTuotantoJobDocId(key);
    const legacySnap = await getDoc(doc(db, 'mitatState', legacyId));
    if (legacySnap.exists()) {
        mitatJobDocIds.set(key, legacyId);
        return legacyId;
    }
    const qs = await getDocs(query(
        collection(db, 'mitatState'),
        where('jobNumber', '==', key)
    ));
    let found = null;
    qs.forEach((jobDoc) => {
        if (!found) found = jobDoc.id;
    });
    if (found) mitatJobDocIds.set(key, found);
    return found;
}

async function deleteJobInputsField(jobNumber) {
    const { db, doc, getDoc, updateDoc, deleteField } = window.firebase;
    const ref = doc(db, 'mitatState', 'inputs');
    const snap = await getDoc(ref);
    if (!snap.exists()) return;
    await updateDoc(ref, { [`inputs.${jobNumber}`]: deleteField() });
}

async function commitJobPayloadIndex(jobNumber, payload) {
    const indexRow = preservePaketitIndexRev(
        jobNumber,
        buildPaketitIndexRowFromPayload(payload)
    );
    const existingRow = paketitIndexJobs.find((job) => String(job.jobNumber) === String(jobNumber));
    putPaketitJobCache(jobNumber, payload);
    if (indexRow) {
        if (!paketitIndexRowsEqual(indexRow, existingRow)) {
            await upsertPaketitIndexRow(indexRow);
        }
    } else if (existingRow && payload.status !== 'packed') {
        await removePaketitIndexRow(jobNumber);
    }
}

async function syncTuotantoJobToFirestore(jobNumber, capture, isStale) {
    if (isKuormaKoeJob(jobNumber)) return;
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return;
    }
    if (!jobNumber) return;
    if (isMitatDataClearedAgainstKnownJobs()) {
        console.warn('Työdokumentti-synkka estetty: mittatData on tyhjä mutta Firestoressa oli', lastKnownJobCount, 'työtä');
        return;
    }
    const stale = () => (typeof isStale === 'function' ? isStale() : false);

    try {
        const { db, doc, serverTimestamp, runTransaction } = window.firebase;
        const key = String(jobNumber);
        const existingId = await findMitatJobDocId(key);
        const docId = existingId || resolveMitatJobDocId(key);
        const ref = doc(db, 'mitatState', docId);
        const forceDelete = !!(capture && capture.forceDelete);
        const localPayload = capture ? capture.payload : null;

        const outcome = await runTransaction(db, async (transaction) => {
            const snap = await transaction.get(ref);
            const remote = snap.exists() ? snap.data() : null;

            if (forceDelete || !localPayload) {
                if (!remote) {
                    return { action: 'delete', removed: false };
                }
                if (forceDelete) {
                    transaction.delete(ref);
                    return { action: 'delete', removed: true };
                }
                const remoteNames = Object.keys(remote.items || {});
                const loaded = loadedActiveItemNames.get(key);
                const allLoaded = loaded && remoteNames.length > 0 && remoteNames.every((name) => loaded.has(name));
                if (remoteNames.length === 0 || allLoaded) {
                    transaction.delete(ref);
                    return { action: 'delete', removed: true };
                }
                const stripped = payloadWithoutLoadedItems(remote, key);
                if (!stripped) return { action: 'skip' };
                if (stripped.deleteAll) {
                    transaction.delete(ref);
                    return { action: 'delete', removed: true };
                }
                stripped.payload.updatedBy = currentUser.email;
                stripped.payload.updatedAt = serverTimestamp();
                transaction.set(ref, stripped.payload);
                return { action: 'set', payload: stripped.payload };
            }

            const merged = mergeReopenedJobPayload(localPayload, remote, key);
            merged.updatedBy = currentUser.email;
            merged.updatedAt = serverTimestamp();
            transaction.set(ref, merged);
            return { action: 'set', payload: merged };
        });

        if (stale()) return;
        if (!outcome || outcome.action === 'skip') return;

        if (outcome.action === 'delete') {
            if (!outcome.removed && !forceDelete) return;
            mitatJobDocIds.delete(key);
            paketitJobCache.delete(key);
            removeJobFromLocalStorage(key);
            if (forceDelete) {
                try { await deleteJobInputsField(key); } catch (error) {
                    console.error('❌ Inputs-poisto epäonnistui:', key, error);
                }
            }
            await removePaketitIndexRow(key);
            return;
        }

        mitatJobDocIds.set(key, docId);
        await commitJobPayloadIndex(key, outcome.payload);
        if (stale()) return;
        if (outcome.payload.status === 'packed') {
            removeJobFromLocalStorage(key);
        } else {
            applyJobPayloadIntoLocalStorage(outcome.payload);
        }
    } catch (error) {
        console.error('❌ Työdokumentti-synkka epäonnistui:', jobNumber, error);
    }
}

function enqueueJobSync(jobNumber, capture) {
    const key = String(jobNumber);
    let state = jobSyncChains.get(key);
    if (!state) {
        state = { tail: Promise.resolve(), revision: 0, latest: null };
        jobSyncChains.set(key, state);
    }
    state.revision += 1;
    const revision = state.revision;
    state.latest = capture;
    pendingJobSyncs.add(key);
    const run = state.tail
        .catch(() => {})
        .then(async () => {
            if (state.revision !== revision) return;
            await syncTuotantoJobToFirestore(key, state.latest, () => state.revision !== revision);
        });
    state.tail = run.finally(() => {
        if (jobSyncChains.get(key) === state && state.revision === revision) {
            pendingJobSyncs.delete(key);
            jobSyncChains.delete(key);
        }
    });
    return run;
}

async function syncTuotantoJobsToFirestore(jobNumbers) {
    const unique = [...new Set((jobNumbers || []).filter(Boolean).map(String))]
        .filter((jobNumber) => !isKuormaKoeJob(jobNumber));
    const runs = unique.map((jobNumber) => enqueueJobSync(jobNumber, {
        forceDelete: false,
        payload: buildTuotantoJobPayload(jobNumber)
    }));
    for (const run of runs) {
        await run;
    }
}

function loadKuormaKoeJobs() {
    try {
        const parsed = JSON.parse(localStorage.getItem('kuormaKoeJobs') || '[]');
        if (!Array.isArray(parsed)) return [];
        return [...new Set(parsed.map((job) => String(job || '').trim()).filter(Boolean))];
    } catch (error) {
        return [];
    }
}

function saveKuormaKoeJobs(jobs) {
    localStorage.setItem('kuormaKoeJobs', JSON.stringify([...new Set((jobs || []).map((job) => String(job || '').trim()).filter(Boolean))]));
}

function isKuormaKoeJob(jobNumber) {
    const key = String(jobNumber || '').trim();
    if (!key) return false;
    return loadKuormaKoeJobs().includes(key);
}

function isKuormaShownInProduction() {
    return !!(window.KuormaKapasiteetti
        && typeof KuormaKapasiteetti.isShownInProduction === 'function'
        && KuormaKapasiteetti.isShownInProduction());
}

function isHashKoeJobNumber(jobNumber) {
    return isKuormaShownInProduction() && String(jobNumber || '').trim().startsWith('#');
}

function koeJobNumberTaken(jobNumber) {
    const key = String(jobNumber || '').trim();
    if (!key || isKuormaKoeJob(key)) return false;
    let existingJobs = {};
    try {
        existingJobs = JSON.parse(localStorage.getItem('mittatData') || '{}');
    } catch (error) {
        existingJobs = {};
    }
    return !!(existingJobs[key] || loadedActiveItemNames.has(key) || mitatJobDocIds.has(key));
}

function syncTransferKoeFromJobNumber() {
    const koeCheck = document.getElementById('transferKoeJob');
    const jobInput = document.getElementById('transferJobNumber');
    if (!koeCheck || !jobInput || !isKuormaShownInProduction()) return;
    const hashKoe = jobInput.value.trim().startsWith('#');
    if (hashKoe) koeCheck.checked = true;
    else if (koeCheck.dataset.hashForced === '1') koeCheck.checked = false;
    koeCheck.dataset.hashForced = hashKoe ? '1' : '0';
}

function markKuormaKoeJob(jobNumber) {
    const key = String(jobNumber || '').trim();
    if (!key) return;
    const jobs = loadKuormaKoeJobs();
    if (!jobs.includes(key)) jobs.push(key);
    saveKuormaKoeJobs(jobs);
}

function forgetKuormaKoeJob(jobNumber) {
    const key = String(jobNumber || '').trim();
    if (!key) return;
    saveKuormaKoeJobs(loadKuormaKoeJobs().filter((job) => job !== key));
}

function renameKuormaKoeJob(fromJob, toJob) {
    const from = String(fromJob || '').trim();
    const to = String(toJob || '').trim();
    if (!from || !to || !isKuormaKoeJob(from)) return;
    const jobs = loadKuormaKoeJobs().filter((job) => job !== from && job !== to);
    jobs.push(to);
    saveKuormaKoeJobs(jobs);
}

function readJsonStorage(key) {
    try {
        const parsed = JSON.parse(localStorage.getItem(key) || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
        return {};
    }
}

function readYleistaulukkoSheet() {
    return readJsonStorage('yleistaulukko');
}

function sheetForKoeJob(jobNumber) {
    const sheet = readYleistaulukkoSheet()[jobNumber];
    if (!sheet || typeof sheet !== 'object') return { week: '', recipient: '' };
    return {
        week: String(sheet.week || '').trim(),
        recipient: String(sheet.recipient || '').trim()
    };
}

function writeYleistaulukkoSheet(sheet) {
    localStorage.setItem('yleistaulukko', JSON.stringify(sheet || {}));
}

function buildKoeJobPayload(jobNumber) {
    const payload = buildTuotantoJobPayload(jobNumber);
    if (!payload) return null;
    payload.sheet = sheetForKoeJob(jobNumber);
    return payload;
}

function applyKoeSheet(sheet, jobNumber, payload) {
    const next = payload && payload.sheet && typeof payload.sheet === 'object' ? payload.sheet : {};
    const week = String(next.week || '').trim();
    const recipient = String(next.recipient || '').trim();
    if (week || recipient) sheet[jobNumber] = { week, recipient };
    else delete sheet[jobNumber];
}

function removeYleistaulukkoJob(jobNumber) {
    const sheet = readYleistaulukkoSheet();
    if (!Object.prototype.hasOwnProperty.call(sheet, jobNumber)) return;
    delete sheet[jobNumber];
    writeYleistaulukkoSheet(sheet);
}

function remapYleistaulukkoJob(fromJob, toJob) {
    const sheet = readYleistaulukkoSheet();
    if (!Object.prototype.hasOwnProperty.call(sheet, fromJob)) return;
    sheet[toJob] = sheet[fromJob];
    delete sheet[fromJob];
    writeYleistaulukkoSheet(sheet);
}

function readKoeAjoitusMap() {
    return readJsonStorage('kuormaAjoitus');
}

function writeKoeAjoitusMap(schedule) {
    localStorage.setItem('kuormaAjoitus', JSON.stringify(schedule || {}));
}

function removeKoeAjoitusJob(jobNumber, itemNames) {
    const schedule = readKoeAjoitusMap();
    const items = itemNames || Object.keys((readJsonStorage('mittatData')[jobNumber]) || {});
    let changed = false;
    items.forEach((itemName) => {
        const key = `${jobNumber}-${itemName}`;
        if (!Object.prototype.hasOwnProperty.call(schedule, key)) return;
        delete schedule[key];
        changed = true;
    });
    if (!changed) return;
    writeKoeAjoitusMap(schedule);
    void syncKoeAjoitusFromLocal(true);
}

function remapKoeAjoitusJob(fromJob, toJob) {
    const schedule = readKoeAjoitusMap();
    const items = Object.keys((readJsonStorage('mittatData')[toJob]) || {});
    let changed = false;
    items.forEach((itemName) => {
        const oldKey = `${fromJob}-${itemName}`;
        if (!Object.prototype.hasOwnProperty.call(schedule, oldKey)) return;
        schedule[`${toJob}-${itemName}`] = schedule[oldKey];
        delete schedule[oldKey];
        changed = true;
    });
    if (!changed) return;
    writeKoeAjoitusMap(schedule);
    void syncKoeAjoitusFromLocal();
}

function encodeKoeSlotId(key) {
    return encodeURIComponent(String(key)).replace(/\./g, '%2E');
}

function decodeKoeSlotId(id) {
    try {
        return decodeURIComponent(String(id).replace(/%2E/gi, '.'));
    } catch (error) {
        return String(id);
    }
}

function encodeKoeSlots(schedule) {
    const slots = {};
    Object.keys(schedule || {}).forEach((key) => {
        slots[encodeKoeSlotId(key)] = schedule[key];
    });
    return slots;
}

function decodeKoeSlots(slots) {
    const schedule = {};
    if (!slots || typeof slots !== 'object' || Array.isArray(slots)) return schedule;
    Object.keys(slots).forEach((id) => {
        schedule[decodeKoeSlotId(id)] = slots[id];
    });
    return schedule;
}

function sameKoeJson(a, b) {
    return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
}

function emptyKoeKapasiteetti() {
    const kapasiteetti = {};
    KOE_DEPARTMENTS.forEach((department) => {
        kapasiteetti[department] = { workers: [] };
    });
    return kapasiteetti;
}

function koeDepartmentWorkers(kapasiteetti, department) {
    const source = kapasiteetti && kapasiteetti[department];
    return source && Array.isArray(source.workers) ? source.workers : [];
}

function koeKapasiteettiHasWorkers(kapasiteetti) {
    return KOE_DEPARTMENTS.some((department) => koeDepartmentWorkers(kapasiteetti, department).length > 0);
}

function readKuormaKapasiteettiStorage() {
    return readJsonStorage('kuormaKapasiteetti');
}

function koeAsetuksetFromStorage(source) {
    const data = source || readKuormaKapasiteettiStorage();
    return {
        kuorma: data.kuorma || null,
        kuormaSets: data.kuormaSets && typeof data.kuormaSets === 'object' ? data.kuormaSets : {},
        activeKuormaSet: typeof data.activeKuormaSet === 'string' ? data.activeKuormaSet : '',
        siirtymaAika: data.siirtymaAika || null
    };
}

function koeAsetuksetHasContent(asetukset) {
    if (!asetukset) return false;
    if (asetukset.activeKuormaSet) return true;
    if (asetukset.kuormaSets && Object.keys(asetukset.kuormaSets).length > 0) return true;
    return /[1-9]/.test(JSON.stringify(asetukset.kuorma || {}));
}

function isKoeDataClearedAgainstKnownJobs() {
    const data = readJsonStorage('mittatData');
    const koeCount = loadKuormaKoeJobs().filter((jobNumber) => data[jobNumber]).length;
    return koeCount === 0 && lastKnownKoeJobCount > 0;
}

function applyRemoteKoePayloads(payloads, dropMissing) {
    const state = getMitatStateFromLocalStorage();
    const sheet = readYleistaulukkoSheet();
    const remoteNumbers = new Set();
    (payloads || []).forEach((payload) => {
        const key = payload && payload.jobNumber ? String(payload.jobNumber) : '';
        if (!key || pendingKoeSyncs.has(key)) return;
        remoteNumbers.add(key);
        stripJobFromMitatState(state, key);
        absorbJobPayload(state, payload);
        applyKoeSheet(sheet, key, payload);
    });
    if (dropMissing) {
        loadKuormaKoeJobs().forEach((jobNumber) => {
            if (remoteNumbers.has(jobNumber) || pendingKoeSyncs.has(jobNumber)) return;
            stripJobFromMitatState(state, jobNumber);
            delete sheet[jobNumber];
        });
    }
    applyMitatStateToLocalStorage(state);
    writeYleistaulukkoSheet(sheet);
    const kept = new Set(remoteNumbers);
    pendingKoeSyncs.forEach((jobNumber) => kept.add(jobNumber));
    if (!dropMissing) loadKuormaKoeJobs().forEach((jobNumber) => kept.add(jobNumber));
    saveKuormaKoeJobs([...kept]);
}

function refreshKoeSurfaces() {
    if (isKuormaKapasiteettiView && window.KuormaKapasiteetti && typeof KuormaKapasiteetti.refresh === 'function') {
        KuormaKapasiteetti.refresh();
        return;
    }
    if (isYleistaulukkoView && window.Yleistaulukko && typeof Yleistaulukko.refresh === 'function') {
        Yleistaulukko.refresh();
        return;
    }
    if (isTuotantoketjuView && window.Tuotantoketju && typeof Tuotantoketju.refresh === 'function') {
        Tuotantoketju.refresh();
        return;
    }
    const mittatView = document.getElementById('mittatView');
    if (!mittatView || mittatView.classList.contains('d-none')) return;
    if (isTuotantoContentView || isLapivientiView || isMateriaaliVarastoView) return;
    loadMittatView();
}

function patchKuormaSharedStorage(patch) {
    const current = readKuormaKapasiteettiStorage();
    Object.keys(patch || {}).forEach((key) => {
        current[key] = patch[key];
    });
    localStorage.setItem('kuormaKapasiteetti', JSON.stringify(current));
    if (window.KuormaKapasiteetti && typeof KuormaKapasiteetti.reloadFromStorage === 'function') {
        KuormaKapasiteetti.reloadFromStorage();
    }
}

function rememberKoeJobDocs(docIdToJob) {
    koeJobDocIds.forEach((docId, jobKey) => {
        if (docIdToJob.has(docId) && docIdToJob.get(docId) !== jobKey) {
            koeJobDocIds.delete(jobKey);
        }
    });
    docIdToJob.forEach((jobKey, docId) => {
        koeJobDocIds.set(jobKey, docId);
    });
}

function handleKoeJobsSnapshot(snapshot) {
    const payloads = [];
    const docIdToJob = new Map();
    snapshot.forEach((jobDoc) => {
        const data = jobDoc.data();
        if (!data || !data.jobNumber) return;
        payloads.push(data);
        docIdToJob.set(jobDoc.id, String(data.jobNumber));
    });
    rememberKoeJobDocs(docIdToJob);
    lastKnownKoeJobCount = payloads.length;
    if (!koeJobsPrimed) {
        koeJobsPrimed = true;
        if (payloads.length > 0) applyRemoteKoePayloads(payloads, false);
        koeStateLoaded = true;
        const remoteNumbers = new Set(payloads.map((payload) => String(payload.jobNumber)));
        const extra = loadKuormaKoeJobs().filter((jobNumber) => !remoteNumbers.has(jobNumber));
        if (extra.length > 0) void syncKoeJobsToFirestore(extra);
        refreshKoeSurfaces();
        return;
    }
    applyRemoteKoePayloads(payloads, true);
    if (!koeSnapshotIsOwnUpdate(snapshot)) refreshKoeSurfaces();
}

function koeSnapshotIsOwnUpdate(snapshot) {
    if (!snapshot || typeof snapshot.docChanges !== 'function') return false;
    const changes = snapshot.docChanges();
    if (changes.length === 0) return false;
    return changes.every((change) => {
        const data = change.doc.data() || {};
        return data.updatedBy === currentUser?.email;
    });
}

async function syncKoeJobToFirestore(jobNumber, capture, isStale) {
    if (!window.firebase || !window.firebase.db || !currentUser || !koeStateLoaded) return;
    if (!jobNumber) return;
    const forceDelete = !!(capture && capture.forceDelete);
    if (!forceDelete && isKoeDataClearedAgainstKnownJobs()) {
        console.warn('Koetyön synkka estetty: paikallinen koetyölista on tyhjä mutta Firestoressa oli', lastKnownKoeJobCount, 'koetyötä');
        return;
    }
    const stale = () => (typeof isStale === 'function' ? isStale() : false);
    const localPayload = capture ? capture.payload : null;
    if (!forceDelete && !localPayload) return;

    try {
        const { db, doc, serverTimestamp, runTransaction } = window.firebase;
        const key = String(jobNumber);
        const docId = koeJobDocIds.get(key) || getTuotantoJobDocId(key);
        const ref = doc(db, 'koeTyot', docId);
        const outcome = await runTransaction(db, async (transaction) => {
            const snap = await transaction.get(ref);
            if (forceDelete) {
                if (snap.exists()) transaction.delete(ref);
                return { action: 'delete' };
            }
            const payload = cloneJson(localPayload);
            payload.jobNumber = key;
            payload.updatedBy = currentUser.email;
            payload.updatedAt = serverTimestamp();
            transaction.set(ref, payload);
            return { action: 'set' };
        });
        if (stale() || !outcome) return;
        if (outcome.action === 'delete') koeJobDocIds.delete(key);
        else koeJobDocIds.set(key, docId);
    } catch (error) {
        console.error('❌ Koetyön synkka epäonnistui:', jobNumber, error);
    }
}

function enqueueKoeJobSync(jobNumber, capture) {
    const key = String(jobNumber);
    let state = koeSyncChains.get(key);
    if (!state) {
        state = { tail: Promise.resolve(), revision: 0, latest: null };
        koeSyncChains.set(key, state);
    }
    state.revision += 1;
    const revision = state.revision;
    state.latest = capture;
    pendingKoeSyncs.add(key);
    const run = state.tail
        .catch(() => {})
        .then(async () => {
            if (state.revision !== revision) return;
            await syncKoeJobToFirestore(key, state.latest, () => state.revision !== revision);
        });
    state.tail = run.finally(() => {
        if (koeSyncChains.get(key) === state && state.revision === revision) {
            pendingKoeSyncs.delete(key);
            koeSyncChains.delete(key);
        }
    });
    return run;
}

async function syncKoeJobsToFirestore(jobNumbers) {
    const unique = [...new Set((jobNumbers || []).filter(Boolean).map(String))];
    const runs = unique.map((jobNumber) => enqueueKoeJobSync(jobNumber, {
        forceDelete: false,
        payload: buildKoeJobPayload(jobNumber)
    })).filter((run) => run);
    for (const run of runs) {
        await run;
    }
}

function syncKoeJobFromSheet(jobNumber) {
    if (!jobNumber || !isKuormaKoeJob(jobNumber)) return;
    enqueueKoeJobSync(jobNumber, {
        forceDelete: false,
        payload: buildKoeJobPayload(jobNumber)
    });
}

async function syncKoeJobRenameToFirestore(fromJob, toJob) {
    if (!window.firebase || !window.firebase.db || !currentUser) return false;
    const { db, doc, getDoc, serverTimestamp, runTransaction } = window.firebase;
    const pending = koeSyncChains.get(fromJob);
    if (pending) {
        try { await pending.tail; } catch (error) { /* jonon virhe ei estä renameä */ }
    }
    const docId = koeJobDocIds.get(fromJob) || getTuotantoJobDocId(fromJob);
    const ref = doc(db, 'koeTyot', docId);
    try {
        const existing = await getDoc(ref);
        if (!existing.exists()) return true;
        const localPayload = buildKoeJobPayload(toJob);
        if (!localPayload) return false;
        await runTransaction(db, async (transaction) => {
            const snap = await transaction.get(ref);
            if (!snap.exists()) return;
            const payload = cloneJson(localPayload);
            payload.jobNumber = toJob;
            payload.updatedBy = currentUser.email;
            payload.updatedAt = serverTimestamp();
            transaction.set(ref, payload);
        });
        koeJobDocIds.delete(fromJob);
        koeJobDocIds.set(toJob, docId);
        return true;
    } catch (error) {
        console.error('❌ Koetyön työnumeron muokkaus epäonnistui:', fromJob, toJob, error);
        return false;
    }
}

function syncKoeKuormaFromLocal() {
    void syncKoeAsetuksetFromLocal();
    void syncKoeKapasiteettiFromLocal();
}

async function syncKoeAsetuksetFromLocal() {
    if (!window.firebase || !window.firebase.db || !currentUser || !koeAsetuksetLoaded || koeApplyingShared) return;
    const local = koeAsetuksetFromStorage();
    if (!koeAsetuksetHasContent(local) && koeAsetuksetHasContent(lastKoeAsetukset)) return;
    if (sameKoeJson(local, lastKoeAsetukset)) return;
    try {
        const { db, doc, serverTimestamp, runTransaction } = window.firebase;
        const ref = doc(db, 'koeTyot', 'asetukset');
        const saved = await runTransaction(db, async (transaction) => {
            const snap = await transaction.get(ref);
            const remote = snap.exists() ? (snap.data() || {}) : {};
            const remembered = lastKoeAsetukset || {};
            const next = {
                kuorma: sameKoeJson(local.kuorma, remembered.kuorma) ? (remote.kuorma || null) : local.kuorma,
                kuormaSets: sameKoeJson(local.kuormaSets, remembered.kuormaSets) ? (remote.kuormaSets || {}) : local.kuormaSets,
                activeKuormaSet: local.activeKuormaSet === (remembered.activeKuormaSet || '')
                    ? (remote.activeKuormaSet || '')
                    : local.activeKuormaSet,
                siirtymaAika: sameKoeJson(local.siirtymaAika, remembered.siirtymaAika) ? (remote.siirtymaAika || null) : local.siirtymaAika,
                updatedBy: currentUser.email,
                updatedAt: serverTimestamp()
            };
            transaction.set(ref, next);
            return next;
        });
        lastKoeAsetukset = koeAsetuksetFromStorage(saved);
    } catch (error) {
        console.error('❌ Koetyön kuorma-asetusten synkka epäonnistui:', error);
    }
}

// Kapasiteettitallennukset ajetaan yksi kerrallaan. Päällekkäiset kutsut yhdistyvät yhdeksi
// uusintakierrokseksi, jotta tapahtuma ei osu jo päivittyneeseen dokumenttiversioon.
let koeKapasiteettiSyncRunning = null;
let koeKapasiteettiSyncQueued = false;

function syncKoeKapasiteettiFromLocal() {
    if (koeKapasiteettiSyncRunning) {
        koeKapasiteettiSyncQueued = true;
        return koeKapasiteettiSyncRunning;
    }
    koeKapasiteettiSyncRunning = (async () => {
        try {
            do {
                koeKapasiteettiSyncQueued = false;
                await runKoeKapasiteettiSync();
            } while (koeKapasiteettiSyncQueued);
        } finally {
            koeKapasiteettiSyncRunning = null;
        }
    })();
    return koeKapasiteettiSyncRunning;
}

async function runKoeKapasiteettiSync() {
    if (!window.firebase || !window.firebase.db || !currentUser || !koeKapasiteettiLoaded || koeApplyingShared) return;
    const local = readKuormaKapasiteettiStorage().kapasiteetti || emptyKoeKapasiteetti();
    const keepRemoteBecauseLocalEmpty = !koeKapasiteettiHasWorkers(local) && koeKapasiteettiHasWorkers(lastKoeKapasiteetti);
    const onlyDeletedWereKnown = KOE_DEPARTMENTS.every((department) => {
        const known = koeDepartmentWorkers(lastKoeKapasiteetti, department);
        return department === 'kokoonpano'
            ? known.every((worker) => worker && isKokoonpanijaDeletePending(worker.id))
            : known.length === 0;
    });
    if (keepRemoteBecauseLocalEmpty && !onlyDeletedWereKnown) return;
    try {
        const { db, doc, serverTimestamp, runTransaction } = window.firebase;
        const ref = doc(db, 'koeTyot', 'kapasiteetti');
        const saved = await runTransaction(db, async (transaction) => {
            const snap = await transaction.get(ref);
            const remoteData = snap.exists() && snap.data() ? snap.data() : {};
            const remote = remoteData.kapasiteetti || {};
            const remoteDeleted = normalizeDeletedKokoonpanijaIds(remoteData.deletedKokoonpanoIds);
            const deletedIds = [...new Set(remoteDeleted.concat(deletedKokoonpanijaIdList()))].sort();
            const next = {};
            KOE_DEPARTMENTS.forEach((department) => {
                const localWorkers = koeDepartmentWorkers(local, department);
                const remembered = koeDepartmentWorkers(lastKoeKapasiteetti, department);
                const remoteWorkers = koeDepartmentWorkers(remote, department);
                let workers = sameKoeJson(localWorkers, remembered) ? remoteWorkers : localWorkers;
                if (keepRemoteBecauseLocalEmpty) workers = remoteWorkers;
                if (department === 'kokoonpano') {
                    const tombstones = new Set(deletedIds);
                    workers = workers.filter((worker) => worker && !tombstones.has(String(worker.id)));
                }
                next[department] = { workers };
            });
            transaction.set(ref, {
                kapasiteetti: next,
                deletedKokoonpanoIds: deletedIds,
                updatedBy: currentUser.email,
                updatedAt: serverTimestamp()
            });
            return next;
        });
        lastKoeKapasiteetti = saved;
    } catch (error) {
        console.error('❌ Koetyön kapasiteetin synkka epäonnistui:', error);
    }
}

async function syncKoeAjoitusFromLocal(allowEmpty) {
    if (!window.firebase || !window.firebase.db || !currentUser || !koeAjoitusLoaded || koeApplyingShared) return;
    const local = readKoeAjoitusMap();
    const localCount = Object.keys(local).length;
    const knownCount = lastKoeAjoitus ? Object.keys(lastKoeAjoitus).length : 0;
    if (!allowEmpty && localCount === 0 && knownCount > 0) return;
    if (sameKoeJson(local, lastKoeAjoitus)) return;
    try {
        const { db, doc, serverTimestamp, runTransaction } = window.firebase;
        const ref = doc(db, 'koeTyot', 'ajoitus');
        const saved = await runTransaction(db, async (transaction) => {
            const snap = await transaction.get(ref);
            const remote = decodeKoeSlots(snap.exists() && snap.data() ? snap.data().slots : null);
            const remembered = lastKoeAjoitus || {};
            const next = { ...remote };
            Object.keys(local).forEach((key) => {
                if (!sameKoeJson(local[key], remembered[key])) next[key] = local[key];
            });
            Object.keys(remembered).forEach((key) => {
                if (!Object.prototype.hasOwnProperty.call(local, key)) delete next[key];
            });
            transaction.set(ref, {
                slots: encodeKoeSlots(next),
                updatedBy: currentUser.email,
                updatedAt: serverTimestamp()
            });
            return next;
        });
        lastKoeAjoitus = saved;
    } catch (error) {
        console.error('❌ Koetyön ajoituksen synkka epäonnistui:', error);
    }
}

function applyRemoteKoeAsetukset(data) {
    const next = koeAsetuksetFromStorage(data || {});
    koeApplyingShared = true;
    try {
        patchKuormaSharedStorage({
            kuorma: next.kuorma,
            kuormaSets: next.kuormaSets,
            activeKuormaSet: next.activeKuormaSet,
            siirtymaAika: next.siirtymaAika
        });
    } finally {
        koeApplyingShared = false;
    }
    lastKoeAsetukset = koeAsetuksetFromStorage();
}

function applyRemoteKoeKapasiteetti(kapasiteetti, remoteDeletedIds) {
    mergeDeletedKokoonpanijaIds(remoteDeletedIds);
    const source = kapasiteetti && typeof kapasiteetti === 'object' ? kapasiteetti : emptyKoeKapasiteetti();
    const rawWorkers = koeDepartmentWorkers(source, 'kokoonpano');
    const cleaned = Object.assign({}, source);
    cleaned.kokoonpano = Object.assign({}, source.kokoonpano, {
        workers: omitPendingKokoonpanijaWorkers(rawWorkers)
    });
    koeApplyingShared = true;
    try {
        patchKuormaSharedStorage({ kapasiteetti: cleaned });
    } finally {
        koeApplyingShared = false;
    }
    lastKoeKapasiteetti = readKuormaKapasiteettiStorage().kapasiteetti || emptyKoeKapasiteetti();
    reconcileKokoonpanoRoster('hours');
}

function applyRemoteKoeAjoitus(schedule) {
    lastKoeAjoitus = schedule || {};
    koeApplyingShared = true;
    try {
        writeKoeAjoitusMap(lastKoeAjoitus);
        if (window.KuormaKapasiteetti && typeof KuormaKapasiteetti.reloadFromStorage === 'function') {
            KuormaKapasiteetti.reloadFromStorage();
        }
    } finally {
        koeApplyingShared = false;
    }
    if (!sameKoeJson(readKoeAjoitusMap(), lastKoeAjoitus)) void syncKoeAjoitusFromLocal(true);
}

function dualWriteMitatState(jobNumberOrNumbers, options) {
    const jobs = Array.isArray(jobNumberOrNumbers)
        ? jobNumberOrNumbers
        : (jobNumberOrNumbers ? [jobNumberOrNumbers] : []);
    const all = [...new Set(jobs.filter(Boolean).map(String))];
    const koe = all.filter((jobNumber) => isKuormaKoeJob(jobNumber));
    const unique = all.filter((jobNumber) => !isKuormaKoeJob(jobNumber));
    const forceDelete = !!(options && options.forceDelete);
    // Payload kaapataan heti, ennen ensimmäistä awaitia. Jonon suoritus ei
    // lue localStoragea uudelleen. Indeksimuisti päivittyy vasta kirjoituksen jälkeen.
    const koeRuns = koe.map((jobNumber) => enqueueKoeJobSync(jobNumber, {
        forceDelete,
        payload: forceDelete ? null : buildKoeJobPayload(jobNumber)
    }));
    if (unique.length === 0) return Promise.all(koeRuns);
    const runs = unique.map((jobNumber) => enqueueJobSync(jobNumber, {
        forceDelete,
        payload: forceDelete ? null : buildTuotantoJobPayload(jobNumber)
    }));
    return Promise.all(koeRuns.concat(runs));
}

async function syncMitatJobRenameToFirestore(fromJob, toJob) {
    fromJob = String(fromJob || '');
    toJob = String(toJob || '');
    if (!fromJob || !toJob || fromJob === toJob) return false;
    if (isKuormaKoeJob(fromJob)) {
        renameKuormaKoeJob(fromJob, toJob);
        remapYleistaulukkoJob(fromJob, toJob);
        remapKoeAjoitusJob(fromJob, toJob);
        return syncKoeJobRenameToFirestore(fromJob, toJob);
    }
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return false;
    }
    if (isMitatDataClearedAgainstKnownJobs()) {
        console.warn('Työnumeron muokkaus-synkka estetty: mittatData on tyhjä mutta Firestoressa oli', lastKnownJobCount, 'työtä');
        return false;
    }

    const localPayload = buildTuotantoJobPayload(toJob);
    if (!localPayload) {
        console.error('❌ Työnumeron muokkaus: uutta työdokumenttia ei voitu rakentaa', toJob);
        return false;
    }
    const pending = jobSyncChains.get(fromJob);
    if (pending) {
        try { await pending.tail; } catch (error) { /* jonon virhe ei estä renameä */ }
    }

    let payload = localPayload;
    try {
        const { db, doc, serverTimestamp, runTransaction } = window.firebase;
        const docId = await findMitatJobDocId(fromJob) || resolveMitatJobDocId(fromJob);
        const ref = doc(db, 'mitatState', docId);
        payload = await runTransaction(db, async (transaction) => {
            const snap = await transaction.get(ref);
            const remote = snap.exists() ? snap.data() : null;
            const merged = mergeReopenedJobPayload(localPayload, remote, fromJob);
            merged.jobNumber = toJob;
            merged.status = payloadIsFullyPacked(merged) ? 'packed' : 'active';
            merged.updatedBy = currentUser.email;
            merged.updatedAt = serverTimestamp();
            transaction.set(ref, merged);
            return merged;
        });
        // Dokumentin ID pysyy samana — vain jobNumber-kenttä vaihtuu.
        mitatJobDocIds.delete(fromJob);
        mitatJobDocIds.set(toJob, docId);
        if (loadedActiveItemNames.has(fromJob)) {
            loadedActiveItemNames.set(toJob, new Set(Object.keys(payload.items || {})));
            loadedActiveItemNames.delete(fromJob);
        }
        putPaketitJobCache(toJob, payload);
        paketitJobCache.delete(fromJob);
        if (payload.status === 'packed') removeJobFromLocalStorage(toJob);
        else applyJobPayloadIntoLocalStorage(payload);
    } catch (error) {
        console.error('❌ Työnumeron muokkaus-synkka epäonnistui:', fromJob, toJob, error);
        return false;
    }

    try {
        const { db, doc, setDoc, updateDoc, deleteField, getDoc } = window.firebase;
        const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
        const jobItems = mittatData[toJob];
        const jobInputs = {};
        if (jobItems && typeof jobItems === 'object') {
            for (const itemName of Object.keys(jobItems)) {
                const item = jobItems[itemName];
                if (item && (item.inputs || item.inputsHistory)) {
                    jobInputs[itemName] = {
                        inputs: item.inputs || null,
                        inputsHistory: item.inputsHistory || null
                    };
                }
            }
        }
        const inputsRef = doc(db, 'mitatState', 'inputs');
        const inputsSnap = await getDoc(inputsRef);
        const fromInputs = inputsSnap.exists() ? ((inputsSnap.data().inputs || {})[fromJob] || {}) : {};
        const mergedInputs = { ...fromInputs, ...jobInputs };
        const inputUpdate = { [`inputs.${fromJob}`]: deleteField() };
        if (Object.keys(mergedInputs).length > 0) {
            inputUpdate[`inputs.${toJob}`] = mergedInputs;
        }
        if (inputsSnap.exists()) {
            await updateDoc(inputsRef, inputUpdate);
        } else if (Object.keys(mergedInputs).length > 0) {
            await setDoc(inputsRef, { inputs: { [toJob]: mergedInputs } }, { merge: true });
        }

        await renamePaketitIndexJob(fromJob, toJob, payload);
    } catch (error) {
        console.error('❌ Työnumeron inputs/indeksi-siirto epäonnistui:', fromJob, toJob, error);
    }
    return true;
}

async function copyMissingActiveJobsToFirestore() {
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return;
    }
    if (tuotantoJobCopyDone) return;
    if (isMitatDataClearedAgainstKnownJobs()) {
        console.warn('Työdokumentti-kopio estetty: mittatData on tyhjä mutta Firestoressa oli', lastKnownJobCount, 'työtä');
        return;
    }

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const { db, doc, getDoc, setDoc, serverTimestamp } = window.firebase;

    try {
        for (const jobNumber of Object.keys(mittatData)) {
            if (isKuormaKoeJob(jobNumber)) continue;
            if (isJobFullyPacked(jobNumber)) continue;
            try {
                const ref = doc(db, 'mitatState', resolveMitatJobDocId(jobNumber));
                const snap = await getDoc(ref);
                if (snap.exists()) continue;
                const payload = buildTuotantoJobPayload(jobNumber);
                if (!payload) continue;
                payload.updatedBy = currentUser.email;
                payload.updatedAt = serverTimestamp();
                await setDoc(ref, payload);
            } catch (error) {
                console.error('❌ Työdokumentti-kopio epäonnistui:', jobNumber, error);
            }
        }
    } finally {
        tuotantoJobCopyDone = true;
    }
}

function getPackedItemsForJob(jobNumber, mittatData, packedMitat, packedPackageNumbers, hiddenMitatItems) {
    const itemNames = Object.keys((mittatData && mittatData[jobNumber]) || {});
    const packedItems = itemNames
        .filter((itemName) => {
            const checkKey = `${jobNumber}-${itemName}`;
            return packedMitat[checkKey] && !hiddenMitatItems[checkKey];
        })
        .map((itemName) => {
            const checkKey = `${jobNumber}-${itemName}`;
            const packageNumber = Number(packedPackageNumbers[checkKey]);
            return {
                itemName,
                packageNumber: Number.isFinite(packageNumber) && packageNumber > 0 ? packageNumber : null
            };
        });
    packedItems.sort((a, b) => {
        const aPkg = a.packageNumber ?? Number.MAX_SAFE_INTEGER;
        const bPkg = b.packageNumber ?? Number.MAX_SAFE_INTEGER;
        if (aPkg !== bPkg) return aPkg - bPkg;
        return a.itemName.localeCompare(b.itemName, 'fi', { numeric: true, sensitivity: 'base' });
    });
    return packedItems;
}

function getPackedItemsFromJobPayload(payload) {
    if (!payload || typeof payload !== 'object') return [];
    const items = payload.items || {};
    const packed = (payload.checks && payload.checks.packed) || {};
    const hidden = (payload.checks && payload.checks.hidden) || {};
    const packageNumbers = (payload.checks && payload.checks.packageNumbers) || {};
    const packedItems = Object.keys(items)
        .filter((itemName) => packed[itemName] && !hidden[itemName])
        .map((itemName) => {
            const packageNumber = Number(packageNumbers[itemName]);
            return {
                itemName,
                packageNumber: Number.isFinite(packageNumber) && packageNumber > 0 ? packageNumber : null
            };
        });
    packedItems.sort((a, b) => {
        const aPkg = a.packageNumber ?? Number.MAX_SAFE_INTEGER;
        const bPkg = b.packageNumber ?? Number.MAX_SAFE_INTEGER;
        if (aPkg !== bPkg) return aPkg - bPkg;
        return a.itemName.localeCompare(b.itemName, 'fi', { numeric: true, sensitivity: 'base' });
    });
    return packedItems;
}

function packageCountFromPackedItems(packedItems) {
    const numberedPackageCount = new Set(
        (packedItems || [])
            .map((item) => item.packageNumber)
            .filter((value) => Number.isFinite(value) && value > 0)
    ).size;
    const hasUnnumberedItems = (packedItems || []).some((item) => !item.packageNumber);
    return numberedPackageCount + (hasUnnumberedItems ? 1 : 0);
}

function latestPackedTimestampForJob(jobNumber, packedTimestamps) {
    const prefix = `${jobNumber}-`;
    let latest = null;
    let latestMs = Number.NEGATIVE_INFINITY;
    Object.entries(packedTimestamps || {}).forEach(([key, ts]) => {
        if (!key.startsWith(prefix)) return;
        const parsed = Date.parse(String(ts || ''));
        if (Number.isFinite(parsed) && parsed > latestMs) {
            latestMs = parsed;
            latest = ts;
        }
    });
    return latest;
}

function buildPaketitIndexRow(jobNumber) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
    const packedPackageNumbers = JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}');
    const hiddenMitatItems = JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}');
    const packedTimestamps = JSON.parse(localStorage.getItem('packedTimestamps') || '{}');
    const packedItems = getPackedItemsForJob(
        jobNumber, mittatData, packedMitat, packedPackageNumbers, hiddenMitatItems
    );
    if (packedItems.length === 0) return null;
    return preservePaketitIndexRev(jobNumber, {
        jobNumber: String(jobNumber),
        lastPackedAt: latestPackedTimestampForJob(jobNumber, packedTimestamps),
        itemCount: packedItems.length,
        packageCount: packageCountFromPackedItems(packedItems),
        itemNames: packedItems.map((item) => item.itemName)
    });
}

function buildPaketitIndexRowFromPayload(payload) {
    if (!payload || !payload.jobNumber) return null;
    const packedItems = getPackedItemsFromJobPayload(payload);
    if (packedItems.length === 0) return null;
    let latest = null;
    let latestMs = Number.NEGATIVE_INFINITY;
    Object.values(payload.packedTimestamps || {}).forEach((ts) => {
        const parsed = Date.parse(String(ts || ''));
        if (Number.isFinite(parsed) && parsed > latestMs) {
            latestMs = parsed;
            latest = ts;
        }
    });
    return {
        jobNumber: String(payload.jobNumber),
        lastPackedAt: latest,
        itemCount: packedItems.length,
        packageCount: packageCountFromPackedItems(packedItems),
        itemNames: packedItems.map((item) => item.itemName)
    };
}

async function writeJobPayloadToFirestore(jobNumber, payload) {
    if (isKuormaKoeJob(jobNumber)) return;
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return;
    }
    if (isMitatDataClearedAgainstKnownJobs()) return;
    const { db, doc, setDoc, serverTimestamp } = window.firebase;
    payload.jobNumber = String(jobNumber);
    payload.updatedBy = currentUser.email;
    payload.updatedAt = serverTimestamp();
    const docId = resolveMitatJobDocId(jobNumber);
    await setDoc(doc(db, 'mitatState', docId), payload);
    mitatJobDocIds.set(String(jobNumber), docId);
    putPaketitJobCache(jobNumber, payload);
    const indexRow = buildPaketitIndexRowFromPayload(payload);
    const existingRow = paketitIndexJobs.find((job) => String(job.jobNumber) === String(jobNumber));
    if (indexRow) {
        indexRow.rev = Date.now();
        const idx = existingRow
            ? paketitIndexJobs.findIndex((job) => String(job.jobNumber) === String(jobNumber))
            : -1;
        if (idx >= 0) paketitIndexJobs[idx] = indexRow;
        else paketitIndexJobs.push(indexRow);
        await upsertPaketitIndexRow(indexRow);
    } else if (existingRow) {
        paketitIndexJobs = paketitIndexJobs.filter((job) => String(job.jobNumber) !== String(jobNumber));
        await removePaketitIndexRow(jobNumber);
    }
}

async function bumpPaketitIndexRev(jobNumber) {
    if (!jobNumber) return;
    const row = buildPaketitIndexRow(jobNumber)
        || paketitIndexJobs.find((job) => String(job.jobNumber) === String(jobNumber));
    if (!row) return;
    const next = { ...row, jobNumber: String(jobNumber), rev: Date.now() };
    const idx = paketitIndexJobs.findIndex((job) => String(job.jobNumber) === String(jobNumber));
    if (idx >= 0) paketitIndexJobs[idx] = next;
    else paketitIndexJobs.push(next);
    await upsertPaketitIndexRow(next);
}

function remapJobPayloadItemName(payload, oldName, newName) {
    if (!payload || !payload.items || !payload.items[oldName]) return false;
    if (payload.items[newName]) return false;
    payload.items[newName] = payload.items[oldName];
    delete payload.items[oldName];
    const maps = [
        payload.checks && payload.checks.lasilistat,
        payload.checks && payload.checks.kulmalistat,
        payload.checks && payload.checks.paneelit,
        payload.checks && payload.checks.sahattu,
        payload.checks && payload.checks.hitsattu,
        payload.checks && payload.checks.maalattu,
        payload.checks && payload.checks.done,
        payload.checks && payload.checks.packed,
        payload.checks && payload.checks.packageNumbers,
        payload.checks && payload.checks.hidden,
        payload.itemBlocks,
        payload.notes && payload.notes.items
    ];
    maps.forEach((map) => {
        if (!map || !(oldName in map)) return;
        map[newName] = map[oldName];
        delete map[oldName];
    });
    return true;
}

function putPaketitJobCache(jobNumber, payload) {
    const key = String(jobNumber);
    if (paketitJobCache.has(key)) {
        paketitJobCache.delete(key);
    }
    paketitJobCache.set(key, payload);
    while (paketitJobCache.size > PAKETIT_JOB_CACHE_LIMIT) {
        const oldest = paketitJobCache.keys().next().value;
        paketitJobCache.delete(oldest);
    }
}

async function readPaketitIndexJobsFromFirestore() {
    const { db, doc, getDoc } = window.firebase;
    const snap = await getDoc(doc(db, 'mitatState', 'paketitIndex'));
    if (!snap.exists()) return [];
    const jobs = snap.data().jobs;
    return Array.isArray(jobs) ? jobs.slice() : [];
}

async function writePaketitIndexJobs(jobs) {
    const { db, doc, setDoc, serverTimestamp } = window.firebase;
    await setDoc(doc(db, 'mitatState', 'paketitIndex'), {
        jobs,
        updatedBy: currentUser.email,
        updatedAt: serverTimestamp()
    });
}

async function upsertPaketitIndexRow(row) {
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return;
    }
    if (!row || !row.jobNumber) return;
    if (isMitatDataClearedAgainstKnownJobs()) {
        console.warn('Paketit-indeksin päivitys estetty: mittatData on tyhjä mutta Firestoressa oli', lastKnownJobCount, 'työtä');
        return;
    }
    try {
        const jobs = await readPaketitIndexJobsFromFirestore();
        const idx = jobs.findIndex((job) => String(job.jobNumber) === String(row.jobNumber));
        if (idx >= 0) {
            jobs[idx] = row;
        } else {
            jobs.push(row);
        }
        await writePaketitIndexJobs(jobs);
        const memIdx = paketitIndexJobs.findIndex((job) => String(job.jobNumber) === String(row.jobNumber));
        if (memIdx >= 0) {
            paketitIndexJobs[memIdx] = row;
        } else {
            paketitIndexJobs.push(row);
        }
    } catch (error) {
        console.error('❌ Paketit-indeksin päivitys epäonnistui:', row.jobNumber, error);
    }
}

async function removePaketitIndexRow(jobNumber) {
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return;
    }
    if (!jobNumber) return;
    if (isMitatDataClearedAgainstKnownJobs()) {
        console.warn('Paketit-indeksin poisto estetty: mittatData on tyhjä mutta Firestoressa oli', lastKnownJobCount, 'työtä');
        return;
    }
    try {
        const jobs = await readPaketitIndexJobsFromFirestore();
        const next = jobs.filter((job) => String(job.jobNumber) !== String(jobNumber));
        if (next.length === jobs.length) {
            // Firestoressa ei ollut riviä — siivoa mahdollinen vanhentunut muistirivi,
            // jotta syncTuotantoJobToFirestoren vertailu ei yritä poistoa joka kerta.
            paketitIndexJobs = paketitIndexJobs.filter((job) => String(job.jobNumber) !== String(jobNumber));
            return;
        }
        await writePaketitIndexJobs(next);
        paketitIndexJobs = paketitIndexJobs.filter((job) => String(job.jobNumber) !== String(jobNumber));
    } catch (error) {
        console.error('❌ Paketit-indeksin poisto epäonnistui:', jobNumber, error);
    }
}

async function renamePaketitIndexJob(fromJob, toJob, payload) {
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return;
    }
    if (isMitatDataClearedAgainstKnownJobs()) return;
    fromJob = String(fromJob || '');
    toJob = String(toJob || '');
    if (!fromJob || !toJob) return;

    const memOld = paketitIndexJobs.find((job) => String(job.jobNumber) === fromJob);
    let newRow = payload
        ? buildPaketitIndexRowFromPayload(payload)
        : buildPaketitIndexRow(toJob);
    if (newRow && memOld && memOld.rev != null) newRow.rev = memOld.rev;

    paketitIndexJobs = paketitIndexJobs.filter((job) =>
        String(job.jobNumber) !== fromJob && String(job.jobNumber) !== toJob
    );
    if (newRow) paketitIndexJobs.push(newRow);

    try {
        const jobs = await readPaketitIndexJobsFromFirestore();
        const fsOld = jobs.find((job) => String(job.jobNumber) === fromJob);
        if (newRow && fsOld && fsOld.rev != null && (newRow.rev == null || Number(fsOld.rev) > Number(newRow.rev))) {
            newRow.rev = fsOld.rev;
        }
        const next = jobs.filter((job) =>
            String(job.jobNumber) !== fromJob && String(job.jobNumber) !== toJob
        );
        if (newRow) next.push(newRow);
        const fromWasIn = jobs.some((job) => String(job.jobNumber) === fromJob);
        if (fromWasIn || newRow) {
            await writePaketitIndexJobs(next);
            paketitIndexJobs = next;
        }
    } catch (error) {
        console.error('❌ Paketit-indeksin rename epäonnistui:', fromJob, toJob, error);
    }
}

async function ensurePaketitIndexFromLocalStorage() {
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return;
    }
    if (isMitatDataClearedAgainstKnownJobs()) {
        console.warn('Paketit-indeksin kopio estetty: mittatData on tyhjä mutta Firestoressa oli', lastKnownJobCount, 'työtä');
        return;
    }
    try {
        const { db, doc, getDoc } = window.firebase;
        const snap = await getDoc(doc(db, 'mitatState', 'paketitIndex'));
        if (snap.exists()) return;
        const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
        const jobs = [];
        Object.keys(mittatData).forEach((jobNumber) => {
            if (isKuormaKoeJob(jobNumber)) return;
            const row = buildPaketitIndexRow(jobNumber);
            if (row) jobs.push(row);
        });
        await writePaketitIndexJobs(jobs);
    } catch (error) {
        console.error('❌ Paketit-indeksin kertakopio epäonnistui:', error);
    }
}

async function copyMissingPackedJobsToFirestore() {
    if (!window.firebase || !window.firebase.db || !currentUser || !mitatStateLoaded) {
        return;
    }
    if (paketitIndexCopyDone) return;
    if (isMitatDataClearedAgainstKnownJobs()) {
        console.warn('Pakattujen työdokumenttien kopio estetty: mittatData on tyhjä mutta Firestoressa oli', lastKnownJobCount, 'työtä');
        return;
    }

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
    const packedPackageNumbers = JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}');
    const hiddenMitatItems = JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}');
    const { db, doc, getDoc, setDoc, serverTimestamp } = window.firebase;

    try {
        for (const jobNumber of Object.keys(mittatData)) {
            if (isKuormaKoeJob(jobNumber)) continue;
            const packedItems = getPackedItemsForJob(
                jobNumber, mittatData, packedMitat, packedPackageNumbers, hiddenMitatItems
            );
            if (packedItems.length === 0) continue;
            try {
                const ref = doc(db, 'mitatState', resolveMitatJobDocId(jobNumber));
                const snap = await getDoc(ref);
                if (!snap.exists()) {
                    const payload = buildTuotantoJobPayload(jobNumber);
                    if (payload) {
                        payload.status = isJobFullyPacked(jobNumber) ? 'packed' : 'active';
                        payload.updatedBy = currentUser.email;
                        payload.updatedAt = serverTimestamp();
                        await setDoc(ref, payload);
                    }
                }
            } catch (error) {
                console.error('❌ Pakatun työdokumentin kopio epäonnistui:', jobNumber, error);
            }
        }
        await ensurePaketitIndexFromLocalStorage();
    } finally {
        paketitIndexCopyDone = true;
    }
}

function isKoePakettiJob(jobNumber) {
    if (!isKuormaShownInProduction()) return false;
    const key = String(jobNumber);
    return isKuormaKoeJob(key) || koePaketitIndexJobs.some((job) => String(job.jobNumber) === key);
}

function koePakettiPayloadMatches(jobNumber, payload) {
    const row = koePaketitIndexJobs.find((job) => String(job.jobNumber) === String(jobNumber));
    if (!row) return true;
    const built = buildPaketitIndexRowFromPayload(payload);
    if (!built) return false;
    return String(built.lastPackedAt || '') === String(row.lastPackedAt || '')
        && Number(built.itemCount) === Number(row.itemCount)
        && Number(built.packageCount) === Number(row.packageCount)
        && JSON.stringify(built.itemNames || []) === JSON.stringify(row.itemNames || []);
}

async function writeKoePaketitIndexJob(jobNumber, row) {
    const key = String(jobNumber || '');
    if (!key) return;
    koePaketitIndexJobs = koePaketitIndexJobs.filter((job) => String(job.jobNumber) !== key);
    if (row) koePaketitIndexJobs.push(row);
    if (!window.firebase || !window.firebase.db || !currentUser) return;
    try {
        const { db, doc, runTransaction, serverTimestamp } = window.firebase;
        const ref = doc(db, 'koeTyot', 'paketitIndex');
        const next = await runTransaction(db, async (transaction) => {
            const snap = await transaction.get(ref);
            const jobs = snap.exists() && Array.isArray((snap.data() || {}).jobs)
                ? snap.data().jobs.slice()
                : [];
            const kept = jobs.filter((job) => String(job.jobNumber) !== key);
            if (row) kept.push(row);
            transaction.set(ref, {
                jobs: kept,
                updatedBy: currentUser.email,
                updatedAt: serverTimestamp()
            });
            return kept;
        });
        koePaketitIndexJobs = next;
    } catch (error) {
        console.error('❌ Koetöiden paketti-indeksin päivitys epäonnistui:', key, error);
    }
}

function syncKoePaketitIndexFromLocal(jobNumber) {
    if (!isKuormaKoeJob(jobNumber) && !isKoePakettiJob(jobNumber)) return;
    const row = buildPaketitIndexRow(jobNumber);
    if (row) row.rev = Date.now();
    void syncArkPackageNames(jobNumber, packedItemsForArkPackages(jobNumber));
    return writeKoePaketitIndexJob(jobNumber, row);
}

function persistKoePakettiPayload(jobNumber, payload) {
    enqueueKoeJobSync(jobNumber, { forceDelete: false, payload: payload });
    const row = buildPaketitIndexRowFromPayload(payload);
    if (row) row.rev = Date.now();
    void syncArkPackageNames(jobNumber, getPackedItemsFromJobPayload(payload));
    return writeKoePaketitIndexJob(jobNumber, row);
}

const arkPackageNamesWritten = new Map();

function packedItemsForArkPackages(jobNumber) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
    const packedPackageNumbers = JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}');
    const hiddenMitatItems = JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}');
    return getPackedItemsForJob(jobNumber, mittatData, packedMitat, packedPackageNumbers, hiddenMitatItems);
}

function arkPackageNameMap(packedItems) {
    const packages = {};
    (packedItems || []).forEach((item) => {
        const pkg = Number(item.packageNumber);
        const name = String(item.itemName || '').trim();
        if (!Number.isFinite(pkg) || pkg <= 0 || !name) return;
        const key = String(pkg);
        if (!packages[key]) packages[key] = [];
        if (!packages[key].includes(name)) packages[key].push(name);
    });
    return packages;
}

async function syncArkPackageNames(jobNumber, packedItems) {
    const job = String(jobNumber || '').trim();
    if (!job || (!isKuormaKoeJob(job) && !isKoePakettiJob(job))) return;
    const packages = arkPackageNameMap(packedItems);
    const signature = JSON.stringify(packages);
    if (arkPackageNamesWritten.get(job) === signature) return;
    const fb = window.firebase;
    if (!fb || !fb.db || !fb.doc || !fb.getDoc || !fb.updateDoc || !currentUser) return;
    try {
        const ref = fb.doc(fb.db, 'arkTiedostot', getTuotantoJobDocId(job));
        const snap = await fb.getDoc(ref);
        if (!snap.exists()) return;
        if (JSON.stringify((snap.data() || {}).packages || {}) === signature) {
            arkPackageNamesWritten.set(job, signature);
            return;
        }
        const user = fb.auth && fb.auth.currentUser;
        await fb.updateDoc(ref, {
            packages,
            updatedAt: fb.serverTimestamp(),
            updatedBy: (user && user.email) || ''
        });
        arkPackageNamesWritten.set(job, signature);
    } catch (error) {
        console.error('ARK-pakettinimien päivitys epäonnistui:', error);
    }
}

async function fetchKoePakettiPayload(jobNumber) {
    const cached = paketitJobCache.get(String(jobNumber));
    if (cached && koePakettiPayloadMatches(jobNumber, cached)) return cached;
    if (cached) paketitJobCache.delete(String(jobNumber));
    if (window.firebase && window.firebase.db && currentUser) {
        try {
            const { db, doc, getDoc } = window.firebase;
            const mappedId = koeJobDocIds.get(String(jobNumber));
            let snap = mappedId ? await getDoc(doc(db, 'koeTyot', mappedId)) : null;
            if (!snap || !snap.exists()) {
                snap = await getDoc(doc(db, 'koeTyot', getTuotantoJobDocId(jobNumber)));
            }
            if (snap && snap.exists()) {
                koeJobDocIds.set(String(jobNumber), snap.id);
                const payload = snap.data();
                putPaketitJobCache(jobNumber, payload);
                return payload;
            }
        } catch (error) {
            console.error('❌ Koetyön pakettidokumentin haku epäonnistui:', jobNumber, error);
        }
    }
    const fallback = buildKoeJobPayload(jobNumber);
    if (fallback) putPaketitJobCache(jobNumber, fallback);
    return fallback;
}

async function fetchPaketitJobPayload(jobNumber) {
    if (isKoePakettiJob(jobNumber)) return fetchKoePakettiPayload(jobNumber);
    const cached = paketitJobCache.get(String(jobNumber));
    if (cached && paketitPayloadMatchesIndex(jobNumber, cached)) return cached;
    if (cached) paketitJobCache.delete(String(jobNumber));

    if (window.firebase && window.firebase.db && currentUser) {
        try {
            const { db, doc, getDoc, collection, query, where, getDocs } = window.firebase;
            let snap = null;
            const mappedId = mitatJobDocIds.get(String(jobNumber));
            if (mappedId) {
                snap = await getDoc(doc(db, 'mitatState', mappedId));
            }
            if (!snap || !snap.exists()) {
                snap = await getDoc(doc(db, 'mitatState', getTuotantoJobDocId(jobNumber)));
            }
            if (snap.exists()) {
                mitatJobDocIds.set(String(jobNumber), snap.id);
                const payload = snap.data();
                putPaketitJobCache(jobNumber, payload);
                return payload;
            }
            // Uudelleennimetty työ: dokumentin ID ei enää vastaa työnumeroa,
            // joten haetaan jobNumber-kentällä.
            const qs = await getDocs(query(
                collection(db, 'mitatState'),
                where('jobNumber', '==', String(jobNumber))
            ));
            let payload = null;
            qs.forEach((jobDoc) => {
                if (payload) return;
                payload = jobDoc.data();
                mitatJobDocIds.set(String(jobNumber), jobDoc.id);
            });
            if (payload) {
                putPaketitJobCache(jobNumber, payload);
                return payload;
            }
        } catch (error) {
            console.error('❌ Paketit-työdokumentin haku epäonnistui:', jobNumber, error);
        }
    }

    const fallback = buildTuotantoJobPayload(jobNumber);
    if (fallback) {
        putPaketitJobCache(jobNumber, fallback);
    }
    return fallback;
}

function clearJobDeepLinkFromUrl() {
    try {
        const url = new URL(window.location.href);
        if (!url.searchParams.has('tyo')) return;
        url.searchParams.delete('tyo');
        const search = url.searchParams.toString();
        const newUrl = url.pathname + (search ? `?${search}` : '') + url.hash;
        history.replaceState(null, '', newUrl);
    } catch (error) {
        console.warn('Deep link URL-siivous epäonnistui:', error);
    }
}

function focusJobSection(jobId) {
    const itemsEl = document.getElementById(jobId);
    if (!itemsEl) return false;

    if (itemsEl.style.display === 'none') {
        if (jobId.startsWith('paketit-job-')) {
            void togglePaketitJobDetails(jobId);
        } else {
            toggleJobDetails(jobId);
        }
    }

    const section = itemsEl.closest('.mitat-job-section') || itemsEl;
    section.classList.add('mitat-job-deep-link-target');
    if (deepLinkHighlightTimer) {
        clearTimeout(deepLinkHighlightTimer);
    }
    deepLinkHighlightTimer = setTimeout(() => {
        section.classList.remove('mitat-job-deep-link-target');
        deepLinkHighlightTimer = null;
    }, 2000);

    const mitatPanel = document.getElementById('mitatJobPanel');
    if (mitatPanel && mitatPanel.contains(section)) {
        mitatPanel.scrollTo({ top: 0, behavior: 'auto' });
    } else {
        section.scrollIntoView({ block: 'start', behavior: 'auto' });
    }

    const sidebarBtn = document.querySelector('#mitatJobSidebar .mitat-sidebar-item--selected');
    if (sidebarBtn) {
        sidebarBtn.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    }
    return true;
}

function applyPendingJobDeepLink() {
    if (isWarehouseUser) {
        pendingJobDeepLink = null;
        clearJobDeepLinkFromUrl();
        return;
    }
    if (!pendingJobDeepLink || !mitatStateLoaded) return;

    const jobNumber = pendingJobDeepLink;
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const inLocal = Object.prototype.hasOwnProperty.call(mittatData, jobNumber);
    const inIndex = paketitIndexJobs.some((row) => String(row.jobNumber) === String(jobNumber));

    if (!inLocal && !inIndex) {
        if (!paketitIndexLoaded) return;
        showToast(`Työnumeroa ${jobNumber} ei löytynyt.`, 'warning');
        pendingJobDeepLink = null;
        clearJobDeepLinkFromUrl();
        return;
    }

    const fullyPacked = inLocal && isJobFullyPacked(jobNumber);
    if (fullyPacked || (!inLocal && inIndex)) {
        if (!paketitIndexLoaded) return;
        const paketitView = document.getElementById('paketitView');
        const paketitVisible = paketitView && !paketitView.classList.contains('d-none');
        if (!paketitVisible) {
            switchView('paketit');
            skipNextPaketitViewReload = true;
            return;
        }
        const jobId = jobDomId('paketit-job', jobNumber);
        if (focusJobSection(jobId)) {
            pendingJobDeepLink = null;
            clearJobDeepLinkFromUrl();
        } else {
            showToast(`Työnumeroa ${jobNumber} ei löytynyt paketeista.`, 'warning');
            pendingJobDeepLink = null;
            clearJobDeepLinkFromUrl();
        }
        return;
    }

    selectedMitatJobNumber = jobNumber;
    const mittatView = document.getElementById('mittatView');
    const mitatVisible = mittatView && !mittatView.classList.contains('d-none');
    if (!mitatVisible) {
        switchView('mitat');
        return;
    }

    const panelSection = document.querySelector('#mitatJobPanel .mitat-job-section');
    const panelJob = panelSection && panelSection.dataset.jobNumber
        ? decodeURIComponent(panelSection.dataset.jobNumber)
        : null;
    if (panelJob !== jobNumber) {
        loadMittatView();
        return;
    }

    const jobId = jobDomId('job', jobNumber);
    if (focusJobSection(jobId)) {
        pendingJobDeepLink = null;
        clearJobDeepLinkFromUrl();
    } else {
        showToast(`Työnumeroa ${jobNumber} ei löytynyt tuotannosta.`, 'warning');
        pendingJobDeepLink = null;
        clearJobDeepLinkFromUrl();
    }
}

function enterAuthenticatedApp() {
    const loginScreen = document.getElementById('loginScreen');
    if (!loginScreen || loginScreen.classList.contains('d-none')) {
        return;
    }

    console.log('🔵 Piilotetaan loginScreen...');
    loginScreen.classList.add('d-none');
    updateSyncStatus(true);
    setupRealtimeListeners();

    if (isWarehouseUser) {
        console.log('🔵 Avataan materiaalivarasto');
        pendingJobDeepLink = null;
        clearJobDeepLinkFromUrl();
        switchView('mitat');
    } else if (pendingJobDeepLink || isCoordinator) {
        console.log('🔵 Avataan Mitat-näkymä (deep link tai koordinaattori)');
        switchView('mitat');
    } else {
        console.log('🔵 Näytetään calculatorScreen...');
        document.getElementById('calculatorScreen').classList.remove('d-none');

        scannerEnabled = false;
        localStorage.setItem('scannerEnabled', 'false');
        const scanToggle = document.getElementById('scannerToggle');
        if (scanToggle) scanToggle.checked = false;
        const scannerPanel = document.getElementById('scannerPanel');
        const inputsRow = document.getElementById('calculatorInputsRow');
        if (scannerPanel) scannerPanel.style.display = 'none';
        if (inputsRow) inputsRow.style.display = '';
        const scanReviewCard = document.getElementById('scanReviewCard');
        if (scanReviewCard) scanReviewCard.style.display = 'none';

        pystypaneliEnabled = false;
        localStorage.setItem('pystypaneliEnabled', 'false');
        const pystypaneliToggle = document.getElementById('pystypaneliToggle');
        if (pystypaneliToggle) pystypaneliToggle.checked = false;

        verkkoEnabled = false;
        localStorage.setItem('verkkoEnabled', 'false');
        const verkkoToggle = document.getElementById('verkkoToggle');
        if (verkkoToggle) verkkoToggle.checked = false;
        updateCalculatorButtonVisibility();
        syncManualBulkUi();

        console.log('🔵 Valitaan default-laskuri...');
        selectCalculator('janisol-pariovi');
        syncArkTiedostoButton();
    }

    showToast(`Tervetuloa${isAdmin ? ' Admin' : ''}!`, 'success');
    console.log('✅ Kirjautuminen valmis!');
}

// Firebase Auth State Listener
async function initializeFirebaseAuth() {
    await waitForFirebase();
    
    const { auth, onAuthStateChanged } = window.firebase;
    
    onAuthStateChanged(auth, (user) => {
        if (user) {
            console.log('🔐 Käyttäjä kirjautunut:', user.email);
            currentUser = user;
            isAdmin = checkIsAdmin(user.email);
            isCoordinator = checkIsCoordinator(user.email);
            isWarehouseUser = checkIsWarehouseUser(user.email);
            updateSyncStatus(true);
            updateAdminAccessUI();
            const loginScreen = document.getElementById('loginScreen');
            if (loginScreen && !loginScreen.classList.contains('d-none')) {
                enterAuthenticatedApp();
            }
        } else {
            console.log('🔓 Ei kirjautunutta käyttäjää');
            currentUser = null;
            isAdmin = false;
            isCoordinator = false;
            isWarehouseUser = false;
            updateSyncStatus(false);
            updateAdminAccessUI();
        }
    });
}

// Setup realtime listeners for Firestore
function setupRealtimeListeners() {
    stopRealtimeListeners();
    if (!window.firebase || !window.firebase.db) {
        console.warn('⚠️ Firebase ei ole saatavilla, käytetään vain localStoragea');
        return;
    }
    
    const { db, collection, onSnapshot, doc, query, where } = window.firebase;
    
    console.log('🎧 Aloitetaan reaaliaikainen kuuntelu...');
    
    // LISTENER 3: Formula sets collection
    try {
        console.log('🎧 Aloitetaan kaavasetit-listener...');
        let isFirstLoadFormulas = true;
        formulaSetsUnsubscribe = onSnapshot(
            collection(db, 'formulaSets'),
            (snapshot) => {
                console.log('🔔🔔🔔 KAAVASETIT PÄIVITETTY FIRESTORESTA!');
                console.log('  - Dokumentteja:', snapshot.size);
                console.log('  - Ensimmäinen lataus:', isFirstLoadFormulas);
                
                // Update localStorage backup
                const sets = {};
                snapshot.forEach((doc) => {
                    const data = doc.data();
                    const setName = data.name || doc.id;
                    console.log('  📋 Kaavasetti:', setName, '(ID:', doc.id, ')');
                    sets[setName] = {
                        ...data.formulas,
                        _firestoreId: doc.id,
                        _createdBy: data.createdBy,
                        _createdAt: data.createdAt
                    };
                });
                console.log('  - Kaavasetit yhteensä:', Object.keys(sets).length);
                localStorage.setItem('formulaSets', JSON.stringify(sets));
                
                // Refresh formula sets dropdown
                const select = document.getElementById('activeFormulaSet');
                if (select) {
                    const currentValue = select.value;
                    loadFormulaSetsList();
                    // Try to restore previous selection if it still exists
                    if (select.querySelector(`option[value="${currentValue}"]`)) {
                        select.value = currentValue;
                    }
                }
                
                // Show toast notifications (but not on first load)
                if (!isFirstLoadFormulas) {
                    snapshot.docChanges().forEach((change) => {
                        const data = change.doc.data();
                        if (change.type === "added") {
                            showToast(`Uusi kaavasetti: ${data.name}`, 'info');
                        } else if (change.type === "modified") {
                            showToast(`Kaavasetti päivitetty: ${data.name}`, 'info');
                        } else if (change.type === "removed") {
                            showToast(`Kaavasetti poistettu`, 'info');
                        }
                    });
                }
                isFirstLoadFormulas = false;
            },
            (error) => {
                console.error('❌ FormulaSets-kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe formulaSets-kuuntelijan luonnissa:', error);
    }

    // LISTENER 4: Active production jobs (status == active)
    try {
        let isFirstLoadMitat = true;
        mitatStateUnsubscribe = onSnapshot(
            query(collection(db, 'mitatState'), where('status', '==', 'active')),
            (snapshot) => {
                const payloads = [];
                const docIdToJob = new Map();
                snapshot.forEach((jobDoc) => {
                    const data = jobDoc.data();
                    if (data && data.jobNumber) {
                        payloads.push(data);
                        docIdToJob.set(jobDoc.id, String(data.jobNumber));
                    }
                });
                // Ylläpidä työnumero → dokumentti-ID -karttaa. Jos dokumentin
                // jobNumber on vaihtunut (rename toisella laitteella), poista
                // vanhentunut kirjaus, jotta kirjoitukset eivät osu väärään työhön.
                mitatJobDocIds.forEach((docId, jobKey) => {
                    if (docIdToJob.has(docId) && docIdToJob.get(docId) !== jobKey) {
                        mitatJobDocIds.delete(jobKey);
                    }
                });
                docIdToJob.forEach((jobKey, docId) => {
                    mitatJobDocIds.set(jobKey, docId);
                });
                lastKnownJobCount = payloads.length;
                applyActiveJobPayloadsToLocalStorage(payloads);
                mitatStateLoaded = true;

                let isOwnUpdate = true;
                let hasRemoval = false;
                let hasAddition = false;
                if (typeof snapshot.docChanges === 'function') {
                    const changes = snapshot.docChanges();
                    hasRemoval = changes.some((change) => change.type === 'removed');
                    hasAddition = changes.some((change) => change.type === 'added');
                    if (changes.length === 0) {
                        isOwnUpdate = false;
                    } else {
                        isOwnUpdate = changes.every((change) => change.doc.data().updatedBy === currentUser?.email);
                    }
                }

                const mittatView = document.getElementById('mittatView');
                if (mittatView && !mittatView.classList.contains('d-none') && (!isOwnUpdate || isFirstLoadMitat || hasRemoval || hasAddition)) {
                    loadMittatView();
                }
                if (isFirstLoadMitat || pendingJobDeepLink) {
                    applyPendingJobDeepLink();
                }

                if (!isFirstLoadMitat && !isOwnUpdate) {
                    showToast('Mitat-sivu päivitetty reaaliajassa', 'info');
                }
                isFirstLoadMitat = false;
            },
            (error) => {
                console.error('❌ Aktiivisten töiden kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe aktiivisten töiden kuuntelijan luonnissa:', error);
    }

    // LISTENER 5: Mitat inputs document (erillinen pieni dokumentti luotettavaa inputs-synkronia varten)
    try {
        mitatInputsUnsubscribe = onSnapshot(
            doc(db, 'mitatState', 'inputs'),
            (docSnapshot) => {
                if (!docSnapshot.exists()) return;
                const data = docSnapshot.data();
                localStorage.setItem('mitatInputs', JSON.stringify(data.inputs || {}));
            },
            (error) => {
                console.error('❌ MitatInputs-kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe mitatInputs-kuuntelijan luonnissa:', error);
    }

    try {
        paketitIndexUnsubscribe = onSnapshot(
            doc(db, 'mitatState', 'paketitIndex'),
            (docSnapshot) => {
                if (!docSnapshot.exists()) {
                    paketitIndexJobs = [];
                    if (paketitIndexCopyDone) {
                        paketitIndexLoaded = true;
                    }
                    return;
                }
                const data = docSnapshot.data() || {};
                const nextJobs = Array.isArray(data.jobs) ? data.jobs.slice() : [];
                invalidatePaketitJobCacheForIndexChanges(paketitIndexJobs, nextJobs);
                paketitIndexJobs = nextJobs;
                paketitIndexLoaded = true;

                const paketitView = document.getElementById('paketitView');
                if (paketitView && !paketitView.classList.contains('d-none')) {
                    if (skipNextPaketitViewReload) {
                        skipNextPaketitViewReload = false;
                    } else {
                        loadPaketitView();
                    }
                }
                if (pendingJobDeepLink) {
                    applyPendingJobDeepLink();
                }
            },
            (error) => {
                console.error('❌ PaketitIndex-kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe paketitIndex-kuuntelijan luonnissa:', error);
    }

    try {
        kokoonpanijatUnsubscribe = onSnapshot(
            doc(db, 'mitatState', 'kokoonpanijat'),
            (docSnapshot) => {
                if (!docSnapshot.exists()) {
                    kokoonpanijatLoaded = true;
                    if (getKokoonpanijat().length > 0 || pendingKokoonpanijaDeletes.size > 0) {
                        void syncKokoonpanijatToFirestore();
                    }
                    return;
                }
                const raw = normalizeKokoonpanijatState(docSnapshot.data() || {});
                const deletedBefore = pendingKokoonpanijaDeletes.size;
                const localHasMoreDeleted = mergeDeletedKokoonpanijaIds(raw.deletedIds);
                const learnedDeletes = pendingKokoonpanijaDeletes.size > deletedBefore;
                const incoming = omitPendingKokoonpanijatState(raw);
                const rawHadPending = raw.users.some((user) => isKokoonpanijaDeletePending(user.id));
                const same = kokoonpanijatStateEqual(incoming, buildKokoonpanijatPayload());
                if (!same) {
                    applyKokoonpanijatPayloadToLocalStorage(incoming);
                    reconcileKokoonpanoRoster('people');
                } else if (learnedDeletes) {
                    reconcileKokoonpanoRoster('people');
                }
                kokoonpanijatLoaded = true;
                if (rawHadPending || localHasMoreDeleted) void syncKokoonpanijatToFirestore();
                if (!same) {
                    const mittatView = document.getElementById('mittatView');
                    if (mittatView && !mittatView.classList.contains('d-none')) {
                        loadMittatView();
                    } else {
                        renderKokoonpanijatBar();
                    }
                    refreshKokoonpanijatOpenModals();
                }
            },
            (error) => {
                console.error('❌ Kokoonpanijat-kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe kokoonpanijat-kuuntelijan luonnissa:', error);
    }

    try {
        maaliVarastoUnsubscribe = onSnapshot(
            doc(db, 'mitatState', 'maaliVarasto'),
            (docSnapshot) => {
                if (!docSnapshot.exists()) {
                    maaliVarastoLoaded = true;
                    if (maaliVarastoLocalHasData()) {
                        void syncMaaliVarastoToFirestore();
                    }
                    return;
                }
                const incoming = maaliVarastoPayloadFromRemote(docSnapshot.data() || {});
                const same = maaliVarastoStateKey(incoming) === maaliVarastoStateKey(buildMaaliVarastoPayload());
                if (!same) applyMaaliVarastoPayload(incoming);
                maaliVarastoLoaded = true;
                if (!same) {
                    const mittatView = document.getElementById('mittatView');
                    if (mittatView && !mittatView.classList.contains('d-none')) {
                        loadMittatView();
                    }
                }
            },
            (error) => {
                console.error('❌ Maalivarasto-kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe maalivarasto-kuuntelijan luonnissa:', error);
    }

    try {
        lasilistaVarastoUnsubscribe = onSnapshot(
            doc(db, 'mitatState', 'lasilistaVarasto'),
            (docSnapshot) => {
                if (!docSnapshot.exists()) {
                    lasilistaVarastoLoaded = true;
                    if (lasilistaVarastoLocalHasData()) {
                        void syncLasilistaVarastoToFirestore();
                    }
                    return;
                }
                const incoming = lasilistaVarastoPayloadFromRemote(docSnapshot.data() || {});
                const same = lasilistaVarastoStateKey(incoming) === lasilistaVarastoStateKey(buildLasilistaVarastoPayload());
                if (!same) applyLasilistaVarastoPayload(incoming);
                lasilistaVarastoLoaded = true;
                if (!same) {
                    const mittatView = document.getElementById('mittatView');
                    if (mittatView && !mittatView.classList.contains('d-none')) {
                        loadMittatView();
                    }
                }
            },
            (error) => {
                console.error('❌ Lasilista varasto -kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe lasilista varasto -kuuntelijan luonnissa:', error);
    }

    try {
        lapivientiUnsubscribe = onSnapshot(
            doc(db, 'mitatState', 'lapivienti'),
            (docSnapshot) => {
                handleLapivientiSnapshot(docSnapshot);
            },
            (error) => {
                console.error('❌ Läpivienti-kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe läpivienti-kuuntelijan luonnissa:', error);
    }

    try {
        koeJobsUnsubscribe = onSnapshot(
            query(collection(db, 'koeTyot'), where('jobNumber', '>', '')),
            (snapshot) => {
                handleKoeJobsSnapshot(snapshot);
            },
            (error) => {
                console.error('❌ Koetöiden kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe koetöiden kuuntelijan luonnissa:', error);
    }

    try {
        koeAsetuksetUnsubscribe = onSnapshot(
            doc(db, 'koeTyot', 'asetukset'),
            (docSnapshot) => {
                if (!docSnapshot.exists()) {
                    lastKoeAsetukset = koeAsetuksetFromStorage({});
                    koeAsetuksetLoaded = true;
                    if (koeAsetuksetHasContent(koeAsetuksetFromStorage())) void syncKoeAsetuksetFromLocal();
                    return;
                }
                applyRemoteKoeAsetukset(docSnapshot.data() || {});
                koeAsetuksetLoaded = true;
            },
            (error) => {
                console.error('❌ Koetyön asetusten kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe koetyön asetusten kuuntelijan luonnissa:', error);
    }

    try {
        koeKapasiteettiUnsubscribe = onSnapshot(
            doc(db, 'koeTyot', 'kapasiteetti'),
            (docSnapshot) => {
                if (!docSnapshot.exists()) {
                    lastKoeKapasiteetti = emptyKoeKapasiteetti();
                    koeKapasiteettiLoaded = true;
                    const removedPendingWorker = dropPendingKokoonpanoWorkersLocally();
                    if (removedPendingWorker || koeKapasiteettiHasWorkers(readKuormaKapasiteettiStorage().kapasiteetti)) {
                        void syncKoeKapasiteettiFromLocal();
                    }
                    return;
                }
                const remoteData = docSnapshot.data() || {};
                const remoteKapasiteetti = remoteData.kapasiteetti || emptyKoeKapasiteetti();
                const localHasMoreDeleted = mergeDeletedKokoonpanijaIds(remoteData.deletedKokoonpanoIds);
                const serverHasPendingDelete = koeDepartmentWorkers(remoteKapasiteetti, 'kokoonpano')
                    .some((worker) => isKokoonpanijaDeletePending(worker && worker.id));
                applyRemoteKoeKapasiteetti(remoteKapasiteetti, remoteData.deletedKokoonpanoIds);
                koeKapasiteettiLoaded = true;
                if (serverHasPendingDelete || localHasMoreDeleted) void syncKoeKapasiteettiFromLocal();
            },
            (error) => {
                console.error('❌ Koetyön kapasiteetin kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe koetyön kapasiteetin kuuntelijan luonnissa:', error);
    }

    try {
        koeAjoitusUnsubscribe = onSnapshot(
            doc(db, 'koeTyot', 'ajoitus'),
            (docSnapshot) => {
                const schedule = docSnapshot.exists() ? decodeKoeSlots((docSnapshot.data() || {}).slots) : {};
                if (!docSnapshot.exists()) {
                    lastKoeAjoitus = {};
                    koeAjoitusLoaded = true;
                    if (Object.keys(readKoeAjoitusMap()).length > 0) void syncKoeAjoitusFromLocal();
                    return;
                }
                applyRemoteKoeAjoitus(schedule);
                koeAjoitusLoaded = true;
            },
            (error) => {
                console.error('❌ Koetyön ajoituksen kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe koetyön ajoituksen kuuntelijan luonnissa:', error);
    }

    try {
        koePaketitIndexUnsubscribe = onSnapshot(
            doc(db, 'koeTyot', 'paketitIndex'),
            (docSnapshot) => {
                const nextJobs = docSnapshot.exists() && Array.isArray((docSnapshot.data() || {}).jobs)
                    ? docSnapshot.data().jobs.slice()
                    : [];
                invalidatePaketitJobCacheForIndexChanges(koePaketitIndexJobs, nextJobs);
                koePaketitIndexJobs = nextJobs;
                const paketitView = document.getElementById('paketitView');
                if (paketitView && !paketitView.classList.contains('d-none') && isKuormaShownInProduction()) {
                    loadPaketitView();
                }
            },
            (error) => {
                console.error('❌ Koetöiden paketti-indeksin kuunteluvirhe:', error);
            }
        );
    } catch (error) {
        console.error('❌ Virhe koetöiden paketti-indeksin kuuntelijan luonnissa:', error);
    }
    
    console.log('✅ Reaaliaikaiset kuuntelijat aktivoitu!');
}

// Stop realtime listeners
function stopRealtimeListeners() {
    console.log('🛑 Lopetetaan reaaliaikaiset kuuntelijat...');
    
    if (formulaSetsUnsubscribe) {
        formulaSetsUnsubscribe();
        formulaSetsUnsubscribe = null;
    }

    if (mitatStateUnsubscribe) {
        mitatStateUnsubscribe();
        mitatStateUnsubscribe = null;
    }

    if (mitatInputsUnsubscribe) {
        mitatInputsUnsubscribe();
        mitatInputsUnsubscribe = null;
    }

    if (paketitIndexUnsubscribe) {
        paketitIndexUnsubscribe();
        paketitIndexUnsubscribe = null;
    }

    if (kokoonpanijatUnsubscribe) {
        kokoonpanijatUnsubscribe();
        kokoonpanijatUnsubscribe = null;
    }
    kokoonpanijatLoaded = false;

    if (maaliVarastoUnsubscribe) {
        maaliVarastoUnsubscribe();
        maaliVarastoUnsubscribe = null;
    }
    maaliVarastoLoaded = false;

    if (lasilistaVarastoUnsubscribe) {
        lasilistaVarastoUnsubscribe();
        lasilistaVarastoUnsubscribe = null;
    }
    lasilistaVarastoLoaded = false;

    if (lapivientiUnsubscribe) {
        lapivientiUnsubscribe();
        lapivientiUnsubscribe = null;
    }
    lapivientiLoaded = false;
    lapivientiCloudReady = false;
    lapivientiPendingOps = [];
    lapivientiSyncing = false;
    lapivientiSyncAttempts = 0;

    if (koeJobsUnsubscribe) {
        koeJobsUnsubscribe();
        koeJobsUnsubscribe = null;
    }
    if (koeAsetuksetUnsubscribe) {
        koeAsetuksetUnsubscribe();
        koeAsetuksetUnsubscribe = null;
    }
    if (koeKapasiteettiUnsubscribe) {
        koeKapasiteettiUnsubscribe();
        koeKapasiteettiUnsubscribe = null;
    }
    if (koeAjoitusUnsubscribe) {
        koeAjoitusUnsubscribe();
        koeAjoitusUnsubscribe = null;
    }
    if (koePaketitIndexUnsubscribe) {
        koePaketitIndexUnsubscribe();
        koePaketitIndexUnsubscribe = null;
    }
    
    console.log('✅ Kuuntelijat lopetettu');
}

// Global keyboard accessibility delegation.
// Custom role="button" divs and the preset-checkbox widget are not
// natively focusable/actionable; this makes Enter/Space activate them.
document.addEventListener('keydown', function(e) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;

    const target = e.target;
    if (!target || typeof target.matches !== 'function') return;

    if (target.matches('[role="button"], .admin-accordion-header, .formula-sub-header, .mitat-job-header, .mitat-item-header')) {
        // Avoid double-firing when focus is inside a real <button> within the header.
        if (target.tagName === 'BUTTON' || target.tagName === 'INPUT') return;
        e.preventDefault();
        target.click();
    }
});

function jobNumberFromMitatSection(section) {
    const encoded = section && section.dataset ? section.dataset.jobNumber : '';
    if (!encoded) return '';
    try {
        return decodeURIComponent(encoded);
    } catch (error) {
        return '';
    }
}

function packingShortcutJobNumber() {
    const mittatView = document.getElementById('mittatView');
    if (!mittatView || mittatView.classList.contains('d-none')) return '';
    if (isKatseluMode()) return '';
    if (isTuotantoContentView || isLapivientiView || isMateriaaliVarastoView || isKuormaKapasiteettiView || isYleistaulukkoView || isTuotantoketjuView) return '';
    const openJobs = [];
    mittatView.querySelectorAll('.mitat-job-items').forEach((el) => {
        if (el.style.display === 'none') return;
        const section = el.closest('.mitat-job-section');
        const jobNumber = jobNumberFromMitatSection(section);
        if (jobNumber) openJobs.push({ section, jobNumber });
    });
    if (!openJobs.length) return '';
    const active = document.activeElement;
    if (active && typeof active.closest === 'function') {
        const focused = openJobs.find((job) => job.section === active.closest('.mitat-job-section'));
        if (focused) return focused.jobNumber;
    }
    return openJobs.length === 1 ? openJobs[0].jobNumber : '';
}

function packingJobHasSelection(jobNumber) {
    const prefix = `${jobNumber}||`;
    return Object.keys(selectedPackingItems).some((key) => key.startsWith(prefix) && selectedPackingItems[key]);
}

document.addEventListener('keydown', function(e) {
    if (document.querySelector('.modal.show')) return;

    const ctrlP = e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && e.code === 'KeyP';
    if (ctrlP) {
        const jobNumber = packingShortcutJobNumber();
        if (!jobNumber) return;
        e.preventDefault();
        e.stopPropagation();
        if (!(isPackingListMode && selectedPackingJobNumber === jobNumber)) {
            startPackingListForJob(jobNumber);
        }
        return;
    }

    if (isBlockAssignMode) {
        if (e.key === 'Escape') {
            e.preventDefault();
            clearBlockAssignMode();
            loadMittatView();
            return;
        }

        if (e.key !== 'Enter') return;
        const blockTag = e.target && e.target.tagName;
        if (blockTag === 'INPUT' || blockTag === 'TEXTAREA' || blockTag === 'SELECT') return;
        e.preventDefault();
        e.stopPropagation();
        openJobBlocksPickModal();
        return;
    }

    if (e.key !== 'Enter' || e.repeat) return;
    if (!isPackingListMode || !selectedPackingJobNumber) return;
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!packingJobHasSelection(selectedPackingJobNumber)) return;
    e.preventDefault();
    e.stopPropagation();
    downloadPackingList(selectedPackingJobNumber);
}, true);

// Close admin panel on Escape key.
document.addEventListener('keydown', function(e) {
    if (e.key !== 'Escape') return;
    const overlay = document.getElementById('adminPanelOverlay');
    if (overlay && !overlay.classList.contains('d-none')) {
        closeAdminPanel();
    }
});

document.addEventListener('DOMContentLoaded', function() {
    bindMitatSplitHandle();

    // Load kick plate setting
    const kickPlateEnabled = localStorage.getItem('kickPlateEnabled');
    if (kickPlateEnabled !== null) {
        settings.kickPlateEnabled = kickPlateEnabled === 'true';
        const toggle = document.getElementById('kickPlateToggle');
        if (toggle) toggle.checked = settings.kickPlateEnabled;
        
        // Update field visibility on page load
        const kickPlateContainer = document.getElementById('kickPlateHeightContainer');
        if (kickPlateContainer) {
            kickPlateContainer.style.display = settings.kickPlateEnabled ? '' : 'none';
        }
    }

    // Load seal threshold setting
    const sealThresholdEnabled = localStorage.getItem('sealThresholdEnabled');
    if (sealThresholdEnabled !== null) {
        settings.sealThresholdEnabled = sealThresholdEnabled === 'true';
    }

    const umpioviEnabled = localStorage.getItem('umpioviEnabled');
    if (umpioviEnabled !== null) {
        settings.umpioviEnabled = umpioviEnabled === 'true';
    }

    const umpivasikkaEnabled = localStorage.getItem('umpivasikkaEnabled');
    if (umpivasikkaEnabled !== null) {
        settings.umpivasikkaEnabled = umpivasikkaEnabled === 'true';
    }
    
    // Initialize Firebase Auth listener
    readJobDeepLinkFromUrl();
    initializeFirebaseAuth();
    
    // Update settings info display
    updateSettingsInfo();
    updateCalculatorInputVisibility();
    bindSettingsLiveUpdateHandlers();
    initScanner();
    initPystypaneli();
    initVerkko();
});

// Valid passwords
const VALID_PASSWORDS = ['Soma<3', '1234'];

function isWindowCalculatorType(type = currentCalculator) {
    return Boolean(type && type.includes('ikkuna'));
}

function isVerkkoCalculatorType(type = currentCalculator) {
    return Boolean(type && String(type).startsWith('verkko-'));
}

function isDoorCalculatorType(type = currentCalculator) {
    return Boolean(type && !type.includes('ikkuna') && !String(type).startsWith('verkko-'));
}

function isUmpioviNoResultsMode() {
    return isDoorCalculatorType() &&
        settings.umpioviEnabled === true &&
        settings.kickPlateEnabled === false &&
        settings.sealThresholdEnabled === true;
}

const SCANNER_HIDDEN_SETTINGS = [
    'gapOptionSetting', 'paneCountSetting', 'calculatorTogglesRow',
    'umpioviSetting', 'umpivasikkaSetting', 'kickPlateSetting', 'sealThresholdSetting'
];

const VERKKO_HIDDEN_SETTINGS = [
    'gapOptionSetting', 'calculatorTogglesRow',
    'umpioviSetting', 'umpivasikkaSetting', 'kickPlateSetting', 'sealThresholdSetting'
];

const STANDARD_CALC_BUTTON_IDS = [
    'btn-janisol-pariovi', 'btn-janisol-kayntiovi',
    'btn-economy-kayntiovi', 'btn-economy-pariovi',
    'btn-janisol-ikkuna', 'btn-economy-ikkuna'
];

const WINDOW_CALC_BUTTON_IDS = ['btn-janisol-ikkuna', 'btn-economy-ikkuna'];

const VERKKO_CALC_BUTTON_IDS = ['btn-verkko-ovi', 'btn-verkko-seina'];

function hideScannerSettings() {
    SCANNER_HIDDEN_SETTINGS.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
}

function hideVerkkoSettings() {
    VERKKO_HIDDEN_SETTINGS.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
}

function updateCalculatorButtonVisibility() {
    STANDARD_CALC_BUTTON_IDS.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        const hideWindow = pystypaneliEnabled && WINDOW_CALC_BUTTON_IDS.includes(id);
        el.classList.toggle('d-none', !!verkkoEnabled || hideWindow);
    });
    VERKKO_CALC_BUTTON_IDS.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle('d-none', !verkkoEnabled);
    });
}

function updateCalculatorInputVisibility() {
    const peittoContainer = document.getElementById('pystypaneliYContainer');
    if (peittoContainer) {
        peittoContainer.style.display = (pystypaneliEnabled && !scannerEnabled && !verkkoEnabled) ? '' : 'none';
    }

    if (scannerEnabled) {
        hideScannerSettings();
        return;
    }
    if (verkkoEnabled || isVerkkoCalculatorType()) {
        hideVerkkoSettings();
        const mainWidthContainer = document.getElementById('mainDoorWidthContainer');
        const sideDoorContainer = document.getElementById('sideDoorWidthContainer');
        const kickPlateContainer = document.getElementById('kickPlateHeightContainer');
        const paneInputsContainer = document.getElementById('paneHeightInputs');
        const paneCountSetting = document.getElementById('paneCountSetting');
        const isVerkkoSeinaMulti = currentCalculator === 'verkko-seina' && settings.paneCount > 1;
        if (mainWidthContainer) mainWidthContainer.style.display = isVerkkoSeinaMulti ? 'none' : '';
        if (sideDoorContainer) sideDoorContainer.style.display = 'none';
        if (kickPlateContainer) kickPlateContainer.style.display = 'none';
        if (paneInputsContainer) paneInputsContainer.style.display = '';
        if (paneCountSetting) paneCountSetting.style.display = '';
        return;
    }
    const isWindowCalculator = isWindowCalculatorType();
    const isPariovi = currentCalculator && currentCalculator.includes('pariovi');
    const isUmpiovi = isDoorCalculatorType() && settings.umpioviEnabled === true;

    const mainWidthContainer = document.getElementById('mainDoorWidthContainer');
    const sideDoorContainer = document.getElementById('sideDoorWidthContainer');
    const kickPlateContainer = document.getElementById('kickPlateHeightContainer');
    const paneInputsContainer = document.getElementById('paneHeightInputs');

    if (mainWidthContainer) {
        if (isWindowCalculator && settings.paneCount > 1) {
            mainWidthContainer.style.display = 'none';
        } else {
            mainWidthContainer.style.display = '';
        }
    }

    if (sideDoorContainer) {
        if (isWindowCalculator) {
            sideDoorContainer.style.display = 'none';
        } else {
            sideDoorContainer.style.display = isPariovi ? 'block' : 'none';
        }
    }

    if (kickPlateContainer) {
        kickPlateContainer.style.display = settings.kickPlateEnabled ? '' : 'none';
    }

    if (paneInputsContainer) {
        paneInputsContainer.style.display = isUmpiovi ? 'none' : '';
    }

    const umpioviSettingEl = document.getElementById('umpioviSetting');
    if (umpioviSettingEl) {
        umpioviSettingEl.style.display = isWindowCalculator ? 'none' : '';
    }

    const sealThresholdSettingEl = document.getElementById('sealThresholdSetting');
    if (sealThresholdSettingEl) {
        sealThresholdSettingEl.style.display = isWindowCalculator ? 'none' : '';
    }

    const gapOptionSettingEl = document.getElementById('gapOptionSetting');
    if (gapOptionSettingEl) {
        gapOptionSettingEl.style.display = isWindowCalculator ? 'none' : '';
    }

    const umpivasikkaSettingEl = document.getElementById('umpivasikkaSetting');
    if (umpivasikkaSettingEl) {
        const showUmpivasikka = isPariovi && !settings.umpioviEnabled;
        umpivasikkaSettingEl.style.display = showUmpivasikka ? '' : 'none';
    }
}

function bindSettingsLiveUpdateHandlers() {
    const settingIds = ['gapOption', 'paneCount', 'kickPlateToggle', 'sealThresholdToggle', 'umpioviToggle', 'umpivasikkaToggle'];

    settingIds.forEach((id) => {
        const el = document.getElementById(id);
        if (!el || el.dataset.liveApplyBound === '1') return;

        // Ensure result updates immediately from settings controls.
        el.addEventListener('input', applySettings);
        el.addEventListener('change', applySettings);
        el.dataset.liveApplyBound = '1';
    });
}

function updateAdminAccessUI() {
    const adminLockButton = document.getElementById('adminLockButton');
    if (adminLockButton) {
        adminLockButton.style.display = isAdmin ? '' : 'none';
    }

    const laskinToggleMain = document.getElementById('btn-view-laskin');
    const laskinToggleMitat = document.getElementById('btn-view-laskin-2');
    const laskinTogglePaketit = document.getElementById('btn-view-laskin-3');
    if (laskinToggleMain) {
        laskinToggleMain.style.display = isCoordinator ? 'none' : '';
    }
    if (laskinToggleMitat) {
        laskinToggleMitat.style.display = isCoordinator ? 'none' : '';
    }
    if (laskinTogglePaketit) {
        laskinTogglePaketit.style.display = isCoordinator ? 'none' : '';
    }

    document.querySelectorAll('.view-toggle-container').forEach((el) => {
        el.style.display = isWarehouseUser ? 'none' : '';
    });
    document.querySelectorAll('.app-display-options-btn').forEach((btn) => {
        btn.style.display = isWarehouseUser ? 'none' : '';
    });
}

// Wait for DOM to be ready before attaching login handler
function attachLoginHandler() {
    console.log('🔵 Yritetään liittää login event listener...');
    const loginForm = document.getElementById('loginForm');
    if (!loginForm) {
        console.error('❌ VIRHE: loginForm-elementtiä ei löydy!');
        return;
    }
    console.log('✅ loginForm löytyi, liitetään event listener');

    // Login handling with Firebase
    loginForm.addEventListener('submit', async function(e) {
    e.preventDefault();
    console.log('🔵 Login-lomake lähetetty!');
    
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const errorDiv = document.getElementById('loginError');
    
    console.log('🔵 Email:', email);
    console.log('🔵 Odotetaan Firebasea...');
    
    // Wait for Firebase to be ready
    await waitForFirebase();
    console.log('✅ Firebase valmis!');
    
    // Validate email format
    if (!email.includes('@')) {
        console.log('❌ Virheellinen email-muoto');
        errorDiv.textContent = 'Anna kelvollinen sähköpostiosoite.';
        errorDiv.classList.add('show');
        document.getElementById('email').classList.add('is-invalid');
        return;
    }
    
    console.log('🔵 Haetaan Firebase auth ja signIn...');
    // Try to sign in with Firebase directly with provided email and password
    const { auth, signIn } = window.firebase;
    console.log('🔵 Firebase auth:', auth ? 'OK' : 'PUUTTUU');
    console.log('🔵 signIn-funktio:', signIn ? 'OK' : 'PUUTTUU');
    
    try {
        console.log('🔵 Yritetään kirjautua Firebaseen...');
        const userCredential = await signIn(auth, email, password);
        console.log('✅ Firebase kirjautuminen onnistui:', userCredential.user.email);
        
        // Clear error and form
        errorDiv.classList.remove('show');
        errorDiv.textContent = '';
        document.getElementById('email').classList.remove('is-invalid');
        document.getElementById('password').classList.remove('is-invalid');
        document.getElementById('email').value = '';
        document.getElementById('password').value = '';
        
        // Update global state
        currentUser = userCredential.user;
        isAdmin = checkIsAdmin(currentUser.email);
        isCoordinator = checkIsCoordinator(currentUser.email);
        isWarehouseUser = checkIsWarehouseUser(currentUser.email);
        console.log('🔵 Käyttäjä asetettu:', currentUser.email, 'Admin:', isAdmin);
        updateAdminAccessUI();
        enterAuthenticatedApp();
        
    } catch (error) {
        console.error('❌ Firebase kirjautuminen epäonnistui:', error);
        
        // Show appropriate error message based on error code
        let errorMessage = 'Kirjautuminen epäonnistui.';
        
        if (error.code === 'auth/user-not-found') {
            errorMessage = 'Käyttäjää ei löydy. Tarkista sähköposti.';
            document.getElementById('email').classList.add('is-invalid');
        } else if (error.code === 'auth/wrong-password') {
            errorMessage = 'Väärä salasana. Yritä uudelleen.';
            document.getElementById('password').classList.add('is-invalid');
        } else if (error.code === 'auth/invalid-email') {
            errorMessage = 'Virheellinen sähköpostiosoite.';
            document.getElementById('email').classList.add('is-invalid');
        } else if (error.code === 'auth/network-request-failed') {
            errorMessage = 'Verkkovirhe. Tarkista internet-yhteys.';
        } else {
            errorMessage = `Virhe: ${error.message}`;
        }
        
        errorDiv.textContent = errorMessage;
        errorDiv.classList.add('show');
    }
    });
}

// Attach login handler when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachLoginHandler);
} else {
    // DOM already loaded
    attachLoginHandler();
}

// Logout
// Switch between Laskin, Mitat and Paketit views
function switchView(view, options) {
    if (!options || !options.keepKetjuPaketit) ketjuPaketitReturn = false;
    const calculatorScreen = document.getElementById('calculatorScreen');
    const mittatView = document.getElementById('mittatView');
    const paketitView = document.getElementById('paketitView');

    if (isWarehouseUser && view !== 'mitat') {
        showToast('Varasto-käyttäjällä on pääsy vain materiaalivarastoon.', 'warning');
        view = 'mitat';
    } else if (isCoordinator && view === 'laskin') {
        showToast('Koordinaattori-käyttäjällä on pääsy vain Mitat-sivulle.', 'warning');
        view = 'mitat';
    }
    if (isWarehouseUser) {
        isTuotantoContentView = false;
        isLapivientiView = false;
        isMateriaaliVarastoView = true;
        isKuormaKapasiteettiView = false;
        isYleistaulukkoView = false;
        isTuotantoketjuView = false;
    }

    if (view !== 'mitat' && isMitatPanelFullscreen) {
        setMitatPanelFullscreen(false);
    }

    if (calculatorScreen) calculatorScreen.classList.add('d-none');
    if (mittatView) mittatView.classList.add('d-none');
    if (paketitView) paketitView.classList.add('d-none');
    if (view !== 'mitat' && window.Tuotantoketju && typeof Tuotantoketju.close === 'function') {
        Tuotantoketju.close();
    }

    if (view === 'laskin') {
        if (calculatorScreen) calculatorScreen.classList.remove('d-none');
        syncArkTiedostoButton();
        refreshArkNameSuggestionViews();
    } else if (view === 'mitat') {
        if (mittatView) mittatView.classList.remove('d-none');
        loadMittatView();
    } else if (view === 'paketit') {
        if (paketitView) paketitView.classList.remove('d-none');
        loadPaketitView();
    }

    const allViews = ['laskin', 'mitat', 'paketit'];
    const toggleGroups = [
        ['btn-view-laskin', 'btn-view-mitat', 'btn-view-paketit'],
        ['btn-view-laskin-2', 'btn-view-mitat-2', 'btn-view-paketit-2'],
        ['btn-view-laskin-3', 'btn-view-mitat-3', 'btn-view-paketit-3']
    ];
    toggleGroups.forEach((group) => {
        group.forEach((buttonId, index) => {
            const button = document.getElementById(buttonId);
            if (button) {
                button.classList.toggle('active', allViews[index] === view);
            }
        });
    });
}

async function logout() {
    // Stop realtime listeners first
    stopRealtimeListeners();
    mitatStateLoaded = false;
    lastKnownJobCount = -1;
    tuotantoJobCopyDone = false;
    paketitIndexCopyDone = false;
    mitatJobDocIds.clear();
    loadedActiveItemNames.clear();
    pendingJobSyncs.clear();
    jobSyncChains.clear();
    koeStateLoaded = false;
    koeJobsPrimed = false;
    lastKnownKoeJobCount = -1;
    koeAsetuksetLoaded = false;
    koeKapasiteettiLoaded = false;
    koeAjoitusLoaded = false;
    koeApplyingShared = false;
    lastKoeAsetukset = null;
    lastKoeKapasiteetti = null;
    koeKapasiteettiSyncQueued = false;
    lastKoeAjoitus = null;
    koeJobDocIds.clear();
    pendingKoeSyncs.clear();
    koeSyncChains.clear();
    paketitIndexLoaded = false;
    paketitIndexJobs = [];
    paketitJobCache.clear();
    kokoonpanijatLoaded = false;
    maaliVarastoLoaded = false;
    lasilistaVarastoLoaded = false;
    lapivientiLoaded = false;
    lapivientiCloudReady = false;

    if (isMitatPanelFullscreen) {
        setMitatPanelFullscreen(false);
    }
    
    // Sign out from Firebase
    if (window.firebase && currentUser) {
        try {
            await window.firebase.signOut(window.firebase.auth);
            console.log('✅ Firebase uloskirjautuminen onnistui');
        } catch (error) {
            console.error('❌ Uloskirjautumisvirhe:', error);
        }
    }
    
    // Clear state
    currentUser = null;
    isAdmin = false;
    isCoordinator = false;
    isWarehouseUser = false;
    isTuotantoContentView = false;
    isLapivientiView = false;
    isMateriaaliVarastoView = false;
    isKuormaKapasiteettiView = false;
    isYleistaulukkoView = false;
    isTuotantoketjuView = false;
    currentCalculator = '';
    updateAdminAccessUI();
    
    // Update UI
    document.getElementById('calculatorScreen').classList.add('d-none');
    document.getElementById('mittatView').classList.add('d-none');
    const paketitView = document.getElementById('paketitView');
    if (paketitView) {
        paketitView.classList.add('d-none');
    }
    if (window.Tuotantoketju && typeof Tuotantoketju.close === 'function') Tuotantoketju.close();
    document.getElementById('loginScreen').classList.remove('d-none');
    document.getElementById('email').value = '';
    document.getElementById('password').value = '';
    document.getElementById('email').classList.remove('is-invalid');
    document.getElementById('password').classList.remove('is-invalid');
    updateSyncStatus(false);
    
    showToast('Uloskirjauduttu', 'info');
}

// Select calculator
function saveCalculatorInputs() {
    if (!currentCalculator) return;
    const entry = {
        mainDoorWidth: document.getElementById('mainDoorWidth')?.value,
        sideDoorWidth: document.getElementById('sideDoorWidth')?.value,
        kickPlateHeight: document.getElementById('kickPlateHeight')?.value,
        gapOption: settings.gapOption,
        paneCount: settings.paneCount,
        kickPlateEnabled: settings.kickPlateEnabled,
        sealThresholdEnabled: settings.sealThresholdEnabled,
        umpioviEnabled: settings.umpioviEnabled,
        umpivasikkaEnabled: settings.umpivasikkaEnabled,
        paneHeights: [],
        paneWidths: []
    };
    for (let i = 1; i <= settings.paneCount; i++) {
        entry.paneHeights.push(document.getElementById(`paneHeight${i}`)?.value || '800');
        entry.paneWidths.push(document.getElementById(`paneWidth${i}`)?.value || '800');
    }
    calculatorInputCache[currentCalculator] = entry;
}

function selectCalculator(type) {
    if (pystypaneliEnabled && type && type.includes('ikkuna')) {
        type = 'janisol-pariovi';
    }
    saveCalculatorInputs();
    currentCalculator = type;
    
    // Update button states
    const buttons = document.querySelectorAll('.btn-group .btn-outline-primary');
    buttons.forEach(btn => {
        btn.classList.remove('active');
    });
    const activeBtn = document.getElementById(`btn-${type}`);
    if (activeBtn) activeBtn.classList.add('active');
    
    const isWindowCalculator = type.includes('ikkuna');
    const isVerkkoCalculator = type.startsWith('verkko-');
    const cached = calculatorInputCache[type];
    
    const mainDoorInput = document.getElementById('mainDoorWidth');
    const mainDoorLabel = document.getElementById('mainDoorWidthLabel');
    
    if (mainDoorInput && mainDoorLabel) {
        if (isVerkkoCalculator) {
            mainDoorLabel.textContent = 'Leveys (mm)';
            mainDoorInput.min = type === 'verkko-seina' ? '100' : '500';
            mainDoorInput.value = cached ? cached.mainDoorWidth : '765';
        } else if (isWindowCalculator) {
            mainDoorLabel.textContent = 'Ruudun leveys (mm)';
            mainDoorInput.min = '100';
            mainDoorInput.value = cached ? cached.mainDoorWidth : '800';
        } else {
            mainDoorLabel.textContent = 'Käyntioven leveys (mm)';
            mainDoorInput.min = '500';
            mainDoorInput.value = cached ? cached.mainDoorWidth : '795';
        }
    }
    
    const sideDoorInput = document.getElementById('sideDoorWidth');
    if (sideDoorInput && cached) {
        sideDoorInput.value = cached.sideDoorWidth;
    }
    
    const kickPlateInput = document.getElementById('kickPlateHeight');
    if (kickPlateInput && cached) {
        kickPlateInput.value = cached.kickPlateHeight;
    }
    
    const savedKickPlateEnabled = localStorage.getItem('kickPlateEnabled');
    const kickPlateEnabled = cached?.kickPlateEnabled !== undefined
        ? cached.kickPlateEnabled
        : (savedKickPlateEnabled !== null ? savedKickPlateEnabled === 'true' : true);
    const savedSealThresholdEnabled = localStorage.getItem('sealThresholdEnabled');
    const sealThresholdEnabled = cached?.sealThresholdEnabled !== undefined
        ? cached.sealThresholdEnabled
        : (savedSealThresholdEnabled !== null ? savedSealThresholdEnabled === 'true' : false);
    const savedUmpioviEnabled = localStorage.getItem('umpioviEnabled');
    const umpioviEnabled = cached?.umpioviEnabled !== undefined
        ? cached.umpioviEnabled
        : (savedUmpioviEnabled !== null ? savedUmpioviEnabled === 'true' : false);
    const savedUmpivasikkaEnabled = localStorage.getItem('umpivasikkaEnabled');
    const umpivasikkaEnabled = cached?.umpivasikkaEnabled !== undefined
        ? cached.umpivasikkaEnabled
        : (savedUmpivasikkaEnabled !== null ? savedUmpivasikkaEnabled === 'true' : false);
    
    settings = {
        gapOption: cached ? cached.gapOption : 8,
        paneCount: cached ? cached.paneCount : 1,
        kickPlateEnabled: kickPlateEnabled,
        sealThresholdEnabled: sealThresholdEnabled,
        umpioviEnabled: umpioviEnabled,
        umpivasikkaEnabled: umpivasikkaEnabled
    };
    document.getElementById('gapOption').value = String(settings.gapOption);
    document.getElementById('paneCount').value = String(settings.paneCount);
    
    const kickPlateToggle = document.getElementById('kickPlateToggle');
    if (kickPlateToggle) {
        kickPlateToggle.checked = kickPlateEnabled;
    }
    const sealThresholdToggle = document.getElementById('sealThresholdToggle');
    if (sealThresholdToggle) {
        sealThresholdToggle.checked = sealThresholdEnabled;
    }
    const umpioviToggle = document.getElementById('umpioviToggle');
    if (umpioviToggle) {
        umpioviToggle.checked = umpioviEnabled;
    }
    const umpivasikkaToggle = document.getElementById('umpivasikkaToggle');
    if (umpivasikkaToggle) {
        umpivasikkaToggle.checked = umpivasikkaEnabled;
    }
    
    updatePaneInputs();
    
    if (cached) {
        cached.paneHeights.forEach((val, i) => {
            const el = document.getElementById(`paneHeight${i + 1}`);
            if (el) el.value = val;
        });
        cached.paneWidths.forEach((val, i) => {
            const el = document.getElementById(`paneWidth${i + 1}`);
            if (el) el.value = val;
        });
    }
    
    updateCalculatorInputVisibility();
    updateSettingsInfo();
    calculate();
}

// Open settings modal
function openSettings() {
    const modal = new bootstrap.Modal(document.getElementById('settingsModal'));
    const isWindowCalculator = currentCalculator && currentCalculator.includes('ikkuna');

    // Update kick plate toggle state
    const kickPlateToggle = document.getElementById('kickPlateToggle');
    if (kickPlateToggle) {
        kickPlateToggle.checked = settings.kickPlateEnabled !== false;
    }
    const sealThresholdToggle = document.getElementById('sealThresholdToggle');
    if (sealThresholdToggle) {
        sealThresholdToggle.checked = settings.sealThresholdEnabled === true;
    }
    const umpioviToggle = document.getElementById('umpioviToggle');
    if (umpioviToggle) {
        umpioviToggle.checked = settings.umpioviEnabled === true;
    }
    const umpivasikkaToggle = document.getElementById('umpivasikkaToggle');
    if (umpivasikkaToggle) {
        umpivasikkaToggle.checked = settings.umpivasikkaEnabled === true;
    }
    const pystypaneliToggle = document.getElementById('pystypaneliToggle');
    if (pystypaneliToggle) {
        pystypaneliToggle.checked = pystypaneliEnabled === true;
    }
    const verkkoToggle = document.getElementById('verkkoToggle');
    if (verkkoToggle) {
        verkkoToggle.checked = verkkoEnabled === true;
    }
    
    // Hide door-specific settings for window calculators (skip when scanner/verkko is active)
    if (!scannerEnabled && !verkkoEnabled) {
        const gapOptionSetting = document.getElementById('gapOptionSetting');
        const umpioviSetting = document.getElementById('umpioviSetting');
        const kickPlateSetting = document.getElementById('kickPlateSetting');
        const sealThresholdSetting = document.getElementById('sealThresholdSetting');

        if (gapOptionSetting) {
            gapOptionSetting.style.display = isWindowCalculator ? 'none' : '';
        }
        if (umpioviSetting) {
            umpioviSetting.style.display = isWindowCalculator ? 'none' : '';
        }
        if (kickPlateSetting) {
            kickPlateSetting.style.display = '';
        }
        if (sealThresholdSetting) {
            sealThresholdSetting.style.display = isWindowCalculator ? 'none' : '';
        }
    } else if (verkkoEnabled) {
        hideVerkkoSettings();
    } else {
        hideScannerSettings();
    }

    // Keep formula set options and selection in sync for all users
    loadFormulaSetsList();
    
    modal.show();
}

// Update settings info display
function updateSettingsInfo() {
    const isWindowCalculator = currentCalculator && currentCalculator.includes('ikkuna');
    const gapSettingEl = document.getElementById('currentGapSetting');
    const formulaSetEl = document.getElementById('currentFormulaSet');
    const settingsInfoEl = document.getElementById('currentSettingsInfo');
    
    if (!settingsInfoEl) return;
    
    settingsInfoEl.style.visibility = 'visible';
    
    const gapRow = gapSettingEl ? gapSettingEl.parentElement : null;
    if (gapRow) {
        gapRow.style.display = isWindowCalculator ? 'none' : '';
    }
    
    if (!isWindowCalculator && gapSettingEl) {
        let gapText = '';
        if (settings.gapOption === 'saneeraus') {
            gapText = 'Saneerauskynnys';
        } else {
            gapText = `${settings.gapOption} mm rako`;
        }
        gapSettingEl.textContent = gapText;
    }
    
    // Update formula set text (always shown)
    if (formulaSetEl) {
        const activeSetName = localStorage.getItem('activeFormulaSet') || 'default';
        if (activeSetName === 'default') {
            formulaSetEl.textContent = 'Default Kaavat';
        } else {
            formulaSetEl.textContent = activeSetName;
        }
    }

}

// Apply settings
function applySettings() {
    const gapValue = document.getElementById('gapOption').value;
    settings.gapOption = gapValue === 'saneeraus' ? 'saneeraus' : parseInt(gapValue);
    settings.paneCount = parseInt(document.getElementById('paneCount').value);
    settings.kickPlateEnabled = document.getElementById('kickPlateToggle').checked;
    settings.sealThresholdEnabled = !!document.getElementById('sealThresholdToggle')?.checked;
    settings.umpioviEnabled = !!document.getElementById('umpioviToggle')?.checked;
    settings.umpivasikkaEnabled = !!document.getElementById('umpivasikkaToggle')?.checked;
    
    // Save settings to localStorage
    localStorage.setItem('kickPlateEnabled', settings.kickPlateEnabled);
    localStorage.setItem('sealThresholdEnabled', settings.sealThresholdEnabled);
    localStorage.setItem('umpioviEnabled', settings.umpioviEnabled);
    localStorage.setItem('umpivasikkaEnabled', settings.umpivasikkaEnabled);
    
    const savedPaneValues = [];
    for (let i = 1; i <= settings.paneCount; i++) {
        savedPaneValues.push({
            height: document.getElementById(`paneHeight${i}`)?.value,
            width: document.getElementById(`paneWidth${i}`)?.value
        });
    }

    updatePaneInputs();

    savedPaneValues.forEach((val, i) => {
        if (val.height) {
            const el = document.getElementById(`paneHeight${i + 1}`);
            if (el) el.value = val.height;
        }
        if (val.width) {
            const el = document.getElementById(`paneWidth${i + 1}`);
            if (el) el.value = val.width;
        }
    });

    updateCalculatorInputVisibility();
    updateSettingsInfo();
    calculate();
}

// Fill all fields below with the same value
function fillFieldsBelow(currentIndex, fieldType) {
    const totalPanes = settings.paneCount;
    
    // Get current field value
    const currentField = document.getElementById(`${fieldType}${currentIndex}`);
    if (!currentField) return;
    
    const value = currentField.value;
    
    // Fill all fields below (from currentIndex+1 to totalPanes)
    for (let i = currentIndex + 1; i <= totalPanes; i++) {
        const fieldBelow = document.getElementById(`${fieldType}${i}`);
        if (fieldBelow) {
            fieldBelow.value = value;
        }
    }
    
    // Trigger calculation after filling
    calculate();
}

// Update pane height inputs based on pane count
function updatePaneInputs() {
    const container = document.getElementById('paneHeightInputs');
    const isWindowCalculator = currentCalculator && currentCalculator.includes('ikkuna');
    const isVerkkoSeinaMulti = currentCalculator === 'verkko-seina' && settings.paneCount > 1;
    const isUmpioviMode = isDoorCalculatorType() && settings.umpioviEnabled === true;

    if (isUmpioviMode) {
        container.className = 'col-md-6 col-lg-3';
        container.innerHTML = '';
        return;
    }
    
    // For window / verkkoseinä calculators with multiple panes, show width + height for each
    if ((isWindowCalculator || isVerkkoSeinaMulti) && settings.paneCount > 1) {
    container.innerHTML = '';
        container.className = 'col-12';
        
        for (let i = 1; i <= settings.paneCount; i++) {
            // Create a new row for each pane
            const row = document.createElement('div');
            row.className = 'row';
            
            // Width input
            const colWidth = document.createElement('div');
            colWidth.className = 'col-md-6 col-lg-3';
            
            const divWidth = document.createElement('div');
            divWidth.className = 'mb-3';
            
            const labelWidth = document.createElement('label');
            labelWidth.className = 'form-label';
            labelWidth.htmlFor = `paneWidth${i}`;
            labelWidth.textContent = `Ruutu ${i} leveys (mm)`;
            
            // Input group with button
            const inputGroupWidth = document.createElement('div');
            inputGroupWidth.className = 'input-group';
            
            const inputWidth = document.createElement('input');
            inputWidth.type = 'number';
            inputWidth.className = 'form-control';
            inputWidth.id = `paneWidth${i}`;
            inputWidth.min = '100';
            inputWidth.value = '800';
            inputWidth.oninput = calculate;
            
            const buttonWidth = document.createElement('button');
            buttonWidth.className = 'btn btn-outline-secondary';
            buttonWidth.type = 'button';
            buttonWidth.innerHTML = '↓';
            buttonWidth.title = 'Täytä kaikki alla olevat leveys-kentät';
            buttonWidth.onclick = () => fillFieldsBelow(i, 'paneWidth');
            
            inputGroupWidth.appendChild(inputWidth);
            inputGroupWidth.appendChild(buttonWidth);
            
            divWidth.appendChild(labelWidth);
            divWidth.appendChild(inputGroupWidth);
            colWidth.appendChild(divWidth);
            row.appendChild(colWidth);
            
            // Height input
            const colHeight = document.createElement('div');
            colHeight.className = 'col-md-6 col-lg-3';
            
            const divHeight = document.createElement('div');
            divHeight.className = 'mb-3';
            
            const labelHeight = document.createElement('label');
            labelHeight.className = 'form-label';
            labelHeight.htmlFor = `paneHeight${i}`;
            labelHeight.textContent = `Ruutu ${i} korkeus (mm)`;
            
            // Input group with button
            const inputGroupHeight = document.createElement('div');
            inputGroupHeight.className = 'input-group';
            
            const inputHeight = document.createElement('input');
            inputHeight.type = 'number';
            inputHeight.className = 'form-control';
            inputHeight.id = `paneHeight${i}`;
            inputHeight.min = '100';
            inputHeight.value = '800';
            inputHeight.oninput = calculate;
            
            const buttonHeight = document.createElement('button');
            buttonHeight.className = 'btn btn-outline-secondary';
            buttonHeight.type = 'button';
            buttonHeight.innerHTML = '↓';
            buttonHeight.title = 'Täytä kaikki alla olevat korkeus-kentät';
            buttonHeight.onclick = () => fillFieldsBelow(i, 'paneHeight');
            
            inputGroupHeight.appendChild(inputHeight);
            inputGroupHeight.appendChild(buttonHeight);
            
            divHeight.appendChild(labelHeight);
            divHeight.appendChild(inputGroupHeight);
            colHeight.appendChild(divHeight);
            row.appendChild(colHeight);
            
            // Append this row to the container
            container.appendChild(row);
        }
    }
    // For door calculators or single pane windows
    else if (settings.paneCount > 1) {
        container.innerHTML = '';
        container.className = 'col-12';
        const row = document.createElement('div');
        row.className = 'row';
        
        for (let i = 1; i <= settings.paneCount; i++) {
            const col = document.createElement('div');
            col.className = 'col-md-6 col-lg-3';
            
        const div = document.createElement('div');
        div.className = 'mb-3';
            
            const label = document.createElement('label');
            label.className = 'form-label';
            label.htmlFor = `paneHeight${i}`;
            label.textContent = `Ruutu ${i} korkeus (mm)`;
            
            const input = document.createElement('input');
            input.type = 'number';
            input.className = 'form-control';
            input.id = `paneHeight${i}`;
            input.min = '100';
            input.value = '800';
            input.oninput = calculate;
            
            div.appendChild(label);
            div.appendChild(input);
            col.appendChild(div);
            row.appendChild(col);
        }
        container.appendChild(row);
    } else {
        // Single pane - restore original structure
        container.className = 'col-md-6 col-lg-3';
        container.innerHTML = '';
        
        const div = document.createElement('div');
        div.className = 'mb-3';
        
        const label = document.createElement('label');
        label.className = 'form-label';
        label.htmlFor = 'paneHeight1';
        label.textContent = 'Ruudun korkeus (mm)';
        
        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'form-control';
        input.id = 'paneHeight1';
        input.min = '100';
        input.value = '800';
        input.oninput = calculate;
        
        div.appendChild(label);
        div.appendChild(input);
        container.appendChild(div);
    }
}

// Main calculation function
function calculate() {
    if (!currentCalculator) return;
    
    // Get inputs
    const mainDoorWidth = parseInt(document.getElementById('mainDoorWidth').value) || 0;
    const sideDoorWidth = parseInt(document.getElementById('sideDoorWidth').value) || 0;
    const kickPlateHeight = parseInt(document.getElementById('kickPlateHeight').value) || 0;
    
    const isWindowCalculator = currentCalculator && currentCalculator.includes('ikkuna');
    const isUmpioviMode = isDoorCalculatorType() && settings.umpioviEnabled === true;

    if (isUmpioviNoResultsMode()) {
        let html = '<p class="text-muted">Umpiovi + Tiivistekynnys ilman potkupeltiä: ei laskettavia mittoja.</p>';
        if (pystypaneliEnabled) html += `<div class="row">${buildPystypaneliResultsHtml()}</div>`;
        document.getElementById('results').innerHTML = html;
        updateKuormaButton();
        refreshManualBulkUnitSuggestion();
        return;
    }
    
    const paneHeights = [];
    const paneWidths = [];
    const isVerkkoSeina = currentCalculator === 'verkko-seina';
    const isVerkkoSeinaMulti = isVerkkoSeina && settings.paneCount > 1;
    
    // Umpiovi mode does not use pane inputs.
    if (!isUmpioviMode) {
        // For window / verkkoseinä calculators with multiple panes, collect widths and heights
        if ((isWindowCalculator || isVerkkoSeinaMulti) && settings.paneCount > 1) {
            for (let i = 1; i <= settings.paneCount; i++) {
                const widthEl = document.getElementById(`paneWidth${i}`);
                const heightEl = document.getElementById(`paneHeight${i}`);
                const width = parseInt(widthEl?.value) || 0;
                const height = parseInt(heightEl?.value) || 0;
                paneWidths.push(width);
                paneHeights.push(height);
            }
        } else {
            // For doors or single pane windows/verkkoseinä, collect heights only
            for (let i = 1; i <= settings.paneCount; i++) {
                const heightEl = document.getElementById(`paneHeight${i}`);
                const height = parseInt(heightEl?.value) || 0;
                paneHeights.push(height);
            }
            // For single pane windows / verkkoseinä, use mainDoorWidth as the only width
            if (isWindowCalculator || isVerkkoSeina) {
                paneWidths.push(mainDoorWidth);
            }
        }
    }
    
    // Validate inputs
    const isVerkkoCalculator = isVerkkoCalculatorType();
    if (!isWindowCalculator && !isVerkkoSeina && mainDoorWidth < 500) {
        document.getElementById('results').innerHTML = '<p class="text-danger">Tarkista syötteet. Leveys ≥ 500 mm.</p>';
        updateKuormaButton();
        return;
    }
    
    if ((isWindowCalculator || isVerkkoSeina) && settings.paneCount === 1 && mainDoorWidth < 100) {
        document.getElementById('results').innerHTML = '<p class="text-danger">Tarkista syötteet. Ruudun leveys ≥ 100 mm.</p>';
        updateKuormaButton();
        return;
    }

    if (isVerkkoSeinaMulti && paneWidths.some(w => w < 100)) {
        document.getElementById('results').innerHTML = '<p class="text-danger">Tarkista syötteet. Ruudun leveys ≥ 100 mm.</p>';
        updateKuormaButton();
        return;
    }

    if (!isVerkkoCalculator && settings.kickPlateEnabled && kickPlateHeight < 100) {
        document.getElementById('results').innerHTML = '<p class="text-danger">Tarkista syötteet. Potkupellin korkeus ≥ 100 mm.</p>';
        updateKuormaButton();
        return;
    }
    
    let results = {};
    
    // Calculate based on calculator type
    if (isVerkkoCalculator) {
        results = calculateVerkko(
            mainDoorWidth,
            paneHeights,
            isVerkkoSeina ? paneWidths : null,
            currentCalculator
        );
    } else if (currentCalculator === 'janisol-pariovi') {
        results = isUmpioviMode
            ? calculateUmpioviResults(mainDoorWidth, sideDoorWidth, kickPlateHeight, 'janisol-pariovi')
            : calculateJanisolPariovi(mainDoorWidth, sideDoorWidth, kickPlateHeight, paneHeights);
    } else if (currentCalculator === 'janisol-kayntiovi') {
        results = isUmpioviMode
            ? calculateUmpioviResults(mainDoorWidth, 0, kickPlateHeight, 'janisol-kayntiovi')
            : calculateJanisolKayntiovi(mainDoorWidth, kickPlateHeight, paneHeights);
    } else if (currentCalculator === 'janisol-ikkuna') {
        results = calculateJanisolIkkuna(paneWidths, paneHeights, kickPlateHeight);
    } else if (currentCalculator === 'economy-pariovi') {
        results = isUmpioviMode
            ? calculateUmpioviResults(mainDoorWidth, sideDoorWidth, kickPlateHeight, 'economy-pariovi')
            : calculateEconomyPariovi(mainDoorWidth, sideDoorWidth, kickPlateHeight, paneHeights);
    } else if (currentCalculator === 'economy-kayntiovi') {
        results = isUmpioviMode
            ? calculateUmpioviResults(mainDoorWidth, 0, kickPlateHeight, 'economy-kayntiovi')
            : calculateEconomyKayntiovi(mainDoorWidth, kickPlateHeight, paneHeights);
    } else if (currentCalculator === 'economy-ikkuna') {
        results = calculateEconomyIkkuna(paneWidths, paneHeights, kickPlateHeight);
    }
    
    lastRawResult = results;
    if (mergeMode && frozenFirstResult) {
        mergeLiveCommitted = false;
        let mergeRaw = results;
        if (currentCalculator.includes('ikkuna') && settings.kickPlateEnabled && kickPlateHeight > 0) {
            mergeRaw = currentCalculator === 'janisol-ikkuna'
                ? calculateJanisolIkkuna(paneWidths, paneHeights, kickPlateHeight, true)
                : calculateEconomyIkkuna(paneWidths, paneHeights, kickPlateHeight, true);
        }
        const inp = captureCurrentInputsForMerge();
        const secondData = formatResultToData(mergeRaw, currentCalculator, formatSnapFromInputs(inp));
        const incoming = {
            data: secondData,
            calculator: currentCalculator,
            lasilistaSize: '',
            lasilistaColor: '',
            inputs: inp,
            timestamp: new Date().toISOString()
        };
        const merged = mergeResults(frozenFirstResult, incoming);
        displayMergedResults(merged.data);
    } else {
        displayResults(results);
    }
    refreshManualBulkUnitSuggestion();
}

function getGapFormulaSuffix() {
    if (settings.gapOption === 'saneeraus') return 'saneeraus';
    if (settings.gapOption === 10 || settings.gapOption === '10mm' || settings.gapOption === '10') return '10mm';
    if (settings.gapOption === 15 || settings.gapOption === '15mm' || settings.gapOption === '15') return '15mm';
    return '8mm';
}

function getUretaaniHeightAdjust(activeFormulas, fallbackValue) {
    const gapSuffix = getGapFormulaSuffix();
    const normalKey = `uretaani_${gapSuffix}`;
    const sealKey = `tiiviste_uretaani_${gapSuffix}`;

    if (settings.sealThresholdEnabled) {
        return activeFormulas[sealKey] ?? activeFormulas[normalKey] ?? fallbackValue;
    }
    return activeFormulas[normalKey] ?? fallbackValue;
}

function getSealPotkuHeightAdjust(activeFormulas, type) {
    const gapSuffix = getGapFormulaSuffix();
    const key = `tiiviste_potku_${type}_${gapSuffix}`;
    return activeFormulas[key];
}

function getUmpioviFormulaSet(calculatorType, formulas) {
    if (calculatorType === 'janisol-pariovi') return formulas.janisol_pariovi;
    if (calculatorType === 'janisol-kayntiovi') return formulas.janisol_kayntiovi;
    if (calculatorType === 'economy-pariovi') return formulas.economy_pariovi;
    if (calculatorType === 'economy-kayntiovi') return formulas.economy_kayntiovi;
    return null;
}

function getUmpioviHarjalistaAdjust(calculatorType, formulas) {
    if (calculatorType.startsWith('janisol')) return formulas?.janisol_pariovi?.harjalista ?? 141;
    return formulas?.economy_pariovi?.harjalista ?? 141;
}

function calculateUmpioviResults(mainWidth, sideWidth, kickHeight, calculatorType) {
    const formulas = getPanelAwareFormulas();
    const activeFormulaSet = getUmpioviFormulaSet(calculatorType, formulas);
    const harjalistaAdjust = getUmpioviHarjalistaAdjust(calculatorType, formulas);

    const isPariovi = calculatorType && calculatorType.includes('pariovi');
    const leaves = isPariovi
        ? [{ width: mainWidth, type: 'main' }, { width: sideWidth, type: 'side' }]
        : [{ width: mainWidth, type: 'main' }];

    const results = {
        lasilista: [],
        uretaani: [],
        potkupelti: [],
        harjalista: leaves.map((leaf) => leaf.width + harjalistaAdjust)
    };

    if (settings.kickPlateEnabled) {
        const isJanisol = calculatorType.startsWith('janisol');
        const fallbackInnerHeight = isJanisol ? -67 : -65;
        const fallbackInnerWidth = isJanisol ? 115 : 110;
        const fallbackOuterHeight = isJanisol ? -18 : -20;
        const fallbackOuterWidth = isJanisol ? 165 : 160;
        const gapSuffix = getGapFormulaSuffix();

        leaves.forEach((leaf) => {
            const width = leaf.width;
            const useSideFormulas = isPariovi && leaf.type === 'side';

            const gapInnerHeight = activeFormulaSet?.[`umpiovi_potku_sisa_${gapSuffix}`];
            const gapOuterHeight = activeFormulaSet?.[`umpiovi_potku_ulko_${gapSuffix}`];

            // Tiivistekynnys ei koskaan vaikuta uretaaniin (umpiovi-tilassa uretaania ei muutenkaan ole)
            // eikä leveyteen — ainoastaan potkupellin korkeuteen.
            const sealInnerHeight = settings.sealThresholdEnabled
                ? (useSideFormulas
                    ? activeFormulaSet?.tiiviste_umpiovi_potku_lisa_sisa_korkeus ?? activeFormulaSet?.tiiviste_umpiovi_potku_sisa_korkeus
                    : activeFormulaSet?.tiiviste_umpiovi_potku_sisa_korkeus)
                : null;
            const sealOuterHeight = settings.sealThresholdEnabled
                ? (useSideFormulas
                    ? activeFormulaSet?.tiiviste_umpiovi_potku_lisa_ulko_korkeus ?? activeFormulaSet?.tiiviste_umpiovi_potku_ulko_korkeus
                    : activeFormulaSet?.tiiviste_umpiovi_potku_ulko_korkeus)
                : null;

            const innerHeightAdjust = sealInnerHeight ?? (useSideFormulas
                ? (gapInnerHeight ?? activeFormulaSet?.umpiovi_potku_lisa_sisa_korkeus ?? activeFormulaSet?.umpiovi_potku_sisa_korkeus ?? activeFormulaSet?.umpiovi_potku_korkeus ?? fallbackInnerHeight)
                : (gapInnerHeight ?? activeFormulaSet?.umpiovi_potku_sisa_korkeus ?? activeFormulaSet?.umpiovi_potku_korkeus ?? fallbackInnerHeight));
            const innerWidthAdjust = useSideFormulas
                ? (activeFormulaSet?.umpiovi_potku_lisa_sisa_leveys ?? activeFormulaSet?.umpiovi_potku_sisa_leveys ?? activeFormulaSet?.umpiovi_potku_leveys ?? fallbackInnerWidth)
                : (activeFormulaSet?.umpiovi_potku_sisa_leveys ?? activeFormulaSet?.umpiovi_potku_leveys ?? fallbackInnerWidth);
            const outerHeightAdjust = sealOuterHeight ?? (useSideFormulas
                ? (gapOuterHeight ?? activeFormulaSet?.umpiovi_potku_lisa_ulko_korkeus ?? activeFormulaSet?.umpiovi_potku_ulko_korkeus ?? fallbackOuterHeight)
                : (gapOuterHeight ?? activeFormulaSet?.umpiovi_potku_ulko_korkeus ?? fallbackOuterHeight));
            const outerWidthAdjust = useSideFormulas
                ? (activeFormulaSet?.umpiovi_potku_lisa_ulko_leveys ?? activeFormulaSet?.umpiovi_potku_ulko_leveys ?? fallbackOuterWidth)
                : (activeFormulaSet?.umpiovi_potku_ulko_leveys ?? fallbackOuterWidth);

            // Inner kickplate (Umpiovi formula pair)
            results.potkupelti.push(`${kickHeight + innerHeightAdjust} x ${width + innerWidthAdjust}`);

            // Outer kickplate (Umpiovi-specific formula pair)
            const outerWidth = applyKickHeightOuterWidthAdjust(width + outerWidthAdjust, kickHeight);
            results.potkupelti.push(`${kickHeight + outerHeightAdjust} x ${outerWidth}`);
        });
    }

    return results;
}

// Calculate Janisol Pariovi
function calculateJanisolPariovi(mainWidth, sideWidth, kickHeight, paneHeights) {
    const results = {
        lasilista: [],
        uretaani: [],
        potkupelti: [],
        harjalista: []
    };
    
    // Get formulas
    const formulas = getPanelAwareFormulas();
    const jf = formulas.janisol_pariovi;
    
    // Gap adjustments
    let innerHeightAdjust = 0;
    let outerHeightAdjust = 0;
    
    if (settings.gapOption === 10) {
        innerHeightAdjust = jf.rako_10_inner || 32;
        outerHeightAdjust = jf.rako_10_outer || 7;
    } else if (settings.gapOption === 15) {
        innerHeightAdjust = jf.rako_15_inner || 27;
        outerHeightAdjust = jf.rako_15_outer || 2;
    }
    
    // Lasilistat (Glass strips) - Use dynamic formulas
    // Vertical strips for main door (2 per pane)
    paneHeights.forEach(height => {
        const verticalLength = height + jf.lasilista_pysty;
        results.lasilista.push(verticalLength);
        results.lasilista.push(verticalLength);
    });
    
    // Vertical strips for side door (2 per pane)
    if (!settings.umpivasikkaEnabled) {
        paneHeights.forEach(height => {
            const verticalLength = height + jf.lasilista_pysty;
            results.lasilista.push(verticalLength);
            results.lasilista.push(verticalLength);
        });
    }
    
    // Horizontal strips for main door (2 per pane)
    paneHeights.forEach(() => {
        const horizontalLength = mainWidth + jf.lasilista_vaaka;
        results.lasilista.push(horizontalLength);
        results.lasilista.push(horizontalLength);
    });
    
    // Horizontal strips for side door (2 per pane)
    if (!settings.umpivasikkaEnabled) {
        paneHeights.forEach(() => {
            const horizontalLength = sideWidth + jf.lasilista_vaaka;
            results.lasilista.push(horizontalLength);
            results.lasilista.push(horizontalLength);
        });
    }
    
    // Only calculate kick plates and urethane if enabled
    if (settings.kickPlateEnabled) {
        // Uretaanipalat (Urethane pieces)
        const uretaaniHeightAdjust = getUretaaniHeightAdjust(jf, jf.uretaani_korkeus);
        const uretaaniHeight = kickHeight + uretaaniHeightAdjust;
        results.uretaani.push(`${uretaaniHeight} x ${mainWidth + jf.uretaani_leveys}`);
        if (!settings.umpivasikkaEnabled) {
            results.uretaani.push(`${uretaaniHeight} x ${sideWidth + jf.uretaani_leveys}`);
        }
        
        // Potkupellit - Käyntiovi (Kick plates - Main door)
    let mainInnerHeight, mainOuterHeight;
    if (settings.sealThresholdEnabled) {
        mainInnerHeight = kickHeight + (getSealPotkuHeightAdjust(jf, 'inner') ?? (jf.potku_kaynti_sisa_korkeus + innerHeightAdjust));
        mainOuterHeight = kickHeight + (getSealPotkuHeightAdjust(jf, 'outer') ?? (jf.potku_kaynti_ulko_korkeus + outerHeightAdjust));
    } else if (settings.gapOption === 'saneeraus') {
        // Saneerauskynnys: Use values from admin panel
        mainInnerHeight = kickHeight + (jf.rako_saneeraus_inner || -25);
        mainOuterHeight = kickHeight + (jf.rako_saneeraus_outer || 0);
    } else {
        mainInnerHeight = kickHeight + jf.potku_kaynti_sisa_korkeus + innerHeightAdjust;
        mainOuterHeight = kickHeight + jf.potku_kaynti_ulko_korkeus + outerHeightAdjust;
    }
    const mainInnerWidth = mainWidth + jf.potku_kaynti_sisa_leveys;
    results.potkupelti.push(`${mainInnerHeight} x ${mainInnerWidth}`);
    
    const mainOuterWidth = applyKickHeightOuterWidthAdjust(mainWidth + jf.potku_kaynti_ulko_leveys, kickHeight);
    results.potkupelti.push(`${mainOuterHeight} x ${mainOuterWidth}`);
    
    // Potkupellit - Lisäovi (Kick plates - Side door)
    let sideInnerHeight, sideOuterHeight;
    if (settings.sealThresholdEnabled) {
        sideInnerHeight = kickHeight + (getSealPotkuHeightAdjust(jf, 'inner') ?? (jf.potku_lisa_sisa_korkeus + innerHeightAdjust));
        sideOuterHeight = kickHeight + (getSealPotkuHeightAdjust(jf, 'outer') ?? (jf.potku_lisa_ulko_korkeus + outerHeightAdjust));
    } else if (settings.gapOption === 'saneeraus') {
        // Saneerauskynnys: Use values from admin panel
        sideInnerHeight = kickHeight + (jf.rako_saneeraus_inner || -25);
        sideOuterHeight = kickHeight + (jf.rako_saneeraus_outer || 0);
    } else {
        sideInnerHeight = kickHeight + jf.potku_lisa_sisa_korkeus + innerHeightAdjust;
        sideOuterHeight = kickHeight + jf.potku_lisa_ulko_korkeus + outerHeightAdjust;
    }
    const sideInnerWidth = settings.umpivasikkaEnabled
        ? sideWidth + (jf.umpiovi_potku_lisa_sisa_leveys ?? jf.umpiovi_potku_sisa_leveys ?? jf.umpiovi_potku_leveys ?? 115)
        : sideWidth + jf.potku_lisa_sisa_leveys;
    results.potkupelti.push(`${sideInnerHeight} x ${sideInnerWidth}`);
    
    const sideOuterWidth = applyKickHeightOuterWidthAdjust(settings.umpivasikkaEnabled
        ? sideWidth + (jf.umpiovi_potku_lisa_ulko_leveys ?? jf.umpiovi_potku_ulko_leveys ?? 165)
        : sideWidth + jf.potku_lisa_ulko_leveys, kickHeight);
        results.potkupelti.push(`${sideOuterHeight} x ${sideOuterWidth}`);
    }
    
    // Harjalistat (Brush strips)
    if (!settings.sealThresholdEnabled) {
        results.harjalista.push(mainWidth + jf.harjalista);
        results.harjalista.push(sideWidth + jf.harjalista);
    }
    
    return results;
}

// Calculate Janisol Käyntiovi
function calculateJanisolKayntiovi(mainWidth, kickHeight, paneHeights) {
    const results = {
        lasilista: [],
        uretaani: [],
        potkupelti: [],
        harjalista: []
    };
    
    // Get formulas
    const formulas = getPanelAwareFormulas();
    const jf = formulas.janisol_pariovi; // Use same base formulas as pariovi
    const jkf = formulas.janisol_kayntiovi; // But use own rako settings
    
    // Gap adjustments
    let innerHeightAdjust = 0;
    let outerHeightAdjust = 0;
    
    if (settings.gapOption === 10) {
        innerHeightAdjust = jkf.rako_10_inner || 32;
        outerHeightAdjust = jkf.rako_10_outer || 7;
    } else if (settings.gapOption === 15) {
        innerHeightAdjust = jkf.rako_15_inner || 27;
        outerHeightAdjust = jkf.rako_15_outer || 2;
    }
    
    // Lasilistat - Use dynamic formulas
    paneHeights.forEach(height => {
        // 2 vertical strips per pane
        const verticalLength = height + jf.lasilista_pysty;
        results.lasilista.push(verticalLength);
        results.lasilista.push(verticalLength);
        
        // 2 horizontal strips per pane
        const horizontalLength = mainWidth + jf.lasilista_vaaka;
        results.lasilista.push(horizontalLength);
        results.lasilista.push(horizontalLength);
    });
    
    // Only calculate kick plates and urethane if enabled
    if (settings.kickPlateEnabled) {
        // Uretaanipalat
        const uretaaniHeightAdjust = getUretaaniHeightAdjust(jkf, jf.uretaani_korkeus);
        const uretaaniHeight = kickHeight + uretaaniHeightAdjust;
        results.uretaani.push(`${uretaaniHeight} x ${mainWidth + jf.uretaani_leveys}`);
        
        // Potkupellit
        let innerHeight, outerHeight;
        if (settings.sealThresholdEnabled) {
            innerHeight = kickHeight + (getSealPotkuHeightAdjust(jkf, 'inner') ?? (jf.potku_kaynti_sisa_korkeus + innerHeightAdjust));
            outerHeight = kickHeight + (getSealPotkuHeightAdjust(jkf, 'outer') ?? (jf.potku_kaynti_ulko_korkeus + outerHeightAdjust));
        } else if (settings.gapOption === 'saneeraus') {
            // Saneerauskynnys: Use values from admin panel
            innerHeight = kickHeight + (jkf.rako_saneeraus_inner || -25);
            outerHeight = kickHeight + (jkf.rako_saneeraus_outer || 0);
        } else {
            innerHeight = kickHeight + jf.potku_kaynti_sisa_korkeus + innerHeightAdjust;
            outerHeight = kickHeight + jf.potku_kaynti_ulko_korkeus + outerHeightAdjust;
        }
        const innerWidth = mainWidth + jf.potku_kaynti_sisa_leveys;
        results.potkupelti.push(`${innerHeight} x ${innerWidth}`);
        
        const outerWidth = applyKickHeightOuterWidthAdjust(mainWidth + jf.potku_kaynti_ulko_leveys, kickHeight);
        results.potkupelti.push(`${outerHeight} x ${outerWidth}`);
    }
    
    // Harjalistat
    if (!settings.sealThresholdEnabled) {
        results.harjalista.push(mainWidth + jf.harjalista);
    }
    
    return results;
}

// Calculate Economy Pariovi
function calculateEconomyPariovi(mainWidth, sideWidth, kickHeight, paneHeights) {
    const results = {
        lasilista: [],
        uretaani: [],
        potkupelti: [],
        harjalista: []
    };
    
    // Get formulas
    const formulas = getPanelAwareFormulas();
    const ef = formulas.economy_pariovi;
    
    // Gap adjustments
    let innerHeightAdjust = 0;
    let outerHeightAdjust = 0;
    
    if (settings.gapOption === 10) {
        innerHeightAdjust = ef.rako_10_inner || 32;
        outerHeightAdjust = ef.rako_10_outer || 7;
    } else if (settings.gapOption === 15) {
        innerHeightAdjust = ef.rako_15_inner || 27;
        outerHeightAdjust = ef.rako_15_outer || 2;
    }
    
    // Lasilistat - Use dynamic formulas
    // Vertical strips for main door (2 per pane)
    paneHeights.forEach(height => {
        const verticalLength = height + ef.lasilista_pysty;
        results.lasilista.push(verticalLength);
        results.lasilista.push(verticalLength);
    });
    
    // Vertical strips for side door (2 per pane)
    if (!settings.umpivasikkaEnabled) {
        paneHeights.forEach(height => {
            const verticalLength = height + ef.lasilista_pysty;
            results.lasilista.push(verticalLength);
            results.lasilista.push(verticalLength);
        });
    }
    
    // Horizontal strips for main door (2 per pane)
    paneHeights.forEach(() => {
        const horizontalLength = mainWidth + ef.lasilista_vaaka;
        results.lasilista.push(horizontalLength);
        results.lasilista.push(horizontalLength);
    });
    
    // Horizontal strips for side door (2 per pane)
    if (!settings.umpivasikkaEnabled) {
        paneHeights.forEach(() => {
            const horizontalLength = sideWidth + ef.lasilista_vaaka;
            results.lasilista.push(horizontalLength);
            results.lasilista.push(horizontalLength);
        });
    }
    
    // Only calculate kick plates and urethane if enabled
    if (settings.kickPlateEnabled) {
        // Uretaanipalat
        const uretaaniHeightAdjust = getUretaaniHeightAdjust(ef, ef.uretaani_korkeus);
        const uretaaniHeight = kickHeight + uretaaniHeightAdjust;
        results.uretaani.push(`${uretaaniHeight} x ${mainWidth + ef.uretaani_leveys}`);
        if (!settings.umpivasikkaEnabled) {
            results.uretaani.push(`${uretaaniHeight} x ${sideWidth + ef.uretaani_leveys}`);
        }
        
        // Potkupellit - Käyntiovi
    let mainInnerHeight, mainOuterHeight;
    if (settings.sealThresholdEnabled) {
        mainInnerHeight = kickHeight + (getSealPotkuHeightAdjust(ef, 'inner') ?? (ef.potku_kaynti_sisa_korkeus + innerHeightAdjust));
        mainOuterHeight = kickHeight + (getSealPotkuHeightAdjust(ef, 'outer') ?? (ef.potku_kaynti_ulko_korkeus + outerHeightAdjust));
    } else if (settings.gapOption === 'saneeraus') {
        // Saneerauskynnys: Use values from admin panel
        mainInnerHeight = kickHeight + (ef.rako_saneeraus_inner || -25);
        mainOuterHeight = kickHeight + (ef.rako_saneeraus_outer || 0);
    } else {
        mainInnerHeight = kickHeight + ef.potku_kaynti_sisa_korkeus + innerHeightAdjust;
        mainOuterHeight = kickHeight + ef.potku_kaynti_ulko_korkeus + outerHeightAdjust;
    }
    const mainInnerWidth = mainWidth + ef.potku_kaynti_sisa_leveys;
    results.potkupelti.push(`${mainInnerHeight} x ${mainInnerWidth}`);
    
    const mainOuterWidth = applyKickHeightOuterWidthAdjust(mainWidth + ef.potku_kaynti_ulko_leveys, kickHeight);
    results.potkupelti.push(`${mainOuterHeight} x ${mainOuterWidth}`);
    
    // Potkupellit - Lisäovi
    let sideInnerHeight, sideOuterHeight;
    if (settings.sealThresholdEnabled) {
        sideInnerHeight = kickHeight + (getSealPotkuHeightAdjust(ef, 'inner') ?? (ef.potku_lisa_sisa_korkeus + innerHeightAdjust));
        sideOuterHeight = kickHeight + (getSealPotkuHeightAdjust(ef, 'outer') ?? (ef.potku_lisa_ulko_korkeus + outerHeightAdjust));
    } else if (settings.gapOption === 'saneeraus') {
        // Saneerauskynnys: Use values from admin panel
        sideInnerHeight = kickHeight + (ef.rako_saneeraus_inner || -25);
        sideOuterHeight = kickHeight + (ef.rako_saneeraus_outer || 0);
    } else {
        sideInnerHeight = kickHeight + ef.potku_lisa_sisa_korkeus + innerHeightAdjust;
        sideOuterHeight = kickHeight + ef.potku_lisa_ulko_korkeus + outerHeightAdjust;
    }
    const sideInnerWidth = settings.umpivasikkaEnabled
        ? sideWidth + (ef.umpiovi_potku_lisa_sisa_leveys ?? ef.umpiovi_potku_sisa_leveys ?? ef.umpiovi_potku_leveys ?? 110)
        : sideWidth + ef.potku_lisa_sisa_leveys;
    results.potkupelti.push(`${sideInnerHeight} x ${sideInnerWidth}`);
    
    const sideOuterWidth = applyKickHeightOuterWidthAdjust(settings.umpivasikkaEnabled
        ? sideWidth + (ef.umpiovi_potku_lisa_ulko_leveys ?? ef.umpiovi_potku_ulko_leveys ?? 160)
        : sideWidth + ef.potku_lisa_ulko_leveys, kickHeight);
        results.potkupelti.push(`${sideOuterHeight} x ${sideOuterWidth}`);
    }
    
    // Harjalistat
    if (!settings.sealThresholdEnabled) {
        results.harjalista.push(mainWidth + ef.harjalista);
        results.harjalista.push(sideWidth + ef.harjalista);
    }
    
    return results;
}

// Calculate Economy Käyntiovi
function calculateEconomyKayntiovi(mainWidth, kickHeight, paneHeights) {
    const results = {
        lasilista: [],
        uretaani: [],
        potkupelti: [],
        harjalista: []
    };
    
    // Get formulas
    const formulas = getPanelAwareFormulas();
    const ef = formulas.economy_pariovi; // Use same base formulas as pariovi
    const ekf = formulas.economy_kayntiovi; // But use own rako settings
    
    // Gap adjustments
    let innerHeightAdjust = 0;
    let outerHeightAdjust = 0;
    
    if (settings.gapOption === 10) {
        innerHeightAdjust = ekf.rako_10_inner || 32;
        outerHeightAdjust = ekf.rako_10_outer || 7;
    } else if (settings.gapOption === 15) {
        innerHeightAdjust = ekf.rako_15_inner || 27;
        outerHeightAdjust = ekf.rako_15_outer || 2;
    }
    
    // Lasilistat - Use dynamic formulas
    paneHeights.forEach(height => {
        // 2 vertical strips per pane
        const verticalLength = height + ef.lasilista_pysty;
        results.lasilista.push(verticalLength);
        results.lasilista.push(verticalLength);
        
        // 2 horizontal strips per pane
        const horizontalLength = mainWidth + ef.lasilista_vaaka;
        results.lasilista.push(horizontalLength);
        results.lasilista.push(horizontalLength);
    });
    
    // Only calculate kick plates and urethane if enabled
    if (settings.kickPlateEnabled) {
        // Uretaanipalat
        const uretaaniHeightAdjust = getUretaaniHeightAdjust(ekf, ef.uretaani_korkeus);
        const uretaaniHeight = kickHeight + uretaaniHeightAdjust;
        results.uretaani.push(`${uretaaniHeight} x ${mainWidth + ef.uretaani_leveys}`);
        
        // Potkupellit
        let innerHeight, outerHeight;
        if (settings.sealThresholdEnabled) {
            innerHeight = kickHeight + (getSealPotkuHeightAdjust(ekf, 'inner') ?? (ef.potku_kaynti_sisa_korkeus + innerHeightAdjust));
            outerHeight = kickHeight + (getSealPotkuHeightAdjust(ekf, 'outer') ?? (ef.potku_kaynti_ulko_korkeus + outerHeightAdjust));
        } else if (settings.gapOption === 'saneeraus') {
            // Saneerauskynnys: Use values from admin panel
            innerHeight = kickHeight + (ekf.rako_saneeraus_inner || -25);
            outerHeight = kickHeight + (ekf.rako_saneeraus_outer || 0);
        } else {
            innerHeight = kickHeight + ef.potku_kaynti_sisa_korkeus + innerHeightAdjust;
            outerHeight = kickHeight + ef.potku_kaynti_ulko_korkeus + outerHeightAdjust;
        }
        const innerWidth = mainWidth + ef.potku_kaynti_sisa_leveys;
        results.potkupelti.push(`${innerHeight} x ${innerWidth}`);
        
        const outerWidth = applyKickHeightOuterWidthAdjust(mainWidth + ef.potku_kaynti_ulko_leveys, kickHeight);
        results.potkupelti.push(`${outerHeight} x ${outerWidth}`);
    }
    
    // Harjalistat
    if (!settings.sealThresholdEnabled) {
        results.harjalista.push(mainWidth + ef.harjalista);
    }
    
    return results;
}

// Calculate Janisol Ikkuna (Windows only - glass strips only)
function calculateJanisolIkkuna(paneWidths, paneHeights, kickPlateHeight, useYhdistettyLeveys = false) {
    const results = {
        lasilista: [],
        uretaani: [],
        potkupelti: [],
        harjalista: []
    };
    
    const formulas = getActiveFormulas();
    const jif = formulas.janisol_ikkuna;
    
    paneHeights.forEach((height, index) => {
        const width = paneWidths[index] || paneWidths[0];
        
        const verticalLength = height + jif.lasilista_pysty;
        results.lasilista.push(verticalLength);
        results.lasilista.push(verticalLength);
        
        const horizontalLength = width + jif.lasilista_vaaka;
        results.lasilista.push(horizontalLength);
        results.lasilista.push(horizontalLength);
    });
    
    if (settings.kickPlateEnabled && kickPlateHeight) {
        const width = paneWidths.length > 0 ? paneWidths[0] : 0;

        const uretaaniH = kickPlateHeight + (jif.uretaani_korkeus || -126);
        const uretaaniW = width + (jif.uretaani_leveys || 46);
        results.uretaani.push(`${uretaaniH} x ${uretaaniW}`);

        const innerH = kickPlateHeight + (jif.potku_sisa_korkeus || -67);
        const innerW = width + (useYhdistettyLeveys
            ? (jif.potku_yhdistetty_sisa_leveys ?? jif.potku_sisa_leveys ?? 115)
            : (jif.potku_sisa_leveys ?? 115));
        results.potkupelti.push(`${innerH} x ${innerW}`);

        const outerH = kickPlateHeight + (jif.potku_ulko_korkeus || -18);
        const outerW = width + (useYhdistettyLeveys
            ? (jif.potku_yhdistetty_ulko_leveys ?? jif.potku_ulko_leveys ?? 165)
            : (jif.potku_ulko_leveys ?? 165));
        results.potkupelti.push(`${outerH} x ${outerW}`);
    }
    
    return results;
}

// Calculate Economy Ikkuna (Windows only - glass strips only)
function calculateEconomyIkkuna(paneWidths, paneHeights, kickPlateHeight, useYhdistettyLeveys = false) {
    const results = {
        lasilista: [],
        uretaani: [],
        potkupelti: [],
        harjalista: []
    };
    
    const formulas = getActiveFormulas();
    const eif = formulas.economy_ikkuna;
    
    paneHeights.forEach((height, index) => {
        const width = paneWidths[index] || paneWidths[0];
        
        const verticalLength = height + eif.lasilista_pysty;
        results.lasilista.push(verticalLength);
        results.lasilista.push(verticalLength);
        
        const horizontalLength = width + eif.lasilista_vaaka;
        results.lasilista.push(horizontalLength);
        results.lasilista.push(horizontalLength);
    });
    
    if (settings.kickPlateEnabled && kickPlateHeight) {
        const width = paneWidths.length > 0 ? paneWidths[0] : 0;

        const uretaaniH = kickPlateHeight + (eif.uretaani_korkeus || -121);
        const uretaaniW = width + (eif.uretaani_leveys || 41);
        results.uretaani.push(`${uretaaniH} x ${uretaaniW}`);

        const innerH = kickPlateHeight + (eif.potku_sisa_korkeus || -65);
        const innerW = width + (useYhdistettyLeveys
            ? (eif.potku_yhdistetty_sisa_leveys ?? eif.potku_sisa_leveys ?? 110)
            : (eif.potku_sisa_leveys ?? 110));
        results.potkupelti.push(`${innerH} x ${innerW}`);

        const outerH = kickPlateHeight + (eif.potku_ulko_korkeus || -20);
        const outerW = width + (useYhdistettyLeveys
            ? (eif.potku_yhdistetty_ulko_leveys ?? eif.potku_ulko_leveys ?? 160)
            : (eif.potku_ulko_leveys ?? 160));
        results.potkupelti.push(`${outerH} x ${outerW}`);
    }
    
    return results;
}

function isLasilistaSectionTitle(title) {
    return String(title || '').trim().toLowerCase().startsWith('lasilista');
}

function itemHasLasilistat(item) {
    return Array.isArray(item?.data) &&
        item.data.some((section) => isLasilistaSectionTitle(section.title));
}

function isKulmalistatSectionTitle(title) {
    return String(title || '').trim().toLowerCase().startsWith('kulmalista');
}

function itemHasKulmalistat(item) {
    return Array.isArray(item?.data) &&
        item.data.some((section) => isKulmalistatSectionTitle(section.title));
}

function isPaneelitSectionTitle(title) {
    return String(title || '').trim().toLowerCase().startsWith('pystypaneli');
}

function itemHasPaneelit(item) {
    return Array.isArray(item?.data) &&
        item.data.some((section) => isPaneelitSectionTitle(section.title));
}

const KULMALISTA_OFFSET_MM = 35;
const KULMALISTA_END_CLEARANCE_MM = 100;
const KULMALISTA_SPACING_MIN = 200;
const KULMALISTA_SPACING_MAX = 300;

function formatKulmalistaNumber(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    if (Math.abs(n - Math.round(n)) < 1e-9) return String(Math.round(n));
    return n.toFixed(1).replace('.', ',');
}

function calcKulmalistaHolePattern(lengthMm) {
    const L = Number(lengthMm);
    if (!Number.isFinite(L)) return null;
    const usable = L - KULMALISTA_END_CLEARANCE_MM;
    if (usable < KULMALISTA_SPACING_MIN) return null;

    let best = null;
    const maxN = Math.floor(usable / KULMALISTA_SPACING_MIN);
    for (let n = 1; n <= maxN; n++) {
        const spacing = usable / n;
        if (spacing >= KULMALISTA_SPACING_MIN && spacing <= KULMALISTA_SPACING_MAX) {
            if (!best || spacing > best.spacing) {
                best = { n, spacing, holes: n + 1 };
            }
        }
    }
    return best;
}

function formatKulmalistaItem(lengthMm, count = 1) {
    const length = Number(lengthMm);
    const pattern = calcKulmalistaHolePattern(length);
    let label = formatKulmalistaNumber(length);
    if (count > 1) label += ` x ${count}`;
    if (pattern) {
        label += ` · väli ${formatKulmalistaNumber(pattern.spacing)} · ${pattern.holes} reikää`;
    }
    return label;
}

function combineKulmalistat(items) {
    const counts = new Map();
    const order = [];
    (items || []).forEach(item => {
        const length = typeof item === 'object' && item !== null
            ? Number(item.length)
            : Number(item);
        if (!Number.isFinite(length)) return;
        const key = String(length);
        if (counts.has(key)) {
            counts.set(key, counts.get(key) + 1);
        } else {
            counts.set(key, 1);
            order.push(key);
        }
    });
    return order
        .sort((a, b) => Number(b) - Number(a))
        .map(key => formatKulmalistaItem(Number(key), counts.get(key)));
}

function parseKulmalistaRow(text) {
    const raw = String(text || '').trim();
    if (!raw) return null;

    // New: "835 x 14 · väli …" / "835 · väli …" ; also tolerates optional "mm"
    // Old: "835 mm · väli … × 14"
    const headMatch = raw.match(/^(-?\d+(?:[.,]\d+)?)\s*(?:mm)?(?:\s*[×xX]\s*(\d+))?/i);
    if (!headMatch) return null;
    const length = Number(headMatch[1].replace(',', '.'));
    let count = headMatch[2] ? Number(headMatch[2]) : 1;
    if (!headMatch[2]) {
        const trailing = raw.match(/[×xX]\s*(\d+)\s*$/);
        if (trailing) count = Number(trailing[1]);
    }
    if (!Number.isFinite(length) || !Number.isFinite(count)) return null;
    return { length, count };
}

function parsePaneeliRow(item) {
    const text = String(item?.value || item?.label || '').trim();
    if (!text) return null;
    const match = text.match(/(-?\d+(?:[.,]\d+)?)\s*(?:mm)?/i);
    if (!match) return null;
    const length = Number(match[1].replace(',', '.'));
    if (!Number.isFinite(length)) return null;
    return { length, count: 1 };
}

function mergeKulmalistaItems(existingItems, incomingItems) {
    const countMap = new Map();
    const order = [];
    const nonParseable = [];

    function addItems(items) {
        (items || []).forEach(item => {
            const parsed = parseKulmalistaRow(item.label);
            if (parsed) {
                const key = String(parsed.length);
                if (countMap.has(key)) {
                    countMap.set(key, countMap.get(key) + parsed.count);
                } else {
                    countMap.set(key, parsed.count);
                    order.push(key);
                }
            } else {
                nonParseable.push({ label: item.label, value: item.value || '' });
            }
        });
    }

    addItems(existingItems);
    addItems(incomingItems);

    const result = order.map(key => ({
        label: formatKulmalistaItem(Number(key), countMap.get(key)),
        value: ''
    }));
    return result.concat(nonParseable);
}

function calculateVerkko(mainWidth, paneHeights, paneWidths = null, calcType = currentCalculator) {
    const results = { kulmalistat: [] };
    const formulaKey = String(calcType || '').startsWith('verkko-seina') || calcType === 'verkko_seina'
        ? 'verkko_seina'
        : 'verkko_ovi';
    const formulas = getActiveFormulas();
    const vf = formulas[formulaKey] || {};
    const offsetPysty = Number.isFinite(vf.kulmalista_pysty) ? vf.kulmalista_pysty : KULMALISTA_OFFSET_MM;
    const offsetVaaka = Number.isFinite(vf.kulmalista_vaaka) ? vf.kulmalista_vaaka : KULMALISTA_OFFSET_MM;

    const fallbackWidth = Number(mainWidth) || 0;
    const widths = Array.isArray(paneWidths) && paneWidths.length > 0 ? paneWidths : null;
    (paneHeights || []).forEach((height, index) => {
        const h = Number(height) || 0;
        const width = widths
            ? (Number(widths[index]) || Number(widths[0]) || 0)
            : fallbackWidth;
        const verticalLength = h + offsetPysty;
        const horizontalLength = width + offsetVaaka;
        results.kulmalistat.push({ length: verticalLength });
        results.kulmalistat.push({ length: verticalLength });
        results.kulmalistat.push({ length: horizontalLength });
        results.kulmalistat.push({ length: horizontalLength });
    });
    return results;
}

function getLasilistaSectionTitle(sectionTitle, itemData) {
    const originalTitle = String(sectionTitle || '').trim();
    if (!isLasilistaSectionTitle(originalTitle)) {
        return originalTitle;
    }

    const color = String(itemData?.lasilistaColor || '').trim();
    const withColor = (baseTitle) => {
        if (!color) return baseTitle;
        if (/\([^()]+\)\s*$/i.test(baseTitle)) return baseTitle;
        return `${baseTitle} (${color})`;
    };

    // Keep fully explicit old/custom title as-is.
    if (/^lasilista\s+\d+\s*mm\s*\(.+\)$/i.test(originalTitle)) {
        return originalTitle;
    }

    // Keep explicit size in old/custom data as-is (e.g. "Lasilista 12mm").
    if (/^lasilista\s+\d+\s*mm$/i.test(originalTitle)) {
        return withColor(originalTitle);
    }

    const size = String(itemData?.lasilistaSize || '').trim();
    if (size) return withColor(`Lasilista ${size}`);

    const titleSize = parseSizeFromSectionTitle(originalTitle);
    if (titleSize) return withColor(`Lasilista ${titleSize}`);

    return withColor('Lasilista');
}

function parseLasilistaRow(text) {
    const raw = String(text || '').trim();
    if (!raw) return null;

    const cleaned = raw.replace(/mm/gi, '').trim();
    const matchWithCount = cleaned.match(/^(-?\d+(?:[.,]\d+)?)\s*[xX]\s*(\d+)$/);
    if (matchWithCount) {
        const length = Number(matchWithCount[1].replace(',', '.'));
        const count = Number(matchWithCount[2]);
        if (Number.isFinite(length) && Number.isFinite(count)) {
            return { length, count };
        }
    }

    const matchSingle = cleaned.match(/^(-?\d+(?:[.,]\d+)?)$/);
    if (matchSingle) {
        const length = Number(matchSingle[1].replace(',', '.'));
        if (Number.isFinite(length)) {
            return { length, count: 1 };
        }
    }

    return null;
}

function sortByFinnishNumberString(a, b) {
    return b.localeCompare(a, 'fi', { numeric: true, sensitivity: 'base' });
}

// Display results with combined duplicates
function currentKuormaParts() {
    const current = captureCurrentInputsForMerge();
    if (!(mergeMode && frozenFirstResult)) return [current];
    const history = frozenFirstResult.inputsHistory
        ? frozenFirstResult.inputsHistory
        : (frozenFirstResult.inputs ? [frozenFirstResult.inputs] : []);
    if (!mergeLiveCommitted) return history.concat([current]);
    return history.length ? history : [current];
}

let arkTiedostoRows = [];
let arkTiedostoOpenJob = null;
let arkTiedostoQuery = '';

function hideArkModal(id) {
    const modalEl = document.getElementById(id);
    if (!modalEl || !window.bootstrap || !bootstrap.Modal) return;
    const modal = bootstrap.Modal.getInstance(modalEl);
    if (modal) modal.hide();
}

function closeArkTiedostoModal() {
    hideArkModal('arkTiedostoModal');
    hideArkModal('arkTiedostoListaModal');
}

function syncArkTiedostoButton() {
    const button = document.getElementById('btnArkTiedosto');
    if (!button) return;
    const shown = isKuormaShownInProduction();
    button.hidden = !shown;
    if (!shown) closeArkTiedostoModal();
}

function bindArkSkanneriRefresh() {
    const scanner = document.getElementById('arkTiedostoModal');
    if (!scanner || scanner.dataset.arkListRefresh === '1') return;
    scanner.dataset.arkListRefresh = '1';
    scanner.addEventListener('hidden.bs.modal', () => {
        const list = document.getElementById('arkTiedostoListaModal');
        if (!list || !list.classList.contains('show')) return;
        loadArkTiedostoLista();
    });
}

function openArkTiedosto() {
    if (!isKuormaShownInProduction()) return;
    const modalEl = document.getElementById('arkTiedostoListaModal');
    if (!modalEl || !window.bootstrap || !bootstrap.Modal) return;
    const search = document.getElementById('arkTiedostoHaku');
    if (search) search.value = '';
    arkTiedostoQuery = '';
    arkTiedostoOpenJob = null;
    bindArkSkanneriRefresh();
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
    loadArkTiedostoLista();
}

let arkRestoreBusy = false;

async function openSavedArkScanner(jobNumber, itemName) {
    if (arkRestoreBusy || !isKuormaShownInProduction()) return;
    const fb = window.firebase;
    if (!fb || !fb.db || !fb.doc || !fb.getDoc || !fb.storage || !fb.storageRef || !fb.getDownloadURL) {
        showToast('ARK-tiedostoa ei voitu avata.', 'warning');
        return;
    }
    const focusName = String(itemName || '').trim();
    arkRestoreBusy = true;
    if (window.Tuotantoketju && typeof Tuotantoketju.close === 'function') {
        Tuotantoketju.close();
    }
    if (window.arkScanApp && typeof window.arkScanApp.prepareRestore === 'function') {
        window.arkScanApp.prepareRestore(jobNumber);
    }
    openArkSkanneri(true);
    try {
        const snap = await fb.getDoc(fb.doc(fb.db, 'arkTiedostot', getTuotantoJobDocId(jobNumber)));
        if (!snap.exists()) {
            abortSavedArkOpen('ARK-tiedostoa ei löytynyt.');
            return;
        }
        const data = snap.data() || {};
        const storedFiles = Array.isArray(data.files) ? data.files : [];
        const files = [];
        for (const file of storedFiles) {
            if (!file || !file.path || !file.name) continue;
            const url = await fb.getDownloadURL(fb.storageRef(fb.storage, file.path));
            const response = await fetch(url);
            if (!response.ok) throw new Error('PDF-lataus epäonnistui');
            const blob = await response.blob();
            files.push(new File([blob], file.name, { type: 'application/pdf' }));
        }
        if (!files.length) {
            abortSavedArkOpen('Pohjapiirustuksen PDF-tiedostoa ei löytynyt.');
            return;
        }
        if (!window.arkScanApp || typeof window.arkScanApp.restoreJob !== 'function') {
            abortSavedArkOpen('ARK-skanneria ei voitu avata.');
            return;
        }
        const restored = await window.arkScanApp.restoreJob({
            jobNumber: String(data.jobNumber || jobNumber).trim(),
            files,
            products: Array.isArray(data.products) ? data.products : [],
            focusName: focusName
        });
        if (focusName && restored && restored.focusFound === false) {
            showToast('Tuotetta ei löytynyt pohjapiirustuksesta.', 'warning');
        }
    } catch (error) {
        console.error('ARK-tiedoston avaus epäonnistui:', error);
        abortSavedArkOpen('ARK-tiedoston avaus epäonnistui.', 'error');
    } finally {
        arkRestoreBusy = false;
    }
}

function abortSavedArkOpen(message, tone) {
    if (window.arkScanApp && typeof window.arkScanApp.finishRestore === 'function') {
        window.arkScanApp.finishRestore();
    }
    hideArkModal('arkTiedostoModal');
    if (message) showToast(message, tone || 'warning');
}

function openArkSkanneri(viewOnly) {
    if (!isKuormaShownInProduction()) return;
    const modalEl = document.getElementById('arkTiedostoModal');
    if (!modalEl || !window.bootstrap || !bootstrap.Modal) return;
    const view = viewOnly === true;
    modalEl.classList.toggle('arkScan-is-view', view);
    if (window.arkScanApp && typeof window.arkScanApp.setViewMode === 'function') {
        window.arkScanApp.setViewMode(view);
    }
    bindArkSkanneriRefresh();
    bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

function onArkTiedostoSearch(event) {
    arkTiedostoQuery = event && event.target ? event.target.value : '';
    renderArkTiedostoLista();
}

function renderArkTiedostoLista() {
    const host = document.getElementById('arkTiedostoLista');
    if (!host) return;
    const query = arkTiedostoQuery.trim().toLocaleLowerCase('fi');
    const rows = arkTiedostoRows.filter((row) => {
        return !query || row.jobNumber.toLocaleLowerCase('fi').includes(query);
    });
    host.replaceChildren();
    if (!arkTiedostoRows.length) {
        const empty = document.createElement('p');
        empty.className = 'text-muted mb-0';
        empty.textContent = 'Ei ARK-tiedostoja.';
        host.appendChild(empty);
        return;
    }
    if (!rows.length) {
        const empty = document.createElement('p');
        empty.className = 'text-muted mb-0';
        empty.textContent = 'Ei osumia.';
        host.appendChild(empty);
        return;
    }
    rows.forEach((row) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'list-group-item list-group-item-action text-start';
        const title = document.createElement('strong');
        title.textContent = row.jobNumber;
        title.addEventListener('click', (event) => {
            event.stopPropagation();
            openSavedArkScanner(row.jobNumber);
        });
        button.appendChild(title);
        if (arkTiedostoOpenJob === row.jobNumber) {
            const list = document.createElement('ul');
            list.className = 'mb-0 mt-2';
            const names = row.products.length ? row.products : [];
            if (!names.length) {
                const item = document.createElement('li');
                item.className = 'text-muted';
                item.textContent = 'Ei hyväksyttyjä tuotteita.';
                list.appendChild(item);
            } else {
                names.forEach((product) => {
                    const item = document.createElement('li');
                    const drawingName = product.name || '';
                    const gradusName = product.gradusName || '';
                    item.textContent = gradusName && gradusName !== drawingName
                        ? `${gradusName} (piirustus: ${drawingName})`
                        : drawingName;
                    list.appendChild(item);
                });
            }
            button.appendChild(list);
        }
        button.addEventListener('click', () => {
            arkTiedostoOpenJob = arkTiedostoOpenJob === row.jobNumber ? null : row.jobNumber;
            renderArkTiedostoLista();
        });
        host.appendChild(button);
    });
}

async function loadArkTiedostoLista() {
    const host = document.getElementById('arkTiedostoLista');
    const fb = window.firebase;
    if (!host) return;
    if (!fb || !fb.db || typeof fb.getDocs !== 'function' || typeof fb.collection !== 'function') {
        host.replaceChildren();
        const error = document.createElement('p');
        error.className = 'text-muted mb-0';
        error.textContent = 'ARK-tiedostoja ei voitu hakea.';
        host.appendChild(error);
        return;
    }
    host.replaceChildren();
    const waiting = document.createElement('p');
    waiting.className = 'text-muted mb-0';
    waiting.textContent = 'Haetaan…';
    host.appendChild(waiting);
    try {
        const snap = await fb.getDocs(fb.collection(fb.db, 'arkTiedostot'));
        const rows = [];
        snap.forEach((docSnap) => {
            const data = docSnap.data() || {};
            const jobNumber = String(data.jobNumber || '').trim();
            if (!jobNumber) return;
            const products = Array.isArray(data.products)
                ? data.products.map((item) => ({
                    name: String((item && item.name) || '').trim(),
                    gradusName: String((item && item.gradusName) || '').trim()
                })).filter((item) => item.name)
                : [];
            rows.push({ jobNumber, products });
        });
        rows.sort((a, b) => a.jobNumber.localeCompare(b.jobNumber, 'fi', { numeric: true }));
        arkTiedostoRows = rows;
        if (arkTiedostoOpenJob && !rows.some((row) => row.jobNumber === arkTiedostoOpenJob)) {
            arkTiedostoOpenJob = null;
        }
        renderArkTiedostoLista();
    } catch (error) {
        console.error('ARK-tiedostojen haku epäonnistui:', error);
        host.replaceChildren();
        const failed = document.createElement('p');
        failed.className = 'text-muted mb-0';
        failed.textContent = 'ARK-tiedostoja ei voitu hakea.';
        host.appendChild(failed);
    }
}

const arkNameSuggestCache = new Map();

function clearArkNameSuggestCache(jobNumber) {
    arkNameSuggestCache.delete(String(jobNumber || '').trim());
}

function arkProductKey(product, index) {
    const id = String((product && product.id) || '').trim();
    return id || `legacy:${index}`;
}

async function fetchArkNameProducts(jobNumber) {
    const job = String(jobNumber || '').trim();
    if (!job) return [];
    if (arkNameSuggestCache.has(job)) return arkNameSuggestCache.get(job);
    const fb = window.firebase;
    if (!fb || !fb.db || typeof fb.getDoc !== 'function' || typeof fb.doc !== 'function') return [];
    try {
        const snap = await fb.getDoc(fb.doc(fb.db, 'arkTiedostot', getTuotantoJobDocId(job)));
        const raw = snap.exists() && Array.isArray((snap.data() || {}).products) ? snap.data().products : [];
        const products = raw.map((item, index) => ({
            key: arkProductKey(item, index),
            name: String((item && item.name) || '').trim(),
            gradusName: String((item && item.gradusName) || '').trim(),
            gradusNames: Array.isArray(item && item.gradusNames)
                ? item.gradusNames.map((name) => String(name || '').trim()).filter(Boolean)
                : []
        })).filter((item) => item.name);
        arkNameSuggestCache.set(job, products);
        return products;
    } catch (error) {
        console.error('ARK-tuotteiden haku epäonnistui:', error);
        return [];
    }
}

const arkNameSuggestLists = new Map();

function arkSuggestJobForList(listId) {
    const inputId = listId === 'manualBulkArkNames'
        ? 'manualBulkJobNumber'
        : (listId === 'scanArkNames' ? 'scanJobNumber' : '');
    return inputId ? (document.getElementById(inputId)?.value.trim() || '') : '';
}

function queuedArkProductIds(jobNumber) {
    const job = String(jobNumber || '').trim();
    if (!job || !Array.isArray(scanTransferQueue)) return new Set();
    return new Set(scanTransferQueue
        .filter((entry) => String(entry.jobNumber || '').trim() === job && entry.arkProductId)
        .map((entry) => String(entry.arkProductId)));
}

function productionItemNames(jobNumber) {
    const job = String(jobNumber || '').trim();
    if (!job) return [];
    try {
        const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
        return Object.keys((mittatData && mittatData[job]) || {});
    } catch (error) {
        return [];
    }
}

function productionNameMatches(productionName, candidate) {
    const name = String(productionName || '').trim();
    const base = String(candidate || '').trim();
    if (!name || !base) return false;
    if (name === base) return true;
    return name.startsWith(`${base} (`) && / \(\d+\.\)$/.test(name);
}

function arkProductNames(product) {
    const names = [];
    const add = (value) => {
        const name = String(value || '').trim();
        if (name && !names.includes(name)) names.push(name);
    };
    add(product && product.name);
    add(product && product.gradusName);
    (Array.isArray(product && product.gradusNames) ? product.gradusNames : []).forEach(add);
    return names;
}

function arkProductAlreadyTransferred(jobNumber, product) {
    const production = productionItemNames(jobNumber);
    return arkProductNames(product).some((candidate) => production.some((name) => productionNameMatches(name, candidate)));
}

function arkNameAlreadyOnProduction(jobNumber, itemName, arkProductId) {
    const job = String(jobNumber || '').trim();
    const name = String(itemName || '').trim();
    if (!job || !name) return false;
    const production = productionItemNames(job);
    if (production.some((existing) => productionNameMatches(existing, name))) return true;
    const products = arkNameSuggestCache.get(job) || [];
    if (arkProductId) {
        const selected = products.find((product) => product.key === arkProductId);
        if (selected && arkProductAlreadyTransferred(job, selected)) return true;
    }
    return products.some((product) => arkProductAlreadyTransferred(job, product) && arkProductNames(product).includes(name));
}

function refreshArkNameSuggestionViews() {
    refreshArkNameSuggestions('manualBulkJobNumber', 'manualBulkArkNames', 'manualBulkItemName');
    refreshArkNameSuggestions('scanJobNumber', 'scanArkNames', 'scanItemName');
}

function renderArkNameSuggestions(listId, inputId, products, open) {
    const host = document.getElementById(listId);
    if (!host) return;
    arkNameSuggestLists.set(listId, products);
    host.replaceChildren();
    const nameEl = document.getElementById(inputId);
    const locked = !!(nameEl && nameEl.dataset.arkProductId);
    const job = arkSuggestJobForList(listId);
    const used = queuedArkProductIds(job);
    const visible = products.filter((product) => !used.has(product.key));
    if (locked) {
        const selected = products.find((product) => product.key === nameEl.dataset.arkProductId);
        if (!selected) {
            host.style.display = 'none';
            return;
        }
        host.style.display = '';
        const selectedRow = document.createElement('div');
        selectedRow.className = 'ark-name-option is-selected';
        const row = document.createElement('span');
        row.className = 'ark-name-option-row';
        const title = document.createElement('span');
        title.textContent = selected.name;
        row.appendChild(title);
        const clear = document.createElement('button');
        clear.type = 'button';
        clear.className = 'ark-name-option-clear';
        clear.setAttribute('aria-label', 'Poista tuotevalinta');
        clear.textContent = '×';
        clear.addEventListener('mousedown', (event) => event.preventDefault());
        clear.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            clearArkProductId(inputId);
            showArkNameList(listId, inputId);
            if (nameEl) nameEl.focus();
        });
        row.appendChild(clear);
        selectedRow.appendChild(row);
        if (selected.gradusName && selected.gradusName !== selected.name) {
            const note = document.createElement('span');
            note.className = 'ark-name-option-note';
            note.textContent = selected.gradusName;
            selectedRow.appendChild(note);
        }
        host.appendChild(selectedRow);
        return;
    }
    if (!visible.length || !open) {
        host.style.display = 'none';
        return;
    }
    host.style.display = '';
    visible.forEach((product) => {
        const transferred = arkProductAlreadyTransferred(job, product);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = transferred ? 'ark-name-option is-transferred' : 'ark-name-option';
        button.disabled = transferred;
        const row = document.createElement('span');
        row.className = 'ark-name-option-row';
        const title = document.createElement('span');
        title.textContent = product.name;
        row.appendChild(title);
        if (transferred) {
            const mark = document.createElement('span');
            mark.className = 'ark-name-option-done';
            mark.textContent = 'Siirretty';
            row.appendChild(mark);
        }
        button.appendChild(row);
        if (product.gradusName && product.gradusName !== product.name) {
            const note = document.createElement('span');
            note.className = 'ark-name-option-note';
            note.textContent = product.gradusName;
            button.appendChild(note);
        }
        if (!transferred) {
            button.addEventListener('mousedown', (event) => event.preventDefault());
            button.addEventListener('click', () => {
                const input = document.getElementById(inputId);
                if (!input) return;
                input.value = product.name;
                input.dataset.arkProductId = product.key;
                delete input.dataset.arkListDismissed;
                renderArkNameSuggestions(listId, inputId, arkNameSuggestLists.get(listId) || [], false);
                input.focus();
            });
        }
        host.appendChild(button);
    });
}

function showArkNameList(listId, inputId) {
    const nameEl = document.getElementById(inputId);
    if (nameEl && nameEl.dataset.arkProductId) {
        renderArkNameSuggestions(listId, inputId, arkNameSuggestLists.get(listId) || [], false);
        return;
    }
    if (nameEl) delete nameEl.dataset.arkListDismissed;
    renderArkNameSuggestions(listId, inputId, arkNameSuggestLists.get(listId) || [], true);
}

function readArkProductId(inputId) {
    return document.getElementById(inputId)?.dataset.arkProductId || '';
}

function clearArkProductId(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    delete input.dataset.arkProductId;
    delete input.dataset.arkListDismissed;
}

async function refreshArkNameSuggestions(jobInputId, listId, nameInputId) {
    const jobEl = document.getElementById(jobInputId);
    const nameEl = document.getElementById(nameInputId);
    const job = jobEl ? jobEl.value.trim() : '';
    if (nameEl && (nameEl.dataset.arkJob || '') !== job) {
        delete nameEl.dataset.arkProductId;
        delete nameEl.dataset.arkListDismissed;
        nameEl.dataset.arkJob = job;
    }
    const products = job ? await fetchArkNameProducts(job) : [];
    if ((document.getElementById(jobInputId)?.value.trim() || '') !== job) return;
    const current = document.getElementById(nameInputId);
    const locked = !!(current && current.dataset.arkProductId);
    const dismissed = current && current.dataset.arkListDismissed === '1';
    renderArkNameSuggestions(listId, nameInputId, products, !locked && !dismissed);
}

function bindArkNameSuggestionInputs() {
    const pairs = [
        ['manualBulkJobNumber', 'manualBulkArkNames', 'manualBulkItemName'],
        ['scanJobNumber', 'scanArkNames', 'scanItemName']
    ];
    pairs.forEach(([jobId, listId, nameId]) => {
        const jobEl = document.getElementById(jobId);
        const nameEl = document.getElementById(nameId);
        if (jobEl && jobEl.dataset.arkSuggestBound !== '1') {
            jobEl.dataset.arkSuggestBound = '1';
            const run = () => refreshArkNameSuggestions(jobId, listId, nameId);
            jobEl.addEventListener('input', run);
            jobEl.addEventListener('change', run);
        }
        if (nameEl && nameEl.dataset.arkNameBound !== '1') {
            nameEl.dataset.arkNameBound = '1';
            nameEl.dataset.arkListId = listId;
            nameEl.addEventListener('focus', () => {
                showArkNameList(listId, nameId);
            });
            nameEl.addEventListener('input', () => {
                if (nameEl.dataset.arkProductId) {
                    showArkNameList(listId, nameId);
                    return;
                }
                if (nameEl.value.trim()) return;
                showArkNameList(listId, nameId);
            });
        }
    });
    if (document.documentElement.dataset.arkNameOutside === '1') return;
    document.documentElement.dataset.arkNameOutside = '1';
    document.addEventListener('click', (event) => {
        pairs.forEach(([jobId, listId, nameId]) => {
            const host = document.getElementById(listId);
            const nameEl = document.getElementById(nameId);
            if (!host || !nameEl || host.style.display === 'none') return;
            if (nameEl.dataset.arkProductId) return;
            if (host.contains(event.target) || event.target === nameEl) return;
            nameEl.dataset.arkListDismissed = '1';
            host.style.display = 'none';
        });
    });
}

async function linkArkGradusNames(links) {
    const pending = (links || []).filter((link) => link && link.jobNumber && link.arkProductId && link.itemName);
    if (!pending.length) return;
    const fb = window.firebase;
    if (!fb || !fb.db || typeof fb.getDoc !== 'function' || typeof fb.updateDoc !== 'function' || typeof fb.doc !== 'function') return;
    const byJob = new Map();
    pending.forEach((link) => {
        if (!byJob.has(link.jobNumber)) byJob.set(link.jobNumber, []);
        byJob.get(link.jobNumber).push(link);
    });
    for (const [jobNumber, jobLinks] of byJob) {
        try {
            const ref = fb.doc(fb.db, 'arkTiedostot', getTuotantoJobDocId(jobNumber));
            const snap = await fb.getDoc(ref);
            if (!snap.exists()) continue;
            const products = Array.isArray((snap.data() || {}).products)
                ? snap.data().products.map((item) => ({ ...item }))
                : [];
            let changed = false;
            jobLinks.forEach((link) => {
                let index = -1;
                if (String(link.arkProductId).startsWith('legacy:')) {
                    index = parseInt(link.arkProductId.slice(7), 10);
                    if (!products[index]) index = -1;
                } else {
                    index = products.findIndex((item) => String(item.id || '') === link.arkProductId);
                }
                if (index < 0) return;
                const product = products[index];
                const drawingName = String(product.name || '').trim();
                const savedNames = scanQueueSavedNames({ itemName: link.itemName, quantity: link.quantity });
                const nameChanged = link.itemName !== drawingName;
                const savedChanged = savedNames.some((name) => name !== drawingName);
                if (!nameChanged && !savedChanged) return;
                if (!product.id) product.id = `ark_${index}_${Math.random().toString(36).slice(2, 8)}`;
                if (nameChanged) product.gradusName = link.itemName;
                if (savedChanged) product.gradusNames = savedNames;
                changed = true;
            });
            if (!changed) continue;
            const user = fb.auth && fb.auth.currentUser;
            await fb.updateDoc(ref, {
                products,
                updatedAt: fb.serverTimestamp(),
                updatedBy: (user && user.email) || ''
            });
            arkNameSuggestCache.delete(jobNumber);
        } catch (error) {
            console.error('ARK-tuotenimen päivitys epäonnistui:', error);
            showToast('Tuote siirtyi tuotantoon, mutta ARK-nimeä ei päivitetty.', 'warning');
        }
    }
    refreshArkNameSuggestions('manualBulkJobNumber', 'manualBulkArkNames', 'manualBulkItemName');
    refreshArkNameSuggestions('scanJobNumber', 'scanArkNames', 'scanItemName');
}

async function renameArkGradusName(jobNumber, oldName, newName) {
    const job = String(jobNumber || '').trim();
    const from = String(oldName || '').trim();
    const to = String(newName || '').trim();
    if (!job || !from || !to || from === to) return;
    const fb = window.firebase;
    if (!fb || !fb.db || typeof fb.getDoc !== 'function' || typeof fb.updateDoc !== 'function' || typeof fb.doc !== 'function') return;
    try {
        const ref = fb.doc(fb.db, 'arkTiedostot', getTuotantoJobDocId(job));
        const snap = await fb.getDoc(ref);
        if (!snap.exists()) return;
        const products = Array.isArray((snap.data() || {}).products)
            ? snap.data().products.map((item) => ({ ...item }))
            : [];
        let changed = false;
        products.forEach((product) => {
            const drawing = String(product.name || '').trim();
            const gradus = String(product.gradusName || '').trim();
            const extras = Array.isArray(product.gradusNames)
                ? product.gradusNames.map((name) => String(name || '').trim()).filter(Boolean)
                : [];
            let hit = false;
            if (gradus === from) {
                product.gradusName = to;
                hit = true;
            }
            if (extras.includes(from)) {
                product.gradusNames = extras.map((name) => (name === from ? to : name));
                hit = true;
            }
            if (!gradus && !extras.length && drawing === from) {
                product.gradusName = to;
                hit = true;
            }
            if (hit) changed = true;
        });
        if (changed) {
            const user = fb.auth && fb.auth.currentUser;
            await fb.updateDoc(ref, {
                products,
                updatedAt: fb.serverTimestamp(),
                updatedBy: (user && user.email) || ''
            });
        }
        arkNameSuggestCache.delete(job);
    } catch (error) {
        console.error('ARK-nimen päivitys epäonnistui:', error);
        showToast('Nimi muutettiin, mutta ARK-nimeä ei päivitetty.', 'warning');
    }
}

function saveArkTiedostoDraft(text) {
    if (typeof text !== 'string') return;
    localStorage.setItem('arkTiedostoDraft', text);
}

function updateKuormaButton() {
    syncArkTiedostoButton();
    const button = document.getElementById('btnKuormaTulokset');
    const panel = document.getElementById('kuormaTulokset');
    if (!button || !panel) return;
    const api = window.KuormaKapasiteetti;
    const shown = !!(api && typeof api.isShownInProduction === 'function' && api.isShownInProduction());
    if (!shown) {
        button.hidden = true;
        panel.hidden = true;
        button.setAttribute('aria-expanded', 'false');
        return;
    }
    button.hidden = false;
    const quote = api.loadQuote(currentKuormaParts());
    const minutes = quote.kokoonpano;
    button.textContent = typeof minutes === 'number' ? ('Kuorma ' + minutes + ' min') : 'Kuorma';
    panel.innerHTML = renderKuormaShareBars(quote);
}

function toggleKuormaTulokset() {
    const button = document.getElementById('btnKuormaTulokset');
    const panel = document.getElementById('kuormaTulokset');
    if (!button || !panel || button.hidden) return;
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
}

function displayResults(results) {
    const resultsDiv = document.getElementById('results');
    const isWindowCalculator = currentCalculator && currentCalculator.includes('ikkuna');
    const isVerkkoCalculator = isVerkkoCalculatorType();
    const isUmpioviMode = isDoorCalculatorType() && settings.umpioviEnabled === true;
    let html = '<div class="row">';

    if (isVerkkoCalculator) {
        html += '<div class="col-md-6 col-lg-3 mb-4"><div class="result-section"><h5>Kulmalistat</h5>';
        const combinedKulmalistat = combineKulmalistat(results.kulmalistat || []);
        combinedKulmalistat.forEach(item => {
            html += `<div class="result-item">${item}</div>`;
        });
        const hasMissingHoles = (results.kulmalistat || []).some(item => {
            const length = typeof item === 'object' ? item.length : item;
            return !calcKulmalistaHolePattern(length);
        });
        if (hasMissingHoles) {
            html += '<div class="text-muted small mt-2">Joillekin pituuksille ei löytynyt reikäväliä välillä 200–300 mm.</div>';
        }
        html += '</div></div></div>';
        resultsDiv.innerHTML = html;
        if (!mergeMode) {
            const btnYhdista = document.getElementById('btnYhdistaMerge');
            if (btnYhdista) btnYhdista.style.display = '';
        }
        updateKuormaButton();
        return;
    }
    
    if (!isUmpioviMode && !pystypaneliEnabled) {
        // Lasilista
        html += '<div class="col-md-6 col-lg-3 mb-4"><div class="result-section"><h5>Lasilista</h5>';
        const combinedLasilista = combineResults(results.lasilista);
        combinedLasilista.forEach(item => {
            html += `<div class="result-item">${item}</div>`;
        });
        html += '</div></div>';
    }
    
    // Uretaani (doors and windows when kickplate enabled)
    if (!isUmpioviMode && settings.kickPlateEnabled && results.uretaani.length > 0) {
        html += '<div class="col-md-6 col-lg-3 mb-4"><div class="result-section"><h5>Uretaani</h5>';
        results.uretaani.forEach(item => {
            html += `<div class="result-item">${item}</div>`;
        });
        html += '</div></div>';
    }
    
    // Potkupelti (doors and windows when kickplate enabled)
    if (settings.kickPlateEnabled && results.potkupelti.length > 0) {
        html += '<div class="col-md-6 col-lg-3 mb-4"><div class="result-section"><h5>Potkupelti</h5>';
        results.potkupelti.forEach(item => {
            html += `<div class="result-item">${item}</div>`;
        });
        html += '</div></div>';
    }
    
    // Harjalista (only for doors)
    if (!isWindowCalculator) {
        if (isUmpioviMode || !settings.sealThresholdEnabled) {
            html += '<div class="col-md-6 col-lg-3 mb-4"><div class="result-section"><h5>Harjalista</h5>';
            results.harjalista.forEach(item => {
                html += `<div class="result-item">${item}</div>`;
            });
            html += '</div></div>';
        }
    }

    if (pystypaneliEnabled) html += buildPystypaneliResultsHtml();
    
    html += '</div>';
    resultsDiv.innerHTML = html;

    if (!mergeMode) {
        const btnYhdista = document.getElementById('btnYhdistaMerge');
        if (btnYhdista) btnYhdista.style.display = '';
    }
    updateKuormaButton();
}

// Combine duplicate results (e.g., "841 x 2" instead of two "841")
function combineResults(items) {
    const counts = {};
    items.forEach(item => {
        counts[item] = (counts[item] || 0) + 1;
    });
    
    return Object.entries(counts)
        .sort((a, b) => b[0] - a[0]) // Sort by value descending
        .map(([value, count]) => count > 1 ? `${value} x ${count}` : value);
}

// --- Merge mode functions ---

function attachPystypaneliInputs(inputs) {
    inputs.pystypaneliEnabled = !!pystypaneliEnabled;
    inputs.pystypaneliY = pystypaneliEnabled
        ? (document.getElementById('pystypaneliY')?.value || '')
        : '';
    return inputs;
}

function formatSnapFromInputs(inp) {
    return {
        ...settings,
        gapOption: inp.gapOption ?? settings.gapOption,
        paneCount: inp.paneCount ?? settings.paneCount,
        kickPlateEnabled: !!inp.kickPlateEnabled,
        sealThresholdEnabled: !!inp.sealThresholdEnabled,
        umpioviEnabled: !!inp.umpioviEnabled,
        umpivasikkaEnabled: !!inp.umpivasikkaEnabled,
        pystypaneliEnabled: !!inp.pystypaneliEnabled,
        pystypaneliY: inp.pystypaneliY,
        mainDoorWidth: inp.mainDoorWidth,
        sideDoorWidth: inp.sideDoorWidth,
        kickPlateHeight: inp.kickPlateHeight,
        paneHeights: inp.paneHeights
    };
}

function captureCurrentInputsForMerge() {
    const inputs = {
        calculator: currentCalculator,
        mainDoorWidth: document.getElementById('mainDoorWidth')?.value || '',
        sideDoorWidth: document.getElementById('sideDoorWidth')?.value || '',
        kickPlateHeight: document.getElementById('kickPlateHeight')?.value || '',
        gapOption: settings.gapOption,
        paneCount: settings.paneCount,
        kickPlateEnabled: settings.kickPlateEnabled,
        sealThresholdEnabled: settings.sealThresholdEnabled,
        umpioviEnabled: settings.umpioviEnabled,
        umpivasikkaEnabled: settings.umpivasikkaEnabled,
        formulaSet: localStorage.getItem('activeFormulaSet') || 'default',
        paneHeights: [],
        paneWidths: []
    };
    const isWindowCalc = (currentCalculator || '').includes('ikkuna');
    const isVerkkoSeina = currentCalculator === 'verkko-seina';
    for (let i = 1; i <= settings.paneCount; i++) {
        inputs.paneHeights.push(document.getElementById(`paneHeight${i}`)?.value || '');
        const widthEl = document.getElementById(`paneWidth${i}`);
        const widthVal = widthEl?.value
            || ((isWindowCalc || isVerkkoSeina) && !widthEl ? (document.getElementById('mainDoorWidth')?.value || '') : '')
            || '';
        inputs.paneWidths.push(widthVal);
    }
    if (isWindowCalc && settings.kickPlateEnabled) inputs.yhdistettyLeveys = true;
    return attachPystypaneliInputs(inputs);
}

function getIkkunaRawForMerge(inp) {
    if (!currentCalculator.includes('ikkuna') || !settings.kickPlateEnabled) return lastRawResult;
    const pw = (inp.paneWidths || []).map(Number);
    const ph = (inp.paneHeights || []).map(Number);
    const kph = parseInt(inp.kickPlateHeight) || 0;
    if (kph <= 0) return lastRawResult;
    return currentCalculator === 'janisol-ikkuna'
        ? calculateJanisolIkkuna(pw, ph, kph, true)
        : calculateEconomyIkkuna(pw, ph, kph, true);
}

function activateMergeMode() {
    if (!lastRawResult) {
        showToast('Syötä ensin mitat ennen yhdistämistä.', 'warning');
        return;
    }

    if (mergeMode && frozenFirstResult) {
        // Lisätään uusi tulos kertymään
        const inp = captureCurrentInputsForMerge();
        const secondData = formatResultToData(getIkkunaRawForMerge(inp), currentCalculator, formatSnapFromInputs(inp));
        if (!secondData || secondData.length === 0) {
            showToast('Ei yhdistettäviä tuloksia.', 'warning');
            return;
        }
        const incoming = {
            data: secondData,
            calculator: currentCalculator,
            lasilistaSize: '',
            lasilistaColor: '',
            inputs: inp,
            timestamp: new Date().toISOString()
        };
        frozenFirstResult = mergeResults(frozenFirstResult, incoming);
        mergeCount++;
        mergeLiveCommitted = true;
        updateMergeFirstCard();
        displayMergedResults(frozenFirstResult.data);
        refreshManualBulkUnitSuggestion();
        return;
    }

    // Ensimmäinen aktivointi
    const firstInp = captureCurrentInputsForMerge();
    const firstData = formatResultToData(getIkkunaRawForMerge(firstInp), currentCalculator, formatSnapFromInputs(firstInp));
    if (!firstData || firstData.length === 0) {
        showToast('Ei yhdistettäviä tuloksia.', 'warning');
        return;
    }
    frozenFirstResult = {
        data: firstData,
        calculator: currentCalculator,
        lasilistaSize: '',
        lasilistaColor: '',
        inputs: firstInp,
        timestamp: new Date().toISOString()
    };
    mergeMode = true;
    mergeCount = 1;
    mergeLiveCommitted = true;

    updateMergeFirstCard();

    const btnPeruuta = document.getElementById('btnPeruutaMerge');
    if (btnPeruuta) btnPeruuta.style.display = '';

    // Näytä ensimmäinen tulos sellaisenaan – odota käyttäjän syötteitä toiselle laskimelle
    displayMergedResults(frozenFirstResult.data);
    refreshManualBulkUnitSuggestion();
}

function cancelMergeMode() {
    mergeMode = false;
    frozenFirstResult = null;
    mergeCount = 0;
    mergeLiveCommitted = false;

    const card = document.getElementById('mergeFirstCard');
    if (card) card.classList.add('d-none');

    const btnYhdista = document.getElementById('btnYhdistaMerge');
    const btnPeruuta = document.getElementById('btnPeruutaMerge');
    if (btnYhdista) btnYhdista.style.display = lastRawResult ? '' : 'none';
    if (btnPeruuta) btnPeruuta.style.display = 'none';

    calculate();
}

function buildMergeFirstSummary(frozenResult) {
    const calc = frozenResult.inputs?.calculator || frozenResult.calculator || '';
    const labels = {
        'janisol-kayntiovi': 'Janisol käyntiovi',
        'janisol-pariovi': 'Janisol pariovi',
        'economy-kayntiovi': 'Economy käyntiovi',
        'economy-pariovi': 'Economy pariovi',
        'janisol-ikkuna': 'Janisol ikkuna',
        'economy-ikkuna': 'Economy ikkuna',
        'verkko-ovi': 'Verkko-ovi',
        'verkko-seina': 'Verkkoseinä'
    };
    const calcLabel = labels[calc] || calc;
    const inp = frozenResult.inputs || {};
    const parts = [calcLabel];
    if (inp.mainDoorWidth) parts.push(`${inp.mainDoorWidth} mm`);
    if (inp.sideDoorWidth && parseInt(inp.sideDoorWidth) > 0) parts.push(`+ ${inp.sideDoorWidth} mm`);
    if (inp.kickPlateEnabled && inp.kickPlateHeight) parts.push(`potku ${inp.kickPlateHeight} mm`);
    return parts.join(', ');
}

function buildMergeFirstItems(frozenResult) {
    const sections = frozenResult.data || [];
    return sections.map(s => {
        const itemsText = (s.items || []).map(it =>
            it.value ? `${it.label}: ${it.value}` : it.label
        ).join(', ');
        return `<span class="text-muted me-3"><strong>${s.title}:</strong> ${itemsText}</span>`;
    }).join('');
}

function updateMergeFirstCard() {
    const labelEl = document.getElementById('mergeFirstLabel');
    const summaryEl = document.getElementById('mergeFirstSummary');
    const itemsEl = document.getElementById('mergeFirstItems');
    if (labelEl) labelEl.textContent = mergeCount > 1 ? `Yhdistetty (${mergeCount} kpl):` : '1. laskuri:';
    if (summaryEl) summaryEl.innerHTML = mergeCount > 1 ? '' : buildMergeFirstSummary(frozenFirstResult);
    if (itemsEl) itemsEl.innerHTML = buildMergeFirstItems(frozenFirstResult);
    const card = document.getElementById('mergeFirstCard');
    if (card) card.classList.remove('d-none');
}

function displayMergedResults(dataArray) {
    const resultsDiv = document.getElementById('results');
    let html = '<div class="row">';
    (dataArray || []).forEach(section => {
        html += '<div class="col-md-6 col-lg-3 mb-4"><div class="result-section">';
        html += `<h5>${section.title}</h5>`;
        (section.items || []).forEach(item => {
            if (item.value) {
                html += `<div class="result-item">${item.label}: ${item.value}</div>`;
            } else {
                html += `<div class="result-item">${item.label}</div>`;
            }
        });
        html += '</div></div>';
    });
    html += '</div>';
    resultsDiv.innerHTML = html;

    const btnYhdista = document.getElementById('btnYhdistaMerge');
    if (btnYhdista) btnYhdista.style.display = '';
    updateKuormaButton();
}

// Copy results to clipboard
function copyResults(event) {
    const resultsDiv = document.getElementById('results');
    const sections = resultsDiv.querySelectorAll('.result-section');
    
    if (sections.length === 0) {
        alert('Ei tuloksia kopioitavaksi. Syötä ensin mitat.');
        return;
    }
    
    // Build text format
    const titles = {
        'janisol-pariovi': 'Janisol Pariovi',
        'janisol-kayntiovi': 'Janisol Käyntiovi',
        'janisol-ikkuna': 'Janisol Ikkuna',
        'economy-pariovi': 'Economy Pariovi',
        'economy-kayntiovi': 'Economy Käyntiovi',
        'economy-ikkuna': 'Economy Ikkuna',
        'verkko-ovi': 'Verkko-ovi',
        'verkko-seina': 'Verkkoseinä'
    };
    
    const isWindowCalculator = currentCalculator && currentCalculator.includes('ikkuna');
    const isVerkkoCalculator = isVerkkoCalculatorType();
    
    let text = 'Harrin Teräsovi Mittalaskuri\n';
    text += titles[currentCalculator] + '\n';
    text += '='.repeat(40) + '\n\n';
    
    // Add inputs
    text += 'Syötteet:\n';
    
    if (isVerkkoCalculator) {
        const isVerkkoSeinaMulti = currentCalculator === 'verkko-seina' && settings.paneCount > 1;
        if (!isVerkkoSeinaMulti) {
            text += `Leveys: ${document.getElementById('mainDoorWidth').value} mm\n`;
        }
        for (let i = 1; i <= settings.paneCount; i++) {
            const widthEl = document.getElementById(`paneWidth${i}`);
            const heightEl = document.getElementById(`paneHeight${i}`);
            if (isVerkkoSeinaMulti && widthEl && heightEl) {
                text += `Ruutu ${i}: ${widthEl.value} × ${heightEl.value} mm (L × K)\n`;
            } else if (heightEl) {
                text += `Ruutu ${i} korkeus: ${heightEl.value} mm\n`;
            }
        }
    } else if (isWindowCalculator) {
        text += `Ruudun leveys: ${document.getElementById('mainDoorWidth').value} mm\n`;
    } else {
        text += `Käyntioven leveys: ${document.getElementById('mainDoorWidth').value} mm\n`;
        
        if (currentCalculator.includes('pariovi')) {
            text += `Lisäoven leveys: ${document.getElementById('sideDoorWidth').value} mm\n`;
        }
        
        text += `Potkupellin korkeus: ${document.getElementById('kickPlateHeight').value} mm\n`;
    }
    
    if (!isVerkkoCalculator) {
    for (let i = 1; i <= settings.paneCount; i++) {
        const el = document.getElementById(`paneHeight${i}`);
        if (el) {
            text += `Ruutu ${i} korkeus: ${el.value} mm\n`;
        }
    }
    }
    
    if (!isWindowCalculator && !isVerkkoCalculator) {
        const rakoText = settings.gapOption === 'saneeraus' ? 'Saneerauskynnys' : `${settings.gapOption} mm rako`;
        text += `Rako: ${rakoText}\n`;
    }
    text += `Ruutujen määrä: ${settings.paneCount}\n`;
    text += '\n';
    
    // Add results
    text += 'Tulokset:\n';
    text += '-'.repeat(40) + '\n\n';
    
    sections.forEach(section => {
        const title = section.querySelector('h5').textContent;
        text += title + '\n';
        
        const items = section.querySelectorAll('.result-item');
        items.forEach(item => {
            text += '  ' + item.textContent + '\n';
        });
        text += '\n';
    });
    
    // Copy to clipboard
    const btn = event.currentTarget;
    
    navigator.clipboard.writeText(text).then(() => {
        // Show success message
        const originalText = btn.innerHTML;
        btn.innerHTML = '✓ Kopioitu!';
        btn.classList.remove('btn-primary');
        btn.classList.add('btn-success');
        
        setTimeout(() => {
            btn.innerHTML = originalText;
            btn.classList.remove('btn-success');
            btn.classList.add('btn-primary');
        }, 2000);
    }).catch(err => {
        // Fallback for older browsers or HTTP context
        try {
            // Try older method
            const textArea = document.createElement('textarea');
            textArea.value = text;
            textArea.style.position = 'fixed';
            textArea.style.left = '-999999px';
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            
            const successful = document.execCommand('copy');
            document.body.removeChild(textArea);
            
            if (successful) {
                const originalText = btn.innerHTML;
                btn.innerHTML = '✓ Kopioitu!';
                btn.classList.remove('btn-primary');
                btn.classList.add('btn-success');
                
                setTimeout(() => {
                    btn.innerHTML = originalText;
                    btn.classList.remove('btn-success');
                    btn.classList.add('btn-primary');
                }, 2000);
            } else {
                alert('Kopiointi epäonnistui. Kokeile avata sovellus HTTPS:n kautta tai kopioi tulokset manuaalisesti.');
            }
        } catch (err2) {
            alert('Kopiointi epäonnistui. Selaimesi ei tue leikepöydän käyttöä. Avaa sovellus HTTPS:n kautta tai localhost:ssa.');
            console.error('Copy failed:', err, err2);
        }
    });
}

// Copy named mitat results to clipboard
function copyMittaResults(jobNumber, itemName, event) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const mitta = mittatData[jobNumber] && mittatData[jobNumber][itemName];
    if (!mitta) {
        showToast('Tallennettuja mittoja ei löytynyt.', 'warning');
        return;
    }

    let text = 'Teräsovi Mittaohjelmisto\n';
    text += `Työ ${jobNumber} / ${itemName}\n`;
    text += '='.repeat(40) + '\n\n';
    text += 'Tulokset:\n';
    text += '-'.repeat(40) + '\n\n';

    mitta.data.forEach(section => {
        const sectionTitle = getLasilistaSectionTitle(section.title, mitta);
        text += sectionTitle + '\n';
        section.items.forEach(resultItem => {
            const valuePart = resultItem.value ? `: ${resultItem.value}` : '';
            text += `  ${resultItem.label}${valuePart}\n`;
        });
        text += '\n';
    });

    const btn = event.currentTarget;
    navigator.clipboard.writeText(text).then(() => {
        const originalText = btn.innerHTML;
        btn.innerHTML = '✓ Kopioitu!';
        btn.classList.remove('btn-primary');
        btn.classList.add('btn-success');

        setTimeout(() => {
            btn.innerHTML = originalText;
            btn.classList.remove('btn-success');
            btn.classList.add('btn-primary');
        }, 2000);
    }).catch(() => {
        try {
            const textArea = document.createElement('textarea');
            textArea.value = text;
            textArea.style.position = 'fixed';
            textArea.style.left = '-999999px';
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            const successful = document.execCommand('copy');
            document.body.removeChild(textArea);
            if (successful) {
                const originalText = btn.innerHTML;
                btn.innerHTML = '✓ Kopioitu!';
                btn.classList.remove('btn-primary');
                btn.classList.add('btn-success');
                setTimeout(() => {
                    btn.innerHTML = originalText;
                    btn.classList.remove('btn-success');
                    btn.classList.add('btn-primary');
                }, 2000);
            } else {
                alert('Kopiointi epäonnistui. Kokeile kopioida manuaalisesti.');
            }
        } catch {
            alert('Kopiointi epäonnistui. Kokeile kopioida manuaalisesti.');
        }
    });
}

// Export to PDF - Show modal first
let pdfExportContext = { type: 'calculator', jobNumber: null, itemName: null };

function exportToPDF() {
    const resultsDiv = document.getElementById('results');
    const sections = resultsDiv.querySelectorAll('.result-section');
    
    if (sections.length === 0) {
        alert('Ei tuloksia vietäväksi. Syötä ensin mitat.');
        return;
    }
    
    pdfExportContext = { type: 'calculator', jobNumber: null, itemName: null };

    // Clear previous input and show modal
    document.getElementById('pdfFileName').value = '';
    const modal = new bootstrap.Modal(document.getElementById('pdfExportModal'));
    modal.show();
}

// Export named mitta to PDF - show same modal
function exportMittaToPDF(jobNumber, itemName) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    if (!mittatData[jobNumber] || !mittatData[jobNumber][itemName]) {
        showToast('Tallennettuja mittoja ei löytynyt.', 'warning');
        return;
    }

    pdfExportContext = { type: 'mitat', jobNumber, itemName };
    document.getElementById('pdfFileName').value = `${jobNumber}_${itemName}`;
    const modal = new bootstrap.Modal(document.getElementById('pdfExportModal'));
    modal.show();
}

// Admin Panel Functions
function openAdminPanel() {
    if (!isAdmin) {
        showToast('Ei oikeuksia kaavahallintaan.', 'warning');
        return;
    }
    showAdminPanelView();
}

// Tracks the element that opened the admin panel so focus can be restored on close.
let adminPanelOpenerElement = null;

function showAdminPanelView() {
    if (!isAdmin) {
        return;
    }

    adminPanelOpenerElement = document.activeElement;
    const overlay = document.getElementById('adminPanelOverlay');
    overlay.classList.remove('d-none');
    overlay.setAttribute('aria-hidden', 'false');
    loadFormulasToPanel();

    // Move focus into the dialog (first focusable element).
    requestAnimationFrame(() => {
        const firstFocusable = overlay.querySelector(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (firstFocusable) firstFocusable.focus();
    });
}

function closeAdminPanel() {
    const overlay = document.getElementById('adminPanelOverlay');
    overlay.classList.add('d-none');
    overlay.setAttribute('aria-hidden', 'true');

    // Restore focus to the element that opened the dialog.
    if (adminPanelOpenerElement && typeof adminPanelOpenerElement.focus === 'function') {
        adminPanelOpenerElement.focus();
    }
    adminPanelOpenerElement = null;
}

// Focus trap for the admin panel: Tab/Shift+Tab cycles within the dialog.
document.addEventListener('keydown', function(e) {
    if (e.key !== 'Tab') return;
    const overlay = document.getElementById('adminPanelOverlay');
    if (!overlay || overlay.classList.contains('d-none')) return;

    const focusables = overlay.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    );
    if (focusables.length === 0) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];

    if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
    }
});

function toggleAdminAccordion(header) {
    const content = header.nextElementSibling;
    const icon = header.querySelector('.admin-accordion-icon');

    content.classList.toggle('active');
    const isOpen = content.classList.contains('active');
    icon.style.transform = isOpen ? 'rotate(180deg)' : 'rotate(0deg)';
    header.setAttribute('aria-expanded', String(isOpen));
}

function toggleFormulaSubAccordion(header) {
    const content = header.nextElementSibling;
    const icon = header.querySelector('.formula-sub-icon');
    content.classList.toggle('active');
    const isOpen = content.classList.contains('active');
    icon.style.transform = isOpen ? 'rotate(180deg)' : 'rotate(0deg)';
    header.setAttribute('aria-expanded', String(isOpen));
}

// Get default formulas
function getDefaultFormulas() {
    return {
        janisol_pariovi: {
            lasilista_pysty: 41,
            lasilista_vaaka: 3,
            uretaani_korkeus: -126,
            uretaani_leveys: 46,
            potku_kaynti_sisa_korkeus: -67,
            potku_kaynti_sisa_leveys: 115,
            potku_kaynti_ulko_korkeus: -18,
            potku_kaynti_ulko_leveys: 165,
            potku_lisa_sisa_korkeus: -67,
            potku_lisa_sisa_leveys: 140,
            potku_lisa_ulko_korkeus: -18,
            potku_lisa_ulko_leveys: 140,
            harjalista: 141,
            rako_10_inner: 32,
            rako_10_outer: 7,
            rako_15_inner: 27,
            rako_15_outer: 2,
            rako_saneeraus_inner: -25,
            rako_saneeraus_outer: 0,
            uretaani_8mm: -126,
            uretaani_10mm: -126,
            uretaani_15mm: -126,
            uretaani_saneeraus: -126,
            tiiviste_uretaani_8mm: -126,
            tiiviste_uretaani_10mm: -126,
            tiiviste_uretaani_15mm: -126,
            tiiviste_uretaani_saneeraus: -126,
            tiiviste_potku_inner_8mm: -67,
            tiiviste_potku_outer_8mm: -18,
            tiiviste_potku_inner_10mm: -35,
            tiiviste_potku_outer_10mm: -11,
            tiiviste_potku_inner_15mm: -40,
            tiiviste_potku_outer_15mm: -16,
            tiiviste_potku_inner_saneeraus: -25,
            tiiviste_potku_outer_saneeraus: 0,
            umpiovi_potku_sisa_korkeus: -67,
            umpiovi_potku_sisa_leveys: 115,
            umpiovi_potku_ulko_korkeus: -18,
            umpiovi_potku_ulko_leveys: 165,
            umpiovi_potku_sisa_8mm: -67,
            umpiovi_potku_sisa_10mm: -67,
            umpiovi_potku_sisa_15mm: -67,
            umpiovi_potku_sisa_saneeraus: -67,
            umpiovi_potku_ulko_8mm: -18,
            umpiovi_potku_ulko_10mm: -18,
            umpiovi_potku_ulko_15mm: -18,
            umpiovi_potku_ulko_saneeraus: -18,
            umpiovi_potku_lisa_sisa_korkeus: -67,
            umpiovi_potku_lisa_sisa_leveys: 140,
            umpiovi_potku_lisa_ulko_korkeus: -18,
            umpiovi_potku_lisa_ulko_leveys: 140,
            tiiviste_umpiovi_potku_sisa_korkeus: -67,
            tiiviste_umpiovi_potku_ulko_korkeus: -18,
            tiiviste_umpiovi_potku_lisa_sisa_korkeus: -67,
            tiiviste_umpiovi_potku_lisa_ulko_korkeus: -18
        },
        janisol_kayntiovi: {
            rako_10_inner: 32,
            rako_10_outer: 7,
            rako_15_inner: 27,
            rako_15_outer: 2,
            rako_saneeraus_inner: -25,
            rako_saneeraus_outer: 0,
            uretaani_8mm: -126,
            uretaani_10mm: -126,
            uretaani_15mm: -126,
            uretaani_saneeraus: -126,
            tiiviste_uretaani_8mm: -126,
            tiiviste_uretaani_10mm: -126,
            tiiviste_uretaani_15mm: -126,
            tiiviste_uretaani_saneeraus: -126,
            tiiviste_potku_inner_8mm: -67,
            tiiviste_potku_outer_8mm: -18,
            tiiviste_potku_inner_10mm: -35,
            tiiviste_potku_outer_10mm: -11,
            tiiviste_potku_inner_15mm: -40,
            tiiviste_potku_outer_15mm: -16,
            tiiviste_potku_inner_saneeraus: -25,
            tiiviste_potku_outer_saneeraus: 0,
            umpiovi_potku_sisa_korkeus: -67,
            umpiovi_potku_sisa_leveys: 115,
            umpiovi_potku_ulko_korkeus: -18,
            umpiovi_potku_ulko_leveys: 165,
            umpiovi_potku_sisa_8mm: -67,
            umpiovi_potku_sisa_10mm: -67,
            umpiovi_potku_sisa_15mm: -67,
            umpiovi_potku_sisa_saneeraus: -67,
            umpiovi_potku_ulko_8mm: -18,
            umpiovi_potku_ulko_10mm: -18,
            umpiovi_potku_ulko_15mm: -18,
            umpiovi_potku_ulko_saneeraus: -18,
            tiiviste_umpiovi_potku_sisa_korkeus: -67,
            tiiviste_umpiovi_potku_ulko_korkeus: -18
        },
        economy_pariovi: {
            lasilista_pysty: 38,
            lasilista_vaaka: -2,
            uretaani_korkeus: -121,
            uretaani_leveys: 41,
            potku_kaynti_sisa_korkeus: -65,
            potku_kaynti_sisa_leveys: 110,
            potku_kaynti_ulko_korkeus: -20,
            potku_kaynti_ulko_leveys: 160,
            potku_lisa_sisa_korkeus: -65,
            potku_lisa_sisa_leveys: 135,
            potku_lisa_ulko_korkeus: -20,
            potku_lisa_ulko_leveys: 135,
            harjalista: 141,
            rako_10_inner: 32,
            rako_10_outer: 7,
            rako_15_inner: 27,
            rako_15_outer: 2,
            rako_saneeraus_inner: -25,
            rako_saneeraus_outer: 0,
            uretaani_8mm: -121,
            uretaani_10mm: -121,
            uretaani_15mm: -121,
            uretaani_saneeraus: -121,
            tiiviste_uretaani_8mm: -121,
            tiiviste_uretaani_10mm: -121,
            tiiviste_uretaani_15mm: -121,
            tiiviste_uretaani_saneeraus: -121,
            tiiviste_potku_inner_8mm: -65,
            tiiviste_potku_outer_8mm: -20,
            tiiviste_potku_inner_10mm: -33,
            tiiviste_potku_outer_10mm: -13,
            tiiviste_potku_inner_15mm: -38,
            tiiviste_potku_outer_15mm: -18,
            tiiviste_potku_inner_saneeraus: -25,
            tiiviste_potku_outer_saneeraus: 0,
            umpiovi_potku_sisa_korkeus: -65,
            umpiovi_potku_sisa_leveys: 110,
            umpiovi_potku_ulko_korkeus: -20,
            umpiovi_potku_ulko_leveys: 160,
            umpiovi_potku_sisa_8mm: -65,
            umpiovi_potku_sisa_10mm: -65,
            umpiovi_potku_sisa_15mm: -65,
            umpiovi_potku_sisa_saneeraus: -65,
            umpiovi_potku_ulko_8mm: -20,
            umpiovi_potku_ulko_10mm: -20,
            umpiovi_potku_ulko_15mm: -20,
            umpiovi_potku_ulko_saneeraus: -20,
            umpiovi_potku_lisa_sisa_korkeus: -65,
            umpiovi_potku_lisa_sisa_leveys: 135,
            umpiovi_potku_lisa_ulko_korkeus: -20,
            umpiovi_potku_lisa_ulko_leveys: 135,
            tiiviste_umpiovi_potku_sisa_korkeus: -65,
            tiiviste_umpiovi_potku_ulko_korkeus: -20,
            tiiviste_umpiovi_potku_lisa_sisa_korkeus: -65,
            tiiviste_umpiovi_potku_lisa_ulko_korkeus: -20
        },
        economy_kayntiovi: {
            rako_10_inner: 32,
            rako_10_outer: 7,
            rako_15_inner: 27,
            rako_15_outer: 2,
            rako_saneeraus_inner: -25,
            rako_saneeraus_outer: 0,
            uretaani_8mm: -121,
            uretaani_10mm: -121,
            uretaani_15mm: -121,
            uretaani_saneeraus: -121,
            tiiviste_uretaani_8mm: -121,
            tiiviste_uretaani_10mm: -121,
            tiiviste_uretaani_15mm: -121,
            tiiviste_uretaani_saneeraus: -121,
            tiiviste_potku_inner_8mm: -65,
            tiiviste_potku_outer_8mm: -20,
            tiiviste_potku_inner_10mm: -33,
            tiiviste_potku_outer_10mm: -13,
            tiiviste_potku_inner_15mm: -38,
            tiiviste_potku_outer_15mm: -18,
            tiiviste_potku_inner_saneeraus: -25,
            tiiviste_potku_outer_saneeraus: 0,
            umpiovi_potku_sisa_korkeus: -65,
            umpiovi_potku_sisa_leveys: 110,
            umpiovi_potku_ulko_korkeus: -20,
            umpiovi_potku_ulko_leveys: 160,
            umpiovi_potku_sisa_8mm: -65,
            umpiovi_potku_sisa_10mm: -65,
            umpiovi_potku_sisa_15mm: -65,
            umpiovi_potku_sisa_saneeraus: -65,
            umpiovi_potku_ulko_8mm: -20,
            umpiovi_potku_ulko_10mm: -20,
            umpiovi_potku_ulko_15mm: -20,
            umpiovi_potku_ulko_saneeraus: -20,
            tiiviste_umpiovi_potku_sisa_korkeus: -65,
            tiiviste_umpiovi_potku_ulko_korkeus: -20
        },
        janisol_ikkuna: {
            lasilista_pysty: 41,
            lasilista_vaaka: 3,
            uretaani_korkeus: -126,
            uretaani_leveys: 46,
            potku_sisa_korkeus: -67,
            potku_sisa_leveys: 115,
            potku_ulko_korkeus: -18,
            potku_ulko_leveys: 165,
            potku_yhdistetty_sisa_leveys: 155,
            potku_yhdistetty_ulko_leveys: 125
        },
        economy_ikkuna: {
            lasilista_pysty: 38,
            lasilista_vaaka: -2,
            uretaani_korkeus: -121,
            uretaani_leveys: 41,
            potku_sisa_korkeus: -65,
            potku_sisa_leveys: 110,
            potku_ulko_korkeus: -20,
            potku_ulko_leveys: 160,
            potku_yhdistetty_sisa_leveys: 150,
            potku_yhdistetty_ulko_leveys: 120
        },
        verkko_ovi: {
            kulmalista_pysty: 35,
            kulmalista_vaaka: 35
        },
        verkko_seina: {
            kulmalista_pysty: 35,
            kulmalista_vaaka: 35
        },
        pystypaneli_janisol_pariovi: {
            pituus: 78,
            alotus: -5,
            uretaani_korkeus: -126,
            uretaani_leveys: 46,
            potku_kaynti_sisa_korkeus: -67,
            potku_kaynti_sisa_leveys: 115,
            potku_kaynti_ulko_korkeus: -18,
            potku_kaynti_ulko_leveys: 165,
            potku_lisa_sisa_korkeus: -67,
            potku_lisa_sisa_leveys: 140,
            potku_lisa_ulko_korkeus: -18,
            potku_lisa_ulko_leveys: 140,
            harjalista: 141,
            rako_10_inner: 32,
            rako_10_outer: 7,
            rako_15_inner: 27,
            rako_15_outer: 2,
            rako_saneeraus_inner: -25,
            rako_saneeraus_outer: 0,
            uretaani_8mm: -126,
            uretaani_10mm: -126,
            uretaani_15mm: -126,
            uretaani_saneeraus: -126,
            tiiviste_uretaani_8mm: -126,
            tiiviste_uretaani_10mm: -126,
            tiiviste_uretaani_15mm: -126,
            tiiviste_uretaani_saneeraus: -126,
            tiiviste_potku_inner_8mm: -67,
            tiiviste_potku_outer_8mm: -18,
            tiiviste_potku_inner_10mm: -35,
            tiiviste_potku_outer_10mm: -11,
            tiiviste_potku_inner_15mm: -40,
            tiiviste_potku_outer_15mm: -16,
            tiiviste_potku_inner_saneeraus: -25,
            tiiviste_potku_outer_saneeraus: 0,
            umpiovi_potku_sisa_korkeus: -67,
            umpiovi_potku_sisa_leveys: 115,
            umpiovi_potku_ulko_korkeus: -18,
            umpiovi_potku_ulko_leveys: 165,
            umpiovi_potku_sisa_8mm: -67,
            umpiovi_potku_sisa_10mm: -67,
            umpiovi_potku_sisa_15mm: -67,
            umpiovi_potku_sisa_saneeraus: -67,
            umpiovi_potku_ulko_8mm: -18,
            umpiovi_potku_ulko_10mm: -18,
            umpiovi_potku_ulko_15mm: -18,
            umpiovi_potku_ulko_saneeraus: -18,
            umpiovi_potku_lisa_sisa_korkeus: -67,
            umpiovi_potku_lisa_sisa_leveys: 140,
            umpiovi_potku_lisa_ulko_korkeus: -18,
            umpiovi_potku_lisa_ulko_leveys: 140,
            tiiviste_umpiovi_potku_sisa_korkeus: -67,
            tiiviste_umpiovi_potku_ulko_korkeus: -18,
            tiiviste_umpiovi_potku_lisa_sisa_korkeus: -67,
            tiiviste_umpiovi_potku_lisa_ulko_korkeus: -18
        },
        pystypaneli_janisol_kayntiovi: {
            pituus: 78,
            alotus: -5,
            uretaani_korkeus: -126,
            uretaani_leveys: 46,
            potku_kaynti_sisa_korkeus: -67,
            potku_kaynti_sisa_leveys: 115,
            potku_kaynti_ulko_korkeus: -18,
            potku_kaynti_ulko_leveys: 165,
            harjalista: 141,
            rako_10_inner: 32,
            rako_10_outer: 7,
            rako_15_inner: 27,
            rako_15_outer: 2,
            rako_saneeraus_inner: -25,
            rako_saneeraus_outer: 0,
            uretaani_8mm: -126,
            uretaani_10mm: -126,
            uretaani_15mm: -126,
            uretaani_saneeraus: -126,
            tiiviste_uretaani_8mm: -126,
            tiiviste_uretaani_10mm: -126,
            tiiviste_uretaani_15mm: -126,
            tiiviste_uretaani_saneeraus: -126,
            tiiviste_potku_inner_8mm: -67,
            tiiviste_potku_outer_8mm: -18,
            tiiviste_potku_inner_10mm: -35,
            tiiviste_potku_outer_10mm: -11,
            tiiviste_potku_inner_15mm: -40,
            tiiviste_potku_outer_15mm: -16,
            tiiviste_potku_inner_saneeraus: -25,
            tiiviste_potku_outer_saneeraus: 0,
            umpiovi_potku_sisa_korkeus: -67,
            umpiovi_potku_sisa_leveys: 115,
            umpiovi_potku_ulko_korkeus: -18,
            umpiovi_potku_ulko_leveys: 165,
            umpiovi_potku_sisa_8mm: -67,
            umpiovi_potku_sisa_10mm: -67,
            umpiovi_potku_sisa_15mm: -67,
            umpiovi_potku_sisa_saneeraus: -67,
            umpiovi_potku_ulko_8mm: -18,
            umpiovi_potku_ulko_10mm: -18,
            umpiovi_potku_ulko_15mm: -18,
            umpiovi_potku_ulko_saneeraus: -18,
            tiiviste_umpiovi_potku_sisa_korkeus: -67,
            tiiviste_umpiovi_potku_ulko_korkeus: -18
        },
        pystypaneli_economy_kayntiovi: {
            pituus: 78,
            alotus: -5,
            uretaani_korkeus: -121,
            uretaani_leveys: 41,
            potku_kaynti_sisa_korkeus: -65,
            potku_kaynti_sisa_leveys: 110,
            potku_kaynti_ulko_korkeus: -20,
            potku_kaynti_ulko_leveys: 160,
            harjalista: 141,
            rako_10_inner: 32,
            rako_10_outer: 7,
            rako_15_inner: 27,
            rako_15_outer: 2,
            rako_saneeraus_inner: -25,
            rako_saneeraus_outer: 0,
            uretaani_8mm: -121,
            uretaani_10mm: -121,
            uretaani_15mm: -121,
            uretaani_saneeraus: -121,
            tiiviste_uretaani_8mm: -121,
            tiiviste_uretaani_10mm: -121,
            tiiviste_uretaani_15mm: -121,
            tiiviste_uretaani_saneeraus: -121,
            tiiviste_potku_inner_8mm: -65,
            tiiviste_potku_outer_8mm: -20,
            tiiviste_potku_inner_10mm: -33,
            tiiviste_potku_outer_10mm: -13,
            tiiviste_potku_inner_15mm: -38,
            tiiviste_potku_outer_15mm: -18,
            tiiviste_potku_inner_saneeraus: -25,
            tiiviste_potku_outer_saneeraus: 0,
            umpiovi_potku_sisa_korkeus: -65,
            umpiovi_potku_sisa_leveys: 110,
            umpiovi_potku_ulko_korkeus: -20,
            umpiovi_potku_ulko_leveys: 160,
            umpiovi_potku_sisa_8mm: -65,
            umpiovi_potku_sisa_10mm: -65,
            umpiovi_potku_sisa_15mm: -65,
            umpiovi_potku_sisa_saneeraus: -65,
            umpiovi_potku_ulko_8mm: -20,
            umpiovi_potku_ulko_10mm: -20,
            umpiovi_potku_ulko_15mm: -20,
            umpiovi_potku_ulko_saneeraus: -20,
            tiiviste_umpiovi_potku_sisa_korkeus: -65,
            tiiviste_umpiovi_potku_ulko_korkeus: -20
        },
        pystypaneli_economy_pariovi: {
            pituus: 78,
            alotus: -5,
            uretaani_korkeus: -121,
            uretaani_leveys: 41,
            potku_kaynti_sisa_korkeus: -65,
            potku_kaynti_sisa_leveys: 110,
            potku_kaynti_ulko_korkeus: -20,
            potku_kaynti_ulko_leveys: 160,
            potku_lisa_sisa_korkeus: -65,
            potku_lisa_sisa_leveys: 135,
            potku_lisa_ulko_korkeus: -20,
            potku_lisa_ulko_leveys: 135,
            harjalista: 141,
            rako_10_inner: 32,
            rako_10_outer: 7,
            rako_15_inner: 27,
            rako_15_outer: 2,
            rako_saneeraus_inner: -25,
            rako_saneeraus_outer: 0,
            uretaani_8mm: -121,
            uretaani_10mm: -121,
            uretaani_15mm: -121,
            uretaani_saneeraus: -121,
            tiiviste_uretaani_8mm: -121,
            tiiviste_uretaani_10mm: -121,
            tiiviste_uretaani_15mm: -121,
            tiiviste_uretaani_saneeraus: -121,
            tiiviste_potku_inner_8mm: -65,
            tiiviste_potku_outer_8mm: -20,
            tiiviste_potku_inner_10mm: -33,
            tiiviste_potku_outer_10mm: -13,
            tiiviste_potku_inner_15mm: -38,
            tiiviste_potku_outer_15mm: -18,
            tiiviste_potku_inner_saneeraus: -25,
            tiiviste_potku_outer_saneeraus: 0,
            umpiovi_potku_sisa_korkeus: -65,
            umpiovi_potku_sisa_leveys: 110,
            umpiovi_potku_ulko_korkeus: -20,
            umpiovi_potku_ulko_leveys: 160,
            umpiovi_potku_sisa_8mm: -65,
            umpiovi_potku_sisa_10mm: -65,
            umpiovi_potku_sisa_15mm: -65,
            umpiovi_potku_sisa_saneeraus: -65,
            umpiovi_potku_ulko_8mm: -20,
            umpiovi_potku_ulko_10mm: -20,
            umpiovi_potku_ulko_15mm: -20,
            umpiovi_potku_ulko_saneeraus: -20,
            umpiovi_potku_lisa_sisa_korkeus: -65,
            umpiovi_potku_lisa_sisa_leveys: 135,
            umpiovi_potku_lisa_ulko_korkeus: -20,
            umpiovi_potku_lisa_ulko_leveys: 135,
            tiiviste_umpiovi_potku_sisa_korkeus: -65,
            tiiviste_umpiovi_potku_ulko_korkeus: -20,
            tiiviste_umpiovi_potku_lisa_sisa_korkeus: -65,
            tiiviste_umpiovi_potku_lisa_ulko_korkeus: -20
        },
        poikkeamat: {
            ulkopelti_x: 5,
            ulkopelti_y: 310
        }
    };
}

// Load formulas from localStorage or use defaults
function getActiveFormulas() {
    const storedFormulas = localStorage.getItem('formulaSets');
    const activeSetName = localStorage.getItem('activeFormulaSet') || 'default';
    
    if (storedFormulas) {
        const sets = JSON.parse(storedFormulas);
        if (sets[activeSetName]) {
            return sets[activeSetName];
        }
    }
    
    return getDefaultFormulas();
}

function getPystypaneliFormulaKey(type = currentCalculator) {
    if (type === 'janisol-pariovi') return 'pystypaneli_janisol_pariovi';
    if (type === 'janisol-kayntiovi') return 'pystypaneli_janisol_kayntiovi';
    if (type === 'economy-pariovi') return 'pystypaneli_economy_pariovi';
    if (type === 'economy-kayntiovi') return 'pystypaneli_economy_kayntiovi';
    return null;
}

function getPystypaneliFormulaSet(type = currentCalculator) {
    const formulas = getActiveFormulas();
    const key = getPystypaneliFormulaKey(type);
    return (key && formulas[key]) || formulas.pystypaneli || null;
}

function getPanelAwareFormulas() {
    const formulas = getActiveFormulas();
    if (!pystypaneliEnabled) return formulas;
    const p = getPystypaneliFormulaSet();
    if (!p) return formulas;
    return {
        ...formulas,
        janisol_pariovi: p,
        janisol_kayntiovi: p,
        economy_pariovi: p,
        economy_kayntiovi: p
    };
}

// Load formulas into admin panel
function loadFormulasToPanel() {
    const formulas = getActiveFormulas();
    
    // Janisol Pariovi
    if (formulas.janisol_pariovi) {
        Object.keys(formulas.janisol_pariovi).forEach(key => {
            const input = document.getElementById(`janisol_pariovi_${key}`);
            if (input) input.value = formulas.janisol_pariovi[key];
        });
    }
    
    // Janisol Käyntiovi
    if (formulas.janisol_kayntiovi) {
        Object.keys(formulas.janisol_kayntiovi).forEach(key => {
            const input = document.getElementById(`janisol_kayntiovi_${key}`);
            if (input) input.value = formulas.janisol_kayntiovi[key];
        });
    }
    
    // Economy Pariovi
    if (formulas.economy_pariovi) {
        Object.keys(formulas.economy_pariovi).forEach(key => {
            const input = document.getElementById(`economy_pariovi_${key}`);
            if (input) input.value = formulas.economy_pariovi[key];
        });
    }
    
    // Economy Käyntiovi
    if (formulas.economy_kayntiovi) {
        Object.keys(formulas.economy_kayntiovi).forEach(key => {
            const input = document.getElementById(`economy_kayntiovi_${key}`);
            if (input) input.value = formulas.economy_kayntiovi[key];
        });
    }
    
    // Janisol Ikkuna
    if (formulas.janisol_ikkuna) {
        Object.keys(formulas.janisol_ikkuna).forEach(key => {
            const input = document.getElementById(`janisol_ikkuna_${key}`);
            if (input) input.value = formulas.janisol_ikkuna[key];
        });
    }
    
    // Economy Ikkuna
    if (formulas.economy_ikkuna) {
        Object.keys(formulas.economy_ikkuna).forEach(key => {
            const input = document.getElementById(`economy_ikkuna_${key}`);
            if (input) input.value = formulas.economy_ikkuna[key];
        });
    }

    // Verkko-ovi
    if (formulas.verkko_ovi) {
        Object.keys(formulas.verkko_ovi).forEach(key => {
            const input = document.getElementById(`verkko_ovi_${key}`);
            if (input) input.value = formulas.verkko_ovi[key];
        });
    }

    // Verkkoseinä
    if (formulas.verkko_seina) {
        Object.keys(formulas.verkko_seina).forEach(key => {
            const input = document.getElementById(`verkko_seina_${key}`);
            if (input) input.value = formulas.verkko_seina[key];
        });
    }

    ['pystypaneli_janisol_pariovi', 'pystypaneli_janisol_kayntiovi', 'pystypaneli_economy_kayntiovi', 'pystypaneli_economy_pariovi'].forEach(calcKey => {
        if (!formulas[calcKey]) return;
        Object.keys(formulas[calcKey]).forEach(key => {
            const input = document.getElementById(`${calcKey}_${key}`);
            if (input) input.value = formulas[calcKey][key];
        });
    });

    if (formulas.poikkeamat) {
        Object.keys(formulas.poikkeamat).forEach(key => {
            const input = document.getElementById(`poikkeamat_${key}`);
            if (input) input.value = formulas.poikkeamat[key];
        });
    }
    
    // Load available formula sets
    loadFormulaSetsList();
}

// Load formula sets to dropdown
async function loadFormulaSetsList() {
    // Try to fetch from Firestore on initial load
    if (window.firebase && window.firebase.db && currentUser) {
        try {
            const { db, collection, getDocs } = window.firebase;
            const querySnapshot = await getDocs(collection(db, 'formulaSets'));
            
            // Update localStorage with fresh data from Firestore
            const sets = {};
            querySnapshot.forEach((doc) => {
                const data = doc.data();
                const setName = data.name || doc.id;
                sets[setName] = {
                    ...data.formulas,
                    _firestoreId: doc.id,
                    _createdBy: data.createdBy
                };
            });
            
            if (Object.keys(sets).length > 0) {
                localStorage.setItem('formulaSets', JSON.stringify(sets));
                console.log('✅ Kaavasetit ladattu Firestoresta');
            }
            
        } catch (error) {
            console.error('❌ Virhe ladattaessa kaavoja Firestoresta:', error);
            // Continue with localStorage data
        }
    }
    
    // Load from localStorage (either fresh from Firestore or existing)
    const storedFormulas = localStorage.getItem('formulaSets');
    const activeSetName = localStorage.getItem('activeFormulaSet') || 'default';
    const adminSelect = document.getElementById('activeFormulaSet');
    const settingsSelect = document.getElementById('settingsFormulaSet');
    const targets = [adminSelect, settingsSelect].filter(Boolean);

    targets.forEach((select) => {
        select.innerHTML = '<option value="default">Default Kaavat</option>';
    });
    
    if (storedFormulas) {
        const sets = JSON.parse(storedFormulas);
        Object.keys(sets).forEach(setName => {
            if (setName !== 'default') {
                targets.forEach((select) => {
                    const option = document.createElement('option');
                    option.value = setName;
                    option.textContent = setName;
                    select.appendChild(option);
                });
            }
        });
    }

    targets.forEach((select) => {
        const hasOption = Array.from(select.options).some((opt) => opt.value === activeSetName);
        select.value = hasOption ? activeSetName : 'default';
    });
}

// Switch formula set
function switchFormulaSet() {
    const setName = document.getElementById('activeFormulaSet').value;
    localStorage.setItem('activeFormulaSet', setName);
    const settingsSelect = document.getElementById('settingsFormulaSet');
    if (settingsSelect) {
        settingsSelect.value = setName;
    }
    loadFormulasToPanel();
    updateSettingsInfo();
    calculate(); // Recalculate with new formulas
}

// Switch formula set from settings modal (available to all users)
function switchFormulaSetFromSettings() {
    const settingsSelect = document.getElementById('settingsFormulaSet');
    if (!settingsSelect) return;

    const setName = settingsSelect.value;
    localStorage.setItem('activeFormulaSet', setName);

    const adminSelect = document.getElementById('activeFormulaSet');
    if (adminSelect) {
        adminSelect.value = setName;
    }

    loadFormulasToPanel();
    updateSettingsInfo();
    calculate();
}

// Delete selected formula set (admin only)
async function deleteFormulaSet() {
    if (!isAdmin) {
        showToast('Ei oikeuksia kaavasetin poistoon.', 'warning');
        return;
    }

    const adminSelect = document.getElementById('activeFormulaSet');
    if (!adminSelect) return;

    const setName = adminSelect.value;
    if (!setName || setName === 'default') {
        showToast('Default-kaavasettiä ei voi poistaa.', 'warning');
        return;
    }

    if (!confirm(`Haluatko varmasti poistaa kaavasetin "${setName}"?`)) {
        return;
    }

    let firestoreDeleteFailed = false;

    // Delete matching formula set documents from Firestore
    if (window.firebase && window.firebase.db && currentUser) {
        try {
            const { db, collection, getDocs, doc, deleteDoc } = window.firebase;
            const querySnapshot = await getDocs(collection(db, 'formulaSets'));
            const deletePromises = [];

            querySnapshot.forEach((formulaDoc) => {
                const data = formulaDoc.data();
                const firestoreSetName = data.name || formulaDoc.id;
                if (firestoreSetName === setName) {
                    deletePromises.push(deleteDoc(doc(db, 'formulaSets', formulaDoc.id)));
                }
            });

            if (deletePromises.length > 0) {
                await Promise.all(deletePromises);
            }
        } catch (error) {
            firestoreDeleteFailed = true;
            console.error('❌ Virhe kaavasetin poistossa Firestoresta:', error);
        }
    }

    // Delete from localStorage and fallback to default
    const storedFormulas = localStorage.getItem('formulaSets');
    const sets = storedFormulas ? JSON.parse(storedFormulas) : {};
    delete sets[setName];
    localStorage.setItem('formulaSets', JSON.stringify(sets));
    localStorage.setItem('activeFormulaSet', 'default');

    const settingsSelect = document.getElementById('settingsFormulaSet');
    if (settingsSelect) {
        settingsSelect.value = 'default';
    }
    adminSelect.value = 'default';

    loadFormulasToPanel();
    updateSettingsInfo();
    calculate();

    if (firestoreDeleteFailed) {
        showToast(`Kaavasetti "${setName}" poistettu paikallisesti (synkronointivirhe).`, 'warning');
    } else {
        showToast(`Kaavasetti "${setName}" poistettu.`, 'success');
    }
}

// Save formula changes - Step 1: Ask for name
function saveFormulaChanges() {
    if (!isAdmin) {
        showToast('Ei oikeuksia kaavojen tallennukseen.', 'warning');
        return;
    }

    // Show name input modal
    const currentSet = document.getElementById('activeFormulaSet').value;
    document.getElementById('formulaSetName').value = currentSet === 'default' ? '' : currentSet;
    
    const modal = new bootstrap.Modal(document.getElementById('saveNameModal'));
    modal.show();
}

// Confirm and save formulas (admin only, no extra password)
async function confirmSaveFormulas() {
    if (!isAdmin) {
        showToast('Ei oikeuksia kaavojen tallennukseen.', 'warning');
        return;
    }

    const formulas = collectFormulasFromPanel();
    let setName = document.getElementById('formulaSetName').value.trim();

    // Validate name
    if (setName === 'default') {
        alert('Nimi "default" on varattu. Valitse toinen nimi.');
        return;
    }

    // If no name provided, use current active set
    if (!setName) {
        setName = document.getElementById('activeFormulaSet').value;
    }

    // Close name modal
    const nameModal = bootstrap.Modal.getInstance(document.getElementById('saveNameModal'));
    if (nameModal) {
        nameModal.hide();
    }
        
    // Try to save to Firestore first
    console.log('🔍 DEBUG - Tallennus alkaa:');
    console.log('  - Firebase käytössä:', !!window.firebase);
    console.log('  - DB käytössä:', !!window.firebase?.db);
    console.log('  - Käyttäjä kirjautunut:', !!currentUser);
    console.log('  - Käyttäjän email:', currentUser?.email);
        
    if (window.firebase && window.firebase.db && currentUser) {
            try {
                const { db, collection, addDoc, serverTimestamp } = window.firebase;
                
                console.log('🔥 Tallennetaan Firestoreen...');
                console.log('  - Kaavasetti nimi:', setName);
                console.log('  - Kaavoja määrä:', Object.keys(formulas).length);
                
                const formulaSetData = {
                    name: setName,
                    formulas: formulas,
                    createdBy: currentUser.email,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp()
                };
                
                const docRef = await addDoc(collection(db, 'formulaSets'), formulaSetData);
                console.log('✅ ONNISTUI! Kaavasetti tallennettu Firestoreen:', docRef.id);
                
                // Also save to localStorage with Firestore ID
                const storedFormulas = localStorage.getItem('formulaSets');
                const sets = storedFormulas ? JSON.parse(storedFormulas) : {};
                sets[setName] = { ...formulas, _firestoreId: docRef.id };
                localStorage.setItem('formulaSets', JSON.stringify(sets));
                localStorage.setItem('activeFormulaSet', setName);
                
                showToast(`✅ Kaavasetti "${setName}" tallennettu ja synkronoitu!`, 'success');
                
            } catch (error) {
                console.error('❌❌❌ VIRHE: Firestore-tallennus epäonnistui!');
                console.error('Virheen tyyppi:', error.name);
                console.error('Virheviesti:', error.message);
                console.error('Virhekoodi:', error.code);
                console.error('Koko virhe:', error);
                
                // Fallback to localStorage only
                const storedFormulas = localStorage.getItem('formulaSets');
                const sets = storedFormulas ? JSON.parse(storedFormulas) : {};
                sets[setName] = formulas;
                localStorage.setItem('formulaSets', JSON.stringify(sets));
                localStorage.setItem('activeFormulaSet', setName);
                
                showToast(`⚠️ Tallennettu vain paikallisesti - Firebase-virhe: ${error.message}`, 'warning');
            }
        } else {
            // Firebase not available, save to localStorage only
            console.warn('⚠️ Firebase ei käytettävissä - tallennetaan vain localStorageen');
            const storedFormulas = localStorage.getItem('formulaSets');
            const sets = storedFormulas ? JSON.parse(storedFormulas) : {};
            sets[setName] = formulas;
            localStorage.setItem('formulaSets', JSON.stringify(sets));
            localStorage.setItem('activeFormulaSet', setName);
            
            showToast(`⚠️ Tallennettu vain paikallisesti - Firebase ei käytettävissä`, 'warning');
        }
        
    // Reload the list and set active
    loadFormulaSetsList();
        
    // Update settings info display
    updateSettingsInfo();
        
    // Recalculate with new formulas
    calculate();
}

// Collect formulas from panel
function collectFormulasFromPanel() {
    return {
        janisol_pariovi: {
            lasilista_pysty: parseFloat(document.getElementById('janisol_pariovi_lasilista_pysty').value),
            lasilista_vaaka: parseFloat(document.getElementById('janisol_pariovi_lasilista_vaaka').value),
            uretaani_korkeus: parseFloat(document.getElementById('janisol_pariovi_uretaani_korkeus').value),
            uretaani_leveys: parseFloat(document.getElementById('janisol_pariovi_uretaani_leveys').value),
            potku_kaynti_sisa_korkeus: parseFloat(document.getElementById('janisol_pariovi_potku_kaynti_sisa_korkeus').value),
            potku_kaynti_sisa_leveys: parseFloat(document.getElementById('janisol_pariovi_potku_kaynti_sisa_leveys').value),
            potku_kaynti_ulko_korkeus: parseFloat(document.getElementById('janisol_pariovi_potku_kaynti_ulko_korkeus').value),
            potku_kaynti_ulko_leveys: parseFloat(document.getElementById('janisol_pariovi_potku_kaynti_ulko_leveys').value),
            potku_lisa_sisa_korkeus: parseFloat(document.getElementById('janisol_pariovi_potku_lisa_sisa_korkeus').value),
            potku_lisa_sisa_leveys: parseFloat(document.getElementById('janisol_pariovi_potku_lisa_sisa_leveys').value),
            potku_lisa_ulko_korkeus: parseFloat(document.getElementById('janisol_pariovi_potku_lisa_ulko_korkeus').value),
            potku_lisa_ulko_leveys: parseFloat(document.getElementById('janisol_pariovi_potku_lisa_ulko_leveys').value),
            harjalista: parseFloat(document.getElementById('janisol_pariovi_harjalista').value),
            rako_10_inner: parseFloat(document.getElementById('janisol_pariovi_rako_10_inner').value),
            rako_10_outer: parseFloat(document.getElementById('janisol_pariovi_rako_10_outer').value),
            rako_15_inner: parseFloat(document.getElementById('janisol_pariovi_rako_15_inner').value),
            rako_15_outer: parseFloat(document.getElementById('janisol_pariovi_rako_15_outer').value),
            rako_saneeraus_inner: parseFloat(document.getElementById('janisol_pariovi_rako_saneeraus_inner').value),
            rako_saneeraus_outer: parseFloat(document.getElementById('janisol_pariovi_rako_saneeraus_outer').value),
            uretaani_8mm: parseFloat(document.getElementById('janisol_pariovi_uretaani_8mm').value),
            uretaani_10mm: parseFloat(document.getElementById('janisol_pariovi_uretaani_10mm').value),
            uretaani_15mm: parseFloat(document.getElementById('janisol_pariovi_uretaani_15mm').value),
            uretaani_saneeraus: parseFloat(document.getElementById('janisol_pariovi_uretaani_saneeraus').value),
            tiiviste_uretaani_8mm: parseFloat(document.getElementById('janisol_pariovi_tiiviste_uretaani_8mm').value),
            tiiviste_uretaani_10mm: parseFloat(document.getElementById('janisol_pariovi_tiiviste_uretaani_10mm').value),
            tiiviste_uretaani_15mm: parseFloat(document.getElementById('janisol_pariovi_tiiviste_uretaani_15mm').value),
            tiiviste_uretaani_saneeraus: parseFloat(document.getElementById('janisol_pariovi_tiiviste_uretaani_saneeraus').value),
            tiiviste_potku_inner_8mm: parseFloat(document.getElementById('janisol_pariovi_tiiviste_potku_inner_8mm').value),
            tiiviste_potku_outer_8mm: parseFloat(document.getElementById('janisol_pariovi_tiiviste_potku_outer_8mm').value),
            tiiviste_potku_inner_10mm: parseFloat(document.getElementById('janisol_pariovi_tiiviste_potku_inner_10mm').value),
            tiiviste_potku_outer_10mm: parseFloat(document.getElementById('janisol_pariovi_tiiviste_potku_outer_10mm').value),
            tiiviste_potku_inner_15mm: parseFloat(document.getElementById('janisol_pariovi_tiiviste_potku_inner_15mm').value),
            tiiviste_potku_outer_15mm: parseFloat(document.getElementById('janisol_pariovi_tiiviste_potku_outer_15mm').value),
            tiiviste_potku_inner_saneeraus: parseFloat(document.getElementById('janisol_pariovi_tiiviste_potku_inner_saneeraus').value),
            tiiviste_potku_outer_saneeraus: parseFloat(document.getElementById('janisol_pariovi_tiiviste_potku_outer_saneeraus').value),
            umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_sisa_korkeus').value),
            umpiovi_potku_sisa_leveys: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_sisa_leveys').value),
            umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_ulko_korkeus').value),
            umpiovi_potku_ulko_leveys: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_ulko_leveys').value),
            umpiovi_potku_sisa_8mm: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_sisa_8mm').value),
            umpiovi_potku_sisa_10mm: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_sisa_10mm').value),
            umpiovi_potku_sisa_15mm: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_sisa_15mm').value),
            umpiovi_potku_sisa_saneeraus: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_sisa_saneeraus').value),
            umpiovi_potku_ulko_8mm: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_ulko_8mm').value),
            umpiovi_potku_ulko_10mm: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_ulko_10mm').value),
            umpiovi_potku_ulko_15mm: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_ulko_15mm').value),
            umpiovi_potku_ulko_saneeraus: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_ulko_saneeraus').value),
            umpiovi_potku_lisa_sisa_korkeus: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_lisa_sisa_korkeus').value),
            umpiovi_potku_lisa_sisa_leveys: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_lisa_sisa_leveys').value),
            umpiovi_potku_lisa_ulko_korkeus: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_lisa_ulko_korkeus').value),
            umpiovi_potku_lisa_ulko_leveys: parseFloat(document.getElementById('janisol_pariovi_umpiovi_potku_lisa_ulko_leveys').value),
            tiiviste_umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('janisol_pariovi_tiiviste_umpiovi_potku_sisa_korkeus').value),
            tiiviste_umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('janisol_pariovi_tiiviste_umpiovi_potku_ulko_korkeus').value),
            tiiviste_umpiovi_potku_lisa_sisa_korkeus: parseFloat(document.getElementById('janisol_pariovi_tiiviste_umpiovi_potku_lisa_sisa_korkeus').value),
            tiiviste_umpiovi_potku_lisa_ulko_korkeus: parseFloat(document.getElementById('janisol_pariovi_tiiviste_umpiovi_potku_lisa_ulko_korkeus').value)
        },
        janisol_kayntiovi: {
            rako_10_inner: parseFloat(document.getElementById('janisol_kayntiovi_rako_10_inner').value),
            rako_10_outer: parseFloat(document.getElementById('janisol_kayntiovi_rako_10_outer').value),
            rako_15_inner: parseFloat(document.getElementById('janisol_kayntiovi_rako_15_inner').value),
            rako_15_outer: parseFloat(document.getElementById('janisol_kayntiovi_rako_15_outer').value),
            rako_saneeraus_inner: parseFloat(document.getElementById('janisol_kayntiovi_rako_saneeraus_inner').value),
            rako_saneeraus_outer: parseFloat(document.getElementById('janisol_kayntiovi_rako_saneeraus_outer').value),
            uretaani_8mm: parseFloat(document.getElementById('janisol_kayntiovi_uretaani_8mm').value),
            uretaani_10mm: parseFloat(document.getElementById('janisol_kayntiovi_uretaani_10mm').value),
            uretaani_15mm: parseFloat(document.getElementById('janisol_kayntiovi_uretaani_15mm').value),
            uretaani_saneeraus: parseFloat(document.getElementById('janisol_kayntiovi_uretaani_saneeraus').value),
            tiiviste_uretaani_8mm: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_uretaani_8mm').value),
            tiiviste_uretaani_10mm: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_uretaani_10mm').value),
            tiiviste_uretaani_15mm: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_uretaani_15mm').value),
            tiiviste_uretaani_saneeraus: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_uretaani_saneeraus').value),
            tiiviste_potku_inner_8mm: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_potku_inner_8mm').value),
            tiiviste_potku_outer_8mm: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_potku_outer_8mm').value),
            tiiviste_potku_inner_10mm: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_potku_inner_10mm').value),
            tiiviste_potku_outer_10mm: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_potku_outer_10mm').value),
            tiiviste_potku_inner_15mm: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_potku_inner_15mm').value),
            tiiviste_potku_outer_15mm: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_potku_outer_15mm').value),
            tiiviste_potku_inner_saneeraus: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_potku_inner_saneeraus').value),
            tiiviste_potku_outer_saneeraus: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_potku_outer_saneeraus').value),
            umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_sisa_korkeus').value),
            umpiovi_potku_sisa_leveys: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_sisa_leveys').value),
            umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_ulko_korkeus').value),
            umpiovi_potku_ulko_leveys: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_ulko_leveys').value),
            umpiovi_potku_sisa_8mm: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_sisa_8mm').value),
            umpiovi_potku_sisa_10mm: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_sisa_10mm').value),
            umpiovi_potku_sisa_15mm: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_sisa_15mm').value),
            umpiovi_potku_sisa_saneeraus: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_sisa_saneeraus').value),
            umpiovi_potku_ulko_8mm: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_ulko_8mm').value),
            umpiovi_potku_ulko_10mm: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_ulko_10mm').value),
            umpiovi_potku_ulko_15mm: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_ulko_15mm').value),
            umpiovi_potku_ulko_saneeraus: parseFloat(document.getElementById('janisol_kayntiovi_umpiovi_potku_ulko_saneeraus').value),
            tiiviste_umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_umpiovi_potku_sisa_korkeus').value),
            tiiviste_umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('janisol_kayntiovi_tiiviste_umpiovi_potku_ulko_korkeus').value)
        },
        economy_pariovi: {
            lasilista_pysty: parseFloat(document.getElementById('economy_pariovi_lasilista_pysty').value),
            lasilista_vaaka: parseFloat(document.getElementById('economy_pariovi_lasilista_vaaka').value),
            uretaani_korkeus: parseFloat(document.getElementById('economy_pariovi_uretaani_korkeus').value),
            uretaani_leveys: parseFloat(document.getElementById('economy_pariovi_uretaani_leveys').value),
            potku_kaynti_sisa_korkeus: parseFloat(document.getElementById('economy_pariovi_potku_kaynti_sisa_korkeus').value),
            potku_kaynti_sisa_leveys: parseFloat(document.getElementById('economy_pariovi_potku_kaynti_sisa_leveys').value),
            potku_kaynti_ulko_korkeus: parseFloat(document.getElementById('economy_pariovi_potku_kaynti_ulko_korkeus').value),
            potku_kaynti_ulko_leveys: parseFloat(document.getElementById('economy_pariovi_potku_kaynti_ulko_leveys').value),
            potku_lisa_sisa_korkeus: parseFloat(document.getElementById('economy_pariovi_potku_lisa_sisa_korkeus').value),
            potku_lisa_sisa_leveys: parseFloat(document.getElementById('economy_pariovi_potku_lisa_sisa_leveys').value),
            potku_lisa_ulko_korkeus: parseFloat(document.getElementById('economy_pariovi_potku_lisa_ulko_korkeus').value),
            potku_lisa_ulko_leveys: parseFloat(document.getElementById('economy_pariovi_potku_lisa_ulko_leveys').value),
            harjalista: parseFloat(document.getElementById('economy_pariovi_harjalista').value),
            rako_10_inner: parseFloat(document.getElementById('economy_pariovi_rako_10_inner').value),
            rako_10_outer: parseFloat(document.getElementById('economy_pariovi_rako_10_outer').value),
            rako_15_inner: parseFloat(document.getElementById('economy_pariovi_rako_15_inner').value),
            rako_15_outer: parseFloat(document.getElementById('economy_pariovi_rako_15_outer').value),
            rako_saneeraus_inner: parseFloat(document.getElementById('economy_pariovi_rako_saneeraus_inner').value),
            rako_saneeraus_outer: parseFloat(document.getElementById('economy_pariovi_rako_saneeraus_outer').value),
            uretaani_8mm: parseFloat(document.getElementById('economy_pariovi_uretaani_8mm').value),
            uretaani_10mm: parseFloat(document.getElementById('economy_pariovi_uretaani_10mm').value),
            uretaani_15mm: parseFloat(document.getElementById('economy_pariovi_uretaani_15mm').value),
            uretaani_saneeraus: parseFloat(document.getElementById('economy_pariovi_uretaani_saneeraus').value),
            tiiviste_uretaani_8mm: parseFloat(document.getElementById('economy_pariovi_tiiviste_uretaani_8mm').value),
            tiiviste_uretaani_10mm: parseFloat(document.getElementById('economy_pariovi_tiiviste_uretaani_10mm').value),
            tiiviste_uretaani_15mm: parseFloat(document.getElementById('economy_pariovi_tiiviste_uretaani_15mm').value),
            tiiviste_uretaani_saneeraus: parseFloat(document.getElementById('economy_pariovi_tiiviste_uretaani_saneeraus').value),
            tiiviste_potku_inner_8mm: parseFloat(document.getElementById('economy_pariovi_tiiviste_potku_inner_8mm').value),
            tiiviste_potku_outer_8mm: parseFloat(document.getElementById('economy_pariovi_tiiviste_potku_outer_8mm').value),
            tiiviste_potku_inner_10mm: parseFloat(document.getElementById('economy_pariovi_tiiviste_potku_inner_10mm').value),
            tiiviste_potku_outer_10mm: parseFloat(document.getElementById('economy_pariovi_tiiviste_potku_outer_10mm').value),
            tiiviste_potku_inner_15mm: parseFloat(document.getElementById('economy_pariovi_tiiviste_potku_inner_15mm').value),
            tiiviste_potku_outer_15mm: parseFloat(document.getElementById('economy_pariovi_tiiviste_potku_outer_15mm').value),
            tiiviste_potku_inner_saneeraus: parseFloat(document.getElementById('economy_pariovi_tiiviste_potku_inner_saneeraus').value),
            tiiviste_potku_outer_saneeraus: parseFloat(document.getElementById('economy_pariovi_tiiviste_potku_outer_saneeraus').value),
            umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_sisa_korkeus').value),
            umpiovi_potku_sisa_leveys: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_sisa_leveys').value),
            umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_ulko_korkeus').value),
            umpiovi_potku_ulko_leveys: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_ulko_leveys').value),
            umpiovi_potku_sisa_8mm: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_sisa_8mm').value),
            umpiovi_potku_sisa_10mm: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_sisa_10mm').value),
            umpiovi_potku_sisa_15mm: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_sisa_15mm').value),
            umpiovi_potku_sisa_saneeraus: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_sisa_saneeraus').value),
            umpiovi_potku_ulko_8mm: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_ulko_8mm').value),
            umpiovi_potku_ulko_10mm: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_ulko_10mm').value),
            umpiovi_potku_ulko_15mm: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_ulko_15mm').value),
            umpiovi_potku_ulko_saneeraus: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_ulko_saneeraus').value),
            umpiovi_potku_lisa_sisa_korkeus: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_lisa_sisa_korkeus').value),
            umpiovi_potku_lisa_sisa_leveys: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_lisa_sisa_leveys').value),
            umpiovi_potku_lisa_ulko_korkeus: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_lisa_ulko_korkeus').value),
            umpiovi_potku_lisa_ulko_leveys: parseFloat(document.getElementById('economy_pariovi_umpiovi_potku_lisa_ulko_leveys').value),
            tiiviste_umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('economy_pariovi_tiiviste_umpiovi_potku_sisa_korkeus').value),
            tiiviste_umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('economy_pariovi_tiiviste_umpiovi_potku_ulko_korkeus').value),
            tiiviste_umpiovi_potku_lisa_sisa_korkeus: parseFloat(document.getElementById('economy_pariovi_tiiviste_umpiovi_potku_lisa_sisa_korkeus').value),
            tiiviste_umpiovi_potku_lisa_ulko_korkeus: parseFloat(document.getElementById('economy_pariovi_tiiviste_umpiovi_potku_lisa_ulko_korkeus').value)
        },
        economy_kayntiovi: {
            rako_10_inner: parseFloat(document.getElementById('economy_kayntiovi_rako_10_inner').value),
            rako_10_outer: parseFloat(document.getElementById('economy_kayntiovi_rako_10_outer').value),
            rako_15_inner: parseFloat(document.getElementById('economy_kayntiovi_rako_15_inner').value),
            rako_15_outer: parseFloat(document.getElementById('economy_kayntiovi_rako_15_outer').value),
            rako_saneeraus_inner: parseFloat(document.getElementById('economy_kayntiovi_rako_saneeraus_inner').value),
            rako_saneeraus_outer: parseFloat(document.getElementById('economy_kayntiovi_rako_saneeraus_outer').value),
            uretaani_8mm: parseFloat(document.getElementById('economy_kayntiovi_uretaani_8mm').value),
            uretaani_10mm: parseFloat(document.getElementById('economy_kayntiovi_uretaani_10mm').value),
            uretaani_15mm: parseFloat(document.getElementById('economy_kayntiovi_uretaani_15mm').value),
            uretaani_saneeraus: parseFloat(document.getElementById('economy_kayntiovi_uretaani_saneeraus').value),
            tiiviste_uretaani_8mm: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_uretaani_8mm').value),
            tiiviste_uretaani_10mm: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_uretaani_10mm').value),
            tiiviste_uretaani_15mm: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_uretaani_15mm').value),
            tiiviste_uretaani_saneeraus: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_uretaani_saneeraus').value),
            tiiviste_potku_inner_8mm: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_potku_inner_8mm').value),
            tiiviste_potku_outer_8mm: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_potku_outer_8mm').value),
            tiiviste_potku_inner_10mm: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_potku_inner_10mm').value),
            tiiviste_potku_outer_10mm: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_potku_outer_10mm').value),
            tiiviste_potku_inner_15mm: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_potku_inner_15mm').value),
            tiiviste_potku_outer_15mm: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_potku_outer_15mm').value),
            tiiviste_potku_inner_saneeraus: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_potku_inner_saneeraus').value),
            tiiviste_potku_outer_saneeraus: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_potku_outer_saneeraus').value),
            umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_sisa_korkeus').value),
            umpiovi_potku_sisa_leveys: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_sisa_leveys').value),
            umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_ulko_korkeus').value),
            umpiovi_potku_ulko_leveys: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_ulko_leveys').value),
            umpiovi_potku_sisa_8mm: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_sisa_8mm').value),
            umpiovi_potku_sisa_10mm: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_sisa_10mm').value),
            umpiovi_potku_sisa_15mm: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_sisa_15mm').value),
            umpiovi_potku_sisa_saneeraus: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_sisa_saneeraus').value),
            umpiovi_potku_ulko_8mm: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_ulko_8mm').value),
            umpiovi_potku_ulko_10mm: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_ulko_10mm').value),
            umpiovi_potku_ulko_15mm: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_ulko_15mm').value),
            umpiovi_potku_ulko_saneeraus: parseFloat(document.getElementById('economy_kayntiovi_umpiovi_potku_ulko_saneeraus').value),
            tiiviste_umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_umpiovi_potku_sisa_korkeus').value),
            tiiviste_umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('economy_kayntiovi_tiiviste_umpiovi_potku_ulko_korkeus').value)
        },
        janisol_ikkuna: {
            lasilista_pysty: parseFloat(document.getElementById('janisol_ikkuna_lasilista_pysty').value),
            lasilista_vaaka: parseFloat(document.getElementById('janisol_ikkuna_lasilista_vaaka').value),
            uretaani_korkeus: parseFloat(document.getElementById('janisol_ikkuna_uretaani_korkeus').value),
            uretaani_leveys: parseFloat(document.getElementById('janisol_ikkuna_uretaani_leveys').value),
            potku_sisa_korkeus: parseFloat(document.getElementById('janisol_ikkuna_potku_sisa_korkeus').value),
            potku_sisa_leveys: parseFloat(document.getElementById('janisol_ikkuna_potku_sisa_leveys').value),
            potku_ulko_korkeus: parseFloat(document.getElementById('janisol_ikkuna_potku_ulko_korkeus').value),
            potku_ulko_leveys: parseFloat(document.getElementById('janisol_ikkuna_potku_ulko_leveys').value),
            potku_yhdistetty_sisa_leveys: parseFloat(document.getElementById('janisol_ikkuna_potku_yhdistetty_sisa_leveys').value),
            potku_yhdistetty_ulko_leveys: parseFloat(document.getElementById('janisol_ikkuna_potku_yhdistetty_ulko_leveys').value)
        },
        economy_ikkuna: {
            lasilista_pysty: parseFloat(document.getElementById('economy_ikkuna_lasilista_pysty').value),
            lasilista_vaaka: parseFloat(document.getElementById('economy_ikkuna_lasilista_vaaka').value),
            uretaani_korkeus: parseFloat(document.getElementById('economy_ikkuna_uretaani_korkeus').value),
            uretaani_leveys: parseFloat(document.getElementById('economy_ikkuna_uretaani_leveys').value),
            potku_sisa_korkeus: parseFloat(document.getElementById('economy_ikkuna_potku_sisa_korkeus').value),
            potku_sisa_leveys: parseFloat(document.getElementById('economy_ikkuna_potku_sisa_leveys').value),
            potku_ulko_korkeus: parseFloat(document.getElementById('economy_ikkuna_potku_ulko_korkeus').value),
            potku_ulko_leveys: parseFloat(document.getElementById('economy_ikkuna_potku_ulko_leveys').value),
            potku_yhdistetty_sisa_leveys: parseFloat(document.getElementById('economy_ikkuna_potku_yhdistetty_sisa_leveys').value),
            potku_yhdistetty_ulko_leveys: parseFloat(document.getElementById('economy_ikkuna_potku_yhdistetty_ulko_leveys').value)
        },
        verkko_ovi: {
            kulmalista_pysty: parseFloat(document.getElementById('verkko_ovi_kulmalista_pysty').value),
            kulmalista_vaaka: parseFloat(document.getElementById('verkko_ovi_kulmalista_vaaka').value)
        },
        verkko_seina: {
            kulmalista_pysty: parseFloat(document.getElementById('verkko_seina_kulmalista_pysty').value),
            kulmalista_vaaka: parseFloat(document.getElementById('verkko_seina_kulmalista_vaaka').value)
        },
        pystypaneli_janisol_pariovi: {
            pituus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_pituus').value),
            alotus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_alotus').value),
            uretaani_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_uretaani_korkeus').value),
            uretaani_leveys: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_uretaani_leveys').value),
            potku_kaynti_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_potku_kaynti_sisa_korkeus').value),
            potku_kaynti_sisa_leveys: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_potku_kaynti_sisa_leveys').value),
            potku_kaynti_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_potku_kaynti_ulko_korkeus').value),
            potku_kaynti_ulko_leveys: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_potku_kaynti_ulko_leveys').value),
            potku_lisa_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_potku_lisa_sisa_korkeus').value),
            potku_lisa_sisa_leveys: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_potku_lisa_sisa_leveys').value),
            potku_lisa_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_potku_lisa_ulko_korkeus').value),
            potku_lisa_ulko_leveys: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_potku_lisa_ulko_leveys').value),
            harjalista: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_harjalista').value),
            rako_10_inner: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_rako_10_inner').value),
            rako_10_outer: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_rako_10_outer').value),
            rako_15_inner: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_rako_15_inner').value),
            rako_15_outer: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_rako_15_outer').value),
            rako_saneeraus_inner: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_rako_saneeraus_inner').value),
            rako_saneeraus_outer: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_rako_saneeraus_outer').value),
            uretaani_8mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_uretaani_8mm').value),
            uretaani_10mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_uretaani_10mm').value),
            uretaani_15mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_uretaani_15mm').value),
            uretaani_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_uretaani_saneeraus').value),
            tiiviste_uretaani_8mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_uretaani_8mm').value),
            tiiviste_uretaani_10mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_uretaani_10mm').value),
            tiiviste_uretaani_15mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_uretaani_15mm').value),
            tiiviste_uretaani_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_uretaani_saneeraus').value),
            tiiviste_potku_inner_8mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_potku_inner_8mm').value),
            tiiviste_potku_outer_8mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_potku_outer_8mm').value),
            tiiviste_potku_inner_10mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_potku_inner_10mm').value),
            tiiviste_potku_outer_10mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_potku_outer_10mm').value),
            tiiviste_potku_inner_15mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_potku_inner_15mm').value),
            tiiviste_potku_outer_15mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_potku_outer_15mm').value),
            tiiviste_potku_inner_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_potku_inner_saneeraus').value),
            tiiviste_potku_outer_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_potku_outer_saneeraus').value),
            umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_sisa_korkeus').value),
            umpiovi_potku_sisa_leveys: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_sisa_leveys').value),
            umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_ulko_korkeus').value),
            umpiovi_potku_ulko_leveys: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_ulko_leveys').value),
            umpiovi_potku_sisa_8mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_sisa_8mm').value),
            umpiovi_potku_sisa_10mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_sisa_10mm').value),
            umpiovi_potku_sisa_15mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_sisa_15mm').value),
            umpiovi_potku_sisa_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_sisa_saneeraus').value),
            umpiovi_potku_ulko_8mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_ulko_8mm').value),
            umpiovi_potku_ulko_10mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_ulko_10mm').value),
            umpiovi_potku_ulko_15mm: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_ulko_15mm').value),
            umpiovi_potku_ulko_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_ulko_saneeraus').value),
            umpiovi_potku_lisa_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_lisa_sisa_korkeus').value),
            umpiovi_potku_lisa_sisa_leveys: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_lisa_sisa_leveys').value),
            umpiovi_potku_lisa_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_lisa_ulko_korkeus').value),
            umpiovi_potku_lisa_ulko_leveys: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_umpiovi_potku_lisa_ulko_leveys').value),
            tiiviste_umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_umpiovi_potku_sisa_korkeus').value),
            tiiviste_umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_umpiovi_potku_ulko_korkeus').value),
            tiiviste_umpiovi_potku_lisa_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_umpiovi_potku_lisa_sisa_korkeus').value),
            tiiviste_umpiovi_potku_lisa_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_pariovi_tiiviste_umpiovi_potku_lisa_ulko_korkeus').value)
        },
        pystypaneli_janisol_kayntiovi: {
            pituus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_pituus').value),
            alotus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_alotus').value),
            uretaani_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_uretaani_korkeus').value),
            uretaani_leveys: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_uretaani_leveys').value),
            potku_kaynti_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_potku_kaynti_sisa_korkeus').value),
            potku_kaynti_sisa_leveys: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_potku_kaynti_sisa_leveys').value),
            potku_kaynti_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_potku_kaynti_ulko_korkeus').value),
            potku_kaynti_ulko_leveys: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_potku_kaynti_ulko_leveys').value),
            harjalista: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_harjalista').value),
            rako_10_inner: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_rako_10_inner').value),
            rako_10_outer: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_rako_10_outer').value),
            rako_15_inner: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_rako_15_inner').value),
            rako_15_outer: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_rako_15_outer').value),
            rako_saneeraus_inner: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_rako_saneeraus_inner').value),
            rako_saneeraus_outer: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_rako_saneeraus_outer').value),
            uretaani_8mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_uretaani_8mm').value),
            uretaani_10mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_uretaani_10mm').value),
            uretaani_15mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_uretaani_15mm').value),
            uretaani_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_uretaani_saneeraus').value),
            tiiviste_uretaani_8mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_uretaani_8mm').value),
            tiiviste_uretaani_10mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_uretaani_10mm').value),
            tiiviste_uretaani_15mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_uretaani_15mm').value),
            tiiviste_uretaani_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_uretaani_saneeraus').value),
            tiiviste_potku_inner_8mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_potku_inner_8mm').value),
            tiiviste_potku_outer_8mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_potku_outer_8mm').value),
            tiiviste_potku_inner_10mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_potku_inner_10mm').value),
            tiiviste_potku_outer_10mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_potku_outer_10mm').value),
            tiiviste_potku_inner_15mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_potku_inner_15mm').value),
            tiiviste_potku_outer_15mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_potku_outer_15mm').value),
            tiiviste_potku_inner_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_potku_inner_saneeraus').value),
            tiiviste_potku_outer_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_potku_outer_saneeraus').value),
            umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_sisa_korkeus').value),
            umpiovi_potku_sisa_leveys: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_sisa_leveys').value),
            umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_ulko_korkeus').value),
            umpiovi_potku_ulko_leveys: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_ulko_leveys').value),
            umpiovi_potku_sisa_8mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_sisa_8mm').value),
            umpiovi_potku_sisa_10mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_sisa_10mm').value),
            umpiovi_potku_sisa_15mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_sisa_15mm').value),
            umpiovi_potku_sisa_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_sisa_saneeraus').value),
            umpiovi_potku_ulko_8mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_ulko_8mm').value),
            umpiovi_potku_ulko_10mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_ulko_10mm').value),
            umpiovi_potku_ulko_15mm: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_ulko_15mm').value),
            umpiovi_potku_ulko_saneeraus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_umpiovi_potku_ulko_saneeraus').value),
            tiiviste_umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_umpiovi_potku_sisa_korkeus').value),
            tiiviste_umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_janisol_kayntiovi_tiiviste_umpiovi_potku_ulko_korkeus').value)
        },
        pystypaneli_economy_kayntiovi: {
            pituus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_pituus').value),
            alotus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_alotus').value),
            uretaani_korkeus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_uretaani_korkeus').value),
            uretaani_leveys: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_uretaani_leveys').value),
            potku_kaynti_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_potku_kaynti_sisa_korkeus').value),
            potku_kaynti_sisa_leveys: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_potku_kaynti_sisa_leveys').value),
            potku_kaynti_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_potku_kaynti_ulko_korkeus').value),
            potku_kaynti_ulko_leveys: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_potku_kaynti_ulko_leveys').value),
            harjalista: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_harjalista').value),
            rako_10_inner: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_rako_10_inner').value),
            rako_10_outer: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_rako_10_outer').value),
            rako_15_inner: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_rako_15_inner').value),
            rako_15_outer: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_rako_15_outer').value),
            rako_saneeraus_inner: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_rako_saneeraus_inner').value),
            rako_saneeraus_outer: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_rako_saneeraus_outer').value),
            uretaani_8mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_uretaani_8mm').value),
            uretaani_10mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_uretaani_10mm').value),
            uretaani_15mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_uretaani_15mm').value),
            uretaani_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_uretaani_saneeraus').value),
            tiiviste_uretaani_8mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_uretaani_8mm').value),
            tiiviste_uretaani_10mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_uretaani_10mm').value),
            tiiviste_uretaani_15mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_uretaani_15mm').value),
            tiiviste_uretaani_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_uretaani_saneeraus').value),
            tiiviste_potku_inner_8mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_potku_inner_8mm').value),
            tiiviste_potku_outer_8mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_potku_outer_8mm').value),
            tiiviste_potku_inner_10mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_potku_inner_10mm').value),
            tiiviste_potku_outer_10mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_potku_outer_10mm').value),
            tiiviste_potku_inner_15mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_potku_inner_15mm').value),
            tiiviste_potku_outer_15mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_potku_outer_15mm').value),
            tiiviste_potku_inner_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_potku_inner_saneeraus').value),
            tiiviste_potku_outer_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_potku_outer_saneeraus').value),
            umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_sisa_korkeus').value),
            umpiovi_potku_sisa_leveys: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_sisa_leveys').value),
            umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_ulko_korkeus').value),
            umpiovi_potku_ulko_leveys: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_ulko_leveys').value),
            umpiovi_potku_sisa_8mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_sisa_8mm').value),
            umpiovi_potku_sisa_10mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_sisa_10mm').value),
            umpiovi_potku_sisa_15mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_sisa_15mm').value),
            umpiovi_potku_sisa_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_sisa_saneeraus').value),
            umpiovi_potku_ulko_8mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_ulko_8mm').value),
            umpiovi_potku_ulko_10mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_ulko_10mm').value),
            umpiovi_potku_ulko_15mm: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_ulko_15mm').value),
            umpiovi_potku_ulko_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_umpiovi_potku_ulko_saneeraus').value),
            tiiviste_umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_umpiovi_potku_sisa_korkeus').value),
            tiiviste_umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_economy_kayntiovi_tiiviste_umpiovi_potku_ulko_korkeus').value)
        },
        pystypaneli_economy_pariovi: {
            pituus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_pituus').value),
            alotus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_alotus').value),
            uretaani_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_uretaani_korkeus').value),
            uretaani_leveys: parseFloat(document.getElementById('pystypaneli_economy_pariovi_uretaani_leveys').value),
            potku_kaynti_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_potku_kaynti_sisa_korkeus').value),
            potku_kaynti_sisa_leveys: parseFloat(document.getElementById('pystypaneli_economy_pariovi_potku_kaynti_sisa_leveys').value),
            potku_kaynti_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_potku_kaynti_ulko_korkeus').value),
            potku_kaynti_ulko_leveys: parseFloat(document.getElementById('pystypaneli_economy_pariovi_potku_kaynti_ulko_leveys').value),
            potku_lisa_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_potku_lisa_sisa_korkeus').value),
            potku_lisa_sisa_leveys: parseFloat(document.getElementById('pystypaneli_economy_pariovi_potku_lisa_sisa_leveys').value),
            potku_lisa_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_potku_lisa_ulko_korkeus').value),
            potku_lisa_ulko_leveys: parseFloat(document.getElementById('pystypaneli_economy_pariovi_potku_lisa_ulko_leveys').value),
            harjalista: parseFloat(document.getElementById('pystypaneli_economy_pariovi_harjalista').value),
            rako_10_inner: parseFloat(document.getElementById('pystypaneli_economy_pariovi_rako_10_inner').value),
            rako_10_outer: parseFloat(document.getElementById('pystypaneli_economy_pariovi_rako_10_outer').value),
            rako_15_inner: parseFloat(document.getElementById('pystypaneli_economy_pariovi_rako_15_inner').value),
            rako_15_outer: parseFloat(document.getElementById('pystypaneli_economy_pariovi_rako_15_outer').value),
            rako_saneeraus_inner: parseFloat(document.getElementById('pystypaneli_economy_pariovi_rako_saneeraus_inner').value),
            rako_saneeraus_outer: parseFloat(document.getElementById('pystypaneli_economy_pariovi_rako_saneeraus_outer').value),
            uretaani_8mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_uretaani_8mm').value),
            uretaani_10mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_uretaani_10mm').value),
            uretaani_15mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_uretaani_15mm').value),
            uretaani_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_uretaani_saneeraus').value),
            tiiviste_uretaani_8mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_uretaani_8mm').value),
            tiiviste_uretaani_10mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_uretaani_10mm').value),
            tiiviste_uretaani_15mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_uretaani_15mm').value),
            tiiviste_uretaani_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_uretaani_saneeraus').value),
            tiiviste_potku_inner_8mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_potku_inner_8mm').value),
            tiiviste_potku_outer_8mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_potku_outer_8mm').value),
            tiiviste_potku_inner_10mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_potku_inner_10mm').value),
            tiiviste_potku_outer_10mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_potku_outer_10mm').value),
            tiiviste_potku_inner_15mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_potku_inner_15mm').value),
            tiiviste_potku_outer_15mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_potku_outer_15mm').value),
            tiiviste_potku_inner_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_potku_inner_saneeraus').value),
            tiiviste_potku_outer_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_potku_outer_saneeraus').value),
            umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_sisa_korkeus').value),
            umpiovi_potku_sisa_leveys: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_sisa_leveys').value),
            umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_ulko_korkeus').value),
            umpiovi_potku_ulko_leveys: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_ulko_leveys').value),
            umpiovi_potku_sisa_8mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_sisa_8mm').value),
            umpiovi_potku_sisa_10mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_sisa_10mm').value),
            umpiovi_potku_sisa_15mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_sisa_15mm').value),
            umpiovi_potku_sisa_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_sisa_saneeraus').value),
            umpiovi_potku_ulko_8mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_ulko_8mm').value),
            umpiovi_potku_ulko_10mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_ulko_10mm').value),
            umpiovi_potku_ulko_15mm: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_ulko_15mm').value),
            umpiovi_potku_ulko_saneeraus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_ulko_saneeraus').value),
            umpiovi_potku_lisa_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_lisa_sisa_korkeus').value),
            umpiovi_potku_lisa_sisa_leveys: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_lisa_sisa_leveys').value),
            umpiovi_potku_lisa_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_lisa_ulko_korkeus').value),
            umpiovi_potku_lisa_ulko_leveys: parseFloat(document.getElementById('pystypaneli_economy_pariovi_umpiovi_potku_lisa_ulko_leveys').value),
            tiiviste_umpiovi_potku_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_umpiovi_potku_sisa_korkeus').value),
            tiiviste_umpiovi_potku_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_umpiovi_potku_ulko_korkeus').value),
            tiiviste_umpiovi_potku_lisa_sisa_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_umpiovi_potku_lisa_sisa_korkeus').value),
            tiiviste_umpiovi_potku_lisa_ulko_korkeus: parseFloat(document.getElementById('pystypaneli_economy_pariovi_tiiviste_umpiovi_potku_lisa_ulko_korkeus').value)
        },
        poikkeamat: {
            ulkopelti_x: poikkeamaNumber(parseFloat(document.getElementById('poikkeamat_ulkopelti_x').value), 5),
            ulkopelti_y: poikkeamaNumber(parseFloat(document.getElementById('poikkeamat_ulkopelti_y').value), 310)
        }
    };
}

// Reset to defaults
function resetToDefaults() {
    if (!confirm('Haluatko varmasti palauttaa oletuskaavat? Tämä ei poista mukautettuja kaavaseттejä.')) {
        return;
    }
    
    localStorage.setItem('activeFormulaSet', 'default');
    loadFormulasToPanel();
    updateSettingsInfo();
    calculate();
    alert('Oletuskaavat palautettu!');
}

// Confirm and create PDF
function confirmExportToPDF() {
    const fileName = document.getElementById('pdfFileName').value.trim();
    
    if (!fileName) {
        alert('Anna nimi tiedostolle.');
        return;
    }
    
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    // Branch: export from named Mitat
    if (pdfExportContext.type === 'mitat') {
        const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
        const mitta = mittatData[pdfExportContext.jobNumber] &&
            mittatData[pdfExportContext.jobNumber][pdfExportContext.itemName];
        if (!mitta) {
            alert('Tallennettua mittaa ei löytynyt.');
            return;
        }

        doc.setFontSize(18);
        doc.text('Teräsovi Mittaohjelmisto', 105, 20, { align: 'center' });
        doc.setFontSize(14);
        doc.text(`Työ ${pdfExportContext.jobNumber} / ${pdfExportContext.itemName}`, 105, 30, { align: 'center' });
        doc.setFontSize(12);
        doc.text(fileName, 105, 38, { align: 'center' });

        let yPosM = 52;
        doc.setFontSize(12);
        doc.text('Tulokset:', 20, yPosM);
        yPosM += 10;
        doc.setFontSize(10);

        mitta.data.forEach(section => {
            if (yPosM > 275) {
                doc.addPage();
                yPosM = 20;
            }
            const sectionTitle = getLasilistaSectionTitle(section.title, mitta);
            doc.setFont(undefined, 'bold');
            doc.text(sectionTitle, 25, yPosM);
            yPosM += 7;
            doc.setFont(undefined, 'normal');

            section.items.forEach(resultItem => {
                if (yPosM > 280) {
                    doc.addPage();
                    yPosM = 20;
                }
                const line = resultItem.value ? `${resultItem.label}: ${resultItem.value}` : resultItem.label;
                doc.text(line, 30, yPosM);
                yPosM += 6;
            });
            yPosM += 4;
        });

        const dateM = new Date().toLocaleDateString('fi-FI');
        const cleanFileNameM = fileName.replace(/[^a-zA-Z0-9åäöÅÄÖ\s-]/g, '').replace(/\s+/g, '_');
        doc.save(`${cleanFileNameM}_${dateM}.pdf`);

        const modalM = bootstrap.Modal.getInstance(document.getElementById('pdfExportModal'));
        modalM.hide();
        pdfExportContext = { type: 'calculator', jobNumber: null, itemName: null };
        return;
    }
    
    // Title
    const titles = {
        'janisol-pariovi': 'Janisol Pariovi',
        'janisol-kayntiovi': 'Janisol Käyntiovi',
        'janisol-ikkuna': 'Janisol Ikkuna',
        'economy-pariovi': 'Economy Pariovi',
        'economy-kayntiovi': 'Economy Käyntiovi',
        'economy-ikkuna': 'Economy Ikkuna',
        'verkko-ovi': 'Verkko-ovi',
        'verkko-seina': 'Verkkoseinä'
    };
    
    const isWindowCalculator = currentCalculator && currentCalculator.includes('ikkuna');
    const isVerkkoCalculator = isVerkkoCalculatorType();
    
    doc.setFontSize(18);
    doc.text('Harrin Teräsovi Mittalaskuri', 105, 20, { align: 'center' });
    
    doc.setFontSize(14);
    doc.text(titles[currentCalculator] || currentCalculator || '', 105, 30, { align: 'center' });
    
    // Add user-provided name
    doc.setFontSize(12);
    doc.text(fileName, 105, 38, { align: 'center' });
    
    // Inputs
    doc.setFontSize(12);
    let yPos = 50;
    
    doc.text('Syötteet:', 20, yPos);
    yPos += 10;
    
    doc.setFontSize(10);
    
    if (isVerkkoCalculator) {
        const isVerkkoSeinaMulti = currentCalculator === 'verkko-seina' && settings.paneCount > 1;
        if (!isVerkkoSeinaMulti) {
            doc.text(`Leveys: ${document.getElementById('mainDoorWidth').value} mm`, 25, yPos);
            yPos += 7;
        }
        for (let i = 1; i <= settings.paneCount; i++) {
            const widthEl = document.getElementById(`paneWidth${i}`);
            const heightEl = document.getElementById(`paneHeight${i}`);
            if (isVerkkoSeinaMulti && widthEl && heightEl) {
                doc.text(`Ruutu ${i}: ${widthEl.value} × ${heightEl.value} mm (L × K)`, 25, yPos);
                yPos += 7;
            } else if (heightEl) {
                doc.text(`Ruutu ${i} korkeus: ${heightEl.value} mm`, 25, yPos);
                yPos += 7;
            }
        }
    } else if (isWindowCalculator) {
        doc.text(`Ruudun leveys: ${document.getElementById('mainDoorWidth').value} mm`, 25, yPos);
        yPos += 7;
    } else {
        doc.text(`Käyntioven leveys: ${document.getElementById('mainDoorWidth').value} mm`, 25, yPos);
        yPos += 7;
    
    if (currentCalculator.includes('pariovi')) {
            doc.text(`Lisäoven leveys: ${document.getElementById('sideDoorWidth').value} mm`, 25, yPos);
            yPos += 7;
        }
        
        doc.text(`Potkupellin oletuskorkeus: ${document.getElementById('kickPlateHeight').value} mm`, 25, yPos);
        yPos += 7;
    }
    
    if (!isVerkkoCalculator) {
    for (let i = 1; i <= settings.paneCount; i++) {
        const el = document.getElementById(`paneHeight${i}`);
        if (el) {
            doc.text(`Ruutu ${i} korkeus: ${el.value} mm`, 25, yPos);
            yPos += 7;
        }
    }
    }
    
    if (!isWindowCalculator && !isVerkkoCalculator) {
        const rakoText = settings.gapOption === 'saneeraus' ? 'Saneerauskynnys' : `${settings.gapOption} mm rako`;
        doc.text(`Rako: ${rakoText}`, 25, yPos);
        yPos += 7;
    }
    doc.text(`Ruutujen määrä: ${settings.paneCount}`, 25, yPos);
    yPos += 12;
    
    // Results
    doc.setFontSize(12);
    doc.text('Tulokset:', 20, yPos);
    yPos += 10;
    
    doc.setFontSize(10);
    
    // Get results from display
    const resultsDiv = document.getElementById('results');
    const sections = resultsDiv.querySelectorAll('.result-section');
    
    sections.forEach(section => {
        const title = section.querySelector('h5').textContent;
        doc.setFont(undefined, 'bold');
        doc.text(title, 25, yPos);
        yPos += 7;
        
        doc.setFont(undefined, 'normal');
        const items = section.querySelectorAll('.result-item');
        items.forEach(item => {
            if (yPos > 280) {
                doc.addPage();
                yPos = 20;
            }
            doc.text(item.textContent, 30, yPos);
            yPos += 6;
        });
        yPos += 5;
    });
    
    // Save with user-provided name
    const date = new Date().toLocaleDateString('fi-FI');
    // Clean filename (remove special characters)
    const cleanFileName = fileName.replace(/[^a-zA-Z0-9åäöÅÄÖ\s-]/g, '').replace(/\s+/g, '_');
    doc.save(`${cleanFileName}_${date}.pdf`);
    
    // Close modal
    const modal = bootstrap.Modal.getInstance(document.getElementById('pdfExportModal'));
    modal.hide();
}

// ============================================
// MITAT VIEW - Transfer Results Functionality
// ============================================

function getJobLatestTransferDefaults(jobNumber) {
    const normalizedJobNumber = String(jobNumber || '').trim();
    if (!normalizedJobNumber) {
        return { itemName: '', lasilistaSize: '', lasilistaColor: '' };
    }

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const jobData = mittatData[normalizedJobNumber];
    if (!jobData || typeof jobData !== 'object') {
        return { itemName: '', lasilistaSize: '', lasilistaColor: '' };
    }

    let latestItemName = '';
    let latestItemData = null;
    let latestTimestamp = Number.NEGATIVE_INFINITY;
    let fallbackItemName = '';
    let fallbackItemData = null;

    Object.entries(jobData).forEach(([itemName, itemData]) => {
        if (!itemData || typeof itemData !== 'object') return;

        // Fallback to latest observed object order if timestamps are missing/invalid.
        fallbackItemName = String(itemName || '').trim();
        fallbackItemData = itemData;

        const timestamp = Date.parse(String(itemData?.timestamp || ''));
        if (Number.isFinite(timestamp) && timestamp > latestTimestamp) {
            latestTimestamp = timestamp;
            latestItemName = String(itemName || '').trim();
            latestItemData = itemData;
        }
    });

    const chosenItemName = latestItemName || fallbackItemName;
    const chosenItemData = latestItemData || fallbackItemData || {};

    return {
        itemName: chosenItemName,
        lasilistaSize: String(chosenItemData?.lasilistaSize || '').trim(),
        lasilistaColor: String(chosenItemData?.lasilistaColor || '').trim()
    };
}

function applyTransferFieldAutofill(field, suggestedValue) {
    if (!field) return;

    const currentValue = String(field.value || '').trim();
    const wasAutofilled = field.dataset.autofilled === '1';

    if (!suggestedValue) {
        if (wasAutofilled) {
            field.value = '';
            field.dataset.autofilled = '0';
        }
        return;
    }

    if (!currentValue || wasAutofilled) {
        field.value = suggestedValue;
        field.dataset.autofilled = '1';
    }
}

function updateYhdistettyCheckbox() {
    const yhdistettyCheck = document.getElementById('transferYhdistetty');
    const yhdistettyRow = document.getElementById('transferYhdistettyRow');
    if (!yhdistettyCheck || !yhdistettyRow || yhdistettyRow.style.display === 'none') return;

    const jobNumber = document.getElementById('transferJobNumber')?.value.trim();
    const name = document.getElementById('transferItemName')?.value.trim();

    if (jobNumber && name) {
        const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
        const exists = !!(mittatData[jobNumber] && mittatData[jobNumber][name]);
        yhdistettyCheck.checked = exists;
    } else {
        yhdistettyCheck.checked = false;
    }
}

function shouldForceNoLasilista() {
    return (isDoorCalculatorType() && settings.umpioviEnabled === true)
        || isVerkkoCalculatorType()
        || !!pystypaneliEnabled;
}

function prefillTransferFields() {
    const jobInput = document.getElementById('transferJobNumber');
    const itemNameInput = document.getElementById('transferItemName');
    const sizeSelect = document.getElementById('transferLasilistaSize');
    const colorInput = document.getElementById('transferLasilistaColor');
    if (!jobInput || !itemNameInput || !sizeSelect || !colorInput) return;

    const jobNumber = jobInput.value.trim();
    const forceNoLasilista = shouldForceNoLasilista();

    if (!jobNumber) {
        [itemNameInput, sizeSelect, colorInput].forEach((field) => {
            if (field === sizeSelect && forceNoLasilista) {
                field.value = 'ei-lasilistaa';
                field.dataset.autofilled = '1';
                return;
            }
            if (field.dataset.autofilled === '1') {
                field.value = '';
            }
            field.dataset.autofilled = '0';
        });
        return;
    }

    const defaults = getJobLatestTransferDefaults(jobNumber);
    const sizeSuggestion = forceNoLasilista ? 'ei-lasilistaa' : defaults.lasilistaSize;

    applyTransferFieldAutofill(itemNameInput, defaults.itemName);
    applyTransferFieldAutofill(sizeSelect, sizeSuggestion);
    applyTransferFieldAutofill(colorInput, defaults.lasilistaColor);
    updateYhdistettyCheckbox();
}

function normalizeLasilistaColor(colorValue) {
    return String(colorValue || '').trim().toUpperCase();
}

function populateJobNumberSuggestions() {
    const datalist = document.getElementById('jobNumberSuggestions');
    if (!datalist) return;
    datalist.innerHTML = '';

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const jobEntries = Object.entries(mittatData)
        .map(([jobNum, items]) => {
            let latest = 0;
            Object.values(items).forEach(item => {
                const ts = Date.parse(String(item?.timestamp || ''));
                if (Number.isFinite(ts) && ts > latest) latest = ts;
            });
            return { jobNum, latest };
        })
        .sort((a, b) => b.latest - a.latest)
        .slice(0, 6);

    jobEntries.forEach(({ jobNum }) => {
        const opt = document.createElement('option');
        opt.value = jobNum;
        datalist.appendChild(opt);
    });
}

function isDoorUnitCalc(calc) {
    const s = String(calc || '');
    return s.includes('kayntiovi') || s.includes('pariovi') || s === 'verkko-ovi' || s.startsWith('verkko-ovi');
}

function isWindowUnitCalc(calc) {
    const s = String(calc || '');
    if (isDoorUnitCalc(s)) return false;
    return s.includes('ikkuna') || s === 'verkko-seina' || s.startsWith('verkko-seina');
}

function doorLeafUnits(calc) {
    return String(calc || '').includes('pariovi') ? 2 : 1;
}

function windowPaneUnits(part) {
    const n = parseInt(part?.paneCount, 10);
    if (Number.isFinite(n) && n >= 1) return n;
    const heights = Array.isArray(part?.paneHeights)
        ? part.paneHeights.filter((value) => String(value).trim() !== '')
        : [];
    return Math.max(1, heights.length || 1);
}

function collectTransferUnitParts() {
    const current = { calculator: currentCalculator, paneCount: settings.paneCount };
    if (!(mergeMode && frozenFirstResult)) return [current];
    const history = frozenFirstResult.inputsHistory
        ? frozenFirstResult.inputsHistory
        : (frozenFirstResult.inputs ? [frozenFirstResult.inputs] : []);
    if (!mergeLiveCommitted) return [...history, current];
    return history.length ? history : [current];
}

function suggestUnitCountFromParts(parts) {
    const doors = (parts || []).filter((part) => isDoorUnitCalc(part.calculator));
    if (doors.length) {
        const leaves = doors.reduce((sum, part) => sum + doorLeafUnits(part.calculator), 0);
        const windows = parts.filter((part) => isWindowUnitCalc(part.calculator)).length;
        return Math.max(1, Math.min(99, leaves + windows));
    }
    const panes = (parts || [])
        .filter((part) => isWindowUnitCalc(part.calculator))
        .reduce((sum, part) => sum + windowPaneUnits(part), 0);
    return Math.max(1, Math.min(99, panes || 1));
}

function suggestTransferUnitCount() {
    return suggestUnitCountFromParts(collectTransferUnitParts());
}

// Open transfer modal
function transferResults() {
    const resultsDiv = document.getElementById('results');
    const sections = resultsDiv.querySelectorAll('.result-section');
    const isNoResultsTransferMode = isUmpioviNoResultsMode();
    
    if (sections.length === 0 && !isNoResultsTransferMode) {
        showToast('Ei tuloksia siirrettäväksi. Syötä ensin mitat.', 'warning');
        return;
    }
    
    // Clear previous values
    document.getElementById('transferJobNumber').value = '';
    const itemNameInput = document.getElementById('transferItemName');
    if (itemNameInput) {
        itemNameInput.value = '';
        itemNameInput.dataset.autofilled = '0';
    }
    const sizeSelect = document.getElementById('transferLasilistaSize');
    if (sizeSelect) {
        if (shouldForceNoLasilista()) {
            sizeSelect.value = 'ei-lasilistaa';
            sizeSelect.dataset.autofilled = '1';
        } else {
            sizeSelect.value = '';
            sizeSelect.dataset.autofilled = '0';
        }
    }
    const colorInput = document.getElementById('transferLasilistaColor');
    if (colorInput) {
        colorInput.value = '';
        colorInput.dataset.autofilled = '0';
    }
    const countInput = document.getElementById('transferItemCount');
    if (countInput) countInput.value = 1;
    const unitInput = document.getElementById('transferUnitCount');
    if (unitInput) unitInput.value = suggestTransferUnitCount();

    const jobInput = document.getElementById('transferJobNumber');
    if (jobInput && !jobInput.dataset.transferPrefillBound) {
        jobInput.addEventListener('input', prefillTransferFields);
        jobInput.addEventListener('change', prefillTransferFields);
        jobInput.addEventListener('input', syncTransferKoeFromJobNumber);
        jobInput.addEventListener('change', syncTransferKoeFromJobNumber);
        jobInput.dataset.transferPrefillBound = '1';
    }
    if (itemNameInput && !itemNameInput.dataset.autofillTrackBound) {
        itemNameInput.addEventListener('input', () => {
            itemNameInput.dataset.autofilled = '0';
            updateYhdistettyCheckbox();
        });
        itemNameInput.dataset.autofillTrackBound = '1';
    }
    if (sizeSelect && !sizeSelect.dataset.autofillTrackBound) {
        sizeSelect.addEventListener('change', () => {
            sizeSelect.dataset.autofilled = '0';
        });
        sizeSelect.dataset.autofillTrackBound = '1';
    }
    if (colorInput && !colorInput.dataset.autofillTrackBound) {
        colorInput.addEventListener('input', () => {
            colorInput.dataset.autofilled = '0';
        });
        colorInput.dataset.autofillTrackBound = '1';
    }
    
    populateJobNumberSuggestions();

    const yhdistettyRow = document.getElementById('transferYhdistettyRow');
    if (yhdistettyRow) {
        const isWindowCalc = (currentCalculator || '').includes('ikkuna');
        yhdistettyRow.style.display = isWindowCalc && settings.kickPlateEnabled && !mergeMode ? '' : 'none';
    }
    const yhdistettyCheck = document.getElementById('transferYhdistetty');
    if (yhdistettyCheck) yhdistettyCheck.checked = false;
    const koeRow = document.getElementById('transferKoeJobRow');
    const koeCheck = document.getElementById('transferKoeJob');
    const showKoeJob = isKuormaShownInProduction();
    if (koeRow) koeRow.style.display = showKoeJob ? '' : 'none';
    if (koeCheck) {
        koeCheck.checked = false;
        koeCheck.dataset.hashForced = '0';
    }
    syncTransferKoeFromJobNumber();

    const modal = new bootstrap.Modal(document.getElementById('transferToMittatModal'));
    modal.show();
}

// Confirm and save to Mitat
function mergeMeasurementItems(existingItems, incomingItems) {
    const countMap = new Map();
    const order = [];
    const nonParseable = [];

    function addItems(items) {
        (items || []).forEach(item => {
            const parsed = parseLasilistaRow(item.label);
            if (parsed) {
                const key = String(parsed.length);
                if (countMap.has(key)) {
                    countMap.set(key, countMap.get(key) + parsed.count);
                } else {
                    countMap.set(key, parsed.count);
                    order.push(key);
                }
            } else {
                nonParseable.push({ label: item.label, value: item.value || '' });
            }
        });
    }

    addItems(existingItems);
    addItems(incomingItems);

    const result = order.map(key => {
        const count = countMap.get(key);
        const label = count > 1 ? `${key} x ${count}` : key;
        return { label, value: '' };
    });

    return result.concat(nonParseable);
}

function sumKuormaMinutes(existing, incoming) {
    const keys = ['saha', 'hitsaus', 'maalaus', 'kokoonpano'];
    const out = {};
    keys.forEach((key) => {
        const left = existing && typeof existing[key] === 'number' ? existing[key] : null;
        const right = incoming && typeof incoming[key] === 'number' ? incoming[key] : null;
        if (left == null && right == null) out[key] = null;
        else out[key] = (left || 0) + (right || 0);
    });
    return out;
}

function mergeResults(existing, incoming) {
    function withTs(inputs, ts) {
        if (!inputs) return null;
        return inputs._mergedAt ? inputs : { ...inputs, _mergedAt: ts };
    }
    const existingHistory = existing.inputsHistory
        ? existing.inputsHistory
        : (existing.inputs ? [withTs(existing.inputs, existing.timestamp)] : []);
    const newEntry = incoming.inputs ? withTs(incoming.inputs, incoming.timestamp) : null;
    const inputsHistory = newEntry ? [...existingHistory, newEntry] : existingHistory;

    const merged = {
        calculator: existing.calculator,
        timestamp: incoming.timestamp,
        lasilistaSize: existing.lasilistaSize || incoming.lasilistaSize,
        lasilistaColor: existing.lasilistaColor || incoming.lasilistaColor,
        unitCount: existing.unitCount ?? incoming.unitCount,
        metadataOnly: existing.metadataOnly && incoming.metadataOnly,
        inputs: incoming.inputs || existing.inputs || null,
        inputsHistory: inputsHistory.length > 0 ? inputsHistory : undefined,
        data: JSON.parse(JSON.stringify(existing.data || []))
    };
    if (existing.kuorma || incoming.kuorma) {
        merged.kuorma = sumKuormaMinutes(existing.kuorma, incoming.kuorma);
    }

    const existingSize = (existing.lasilistaSize || '').trim();
    const incomingSize = (incoming.lasilistaSize || '').trim();
    const sameLasilistaSize = existingSize === incomingSize;

    (incoming.data || []).forEach(incomingSection => {
        const isLasilista = isLasilistaSectionTitle(incomingSection.title);
        const isKulmalistat = isKulmalistatSectionTitle(incomingSection.title);

        if (isLasilista) {
            let matchingSection = null;

            if (incomingSize) {
                const expectedTitle = `Lasilista ${incomingSize}`;
                matchingSection = merged.data.find(s =>
                    s.title.trim().toLowerCase() === expectedTitle.toLowerCase()
                );
            }

            if (!matchingSection && sameLasilistaSize) {
                matchingSection = merged.data.find(s => isLasilistaSectionTitle(s.title));
            }

            if (matchingSection) {
                matchingSection.items = mergeMeasurementItems(matchingSection.items, incomingSection.items);
            } else {
                const newSection = JSON.parse(JSON.stringify(incomingSection));
                if (incomingSize && !/(?:\d+x\d+|\d+\s*mm)/i.test(newSection.title)) {
                    newSection.title = `Lasilista ${incomingSize}`;
                }
                if (existingSize) {
                    merged.data.forEach(s => {
                        if (isLasilistaSectionTitle(s.title) && !/(?:\d+x\d+|\d+\s*mm)/i.test(s.title)) {
                            s.title = `Lasilista ${existingSize}`;
                        }
                    });
                }
                merged.data.push(newSection);

                const uniqueSizes = new Set();
                merged.data.forEach(s => {
                    if (!isLasilistaSectionTitle(s.title)) return;
                    const parsed = parseSizeFromSectionTitle(s.title);
                    if (parsed) uniqueSizes.add(parsed.toLowerCase());
                });
                merged.lasilistaSize = uniqueSizes.size === 1
                    ? [...uniqueSizes][0]
                    : '';
            }
        } else if (isKulmalistat) {
            const existingSection = merged.data.find(s => isKulmalistatSectionTitle(s.title));
            if (existingSection) {
                existingSection.items = mergeKulmalistaItems(existingSection.items, incomingSection.items);
            } else {
                merged.data.push(JSON.parse(JSON.stringify(incomingSection)));
            }
        } else {
            const existingSection = merged.data.find(s => s.title === incomingSection.title);
            if (existingSection) {
                existingSection.items = existingSection.items.concat(
                    JSON.parse(JSON.stringify(incomingSection.items))
                );
            } else {
                merged.data.push(JSON.parse(JSON.stringify(incomingSection)));
            }
        }
    });

    return merged;
}

function attachKuormaQuote(results) {
    if (!results || !window.KuormaKapasiteetti || typeof KuormaKapasiteetti.loadQuote !== 'function') return results;
    const parts = (results.inputsHistory && results.inputsHistory.length)
        ? results.inputsHistory
        : (results.inputs ? [results.inputs] : []);
    results.kuorma = KuormaKapasiteetti.loadQuote(parts);
    return results;
}

function confirmTransferToMitat() {
    const jobNumber = document.getElementById('transferJobNumber').value.trim();
    const itemName = document.getElementById('transferItemName').value.trim();
    const rawLasilistaSize = document.getElementById('transferLasilistaSize')?.value || '';
    const lasilistaSize = rawLasilistaSize === 'ei-lasilistaa' ? '' : rawLasilistaSize;
    const lasilistaColor = normalizeLasilistaColor(document.getElementById('transferLasilistaColor')?.value || '');
    const unitCount = Math.max(1, Math.min(99, parseInt(document.getElementById('transferUnitCount')?.value) || 1));
    const isNoResultsTransferMode = isUmpioviNoResultsMode();
    
    if (!jobNumber || !itemName || (!isNoResultsTransferMode && !rawLasilistaSize)) {
        showToast('Täytä kaikki kentät!', 'warning');
        return;
    }
    
    // Get current results
    const resultsDiv = document.getElementById('results');
    const sections = resultsDiv.querySelectorAll('.result-section');
    
    if (sections.length === 0 && !isNoResultsTransferMode) {
        showToast('Ei tuloksia siirrettäväksi.', 'warning');
        return;
    }
    
    // Build results object
    const results = {
        calculator: currentCalculator,
        timestamp: new Date().toISOString(),
        lasilistaSize: lasilistaSize,
        lasilistaColor: lasilistaColor,
        unitCount: unitCount,
        metadataOnly: isNoResultsTransferMode,
        inputs: {
            calculator: currentCalculator,
            mainDoorWidth: document.getElementById('mainDoorWidth')?.value || '',
            sideDoorWidth: document.getElementById('sideDoorWidth')?.value || '',
            kickPlateHeight: document.getElementById('kickPlateHeight')?.value || '',
            gapOption: settings.gapOption,
            paneCount: settings.paneCount,
            kickPlateEnabled: settings.kickPlateEnabled,
            sealThresholdEnabled: settings.sealThresholdEnabled,
            umpioviEnabled: settings.umpioviEnabled,
            umpivasikkaEnabled: settings.umpivasikkaEnabled,
            formulaSet: localStorage.getItem('activeFormulaSet') || 'default',
            paneHeights: [],
            paneWidths: []
        },
        data: []
    };
    const isWindowCalc = (currentCalculator || '').includes('ikkuna');
    for (let i = 1; i <= settings.paneCount; i++) {
        results.inputs.paneHeights.push(document.getElementById(`paneHeight${i}`)?.value || '');
        const widthEl = document.getElementById(`paneWidth${i}`);
        const widthVal = widthEl?.value
            || (isWindowCalc && !widthEl ? (document.getElementById('mainDoorWidth')?.value || '') : '')
            || '';
        results.inputs.paneWidths.push(widthVal);
    }
    attachPystypaneliInputs(results.inputs);
    
    sections.forEach(section => {
        const title = section.querySelector('h5').textContent;
        const items = [];
        
        section.querySelectorAll('.result-item').forEach(item => {
            // Result items contain full text like "Sisä vasen: 2500 mm"
            const fullText = item.textContent.trim();
            
            // Split by colon to separate label and value
            const colonIndex = fullText.indexOf(':');
            if (colonIndex !== -1) {
                const label = fullText.substring(0, colonIndex).trim();
                const value = fullText.substring(colonIndex + 1).trim();
                items.push({ label, value });
            } else {
                // If no colon, use full text as label
                items.push({ label: fullText, value: '' });
            }
        });
        
        results.data.push({ title, items });
    });

    const isYhdistetty = document.getElementById('transferYhdistetty')?.checked;
    if (isYhdistetty && isWindowCalc && settings.kickPlateEnabled) {
        const paneWidths = results.inputs.paneWidths.map(Number);
        const paneHeights = results.inputs.paneHeights.map(Number);
        const kph = parseFloat(results.inputs.kickPlateHeight) || 0;
        let recalc;
        if (currentCalculator === 'janisol-ikkuna') {
            recalc = calculateJanisolIkkuna(paneWidths, paneHeights, kph, true);
        } else {
            recalc = calculateEconomyIkkuna(paneWidths, paneHeights, kph, true);
        }
        const potkuIdx = results.data.findIndex(s => s.title === 'Potkupelti');
        if (potkuIdx !== -1) {
            results.data[potkuIdx].items = recalc.potkupelti.map(v => ({ label: v, value: '' }));
        }
        results.inputs.yhdistettyLeveys = true;
    }

    if (mergeMode && frozenFirstResult) {
        const existingHistory = frozenFirstResult.inputsHistory
            ? frozenFirstResult.inputsHistory
            : (frozenFirstResult.inputs
                ? [{ ...frozenFirstResult.inputs, _mergedAt: frozenFirstResult.timestamp }]
                : []);
        if (!mergeLiveCommitted) {
            results.inputsHistory = [...existingHistory, { ...results.inputs, _mergedAt: results.timestamp }];
        } else {
            results.inputsHistory = [...existingHistory];
        }
    }

    attachKuormaQuote(results);

    const koeTransfer = isKuormaShownInProduction() && (
        !!document.getElementById('transferKoeJob')?.checked || jobNumber.startsWith('#')
    );
    if (koeTransfer && koeJobNumberTaken(jobNumber)) {
        showToast('Tämä työnumero on jo käytössä. Koetyö tarvitsee uuden numeron.', 'warning');
        return;
    }
    
    const itemCount = Math.max(1, Math.min(99, parseInt(document.getElementById('transferItemCount')?.value) || 1));

    // Load existing mitat from localStorage
    let mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    
    // Initialize job if doesn't exist
    if (!mittatData[jobNumber]) {
        mittatData[jobNumber] = {};
    }

    const namesToSave = [];
    if (itemCount === 1) {
        namesToSave.push(itemName);
    } else {
        for (let i = 1; i <= itemCount; i++) {
            namesToSave.push(`${itemName} (${i}.)`);
        }
    }

    namesToSave.forEach(finalName => {
        const resultsCopy = JSON.parse(JSON.stringify(results));
        resultsCopy.timestamp = new Date().toISOString();

        if (mittatData[jobNumber][finalName]) {
            const action = confirm(
                `"${finalName}" on jo tallennettu työnumerolle ${jobNumber}.\n\n` +
                `OK = Yhdistä mitat\nPeruuta = Korvaa vanhat mitat`
            );
            if (action) {
                mittatData[jobNumber][finalName] = mergeResults(mittatData[jobNumber][finalName], resultsCopy);
            } else {
                mittatData[jobNumber][finalName] = resultsCopy;
            }
        } else {
            mittatData[jobNumber][finalName] = resultsCopy;
        }
    });
    
    // Save to localStorage
    localStorage.setItem('mittatData', JSON.stringify(mittatData));
    if (koeTransfer) {
        markKuormaKoeJob(jobNumber);
        dualWriteMitatState(jobNumber);
        refreshKoeSurfaces();
    } else {
        dualWriteMitatState(jobNumber);
        syncMitatInputsToFirestore(jobNumber);
        noteMissingPaint(jobNumber, lasilistaColor);
    }
    
    // Close modal
    const modal = bootstrap.Modal.getInstance(document.getElementById('transferToMittatModal'));
    modal.hide();
    
    const countLabel = itemCount > 1 ? ` (${itemCount} kpl)` : '';
    showToast(`Mitat siirretty: ${jobNumber} - ${itemName}${countLabel}`, 'success');
    
    console.log('✅ Mitat tallennettu:', { jobNumber, itemName, itemCount, results });
}

function isKatseluMode() {
    return tuotantoDisplayMode !== 'tuotanto';
}

function applyTuotantoDisplayModeUi() {
    const katselu = isKatseluMode();
    const view = document.getElementById('mittatView');
    if (view) {
        view.classList.toggle('mittat-mode-katselu', katselu);
        view.classList.toggle('mittat-mode-tuotanto', !katselu);
    }
    const toolbar = document.getElementById('tuotantoToolbarActions');
    if (toolbar) {
        toolbar.style.display = katselu ? 'none' : '';
    }
    const teema = document.body.classList.contains('dark-mode') ? 'tumma' : 'vaalea';
    document.querySelectorAll('.tuotanto-display-options-menu .ovi-ui').forEach((ui) => {
        ui.dataset.teema = teema;
    });
    const tila = katselu ? 'katselu' : 'tuotanto';
    document.querySelectorAll('input[data-tuotanto-tila]').forEach((input) => {
        input.checked = input.value === tila;
    });
}

function closeTuotantoDisplayOptionsMenu() {
    if (!window.bootstrap || !bootstrap.Dropdown) return;
    document.querySelectorAll('.app-display-options-btn').forEach((menuBtn) => {
        const dropdown = bootstrap.Dropdown.getInstance(menuBtn);
        if (dropdown) dropdown.hide();
    });
}

function showMitatForDisplayOptions() {
    const mittatView = document.getElementById('mittatView');
    const visible = mittatView && !mittatView.classList.contains('d-none');
    if (!visible) switchView('mitat');
    else loadMittatView();
}

function syncKoeNakymaMenu() {
    const show = isKuormaShownInProduction();
    const paketitView = document.getElementById('paketitView');
    if (paketitView && !paketitView.classList.contains('d-none')) loadPaketitView();
    document.querySelectorAll('input[data-tuotanto-nakyma]').forEach((input) => {
        if (input.value !== 'kuorma' && input.value !== 'yleistaulukko' && input.value !== 'tuotantoketju') return;
        const label = input.closest('label');
        if (label) label.hidden = !show;
    });
    if (show || isWarehouseUser) return;
    if (!isKuormaKapasiteettiView && !isYleistaulukkoView && !isTuotantoketjuView) return;
    document.querySelectorAll('input[data-tuotanto-nakyma][value="lista"]').forEach((input) => {
        input.checked = true;
    });
    setTuotantoNakyma('lista');
}

function setTuotantoNakyma(value, options) {
    if (!options || !options.keepKetjuQueue) ketjuQueueFilter = null;
    if (isWarehouseUser && value !== 'materiaali') return;
    if (!isKuormaShownInProduction() && (value === 'kuorma' || value === 'yleistaulukko' || value === 'tuotantoketju')) {
        value = 'lista';
        document.querySelectorAll('input[data-tuotanto-nakyma][value="lista"]').forEach((input) => {
            input.checked = true;
        });
    }
    isTuotantoContentView = value === 'sisalto';
    isLapivientiView = value === 'lapivienti';
    isMateriaaliVarastoView = value === 'materiaali';
    isKuormaKapasiteettiView = value === 'kuorma';
    isYleistaulukkoView = value === 'yleistaulukko';
    isTuotantoketjuView = value === 'tuotantoketju';
    closeTuotantoDisplayOptionsMenu();
    showMitatForDisplayOptions();
}

function osastoQueueMeta(osasto) {
    if (osasto === 'saha') return { stage: 'saha', title: 'Saha' };
    if (osasto === 'hitsaus') return { stage: 'hitsaus', title: 'Hitsaus' };
    if (osasto === 'maalaamo') return { stage: 'maalaus', title: 'Maalaus' };
    if (osasto === 'sahauslista') return { stage: 'sahauslista', title: 'Sahauslista' };
    return { stage: 'listotus', title: 'Listotus' };
}

function queueStageOsasto(stage) {
    if (stage === 'saha' || stage === 'hitsaus' || stage === 'sahauslista') return stage;
    if (stage === 'maalaus') return 'maalaamo';
    return 'listotus';
}

function ensureDepartmentQueueFilter() {
    if (!isKuormaShownInProduction()) {
        ketjuQueueFilter = null;
        return;
    }
    const osasto = selectedKokoonpanijaOsasto();
    const meta = osastoQueueMeta(osasto);
    if (!ketjuQueueFilter) {
        ketjuQueueFilter = {
            ids: new Set(),
            title: meta.title,
            onlyDone: false,
            stage: meta.stage,
            showAll: true
        };
        return;
    }
    if (queueStageOsasto(ketjuQueueFilter.stage) === osasto) return;
    ketjuQueueFilter.title = meta.title;
    ketjuQueueFilter.stage = meta.stage;
    ketjuQueueFilter.onlyDone = false;
}

function syncKetjuQueueFilterBar() {
    const bar = document.getElementById('ketjuQueueFilterBar');
    const text = document.getElementById('ketjuQueueFilterText');
    if (!bar) return;
    const onList = !isTuotantoContentView && !isLapivientiView && !isMateriaaliVarastoView
        && !isKuormaKapasiteettiView && !isYleistaulukkoView && !isTuotantoketjuView;
    if (onList) ensureDepartmentQueueFilter();
    const show = !!(ketjuQueueFilter && onList);
    bar.hidden = !show;
    if (show && text) {
        text.textContent = ketjuQueueFilter.showAll
            ? ketjuQueueFilter.title + ' · kaikki työt'
            : (ketjuQueueFilter.onlyDone
                ? 'Tehty · vain tehdyt tuotteet'
                : ketjuQueueFilter.title + '-jono · vain tämän jonon työnumerot');
    }
    const clearBtn = document.getElementById('ketjuQueueFilterClear');
    if (clearBtn && show) {
        clearBtn.textContent = ketjuQueueFilter.showAll ? 'Näytä tuotejono' : 'Näytä kaikki työt';
    }
}

function openKetjuQueueList(jobNumbers, osasto, title, options) {
    const ids = new Set((jobNumbers || []).map((jobNumber) => String(jobNumber)));
    ketjuQueueFilter = {
        ids: ids,
        title: String(title || 'Jono'),
        onlyDone: !!(options && options.onlyDone),
        stage: options && options.stage ? String(options.stage) : '',
        showAll: false
    };
    if (window.Tuotantoketju && typeof Tuotantoketju.close === 'function') Tuotantoketju.close();
    const next = osasto === 'saha' || osasto === 'hitsaus' || osasto === 'maalaamo' ? osasto : 'listotus';
    localStorage.setItem('kokoonpanijaOsasto', next);
    selectedKokoonpanijaId = null;
    if (next !== 'listotus') clearPackingListMode();
    if (next === 'saha' || next === 'hitsaus' || next === 'maalaamo') clearSahauslistaMode();
    renderKokoonpanijaOsastoSwitch();
    setTuotantoNakyma('lista', { keepKetjuQueue: true });
}

function clearKetjuQueueFilter() {
    if (!ketjuQueueFilter) {
        syncKetjuQueueFilterBar();
        return;
    }
    ketjuQueueFilter.showAll = !ketjuQueueFilter.showAll;
    loadMittatView();
}

function returnToTuotantoketju() {
    ketjuPaketitReturn = false;
    setTuotantoNakyma('tuotantoketju');
}

function syncKetjuPaketitBar() {
    const bar = document.getElementById('ketjuPaketitBackBar');
    if (!bar) return;
    bar.hidden = !ketjuPaketitReturn;
}

function openKetjuPaketit() {
    if (window.Tuotantoketju && typeof Tuotantoketju.close === 'function') Tuotantoketju.close();
    ketjuPaketitReturn = true;
    switchView('paketit', { keepKetjuPaketit: true });
}

function collectVisibleProductionItems(filterJobNumber) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
    const hiddenMitatItems = JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}');
    const items = [];
    Object.keys(mittatData).forEach((jobNumber) => {
        if (filterJobNumber && jobNumber !== filterJobNumber) return;
        if (isJobFullyPacked(jobNumber)) return;
        const jobData = mittatData[jobNumber] || {};
        Object.keys(jobData).forEach((itemName) => {
            const key = `${jobNumber}-${itemName}`;
            if (hiddenMitatItems[key] || packedMitat[key]) return;
            items.push({ key, jobNumber, item: jobData[itemName] });
        });
    });
    return items;
}

function classifyProductionItem(item) {
    const calc = String(item?.calculator || '');
    if (calc === 'verkko-ovi' || calc.startsWith('verkko-ovi')) return 'verkko-ovi';
    if (calc === 'verkko-seina' || calc.startsWith('verkko-seina')) return 'verkkoseina';
    if (calc.includes('ikkuna')) return 'ikkuna';
    if (itemUsesPystypaneli(item, item?.inputsHistory, item?.inputs)) return 'paneliovi';
    return 'ovi';
}

function collectItemCalculators(item) {
    const calcs = [];
    if (item?.calculator) calcs.push(item.calculator);
    if (item?.inputs?.calculator) calcs.push(item.inputs.calculator);
    (item?.inputsHistory || []).forEach((entry) => {
        if (entry?.calculator) calcs.push(entry.calculator);
    });
    return calcs;
}

function itemHasDoorAndWindow(item) {
    const calcs = collectItemCalculators(item);
    const hasDoor = calcs.some((calc) => {
        const s = String(calc || '');
        return s.includes('kayntiovi') || s.includes('pariovi') || s === 'verkko-ovi' || s.startsWith('verkko-ovi');
    });
    const hasWindow = calcs.some((calc) => String(calc || '').includes('ikkuna'));
    return hasDoor && hasWindow;
}

function lapivientiColumn(item) {
    if (itemHasDoorAndWindow(item)) return 'ovi';
    const type = classifyProductionItem(item);
    if (type === 'ikkuna' || type === 'verkkoseina') return 'ikkuna';
    return 'ovi';
}

function lapivientiItemNameFromEvent(event) {
    const jobNumber = String(event?.jobNumber || '');
    const itemKey = String(event?.itemKey || '');
    const prefix = `${jobNumber}-`;
    if (!jobNumber || !itemKey.startsWith(prefix)) return '';
    return itemKey.slice(prefix.length);
}

function lapivientiDayKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function isLapivientiDayKey(dayKey) {
    const match = String(dayKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function getLapivientiEvents() {
    const raw = JSON.parse(localStorage.getItem('lapivientiEvents') || '[]');
    return Array.isArray(raw) ? raw.filter((event) => event && typeof event === 'object' && event.itemKey) : [];
}

function saveLapivientiEvents(events) {
    localStorage.setItem('lapivientiEvents', JSON.stringify(events));
}

function recordLapivientiEvent(checkKey, jobNumber, item) {
    const events = getLapivientiEvents().filter((event) => event.itemKey !== checkKey);
    const selected = selectedKokoonpanijaId
        ? getKokoonpanijat().find((user) => user.id === selectedKokoonpanijaId)
        : null;
    const event = {
        itemKey: checkKey,
        jobNumber: String(jobNumber),
        userId: selected ? selected.id : null,
        userName: selected ? selected.name : 'tuntematon',
        dayKey: lapivientiDayKey(),
        column: lapivientiColumn(item),
        unitCount: parseItemUnitCount(item) || 0,
        at: Date.now()
    };
    events.push(event);
    saveLapivientiEvents(events);
    enqueueLapivientiOp({ type: 'upsert', event });
}

function renameLapivientiTekija(itemKeys, userName) {
    const name = String(userName || '').trim();
    const keySet = new Set((itemKeys || []).map((key) => String(key)));
    if (!name || !keySet.size) return;
    const events = getLapivientiEvents();
    let changed = false;
    events.forEach((event) => {
        if (!keySet.has(event.itemKey)) return;
        if (event.userName === name && !event.userId) return;
        event.userId = null;
        event.userName = name;
        changed = true;
    });
    if (!changed) return;
    saveLapivientiEvents(events);
    enqueueLapivientiOp({ type: 'tekija', itemKeys: [...keySet], userName: name });
    loadMittatView();
}

function updateLapivientiEventDay(itemKeys, dayKey) {
    const nextDay = String(dayKey || '');
    const keySet = new Set((itemKeys || []).map((key) => String(key)));
    if (!keySet.size || !isLapivientiDayKey(nextDay)) return;
    if (dayKeySortValue(nextDay) > dayKeySortValue(lapivientiDayKey())) return;
    const events = getLapivientiEvents();
    let changed = false;
    events.forEach((event) => {
        if (!keySet.has(event.itemKey)) return;
        if (event.dayKey === nextDay) return;
        event.dayKey = nextDay;
        changed = true;
    });
    if (!changed) return;
    saveLapivientiEvents(events);
    enqueueLapivientiOp({ type: 'day', itemKeys: [...keySet], dayKey: nextDay });
    loadMittatView();
}

function lapivientiJoinedNote(notes) {
    const unique = [];
    (notes || []).forEach((note) => {
        const text = String(note || '').trim();
        if (text && !unique.includes(text)) unique.push(text);
    });
    return unique.join(' / ');
}

function updateLapivientiEventNote(itemKeys, note) {
    const nextNote = String(note || '').trim();
    const keySet = new Set((itemKeys || []).map((key) => String(key)));
    if (!keySet.size) return;
    const events = getLapivientiEvents();
    let changed = false;
    events.forEach((event) => {
        if (!keySet.has(event.itemKey)) return;
        if (String(event.note || '').trim() === nextNote) return;
        event.note = nextNote;
        changed = true;
    });
    if (!changed) return;
    saveLapivientiEvents(events);
    enqueueLapivientiOp({ type: 'note', itemKeys: [...keySet], note: nextNote });
    loadMittatView();
}

function updateLapivientiEventUnitCount(checkKey, unitCount) {
    const events = getLapivientiEvents();
    let changed = false;
    events.forEach((event) => {
        if (event.itemKey !== checkKey) return;
        event.unitCount = unitCount;
        changed = true;
    });
    if (changed) {
        saveLapivientiEvents(events);
        enqueueLapivientiOp({ type: 'unit', itemKey: checkKey, unitCount });
    }
}

function removeLapivientiEvent(checkKey) {
    const events = getLapivientiEvents();
    const next = events.filter((event) => event.itemKey !== checkKey);
    if (next.length !== events.length) {
        saveLapivientiEvents(next);
        enqueueLapivientiOp({ type: 'remove', itemKey: checkKey });
    }
}

function remapLapivientiItemKey(oldKey, newKey, newJobNumber) {
    const events = getLapivientiEvents();
    let changed = false;
    events.forEach((event) => {
        if (event.itemKey !== oldKey) return;
        event.itemKey = newKey;
        if (newJobNumber != null) event.jobNumber = String(newJobNumber);
        changed = true;
    });
    if (changed) {
        saveLapivientiEvents(events);
        enqueueLapivientiOp({
            type: 'remap',
            oldKey,
            newKey,
            jobNumber: newJobNumber != null ? String(newJobNumber) : null
        });
    }
}

function remapLapivientiJob(fromJob, toJob, itemNames) {
    (itemNames || []).forEach((itemName) => {
        remapLapivientiItemKey(`${fromJob}-${itemName}`, `${toJob}-${itemName}`, toJob);
    });
}

function deleteLapivientiForJob(jobNumber) {
    const events = getLapivientiEvents();
    const next = events.filter((event) => String(event.jobNumber) !== String(jobNumber));
    if (next.length !== events.length) {
        saveLapivientiEvents(next);
        enqueueLapivientiOp({ type: 'deleteJob', jobNumber: String(jobNumber) });
    }
}

function forgetKoeLapivientiEvents() {
    if (typeof isKuormaKoeJob !== 'function') return;
    const jobs = new Set();
    getLapivientiEvents().forEach((event) => {
        if (isKuormaKoeJob(event.jobNumber)) jobs.add(String(event.jobNumber));
    });
    jobs.forEach((jobNumber) => deleteLapivientiForJob(jobNumber));
}

function normalizeLapivientiEvent(event) {
    if (!event || typeof event !== 'object') return null;
    const itemKey = String(event.itemKey || '');
    const jobNumber = String(event.jobNumber || '');
    if (!itemKey || !jobNumber) return null;
    const at = Number(event.at);
    return {
        itemKey,
        jobNumber,
        userId: event.userId ? String(event.userId) : null,
        userName: String(event.userName || 'tuntematon'),
        dayKey: String(event.dayKey || ''),
        column: event.column === 'ikkuna' ? 'ikkuna' : 'ovi',
        unitCount: Math.max(0, Math.floor(Number(event.unitCount) || 0)),
        note: String(event.note || '').trim(),
        at: Number.isFinite(at) && at > 0 ? at : 0
    };
}

function normalizeLapivientiEvents(raw) {
    const byKey = new Map();
    (Array.isArray(raw) ? raw : []).forEach((event) => {
        const normalized = normalizeLapivientiEvent(event);
        if (normalized) byKey.set(normalized.itemKey, normalized);
    });
    return [...byKey.values()];
}

function lapivientiEventsKey(events) {
    return JSON.stringify((events || []).map((event) => [
        event.itemKey,
        event.jobNumber,
        event.userId || '',
        event.userName,
        event.dayKey,
        event.column,
        event.unitCount,
        event.note || '',
        event.at
    ].join('\t')));
}

function applyLapivientiOp(events, op) {
    const list = (events || []).slice();
    if (!op || !op.type) return list;
    if (op.type === 'upsert') {
        const event = normalizeLapivientiEvent(op.event);
        if (!event) return list;
        const index = list.findIndex((row) => row.itemKey === event.itemKey);
        if (index >= 0) list[index] = event;
        else list.push(event);
        return list;
    }
    if (op.type === 'unit') {
        const unitCount = Math.max(0, Math.floor(Number(op.unitCount) || 0));
        return list.map((row) => (row.itemKey === op.itemKey ? { ...row, unitCount } : row));
    }
    if (op.type === 'remove') {
        return list.filter((row) => row.itemKey !== op.itemKey);
    }
    if (op.type === 'remap') {
        return list.map((row) => {
            if (row.itemKey !== op.oldKey) return row;
            const next = { ...row, itemKey: String(op.newKey || row.itemKey) };
            if (op.jobNumber != null) next.jobNumber = String(op.jobNumber);
            return next;
        });
    }
    if (op.type === 'deleteJob') {
        return list.filter((row) => String(row.jobNumber) !== String(op.jobNumber));
    }
    if (op.type === 'tekija') {
        const keys = new Set((Array.isArray(op.itemKeys) ? op.itemKeys : []).map((key) => String(key)));
        const userName = String(op.userName || '').trim();
        if (!userName || !keys.size) return list;
        return list.map((row) => (keys.has(row.itemKey) ? { ...row, userId: null, userName } : row));
    }
    if (op.type === 'day') {
        const keys = new Set((Array.isArray(op.itemKeys) ? op.itemKeys : []).map((key) => String(key)));
        const dayKey = String(op.dayKey || '');
        if (!keys.size || !isLapivientiDayKey(dayKey)) return list;
        if (dayKeySortValue(dayKey) > dayKeySortValue(lapivientiDayKey())) return list;
        return list.map((row) => (keys.has(row.itemKey) ? { ...row, dayKey } : row));
    }
    if (op.type === 'note') {
        const keys = new Set((Array.isArray(op.itemKeys) ? op.itemKeys : []).map((key) => String(key)));
        const note = String(op.note || '').trim();
        if (!keys.size) return list;
        return list.map((row) => (keys.has(row.itemKey) ? { ...row, note } : row));
    }
    return list;
}

function applyLapivientiEventsToLocal(events) {
    lapivientiApplyingRemote = true;
    try {
        localStorage.setItem('lapivientiEvents', JSON.stringify(events));
    } finally {
        lapivientiApplyingRemote = false;
    }
}

function refreshLapivientiViewIfOpen() {
    const mittatView = document.getElementById('mittatView');
    if (mittatView && !mittatView.classList.contains('d-none')) {
        loadMittatView();
    }
}

function handleLapivientiSnapshot(docSnapshot) {
    const remote = docSnapshot && docSnapshot.exists()
        ? normalizeLapivientiEvents(docSnapshot.data().events)
        : [];
    if (!remote.length) {
        const wasReady = lapivientiCloudReady;
        lapivientiCloudReady = false;
        lapivientiLoaded = true;
        if (wasReady) refreshLapivientiViewIfOpen();
        return;
    }
    const busy = lapivientiPendingOps.length > 0 || lapivientiSyncing;
    const localKey = lapivientiEventsKey(normalizeLapivientiEvents(getLapivientiEvents()));
    const same = lapivientiEventsKey(remote) === localKey;
    if (!same && !busy) applyLapivientiEventsToLocal(remote);
    const becameReady = !lapivientiCloudReady;
    lapivientiCloudReady = true;
    lapivientiLoaded = true;
    if (busy) queueLapivientiSync();
    if (becameReady || (!same && !busy)) refreshLapivientiViewIfOpen();
}

function enqueueLapivientiOp(op) {
    if (lapivientiApplyingRemote || !lapivientiCloudReady) return;
    lapivientiPendingOps.push(op);
    lapivientiSyncAttempts = 0;
    queueLapivientiSync();
}

function queueLapivientiSync() {
    if (lapivientiApplyingRemote || lapivientiSyncQueued || lapivientiSyncing) return;
    if (!lapivientiPendingOps.length) return;
    lapivientiSyncQueued = true;
    queueMicrotask(() => {
        lapivientiSyncQueued = false;
        void syncLapivientiOpsToFirestore();
    });
}

async function syncLapivientiOpsToFirestore() {
    if (lapivientiApplyingRemote || lapivientiSyncing || !lapivientiLoaded || !lapivientiCloudReady) return;
    if (!window.firebase || !window.firebase.db || !currentUser || !window.firebase.runTransaction) return;
    if (!lapivientiPendingOps.length) return;
    const ops = lapivientiPendingOps.splice(0);
    lapivientiSyncing = true;
    let remoteEmpty = false;
    let writtenEvents = null;
    let flushFollowers = false;
    try {
        const { db, doc, runTransaction, serverTimestamp } = window.firebase;
        const ref = doc(db, 'mitatState', 'lapivienti');
        await runTransaction(db, async (tx) => {
            remoteEmpty = false;
            writtenEvents = null;
            const snap = await tx.get(ref);
            const remote = snap.exists() ? normalizeLapivientiEvents(snap.data().events) : [];
            if (!remote.length) {
                remoteEmpty = true;
                return;
            }
            let events = remote;
            ops.forEach((op) => {
                events = applyLapivientiOp(events, op);
            });
            writtenEvents = events;
            tx.set(ref, {
                events,
                updatedBy: currentUser.email,
                updatedAt: serverTimestamp()
            });
        });
        if (remoteEmpty) {
            lapivientiPendingOps = ops.concat(lapivientiPendingOps);
            return;
        }
        lapivientiSyncAttempts = 0;
        flushFollowers = true;
        if (writtenEvents) {
            const same = lapivientiEventsKey(writtenEvents) === lapivientiEventsKey(normalizeLapivientiEvents(getLapivientiEvents()));
            if (!same) {
                applyLapivientiEventsToLocal(writtenEvents);
                refreshLapivientiViewIfOpen();
            }
        }
    } catch (error) {
        lapivientiPendingOps = ops.concat(lapivientiPendingOps);
        lapivientiSyncAttempts += 1;
        console.error('❌ Läpivienti-synkka epäonnistui:', error);
        if (lapivientiSyncAttempts <= 3 && lapivientiCloudReady) {
            setTimeout(() => queueLapivientiSync(), 500 * lapivientiSyncAttempts);
        }
    } finally {
        lapivientiSyncing = false;
    }
    if (flushFollowers && lapivientiPendingOps.length) queueLapivientiSync();
}

function lapivientiTekijaName(event) {
    if (event.userId) {
        const current = getKokoonpanijat().find((user) => user.id === event.userId);
        if (current?.name) return current.name;
    }
    return event.userName || 'tuntematon';
}

function dayKeyToFinnishDate(dayKey) {
    const parts = String(dayKey || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return String(dayKey || '');
    return formatFinnishDate(new Date(parts[0], parts[1] - 1, parts[2]));
}

function dayKeySortValue(dayKey) {
    const parts = String(dayKey || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return Number.POSITIVE_INFINITY;
    return parts[0] * 10000 + parts[1] * 100 + parts[2];
}

function dateToIsoWeekKey(date) {
    const tmp = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = tmp.getUTCDay() || 7;
    tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((tmp - yearStart) / 86400000) + 1) / 7);
    return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function dayKeyToIsoWeekKey(dayKey) {
    const parts = String(dayKey || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return '';
    return dateToIsoWeekKey(new Date(parts[0], parts[1] - 1, parts[2]));
}

function currentIsoWeekKey() {
    return dateToIsoWeekKey(new Date());
}

function parseIsoWeekKey(weekKey) {
    const match = String(weekKey || '').match(/^(\d{4})-W(\d{2})$/);
    if (!match) return null;
    return { year: Number(match[1]), week: Number(match[2]) };
}

function formatIsoWeekLabel(weekKey) {
    const parsed = parseIsoWeekKey(weekKey);
    if (!parsed) return String(weekKey || '');
    return `vko ${parsed.week} / ${parsed.year}`;
}

function shiftIsoWeekKey(weekKey, delta) {
    const parsed = parseIsoWeekKey(weekKey);
    if (!parsed) return weekKey;
    const jan4 = new Date(Date.UTC(parsed.year, 0, 4));
    const jan4Day = jan4.getUTCDay() || 7;
    const thursday = new Date(jan4);
    thursday.setUTCDate(jan4.getUTCDate() - jan4Day + 4 + (parsed.week - 1 + Number(delta || 0)) * 7);
    return dateToIsoWeekKey(new Date(thursday.getUTCFullYear(), thursday.getUTCMonth(), thursday.getUTCDate()));
}

function resolveLapivientiWeek() {
    return selectedLapivientiWeek || currentIsoWeekKey();
}

function collectLapivientiWeekKeys(extraWeekKey) {
    const weeks = new Set();
    getLapivientiEvents().forEach((event) => {
        const key = dayKeyToIsoWeekKey(event.dayKey);
        if (key) weeks.add(key);
    });
    if (extraWeekKey) weeks.add(extraWeekKey);
    return [...weeks].sort().reverse();
}

function changeLapivientiWeek(weekKey) {
    const parsed = parseIsoWeekKey(weekKey);
    if (!parsed) return;
    selectedLapivientiWeek = `${parsed.year}-W${String(parsed.week).padStart(2, '0')}`;
    loadMittatView();
}

function shiftLapivientiWeek(delta) {
    changeLapivientiWeek(shiftIsoWeekKey(resolveLapivientiWeek(), delta));
}

function toggleLapivientiIdentifiers() {
    lapivientiShowIdentifiers = !lapivientiShowIdentifiers;
    loadMittatView();
}

function lapivientiEventAt(event) {
    const at = Number(event?.at);
    return Number.isFinite(at) && at > 0 ? at : null;
}

function aggregateLapivientiRows(weekKey) {
    const grouped = new Map();
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    getLapivientiEvents().forEach((event) => {
        if (isKuormaKoeJob(event.jobNumber)) return;
        if (dayKeyToIsoWeekKey(event.dayKey) !== weekKey) return;
        const userName = lapivientiTekijaName(event);
        const key = `${event.dayKey}|${event.jobNumber}|${userName}`;
        const at = lapivientiEventAt(event);
        if (!grouped.has(key)) {
            grouped.set(key, {
                dayKey: event.dayKey,
                jobNumber: event.jobNumber,
                userName,
                itemKeys: [],
                ovi: 0,
                ikkuna: 0,
                oviYksikot: 0,
                ikkunaYksikot: 0,
                notes: [],
                firstAt: at
            });
        } else if (at != null) {
            const row = grouped.get(key);
            if (row.firstAt == null || at < row.firstAt) row.firstAt = at;
        }
        const row = grouped.get(key);
        row.itemKeys.push(event.itemKey);
        row.notes.push(event.note);
        const itemName = lapivientiItemNameFromEvent(event);
        const liveItem = itemName ? mittatData[event.jobNumber]?.[itemName] : null;
        const column = liveItem ? lapivientiColumn(liveItem) : event.column;
        const units = Number(event.unitCount) || 0;
        if (column === 'ikkuna') {
            row.ikkuna += 1;
            row.ikkunaYksikot += units;
        } else {
            row.ovi += 1;
            row.oviYksikot += units;
        }
    });
    const rows = [...grouped.values()];
    rows.forEach((row) => {
        row.note = lapivientiJoinedNote(row.notes);
        delete row.notes;
    });
    return rows.sort((a, b) => {
        const aDay = dayKeySortValue(a.dayKey);
        const bDay = dayKeySortValue(b.dayKey);
        if (aDay !== bDay) return aDay - bDay;
        const aAt = a.firstAt == null ? Number.POSITIVE_INFINITY : a.firstAt;
        const bAt = b.firstAt == null ? Number.POSITIVE_INFINITY : b.firstAt;
        if (aAt !== bAt) return aAt - bAt;
        const jobCmp = String(a.jobNumber).localeCompare(String(b.jobNumber), 'fi', { numeric: true, sensitivity: 'base' });
        if (jobCmp !== 0) return jobCmp;
        return String(a.userName).localeCompare(String(b.userName), 'fi', { sensitivity: 'base' });
    });
}

function listLapivientiDetailRows(weekKey) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const rows = [];
    getLapivientiEvents().forEach((event) => {
        if (isKuormaKoeJob(event.jobNumber)) return;
        if (dayKeyToIsoWeekKey(event.dayKey) !== weekKey) return;
        const itemName = lapivientiItemNameFromEvent(event);
        const liveItem = itemName ? mittatData[event.jobNumber]?.[itemName] : null;
        const column = liveItem ? lapivientiColumn(liveItem) : event.column;
        const units = Number(event.unitCount) || 0;
        const isWindow = column === 'ikkuna';
        rows.push({
            dayKey: event.dayKey,
            jobNumber: event.jobNumber,
            itemKey: event.itemKey,
            itemName,
            userName: lapivientiTekijaName(event),
            ovi: isWindow ? 0 : 1,
            ikkuna: isWindow ? 1 : 0,
            oviYksikot: isWindow ? 0 : units,
            ikkunaYksikot: isWindow ? units : 0,
            note: String(event.note || '').trim(),
            at: lapivientiEventAt(event)
        });
    });
    return rows.sort((a, b) => {
        const aDay = dayKeySortValue(a.dayKey);
        const bDay = dayKeySortValue(b.dayKey);
        if (aDay !== bDay) return aDay - bDay;
        const aAt = a.at == null ? Number.POSITIVE_INFINITY : a.at;
        const bAt = b.at == null ? Number.POSITIVE_INFINITY : b.at;
        if (aAt !== bAt) return aAt - bAt;
        const jobCmp = String(a.jobNumber).localeCompare(String(b.jobNumber), 'fi', { numeric: true, sensitivity: 'base' });
        if (jobCmp !== 0) return jobCmp;
        const nameCmp = String(a.itemName).localeCompare(String(b.itemName), 'fi', { numeric: true, sensitivity: 'base' });
        if (nameCmp !== 0) return nameCmp;
        return String(a.userName).localeCompare(String(b.userName), 'fi', { sensitivity: 'base' });
    });
}

function buildLapivientiTableHtml() {
    forgetKoeLapivientiEvents();
    const showIds = lapivientiShowIdentifiers;
    const weekKey = resolveLapivientiWeek();
    const weeks = collectLapivientiWeekKeys(weekKey);
    const rows = showIds ? listLapivientiDetailRows(weekKey) : aggregateLapivientiRows(weekKey);
    const labelColspan = showIds ? 4 : 3;
    const emptyColspan = showIds ? 9 : 8;
    let html = `<div class="lapivienti-wrap${showIds ? ' is-identifiers' : ''}">`;
    html += '<div class="lapivienti-header">';
    html += '<h3 class="lapivienti-heading">Läpivienti</h3>';
    html += '<div class="lapivienti-week-controls">';
    html += `<button type="button" class="lapivienti-identifiers-btn" onclick="toggleLapivientiIdentifiers()" aria-pressed="${showIds ? 'true' : 'false'}">${showIds ? 'piilota yksilöintitunnus' : 'näytä yksilöintitunnukset'}</button>`;
    html += '<button type="button" class="lapivienti-week-btn" onclick="shiftLapivientiWeek(-1)" aria-label="Edellinen viikko">‹</button>';
    html += `<select id="lapivientiWeekSelect" class="lapivienti-week-select" onchange="changeLapivientiWeek(this.value)" aria-label="Viikko">`;
    weeks.forEach((week) => {
        const selected = week === weekKey ? ' selected' : '';
        html += `<option value="${escapeHtmlText(week)}"${selected}>${escapeHtmlText(formatIsoWeekLabel(week))}</option>`;
    });
    html += '</select>';
    html += '<button type="button" class="lapivienti-week-btn" onclick="shiftLapivientiWeek(1)" aria-label="Seuraava viikko">›</button>';
    html += '</div></div>';
    html += '<table class="lapivienti-table"><thead><tr>';
    html += '<th scope="col">pvm:</th>';
    html += '<th scope="col">työnro:</th>';
    if (showIds) html += '<th scope="col">yksilöintitunnus:</th>';
    html += '<th scope="col">tekijä:</th>';
    html += '<th scope="col">ovi kpl:</th>';
    html += '<th scope="col">yksiköt:</th>';
    html += '<th scope="col">ikkuna kpl:</th>';
    html += '<th scope="col">yksiköt:</th>';
    html += '<th scope="col">Huom.</th>';
    html += '</tr></thead><tbody>';
    if (rows.length === 0) {
        html += `<tr><td colspan="${emptyColspan}" class="lapivienti-empty">Ei merkittyjä tuotteita tällä viikolla.</td></tr>`;
    } else {
        rows.forEach((row) => {
            html += '<tr>';
            html += `<td>${lapivientiPvmInputHtml(row.dayKey, showIds ? [row.itemKey] : row.itemKeys)}</td>`;
            html += `<td>${escapeHtmlText(row.jobNumber)}</td>`;
            if (showIds) html += `<td>${escapeHtmlText(row.itemName)}</td>`;
            html += `<td>${lapivientiTekijaInputHtml(row.userName, showIds ? [row.itemKey] : row.itemKeys)}</td>`;
            html += `<td class="lapivienti-num">${row.ovi ? row.ovi : ''}</td>`;
            html += `<td class="lapivienti-num">${row.oviYksikot ? row.oviYksikot : ''}</td>`;
            html += `<td class="lapivienti-num">${row.ikkuna ? row.ikkuna : ''}</td>`;
            html += `<td class="lapivienti-num">${row.ikkunaYksikot ? row.ikkunaYksikot : ''}</td>`;
            html += `<td>${lapivientiHuomioInputHtml(row.note, showIds ? [row.itemKey] : row.itemKeys)}</td>`;
            html += '</tr>';
        });
    }
    const oviTotal = rows.reduce((sum, row) => sum + (Number(row.ovi) || 0), 0);
    const oviYksikotTotal = rows.reduce((sum, row) => sum + (Number(row.oviYksikot) || 0), 0);
    const ikkunaTotal = rows.reduce((sum, row) => sum + (Number(row.ikkuna) || 0), 0);
    const ikkunaYksikotTotal = rows.reduce((sum, row) => sum + (Number(row.ikkunaYksikot) || 0), 0);
    html += '</tbody><tfoot><tr>';
    html += `<th scope="row" colspan="${labelColspan}">yhteensä</th>`;
    html += `<td class="lapivienti-num">${oviTotal}</td>`;
    html += `<td class="lapivienti-num">${oviYksikotTotal}</td>`;
    html += `<td class="lapivienti-num">${ikkunaTotal}</td>`;
    html += `<td class="lapivienti-num">${ikkunaYksikotTotal}</td>`;
    html += '<td></td>';
    html += '</tr></tfoot></table>';
    html += '<div class="lapivienti-actions">';
    html += '<button type="button" class="btn btn-outline-secondary btn-sm lapivienti-copy-btn" onclick="copyLapivientiTable(this)">Kopioi</button>';
    html += '</div></div>';
    return html;
}

function lapivientiHuomioInputHtml(note, itemKeys) {
    const text = String(note || '');
    const keys = JSON.stringify(Array.isArray(itemKeys) ? itemKeys : []);
    return `<input type="text" class="lapivienti-huomio-input" value="${escapeHtmlText(text)}" data-original-note="${escapeHtmlText(text)}" data-lapivienti-keys="${escapeHtmlText(keys)}" aria-label="Huom." onblur="commitLapivientiNote(this)" onkeydown="onLapivientiNoteKeydown(event, this)">`;
}

function onLapivientiNoteKeydown(event, input) {
    if (!event || !input) return;
    if (event.key === 'Enter') {
        event.preventDefault();
        input.blur();
        return;
    }
    if (event.key !== 'Escape') return;
    event.preventDefault();
    input.dataset.skipCommit = '1';
    input.value = input.dataset.originalNote || '';
    input.blur();
}

function commitLapivientiNote(input) {
    if (!input) return;
    if (input.dataset.skipCommit === '1') {
        delete input.dataset.skipCommit;
        return;
    }
    const nextNote = String(input.value || '').trim();
    const previous = String(input.dataset.originalNote || '');
    if (nextNote === previous) {
        input.value = previous;
        return;
    }
    let keys = [];
    try {
        keys = JSON.parse(input.getAttribute('data-lapivienti-keys') || '[]');
    } catch (error) {
        input.value = previous;
        return;
    }
    if (!Array.isArray(keys) || !keys.length) {
        input.value = previous;
        return;
    }
    updateLapivientiEventNote(keys, nextNote);
}

function lapivientiPvmInputHtml(dayKey, itemKeys) {
    const day = String(dayKey || '');
    const keys = JSON.stringify(Array.isArray(itemKeys) ? itemKeys : []);
    const max = lapivientiDayKey();
    return `<input type="date" class="lapivienti-pvm-input" value="${escapeHtmlText(day)}" max="${escapeHtmlText(max)}" data-original-day="${escapeHtmlText(day)}" data-lapivienti-keys="${escapeHtmlText(keys)}" aria-label="Päivämäärä" onchange="commitLapivientiDay(this)" onkeydown="onLapivientiPvmKeydown(event, this)">`;
}

function onLapivientiPvmKeydown(event, input) {
    if (!event || !input) return;
    if (event.key === 'Enter') {
        event.preventDefault();
        commitLapivientiDay(input);
        return;
    }
    if (event.key !== 'Escape') return;
    event.preventDefault();
    input.value = input.dataset.originalDay || '';
}

function commitLapivientiDay(input) {
    if (!input) return;
    const nextDay = String(input.value || '');
    const previous = String(input.dataset.originalDay || '');
    if (!nextDay || nextDay === previous || !isLapivientiDayKey(nextDay) || dayKeySortValue(nextDay) > dayKeySortValue(lapivientiDayKey())) {
        input.value = previous;
        return;
    }
    let keys = [];
    try {
        keys = JSON.parse(input.getAttribute('data-lapivienti-keys') || '[]');
    } catch (error) {
        input.value = previous;
        return;
    }
    if (!Array.isArray(keys) || !keys.length) {
        input.value = previous;
        return;
    }
    updateLapivientiEventDay(keys, nextDay);
}

function lapivientiTekijaInputHtml(userName, itemKeys) {
    const name = String(userName || '');
    const keys = JSON.stringify(Array.isArray(itemKeys) ? itemKeys : []);
    return `<input type="text" class="lapivienti-tekija-input" value="${escapeHtmlText(name)}" data-original-name="${escapeHtmlText(name)}" data-lapivienti-keys="${escapeHtmlText(keys)}" aria-label="Tekijä" onblur="commitLapivientiTekija(this)" onkeydown="onLapivientiTekijaKeydown(event, this)">`;
}

function onLapivientiTekijaKeydown(event, input) {
    if (!event || !input) return;
    if (event.key === 'Enter') {
        event.preventDefault();
        input.blur();
        return;
    }
    if (event.key !== 'Escape') return;
    event.preventDefault();
    input.dataset.skipCommit = '1';
    input.value = input.dataset.originalName || '';
    input.blur();
}

function commitLapivientiTekija(input) {
    if (!input) return;
    if (input.dataset.skipCommit === '1') {
        delete input.dataset.skipCommit;
        return;
    }
    const nextName = String(input.value || '').trim();
    const previous = String(input.dataset.originalName || '');
    if (!nextName || nextName === previous) {
        input.value = previous;
        return;
    }
    let keys = [];
    try {
        keys = JSON.parse(input.getAttribute('data-lapivienti-keys') || '[]');
    } catch (error) {
        input.value = previous;
        return;
    }
    if (!Array.isArray(keys) || !keys.length) {
        input.value = previous;
        return;
    }
    renameLapivientiTekija(keys, nextName);
}

function lapivientiTsvCell(value) {
    return String(value ?? '').replace(/\t/g, ' ').replace(/\r?\n/g, ' ');
}

function buildLapivientiTsv(rows, showIds) {
    const header = showIds
        ? 'pvm:\ttyönro:\tyksilöintitunnus:\ttekijä:\tovi kpl:\tyksiköt:\tikkuna kpl:\tyksiköt:\tHuom.'
        : 'pvm:\ttyönro:\ttekijä:\tovi kpl:\tyksiköt:\tikkuna kpl:\tyksiköt:\tHuom.';
    const lines = [header];
    (rows || []).forEach((row) => {
        const cells = [
            dayKeyToFinnishDate(row.dayKey),
            row.jobNumber
        ];
        if (showIds) cells.push(row.itemName);
        cells.push(
            row.userName,
            row.ovi ? String(row.ovi) : '',
            row.oviYksikot ? String(row.oviYksikot) : '',
            row.ikkuna ? String(row.ikkuna) : '',
            row.ikkunaYksikot ? String(row.ikkunaYksikot) : '',
            row.note || ''
        );
        lines.push(cells.map(lapivientiTsvCell).join('\t'));
    });
    const oviTotal = (rows || []).reduce((sum, row) => sum + (Number(row.ovi) || 0), 0);
    const oviYksikotTotal = (rows || []).reduce((sum, row) => sum + (Number(row.oviYksikot) || 0), 0);
    const ikkunaTotal = (rows || []).reduce((sum, row) => sum + (Number(row.ikkuna) || 0), 0);
    const ikkunaYksikotTotal = (rows || []).reduce((sum, row) => sum + (Number(row.ikkunaYksikot) || 0), 0);
    const totalCells = ['yhteensä', ''];
    if (showIds) totalCells.push('');
    totalCells.push('', String(oviTotal), String(oviYksikotTotal), String(ikkunaTotal), String(ikkunaYksikotTotal), '');
    lines.push(totalCells.join('\t'));
    return lines.join('\n');
}

async function copyLapivientiTable(btn) {
    const weekKey = resolveLapivientiWeek();
    const rows = lapivientiShowIdentifiers
        ? listLapivientiDetailRows(weekKey)
        : aggregateLapivientiRows(weekKey);
    try {
        await copyPakettiTextToClipboard(buildLapivientiTsv(rows, lapivientiShowIdentifiers));
        flashPakettiCopyButton(btn);
    } catch (error) {
        showToast('Kopiointi epäonnistui.', 'error');
    }
}

function formatLasilistaMeters(mm) {
    const meters = Number(mm) / 1000;
    if (!Number.isFinite(meters) || meters <= 0) return '0';
    const rounded = Math.round(meters * 10) / 10;
    return rounded.toLocaleString('fi-FI', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
}

const MAALI_VARASTO_KEY = 'maaliVarasto';

function collapsePaintName(name) {
    return String(name || '').trim().replace(/\s+/g, ' ').toLocaleUpperCase('fi');
}

function paintNameKey(name) {
    return collapsePaintName(name).toLocaleLowerCase('fi');
}

function paintMatchesQuery(name, query) {
    const needle = paintNameKey(query).replace(/\s+/g, '');
    if (!needle) return true;
    return paintNameKey(name).replace(/\s+/g, '').includes(needle);
}

const PAINT_BOX_KG = 20;

function formatPaintBoxAmount(kg, name) {
    const totalKg = Math.max(0, Math.round(Number(kg) || 0));
    const boxKg = paintBoxKg(name);
    const boxes = boxKg > 0 ? totalKg / boxKg : 0;
    const exactOne = Math.abs(boxes - 1) < 1e-9;
    const label = exactOne
        ? '1 laatikko'
        : `${boxes.toLocaleString('fi-FI', { maximumFractionDigits: 2, minimumFractionDigits: 0 })} laatikkoa`;
    return `${label} - ${totalKg}kg`;
}

function formatPaintStockAmount(kg, name) {
    const brand = paintCardStored(name).brand.toLocaleLowerCase('fi');
    return `(${brand}) ${formatPaintBoxAmount(kg, name)}`;
}

function formatPaintSignedAmount(deltaKg, name) {
    const amount = Math.trunc(Number(deltaKg) || 0);
    const sign = amount < 0 ? '−' : '+';
    return `${sign}${formatPaintBoxAmount(Math.abs(amount), name)}`;
}

function formatPaintBoxCount(count, name) {
    const boxes = Math.trunc(Number(count) || 0);
    return formatPaintStockAmount(boxes * paintBoxKg(name), name);
}

function paintCodeRank(name) {
    const code = collapsePaintName(name);
    const ral = code.match(/^RAL\s*(\d+)/);
    if (ral) {
        const num = parseInt(ral[1], 10);
        if (num >= 1 && num <= 9999) return { group: 0, num };
    }
    const rr = code.match(/^RR\s*(\d+)/);
    if (rr) {
        const num = parseInt(rr[1], 10);
        if (num >= 1 && num <= 99) return { group: 1, num };
    }
    return { group: 2, num: 0 };
}

function paintNameHasWord(code, word) {
    return ` ${code} `.includes(` ${word} `);
}

function paintFamily(code) {
    if (/^RAL(?:\s|\d|$)/.test(code)) return 'RAL';
    if (/^RR(?:\s|\d|$)/.test(code)) return 'RR';
    return '';
}

function paintFinishCode(code) {
    const hasMatta = paintNameHasWord(code, 'MATTA');
    const hasKiilto = paintNameHasWord(code, 'KIILTÄVÄ') || paintNameHasWord(code, 'KIILTAVA');
    if (hasMatta && hasKiilto) return '';
    if (hasKiilto) return 'QZ';
    if (hasMatta || paintFamily(code)) return 'QN';
    return '';
}

function paintSectionId(name) {
    const code = collapsePaintName(name);
    const family = paintFamily(code);
    const finish = paintFinishCode(code);
    if (family === 'RAL' && finish === 'QN') return 'ral-matta';
    if (family === 'RAL' && finish === 'QZ') return 'ral-kiilto';
    if (family === 'RR' && finish === 'QN') return 'rr-matta';
    if (family === 'RR' && finish === 'QZ') return 'rr-kiilto';
    return 'muu';
}

const PAINT_SECTIONS = [
    { id: 'ral-matta', label: 'RAL matta' },
    { id: 'ral-kiilto', label: 'RAL kiiltävä' },
    { id: 'rr-matta', label: 'RR matta' },
    { id: 'rr-kiilto', label: 'RR kiiltävä' },
    { id: 'muu', label: 'Luokittelemattomat' }
];

const MAALI_TUOTEKORTIT_KEY = 'maaliTuotekortit';

function parseMaaliTuotekortit(source) {
    const cards = {};
    if (!source || typeof source !== 'object' || Array.isArray(source)) return cards;
    Object.keys(source).forEach((rawKey) => {
        const key = paintNameKey(rawKey);
        const row = source[rawKey] || {};
        const boxKg = Math.floor(Number(row.boxKg));
        const orderBoxes = Math.floor(Number(row.orderBoxes));
        if (!key || !Number.isFinite(boxKg) || boxKg <= 0) return;
        cards[key] = {
            boxKg,
            brand: row.brand === 'Jotun' ? 'Jotun' : 'Teknos',
            orderBoxes: Number.isFinite(orderBoxes) && orderBoxes > 0 ? orderBoxes : 1
        };
    });
    return cards;
}

function loadMaaliTuotekortit() {
    try {
        return parseMaaliTuotekortit(JSON.parse(localStorage.getItem(MAALI_TUOTEKORTIT_KEY) || '{}'));
    } catch (error) {
        return {};
    }
}

function saveMaaliTuotekortit(cards) {
    localStorage.setItem(MAALI_TUOTEKORTIT_KEY, JSON.stringify(parseMaaliTuotekortit(cards)));
    queueMaaliVarastoSync();
}

function paintCardStored(name) {
    const key = paintNameKey(name);
    const row = key ? loadMaaliTuotekortit()[key] : null;
    return {
        boxKg: row && row.boxKg > 0 ? row.boxKg : PAINT_BOX_KG,
        brand: row && row.brand === 'Jotun' ? 'Jotun' : 'Teknos',
        orderBoxes: row && row.orderBoxes > 0 ? row.orderBoxes : 1
    };
}

function paintBoxKg(name) {
    return paintCardStored(name).boxKg;
}

function savePaintCard(name, card) {
    const key = paintNameKey(name);
    const boxKg = Math.floor(Number(card?.boxKg));
    const orderBoxes = Math.floor(Number(card?.orderBoxes));
    if (!key || !Number.isFinite(boxKg) || boxKg <= 0 || !Number.isFinite(orderBoxes) || orderBoxes <= 0) return;
    const cards = loadMaaliTuotekortit();
    cards[key] = {
        boxKg,
        brand: card.brand === 'Jotun' ? 'Jotun' : 'Teknos',
        orderBoxes
    };
    saveMaaliTuotekortit(cards);
}

function paintProductCard(name) {
    const code = collapsePaintName(name);
    const stored = paintCardStored(name);
    const family = paintFamily(code);
    const finish = paintFinishCode(code);
    return {
        nimi: code,
        vari: family || '—',
        pinta: finish || '—',
        boxKg: stored.boxKg,
        brand: stored.brand,
        orderBoxes: stored.orderBoxes
    };
}

function comparePaintStock(a, b) {
    const rankA = paintCodeRank(a.name);
    const rankB = paintCodeRank(b.name);
    if (rankA.group !== rankB.group) return rankA.group - rankB.group;
    if (rankA.num !== rankB.num) return rankA.num - rankB.num;
    return a.name.localeCompare(b.name, 'fi', { sensitivity: 'base', numeric: true });
}

function sortPaintStock(items) {
    return (items || []).slice().sort(comparePaintStock);
}

function paintStockKg(item) {
    const name = collapsePaintName(item?.name);
    if (!name) return 0;
    const kg = Number(item?.kg);
    if (Number.isFinite(kg) && kg > 0) return Math.round(kg);
    const count = Number(item?.count);
    if (!Number.isFinite(count) || count <= 0) return 0;
    return Math.round(count * paintBoxKg(name));
}

function normalizePaintStock(source) {
    const items = [];
    (Array.isArray(source) ? source : []).forEach((item) => {
        const name = collapsePaintName(item?.name);
        const kg = paintStockKg(item);
        if (!name || kg <= 0) return;
        const existing = items.find((row) => paintNameKey(row.name) === paintNameKey(name));
        if (existing) existing.kg += kg;
        else items.push({ name, kg });
    });
    items.sort((a, b) => a.name.localeCompare(b.name, 'fi', { sensitivity: 'base', numeric: true }));
    return items;
}

function loadMaaliVarasto() {
    try {
        const raw = JSON.parse(localStorage.getItem(MAALI_VARASTO_KEY) || 'null');
        return normalizePaintStock(raw?.items);
    } catch (error) {
        return [];
    }
}

function saveMaaliVarasto(items) {
    const clean = normalizePaintStock(items);
    localStorage.setItem(MAALI_VARASTO_KEY, JSON.stringify({ items: clean }));
    queueMaaliVarastoSync();
    return clean;
}

const MAALI_VARASTO_EVENTS_KEY = 'maaliVarastoEvents';

function paintEventKg(event) {
    const kg = Number(event?.deltaKg);
    if (Number.isFinite(kg) && kg !== 0) return Math.trunc(kg);
    const boxes = Math.trunc(Number(event?.delta));
    if (!boxes) return 0;
    return boxes * paintBoxKg(event?.name);
}

function parseMaaliVarastoEvents(source) {
    if (!Array.isArray(source)) return [];
    return source.map((event) => {
        const name = collapsePaintName(event?.name);
        const deltaKg = paintEventKg(Object.assign({}, event, { name }));
        if (!name || !deltaKg) return null;
        const at = Number(event?.at);
        const hasStoredKg = Number.isFinite(Number(event?.deltaKg)) && Number(event.deltaKg) !== 0;
        return {
            id: String(event?.id || `${at || Date.now()}`),
            name,
            deltaKg,
            delta: hasStoredKg ? 0 : Math.trunc(Number(event?.delta)),
            dayKey: event?.dayKey || lapivientiDayKey(new Date(Number.isFinite(at) ? at : Date.now())),
            at: Number.isFinite(at) && at > 0 ? at : Date.now(),
            balanceAfter: Math.max(0, Math.round(Number(event?.balanceAfter) || 0)),
            acked: deltaKg > 0 ? true : !!event?.acked,
            dismissed: deltaKg < 0 && !!event?.dismissed,
            orderOnly: deltaKg < 0 && !!event?.orderOnly
        };
    }).filter(Boolean);
}

function loadMaaliVarastoEvents() {
    try {
        return parseMaaliVarastoEvents(JSON.parse(localStorage.getItem(MAALI_VARASTO_EVENTS_KEY) || '[]'));
    } catch (error) {
        return [];
    }
}

function saveMaaliVarastoEvents(events) {
    localStorage.setItem(MAALI_VARASTO_EVENTS_KEY, JSON.stringify(events || []));
    queueMaaliVarastoSync();
}

function recordMaaliVarastoEvent(name, deltaKg, balanceKg, options) {
    const amount = Math.trunc(Number(deltaKg));
    const paintName = collapsePaintName(name);
    if (!paintName || !Number.isFinite(amount) || amount === 0) return;
    const events = loadMaaliVarastoEvents();
    const at = Date.now();
    events.push({
        id: `${at}-${Math.random().toString(36).slice(2, 8)}`,
        name: paintName,
        deltaKg: amount,
        delta: 0,
        dayKey: lapivientiDayKey(),
        at,
        balanceAfter: Math.max(0, Math.round(Number(balanceKg) || 0)),
        acked: amount > 0,
        orderOnly: amount < 0 && !!(options && options.orderOnly)
    });
    saveMaaliVarastoEvents(events);
}

function collectOpenPaintOrders() {
    const stock = loadMaaliVarasto();
    const grouped = new Map();
    loadMaaliVarastoEvents().forEach((event) => {
        if (event.acked || paintEventKg(event) >= 0) return;
        const key = paintNameKey(event.name);
        const row = grouped.get(key) || { name: event.name, qty: 0, at: 0 };
        row.qty += Math.abs(paintEventKg(event));
        if (event.at >= row.at) {
            row.at = event.at;
            row.name = event.name;
        }
        grouped.set(key, row);
    });
    return [...grouped.values()].map((row) => {
        const item = stock.find((entry) => paintNameKey(entry.name) === paintNameKey(row.name));
        return {
            name: row.name,
            qty: row.qty,
            balance: item ? item.kg : 0,
            at: row.at
        };
    }).sort((a, b) => b.at - a.at);
}

function acknowledgeMaaliOrder(name, orderQty) {
    const key = paintNameKey(name);
    const qty = Math.floor(Number(orderQty));
    if (!key || !Number.isFinite(qty) || qty <= 0) return;
    const events = loadMaaliVarastoEvents();
    let paintName = collapsePaintName(name);
    let hadOpen = false;
    events.forEach((event) => {
        if (paintEventKg(event) >= 0 || event.acked || paintNameKey(event.name) !== key) return;
        event.acked = true;
        hadOpen = true;
        paintName = event.name;
    });
    if (!hadOpen) return;
    saveMaaliVarastoEvents(events);
    addMaaliIncoming(paintName, qty);
}

function dismissMaaliOrder(name) {
    const key = paintNameKey(name);
    if (!key) return;
    const events = loadMaaliVarastoEvents();
    let changed = false;
    events.forEach((event) => {
        if (paintEventKg(event) >= 0 || event.acked || paintNameKey(event.name) !== key) return;
        event.acked = true;
        event.dismissed = true;
        changed = true;
    });
    if (!changed) return;
    saveMaaliVarastoEvents(events);
}

const MAALI_VARASTO_HUOMIOT_KEY = 'maaliVarastoHuomiot';

function loadMaaliHuomiot() {
    try {
        const raw = JSON.parse(localStorage.getItem(MAALI_VARASTO_HUOMIOT_KEY) || '[]');
        if (!Array.isArray(raw)) return [];
        return raw.map((notice) => {
            const jobNumber = String(notice?.jobNumber || '').trim();
            const color = collapsePaintName(notice?.color);
            if (!jobNumber || !color) return null;
            const at = Number(notice?.at);
            return { jobNumber, color, at: Number.isFinite(at) && at > 0 ? at : Date.now() };
        }).filter(Boolean);
    } catch (error) {
        return [];
    }
}

function saveMaaliHuomiot(notices) {
    localStorage.setItem(MAALI_VARASTO_HUOMIOT_KEY, JSON.stringify(notices || []));
    queueMaaliVarastoSync();
}

const MAALI_VARASTO_INCOMING_KEY = 'maaliVarastoIncoming';

function parseMaaliIncoming(source) {
    const rows = [];
    (Array.isArray(source) ? source : []).forEach((row) => {
        const name = collapsePaintName(row?.name);
        const count = Math.floor(Number(row?.count));
        if (!name || !Number.isFinite(count) || count <= 0) return;
        const existing = rows.find((item) => paintNameKey(item.name) === paintNameKey(name));
        if (existing) existing.count += count;
        else rows.push({ name, count });
    });
    return sortPaintStock(rows);
}

function loadMaaliIncoming() {
    try {
        return parseMaaliIncoming(JSON.parse(localStorage.getItem(MAALI_VARASTO_INCOMING_KEY) || '[]'));
    } catch (error) {
        return [];
    }
}

function saveMaaliIncoming(rows) {
    localStorage.setItem(MAALI_VARASTO_INCOMING_KEY, JSON.stringify(parseMaaliIncoming(rows)));
    queueMaaliVarastoSync();
}

function paintColorIncoming(color) {
    const key = paintNameKey(color);
    if (!key) return false;
    return loadMaaliIncoming().some((row) => paintNameKey(row.name) === key);
}

function addMaaliIncoming(name, count) {
    const paintName = collapsePaintName(name);
    const qty = Math.floor(Number(count));
    if (!paintName || !Number.isFinite(qty) || qty <= 0) return;
    const rows = loadMaaliIncoming();
    const existing = rows.find((row) => paintNameKey(row.name) === paintNameKey(paintName));
    if (existing) existing.count += qty;
    else rows.push({ name: paintName, count: qty });
    saveMaaliIncoming(rows);
}

function acknowledgeMaaliIncoming(name) {
    const key = paintNameKey(name);
    if (!key) return;
    const rows = loadMaaliIncoming();
    const row = rows.find((item) => paintNameKey(item.name) === key);
    if (!row) return;
    saveMaaliIncoming(rows.filter((item) => paintNameKey(item.name) !== key));
    const items = loadMaaliVarasto();
    const existing = items.find((item) => paintNameKey(item.name) === key);
    const addKg = Math.round(row.count * paintBoxKg(row.name));
    if (existing) existing.kg += addKg;
    else items.push({ name: row.name, kg: addKg });
    const saved = saveMaaliVarasto(items);
    const item = saved.find((entry) => paintNameKey(entry.name) === key);
    recordMaaliVarastoEvent(item ? item.name : row.name, addKg, item ? item.kg : addKg);
    pruneMaaliHuomiot();
}

function buildMaaliVarastoPayload() {
    return {
        items: loadMaaliVarasto(),
        events: loadMaaliVarastoEvents(),
        huomiot: loadMaaliHuomiot(),
        incoming: loadMaaliIncoming(),
        cards: loadMaaliTuotekortit()
    };
}

function maaliVarastoPayloadFromRemote(data) {
    const huomiot = (Array.isArray(data?.huomiot) ? data.huomiot : []).map((notice) => {
        const jobNumber = String(notice?.jobNumber || '').trim();
        const color = collapsePaintName(notice?.color);
        if (!jobNumber || !color) return null;
        const at = Number(notice?.at);
        return { jobNumber, color, at: Number.isFinite(at) && at > 0 ? at : Date.now() };
    }).filter(Boolean);

    return {
        items: normalizePaintStock(data?.items),
        events: parseMaaliVarastoEvents(data?.events),
        huomiot,
        incoming: parseMaaliIncoming(data?.incoming),
        cards: parseMaaliTuotekortit(data?.cards)
    };
}

function maaliVarastoStateKey(state) {
    const items = (state?.items || []).map((item) => `${item.name}\t${item.kg}`);
    const events = (state?.events || []).map((event) => [
        event.id,
        event.name,
        event.deltaKg,
        event.delta,
        event.dayKey,
        event.at,
        event.balanceAfter,
        event.acked ? 1 : 0,
        event.dismissed ? 1 : 0,
        event.orderOnly ? 1 : 0
    ].join('\t'));
    const huomiot = (state?.huomiot || []).map((notice) => [
        notice.jobNumber,
        notice.color,
        notice.at
    ].join('\t'));
    const incoming = (state?.incoming || []).map((row) => `${row.name}\t${row.count}`);
    const cards = Object.keys(state?.cards || {}).sort().map((key) => {
        const card = state.cards[key];
        return `${key}\t${card.boxKg}\t${card.brand}\t${card.orderBoxes}`;
    });
    return JSON.stringify({ items, events, huomiot, incoming, cards });
}

function maaliVarastoLocalHasData() {
    const state = buildMaaliVarastoPayload();
    return state.items.length > 0 || state.events.length > 0 || state.huomiot.length > 0 || state.incoming.length > 0 || Object.keys(state.cards || {}).length > 0;
}

function applyMaaliVarastoPayload(state) {
    maaliVarastoApplyingRemote = true;
    try {
        localStorage.setItem(MAALI_VARASTO_KEY, JSON.stringify({ items: state.items || [] }));
        localStorage.setItem(MAALI_VARASTO_EVENTS_KEY, JSON.stringify(state.events || []));
        localStorage.setItem(MAALI_VARASTO_HUOMIOT_KEY, JSON.stringify(state.huomiot || []));
        localStorage.setItem(MAALI_VARASTO_INCOMING_KEY, JSON.stringify(state.incoming || []));
        localStorage.setItem(MAALI_TUOTEKORTIT_KEY, JSON.stringify(state.cards || {}));
    } finally {
        maaliVarastoApplyingRemote = false;
    }
}

function queueMaaliVarastoSync() {
    if (maaliVarastoApplyingRemote || maaliVarastoSyncQueued) return;
    maaliVarastoSyncQueued = true;
    queueMicrotask(() => {
        maaliVarastoSyncQueued = false;
        void syncMaaliVarastoToFirestore();
    });
}

async function syncMaaliVarastoToFirestore() {
    if (maaliVarastoApplyingRemote || !maaliVarastoLoaded) return;
    if (!window.firebase || !window.firebase.db || !currentUser) return;
    try {
        const { db, doc, setDoc, serverTimestamp } = window.firebase;
        const payload = buildMaaliVarastoPayload();
        payload.updatedBy = currentUser.email;
        payload.updatedAt = serverTimestamp();
        await setDoc(doc(db, 'mitatState', 'maaliVarasto'), payload);
    } catch (error) {
        console.error('❌ Maalivarasto-synkka epäonnistui:', error);
    }
}

function paintColorInStock(color) {
    const key = paintNameKey(color);
    if (!key) return false;
    return loadMaaliVarasto().some((item) => paintNameKey(item.name) === key);
}

function jobHasPaintColor(jobNumber, color) {
    const key = paintNameKey(color);
    if (!key) return false;
    let data = {};
    try {
        data = JSON.parse(localStorage.getItem('mittatData') || '{}');
    } catch (error) {
        return false;
    }
    const items = data[jobNumber];
    if (!items || typeof items !== 'object') return false;
    return Object.values(items).some((item) => paintNameKey(item?.lasilistaColor) === key);
}

function noteMissingPaint(jobNumber, color) {
    const job = String(jobNumber || '').trim();
    if (isKuormaKoeJob(job)) return;
    const name = collapsePaintName(color);
    if (!job || !name || paintColorInStock(name)) return;
    const notices = loadMaaliHuomiot();
    const key = paintNameKey(name);
    if (notices.some((notice) => notice.jobNumber === job && paintNameKey(notice.color) === key)) return;
    notices.push({ jobNumber: job, color: name, at: Date.now() });
    saveMaaliHuomiot(notices);
    const alreadyOrdered = paintColorIncoming(name) || loadMaaliVarastoEvents().some((event) =>
        !event.acked && paintEventKg(event) < 0 && paintNameKey(event.name) === key
    );
    if (!alreadyOrdered) recordMaaliVarastoEvent(name, -paintBoxKg(name), 0, { orderOnly: true });
}

function pruneMaaliHuomiot() {
    const notices = loadMaaliHuomiot();
    const next = notices.filter((notice) => {
        if (paintColorInStock(notice.color)) return false;
        if (!mitatStateLoaded) return true;
        return jobHasPaintColor(notice.jobNumber, notice.color);
    });
    if (next.length !== notices.length) saveMaaliHuomiot(next);
    return next.sort((a, b) => b.at - a.at);
}

function ensureOrdersForMissingPaints(notices) {
    if (maaliVarastoApplyingRemote) return;
    const events = loadMaaliVarastoEvents();
    (notices || []).forEach((notice) => {
        const key = paintNameKey(notice.color);
        if (paintColorIncoming(notice.color)) return;
        const covered = events.some((event) => {
            if (paintNameKey(event.name) !== key || paintEventKg(event) >= 0) return false;
            return event.orderOnly || event.dismissed || !event.acked;
        });
        if (covered) return;
        const missingKg = paintBoxKg(notice.color);
        recordMaaliVarastoEvent(notice.color, -missingKg, 0, { orderOnly: true });
        events.push({ name: notice.color, deltaKg: -missingKg, delta: 0, acked: false, orderOnly: true });
    });
}

function buildMaaliHuomiotInnerHtml() {
    const notices = pruneMaaliHuomiot();
    ensureOrdersForMissingPaints(notices);
    if (notices.length === 0) {
        return '<p class="maali-varasto-empty">Ei huomioita.</p>';
    }
    let html = '<ul class="maali-tilaus-list">';
    notices.forEach((notice) => {
        html += '<li class="maali-tilaus-row">';
        html += `<span class="maali-tilaus-text">työ ${escapeHtmlText(notice.jobNumber)} sisältää värin ${escapeHtmlText(notice.color)}, jota ei löydy varastosta</span>`;
        html += '</li>';
    });
    html += '</ul>';
    return html;
}

function resolveMaaliVarastoWeek() {
    return selectedMaaliVarastoWeek || currentIsoWeekKey();
}

function collectMaaliVarastoWeekKeys(extraWeekKey) {
    const weeks = new Set();
    loadMaaliVarastoEvents().forEach((event) => {
        if (event.orderOnly) return;
        const key = dayKeyToIsoWeekKey(event.dayKey);
        if (key) weeks.add(key);
    });
    if (extraWeekKey) weeks.add(extraWeekKey);
    return [...weeks].sort().reverse();
}

function maaliVarastoWeekRows(weekKey) {
    return loadMaaliVarastoEvents()
        .filter((event) => !event.orderOnly && dayKeyToIsoWeekKey(event.dayKey) === weekKey)
        .sort((a, b) => {
            const day = dayKeySortValue(a.dayKey) - dayKeySortValue(b.dayKey);
            if (day !== 0) return day;
            return a.at - b.at;
        });
}

function parsePaintLine(line) {
    const trimmed = String(line || '').trim();
    if (!trimmed) return null;
    if (/^\d+\s*kpl\s*$/i.test(trimmed)) return { invalid: true };
    const withCount = trimmed.match(/^(.*\S)\s+(\d+)\s*kpl\s*$/i);
    if (withCount) {
        const name = collapsePaintName(withCount[1]);
        const count = parseInt(withCount[2], 10);
        if (!name || !Number.isFinite(count) || count <= 0) return { invalid: true };
        return { name, count };
    }
    return { name: collapsePaintName(trimmed), count: 1 };
}

function parsePaintBatch(text) {
    const additions = [];
    let skipped = 0;
    String(text || '').split(/\r?\n/).forEach((line) => {
        if (!String(line || '').trim()) return;
        const parsed = parsePaintLine(line);
        if (!parsed || parsed.invalid || !parsed.name) {
            skipped += 1;
            return;
        }
        const key = paintNameKey(parsed.name);
        const existing = additions.find((row) => paintNameKey(row.name) === key);
        if (existing) existing.count += parsed.count;
        else additions.push({ name: parsed.name, count: parsed.count });
    });
    return { additions, skipped };
}

function mergePaintAdditions(items, additions) {
    const next = (items || []).map((item) => ({ name: item.name, kg: paintStockKg(item) }));
    (additions || []).forEach((add) => {
        const key = paintNameKey(add.name);
        const addKg = Math.round(add.count * paintBoxKg(add.name));
        const existing = next.find((row) => paintNameKey(row.name) === key);
        if (existing) existing.kg += addKg;
        else next.push({ name: add.name, kg: addKg });
    });
    next.sort((a, b) => a.name.localeCompare(b.name, 'fi', { sensitivity: 'base', numeric: true }));
    return next;
}

function buildMaaliVarastoListHtml(items, query, showAll) {
    const stock = items || [];
    if (stock.length === 0) {
        return '<p class="maali-varasto-empty">Varastossa ei ole maaleja.</p>';
    }
    const q = String(query || '').trim();
    if (!q && !showAll) return '';
    const visible = sortPaintStock(stock.filter((item) => paintMatchesQuery(item.name, q)));
    if (visible.length === 0) {
        return '<p class="maali-varasto-empty">Ei maaleja haulle.</p>';
    }
    let html = '';
    PAINT_SECTIONS.forEach((section) => {
        const rows = visible.filter((item) => paintSectionId(item.name) === section.id);
        if (!rows.length) return;
        html += `<h3 class="maali-osasto-title">${section.label}</h3>`;
        html += '<ul class="maali-varasto-list">';
        rows.forEach((item) => {
            const name = escapeHtmlText(item.name);
            html += '<li class="maali-varasto-row">';
            html += `<span class="maali-varasto-name">${name}</span>`;
            html += `<span class="maali-varasto-count">${formatPaintStockAmount(item.kg, item.name)}</span>`;
            html += `<button type="button" class="maali-tuotekortti-btn" data-maali-card="${name}" aria-label="Tuotekortti, ${name}">Tuotekortti</button>`;
            html += '<span class="maali-varasto-stepper">';
            html += `<button type="button" class="maali-varasto-step" data-maali-action="dec" data-maali-name="${name}" aria-label="Vähennä kilokentän määrä, ${name}">−</button>`;
            html += `<button type="button" class="maali-varasto-step" data-maali-action="inc" data-maali-name="${name}" aria-label="Lisää kilokentän määrä, ${name}">+</button>`;
            html += `<input type="number" class="maali-kg-input" min="1" step="1" inputmode="numeric" value="${paintBoxKg(item.name)}" aria-label="Muutettava määrä kilogrammoina, ${name}">`;
            html += '<span class="maali-kg-suffix">kg</span>';
            html += '</span>';
            html += `<button type="button" class="maali-poista-btn" data-maali-remove="${name}" aria-label="Poista ${name} maalivarastosta">Poista</button>`;
            html += '</li>';
        });
        html += '</ul>';
    });
    return html;
}

function buildMaaliTilauksetInnerHtml() {
    const orders = collectOpenPaintOrders();
    if (orders.length === 0) {
        return '<p class="maali-varasto-empty">Ei avoimia tilauksia.</p>';
    }
    let html = '<ul class="maali-tilaus-list">';
    orders.forEach((order) => {
        const name = escapeHtmlText(order.name);
        const zero = order.balance === 0 ? ' is-zero' : '';
        const stored = paintCardStored(order.name);
        html += `<li class="maali-tilaus-row${zero}">`;
        html += `<span class="maali-tilaus-text">${name}  ${formatPaintSignedAmount(-order.qty, order.name)}, varastossa ${formatPaintBoxAmount(order.balance, order.name)}</span>`;
        html += `<button type="button" class="maali-tuotekortti-btn" data-maali-card="${name}" aria-label="Tuotekortti, ${name}">Tuotekortti</button>`;
        html += `<input type="number" class="maali-tilaus-qty" min="1" step="1" inputmode="numeric" value="${stored.orderBoxes}" aria-label="Tilattavien laatikoiden määrä, ${name}">`;
        html += `<button type="button" class="maali-tilaus-ack" data-maali-ack="${name}">Tilaa</button>`;
        html += `<button type="button" class="maali-tilaus-ack" data-maali-dismiss="${name}" aria-label="Ohita ${name} tilauslistalla">Ohita</button>`;
        html += '</li>';
    });
    html += '</ul>';
    return html;
}

function buildMaaliIncomingHtml() {
    const rows = loadMaaliIncoming();
    let html = '<div class="maali-section-label">Tulevat paketit</div>';
    if (rows.length === 0) {
        html += '<p class="maali-varasto-empty">Ei tulevia paketteja.</p>';
        return html;
    }
    html += '<ul class="maali-tilaus-list">';
    rows.forEach((row) => {
        const name = escapeHtmlText(row.name);
        html += '<li class="maali-tilaus-row">';
        html += `<span class="maali-tilaus-text">${name}  ${formatPaintBoxCount(row.count, row.name)}</span>`;
        html += `<button type="button" class="maali-tilaus-ack" data-maali-receive="${name}">Kuittaa</button>`;
        html += '</li>';
    });
    html += '</ul>';
    return html;
}

function buildMaaliViikkoHtml() {
    const weekKey = resolveMaaliVarastoWeek();
    const weeks = collectMaaliVarastoWeekKeys(weekKey);
    const rows = maaliVarastoWeekRows(weekKey);
    let html = '<div class="maali-viikko-header">';
    html += '<div class="maali-section-label">Viikkonäkymä</div>';
    html += '<div class="maali-viikko-controls">';
    html += '<button type="button" class="maali-viikko-btn" data-maali-week="-1" aria-label="Edellinen viikko">‹</button>';
    html += '<select id="maaliVarastoWeekSelect" class="maali-viikko-select" aria-label="Viikko">';
    weeks.forEach((week) => {
        const selected = week === weekKey ? ' selected' : '';
        html += `<option value="${escapeHtmlText(week)}"${selected}>${escapeHtmlText(formatIsoWeekLabel(week))}</option>`;
    });
    html += '</select>';
    html += '<button type="button" class="maali-viikko-btn" data-maali-week="1" aria-label="Seuraava viikko">›</button>';
    html += '</div></div>';
    html += '<table class="maali-viikko-table"><thead><tr>';
    html += '<th scope="col">väri</th>';
    html += '<th scope="col">päivä</th>';
    html += '<th scope="col">muutos</th>';
    html += '</tr></thead><tbody>';
    if (rows.length === 0) {
        html += '<tr><td colspan="3" class="maali-viikko-empty">Ei muutoksia tällä viikolla.</td></tr>';
    } else {
        rows.forEach((row) => {
            html += '<tr>';
            html += `<td>${escapeHtmlText(row.name)}</td>`;
            html += `<td>${escapeHtmlText(dayKeyToFinnishDate(row.dayKey))}</td>`;
            html += `<td class="maali-viikko-num">${formatPaintSignedAmount(paintEventKg(row), row.name)}</td>`;
            html += '</tr>';
        });
    }
    html += '</tbody></table>';
    html += '<button type="button" class="btn btn-outline-secondary btn-sm maali-viikko-copy" id="maaliVarastoWeekCopy">Kopioi</button>';
    return html;
}

function buildMaaliVarastoHtml(query, draft, showAll, open) {
    const q = query == null ? '' : String(query);
    const text = draft == null ? '' : String(draft);
    const expanded = !!showAll;
    let html = '<div class="tuotanto-content-block">';
    html += `<details data-section="maali"${open ? ' open' : ''}>`;
    html += '<summary class="tuotanto-content-row">Maalivarasto</summary>';
    html += '<div class="tuotanto-content-panel maali-varasto">';
    html += '<div class="maali-huomio">';
    html += '<div class="maali-section-label">Huomio</div>';
    html += `<div id="maaliVarastoHuomiot">${buildMaaliHuomiotInnerHtml()}</div>`;
    html += '</div>';
    html += '<div class="maali-tilaukset">';
    html += '<div class="maali-section-label">Tilauslista</div>';
    html += `<div id="maaliVarastoOrders">${buildMaaliTilauksetInnerHtml()}</div>`;
    html += '</div>';
    html += `<div class="maali-tulevat" id="maaliVarastoIncoming">${buildMaaliIncomingHtml()}</div>`;
    html += '<div class="maali-haku">';
    html += '<label class="maali-varasto-label" for="maaliVarastoSearch">Hae maalia</label>';
    html += `<input type="search" id="maaliVarastoSearch" class="maali-varasto-search" placeholder="Hae maalia, esim. RAL 7024" value="${escapeHtmlText(q)}" autocomplete="off" spellcheck="false">`;
    html += `<button type="button" id="maaliVarastoShowAll" class="maali-varasto-show-all${expanded ? ' is-open' : ''}" aria-expanded="${expanded ? 'true' : 'false'}">Näytä kaikki</button>`;
    html += `<div id="maaliVarastoResults">${buildMaaliVarastoListHtml(loadMaaliVarasto(), q, expanded)}</div>`;
    html += '</div>';
    html += '<div class="maali-varasto-add">';
    html += '<label class="maali-varasto-label" for="maaliVarastoAdd">Lisää maaleja</label>';
    html += '<p class="maali-varasto-hint">Yksi väri riville. Useampi laatikko merkitään 2kpl.</p>';
    html += `<textarea id="maaliVarastoAdd" class="maali-varasto-input" rows="4" spellcheck="false" placeholder="RAL 7024 2kpl&#10;RAL 9010&#10;RR 23 4kpl">${escapeHtmlText(text)}</textarea>`;
    html += '<div class="maali-varasto-add-actions">';
    html += '<button type="button" class="btn btn-primary btn-sm maali-varasto-add-btn" id="maaliVarastoAddBtn">Lisää varastoon</button>';
    html += '</div></div>';
    html += `<div class="maali-viikko" id="maaliVarastoWeek">${buildMaaliViikkoHtml()}</div>`;
    html += '<dialog id="maaliTuotekortti" class="maali-tuotekortti" aria-labelledby="maaliTuotekorttiTitle">';
    html += '<h2 id="maaliTuotekorttiTitle" class="maali-tuotekortti-title"></h2>';
    html += '<dl class="maali-tuotekortti-fields">';
    html += '<div><dt>Väri</dt><dd data-maali-field="vari"></dd></div>';
    html += '<div><dt>Pinta</dt><dd data-maali-field="pinta"></dd></div>';
    html += '<div><dt>Laatikko</dt><dd class="maali-tuotekortti-edit"><input type="number" class="maali-tuotekortti-input" min="1" step="1" inputmode="numeric" data-maali-card-field="boxKg" aria-label="Laatikon paino kilogrammoina"><span>kg</span></dd></div>';
    html += '<div><dt>Merkki</dt><dd><select class="maali-tuotekortti-input" data-maali-card-field="brand" aria-label="Maalin merkki"><option value="Teknos">Teknos</option><option value="Jotun">Jotun</option></select></dd></div>';
    html += '<div><dt>Määrä</dt><dd class="maali-tuotekortti-edit"><input type="number" class="maali-tuotekortti-input" min="1" step="1" inputmode="numeric" data-maali-card-field="orderBoxes" aria-label="Tavallinen tilausmäärä laatikoina"><span id="maaliKorttiOrderKg"></span></dd></div>';
    html += '</dl>';
    html += '<button type="button" class="maali-tuotekortti-close" id="maaliTuotekorttiClose">Sulje</button>';
    html += '</dialog>';
    html += '</div></details></div>';
    return html;
}

function updateMaaliKorttiOrderLabel(dialog) {
    const label = dialog.querySelector('#maaliKorttiOrderKg');
    if (!label) return;
    const boxes = Math.floor(Number(dialog.querySelector('[data-maali-card-field="orderBoxes"]')?.value));
    const kgEach = Math.floor(Number(dialog.querySelector('[data-maali-card-field="boxKg"]')?.value));
    if (!Number.isFinite(boxes) || boxes <= 0 || !Number.isFinite(kgEach) || kgEach <= 0) {
        label.textContent = '';
        return;
    }
    const text = boxes === 1 ? '1 laatikko' : `${boxes} laatikkoa`;
    label.textContent = `${text} - ${boxes * kgEach}kg`;
}

function saveOpenMaaliKortti(dialog) {
    const name = dialog.dataset.paintName;
    if (!name) return;
    const boxKg = Math.floor(Number(dialog.querySelector('[data-maali-card-field="boxKg"]')?.value));
    const orderBoxes = Math.floor(Number(dialog.querySelector('[data-maali-card-field="orderBoxes"]')?.value));
    const brand = dialog.querySelector('[data-maali-card-field="brand"]')?.value;
    if (!Number.isFinite(boxKg) || boxKg <= 0 || !Number.isFinite(orderBoxes) || orderBoxes <= 0) return;
    if (brand !== 'Teknos' && brand !== 'Jotun') return;
    const current = paintCardStored(name);
    if (current.boxKg === boxKg && current.orderBoxes === orderBoxes && current.brand === brand) {
        updateMaaliKorttiOrderLabel(dialog);
        return;
    }
    savePaintCard(name, { boxKg, brand, orderBoxes });
    updateMaaliKorttiOrderLabel(dialog);
    refreshMaaliVarastoPanels(document.getElementById('materiaaliVarastoView'));
}

function openMaaliTuotekortti(name) {
    const dialog = document.getElementById('maaliTuotekortti');
    if (!dialog) return;
    const card = paintProductCard(name);
    dialog.dataset.paintName = card.nimi;
    const title = dialog.querySelector('#maaliTuotekorttiTitle');
    if (title) title.textContent = card.nimi;
    const vari = dialog.querySelector('[data-maali-field="vari"]');
    const pinta = dialog.querySelector('[data-maali-field="pinta"]');
    if (vari) vari.textContent = card.vari;
    if (pinta) pinta.textContent = card.pinta;
    const boxKg = dialog.querySelector('[data-maali-card-field="boxKg"]');
    const orderBoxes = dialog.querySelector('[data-maali-card-field="orderBoxes"]');
    const brand = dialog.querySelector('[data-maali-card-field="brand"]');
    if (boxKg) boxKg.value = String(card.boxKg);
    if (orderBoxes) orderBoxes.value = String(card.orderBoxes);
    if (brand) brand.value = card.brand;
    updateMaaliKorttiOrderLabel(dialog);
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
}

function refreshMaaliVarastoResults(root) {
    const scope = root || document.getElementById('materiaaliVarastoView');
    if (!scope) return;
    const results = scope.querySelector('#maaliVarastoResults');
    if (!results) return;
    const search = scope.querySelector('#maaliVarastoSearch');
    const showAll = scope.querySelector('#maaliVarastoShowAll');
    const expanded = !!(showAll && showAll.getAttribute('aria-expanded') === 'true');
    results.innerHTML = buildMaaliVarastoListHtml(loadMaaliVarasto(), search ? search.value : '', expanded);
}

function refreshMaaliHuomiot(root) {
    const scope = root || document.getElementById('materiaaliVarastoView');
    const notices = scope && scope.querySelector('#maaliVarastoHuomiot');
    if (notices) notices.innerHTML = buildMaaliHuomiotInnerHtml();
}

function refreshMaaliTilaukset(root) {
    const scope = root || document.getElementById('materiaaliVarastoView');
    const orders = scope && scope.querySelector('#maaliVarastoOrders');
    if (orders) orders.innerHTML = buildMaaliTilauksetInnerHtml();
}

function refreshMaaliIncoming(root) {
    const scope = root || document.getElementById('materiaaliVarastoView');
    const incoming = scope && scope.querySelector('#maaliVarastoIncoming');
    if (incoming) incoming.innerHTML = buildMaaliIncomingHtml();
}

function refreshMaaliViikko(root) {
    const scope = root || document.getElementById('materiaaliVarastoView');
    const week = scope && scope.querySelector('#maaliVarastoWeek');
    if (week) week.innerHTML = buildMaaliViikkoHtml();
}

function refreshMaaliVarastoPanels(root) {
    refreshMaaliVarastoResults(root);
    refreshMaaliHuomiot(root);
    refreshMaaliTilaukset(root);
    refreshMaaliIncoming(root);
    refreshMaaliViikko(root);
}

function adjustMaaliKg(name, deltaKg) {
    const items = loadMaaliVarasto();
    const key = paintNameKey(name);
    const existing = items.find((row) => paintNameKey(row.name) === key);
    if (!existing) return false;
    const amount = Math.trunc(Number(deltaKg));
    if (!Number.isFinite(amount) || amount === 0) return false;
    const next = existing.kg + amount;
    if (next < 0) {
        showToast(`Varastossa on vain ${existing.kg}kg.`, 'warning');
        return false;
    }
    existing.kg = next;
    saveMaaliVarasto(items);
    recordMaaliVarastoEvent(existing.name, amount, Math.max(0, next));
    if (amount > 0) pruneMaaliHuomiot();
    return true;
}

function removeMaaliFromVarasto(name) {
    const key = paintNameKey(name);
    if (!key) return;
    const items = loadMaaliVarasto().filter((row) => paintNameKey(row.name) !== key);
    saveMaaliVarasto(items);
    const events = loadMaaliVarastoEvents().filter((event) => paintNameKey(event.name) !== key);
    saveMaaliVarastoEvents(events);
    const notices = loadMaaliHuomiot().filter((notice) => paintNameKey(notice.color) !== key);
    saveMaaliHuomiot(notices);
    const incoming = loadMaaliIncoming().filter((row) => paintNameKey(row.name) !== key);
    saveMaaliIncoming(incoming);
    const cards = loadMaaliTuotekortit();
    if (cards[key]) {
        delete cards[key];
        saveMaaliTuotekortit(cards);
    }
}

function addMaalitFromInput(summary) {
    const area = summary.querySelector('#maaliVarastoAdd');
    if (!area) return;
    const { additions, skipped } = parsePaintBatch(area.value);
    if (additions.length === 0) {
        showToast(skipped > 0 ? 'Riveistä puuttui värin nimi.' : 'Kirjoita vähintään yksi väri.', 'warning');
        return;
    }
    const saved = saveMaaliVarasto(mergePaintAdditions(loadMaaliVarasto(), additions));
    additions.forEach((add) => {
        const item = saved.find((row) => paintNameKey(row.name) === paintNameKey(add.name));
        const addKg = Math.round(add.count * paintBoxKg(add.name));
        recordMaaliVarastoEvent(item ? item.name : add.name, addKg, item ? item.kg : addKg);
    });
    pruneMaaliHuomiot();
    area.value = '';
    refreshMaaliVarastoPanels(summary);
    showToast(skipped > 0 ? 'Lisätty varastoon. Osa riveistä ohitettiin.' : 'Lisätty varastoon.', 'success');
}

async function copyMaaliVarastoWeek(btn) {
    const rows = maaliVarastoWeekRows(resolveMaaliVarastoWeek());
    const lines = ['väri\tpäivä\tmuutos'];
    rows.forEach((row) => {
        lines.push([
            row.name,
            dayKeyToFinnishDate(row.dayKey),
            formatPaintSignedAmount(paintEventKg(row), row.name)
        ].map(lapivientiTsvCell).join('\t'));
    });
    try {
        await copyPakettiTextToClipboard(lines.join('\n'));
        flashPakettiCopyButton(btn);
    } catch (error) {
        showToast('Kopiointi epäonnistui.', 'error');
    }
}

function bindMaaliVarastoOnce() {
    const summary = document.getElementById('materiaaliVarastoView');
    if (!summary || summary.dataset.maaliBound === '1') return;
    summary.dataset.maaliBound = '1';
    summary.addEventListener('input', (event) => {
        if (event.target && event.target.id === 'maaliVarastoSearch') {
            refreshMaaliVarastoResults(summary);
            return;
        }
        const field = event.target && event.target.closest ? event.target.closest('[data-maali-card-field]') : null;
        const dialog = summary.querySelector('#maaliTuotekortti');
        if (field && dialog && dialog.contains(field)) {
            saveOpenMaaliKortti(dialog);
        }
    });
    summary.addEventListener('change', (event) => {
        const field = event.target && event.target.closest ? event.target.closest('[data-maali-card-field]') : null;
        const dialog = summary.querySelector('#maaliTuotekortti');
        if (field && dialog && dialog.contains(field)) {
            saveOpenMaaliKortti(dialog);
            return;
        }
        if (!event.target || event.target.id !== 'maaliVarastoWeekSelect') return;
        const parsed = parseIsoWeekKey(event.target.value);
        if (!parsed) return;
        selectedMaaliVarastoWeek = `${parsed.year}-W${String(parsed.week).padStart(2, '0')}`;
        refreshMaaliViikko(summary);
    });
    summary.addEventListener('click', (event) => {
        const cardBtn = event.target.closest ? event.target.closest('[data-maali-card]') : null;
        if (cardBtn && summary.contains(cardBtn)) {
            openMaaliTuotekortti(cardBtn.dataset.maaliCard);
            return;
        }
        const closeCard = event.target.closest ? event.target.closest('#maaliTuotekorttiClose') : null;
        if (closeCard && summary.contains(closeCard)) {
            const dialog = summary.querySelector('#maaliTuotekortti');
            if (dialog && dialog.open) dialog.close();
            return;
        }
        const step = event.target.closest ? event.target.closest('[data-maali-action]') : null;
        if (step && summary.contains(step)) {
            const row = step.closest('.maali-varasto-row');
            const input = row && row.querySelector('.maali-kg-input');
            const kg = Number(input && input.value);
            if (!Number.isInteger(kg) || kg <= 0) {
                showToast('Anna kilomäärä.', 'warning');
                return;
            }
            const delta = step.dataset.maaliAction === 'inc' ? kg : -kg;
            if (adjustMaaliKg(step.dataset.maaliName, delta)) refreshMaaliVarastoPanels(summary);
            return;
        }
        const dismissBtn = event.target.closest ? event.target.closest('[data-maali-dismiss]') : null;
        if (dismissBtn && summary.contains(dismissBtn)) {
            dismissMaaliOrder(dismissBtn.dataset.maaliDismiss);
            refreshMaaliVarastoPanels(summary);
            return;
        }
        const removeBtn = event.target.closest ? event.target.closest('[data-maali-remove]') : null;
        if (removeBtn && summary.contains(removeBtn)) {
            const paintName = removeBtn.dataset.maaliRemove;
            if (confirm(`Poistetaanko ${paintName} maalivarastosta?`)) {
                removeMaaliFromVarasto(paintName);
                refreshMaaliVarastoPanels(summary);
            }
            return;
        }
        const showAllBtn = event.target.closest ? event.target.closest('#maaliVarastoShowAll') : null;
        if (showAllBtn && summary.contains(showAllBtn)) {
            const open = showAllBtn.getAttribute('aria-expanded') === 'true';
            showAllBtn.setAttribute('aria-expanded', open ? 'false' : 'true');
            showAllBtn.classList.toggle('is-open', !open);
            refreshMaaliVarastoResults(summary);
            return;
        }
        const ackBtn = event.target.closest ? event.target.closest('[data-maali-ack]') : null;
        if (ackBtn && summary.contains(ackBtn)) {
            const row = ackBtn.closest('.maali-tilaus-row');
            const input = row && row.querySelector('.maali-tilaus-qty');
            const qty = input ? Math.floor(Number(input.value)) : 0;
            if (!Number.isFinite(qty) || qty <= 0) {
                showToast('Anna tilattava määrä.', 'warning');
                return;
            }
            acknowledgeMaaliOrder(ackBtn.dataset.maaliAck, qty);
            refreshMaaliVarastoPanels(summary);
            return;
        }
        const receiveBtn = event.target.closest ? event.target.closest('[data-maali-receive]') : null;
        if (receiveBtn && summary.contains(receiveBtn)) {
            acknowledgeMaaliIncoming(receiveBtn.dataset.maaliReceive);
            refreshMaaliVarastoPanels(summary);
            return;
        }
        const weekBtn = event.target.closest ? event.target.closest('[data-maali-week]') : null;
        if (weekBtn && summary.contains(weekBtn)) {
            const delta = Number(weekBtn.dataset.maaliWeek);
            if (Number.isFinite(delta) && delta !== 0) {
                selectedMaaliVarastoWeek = shiftIsoWeekKey(resolveMaaliVarastoWeek(), delta);
                refreshMaaliViikko(summary);
            }
            return;
        }
        const copyBtn = event.target.closest ? event.target.closest('#maaliVarastoWeekCopy') : null;
        if (copyBtn && summary.contains(copyBtn)) {
            copyMaaliVarastoWeek(copyBtn);
            return;
        }
        const addBtn = event.target.closest ? event.target.closest('#maaliVarastoAddBtn') : null;
        if (addBtn && summary.contains(addBtn)) {
            addMaalitFromInput(summary);
        }
    });
}

const LASILISTA_VARASTO_KEY = 'lasilistaVarasto';
const LASILISTA_VARASTO_EVENTS_KEY = 'lasilistaVarastoEvents';
const LASILISTA_VARASTO_INCOMING_KEY = 'lasilistaVarastoIncoming';
const LASILISTA_BUNDLE_LENGTH_M = 6;
const LASILISTA_BUNDLE_COUNT = 24;
const LASILISTA_BUNDLE_METERS = LASILISTA_BUNDLE_LENGTH_M * LASILISTA_BUNDLE_COUNT;

function normalizeLasilistaType(type) {
    const match = String(type || '').trim().match(/^(\d+)\s*x\s*(\d+)$/i);
    if (!match) return '';
    return `${parseInt(match[1], 10)}x${parseInt(match[2], 10)}`;
}

function sortLasilistaStock(items) {
    return (items || []).slice().sort((a, b) => a.type.localeCompare(b.type, 'fi', { numeric: true }));
}

function roundLasilistaStockMeters(meters) {
    const amount = Number(meters);
    if (!Number.isFinite(amount)) return null;
    const rounded = Math.round(amount * 100) / 100;
    return rounded === 0 ? null : rounded;
}

function collectLasilistaStockItems(source) {
    const items = [];
    (source || []).forEach((item) => {
        const type = normalizeLasilistaType(item?.type);
        const meters = roundLasilistaStockMeters(item?.meters);
        if (!type || meters == null) return;
        const existing = items.find((row) => row.type === type);
        if (existing) {
            existing.meters = roundLasilistaStockMeters(existing.meters + meters);
            if (existing.meters == null) {
                const index = items.indexOf(existing);
                if (index >= 0) items.splice(index, 1);
            }
        } else {
            items.push({ type, meters });
        }
    });
    return sortLasilistaStock(items);
}

const LASILISTA_WASTE_DEFAULT = 2.5;

function readLasilistaVarastoRaw() {
    try {
        const raw = JSON.parse(localStorage.getItem(LASILISTA_VARASTO_KEY) || 'null');
        return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch (error) {
        return {};
    }
}

function parseLasilistaWasteInput(value) {
    const parsed = parseLasilistaCapacityInput(String(value == null ? '' : value).replace(/%/g, ''));
    if (parsed == null || parsed < 0 || parsed > 100) return null;
    return Math.round(parsed * 10) / 10;
}

function loadLasilistaWastePercent() {
    const raw = readLasilistaVarastoRaw();
    if (!Object.prototype.hasOwnProperty.call(raw, 'wastePercent')) return LASILISTA_WASTE_DEFAULT;
    const parsed = parseLasilistaWasteInput(raw.wastePercent);
    return parsed == null ? LASILISTA_WASTE_DEFAULT : parsed;
}

function loadLasilistaVarasto() {
    try {
        const source = readLasilistaVarastoRaw().items;
        return collectLasilistaStockItems(Array.isArray(source) ? source : []);
    } catch (error) {
        return [];
    }
}

function lasilistaCardValues(row) {
    const orderRaw = Math.floor(Number(row?.orderBundles));
    const alertRaw = Number(row?.alertMeters);
    return {
        orderBundles: Number.isInteger(orderRaw) && orderRaw > 0 ? orderRaw : 1,
        alertMeters: Number.isFinite(alertRaw) && alertRaw >= 0 ? Math.round(alertRaw * 100) / 100 : 0
    };
}

function parseLasilistaCards(source) {
    const cards = {};
    if (!source || typeof source !== 'object' || Array.isArray(source)) return cards;
    Object.keys(source).forEach((key) => {
        const type = normalizeLasilistaType(key);
        if (!type) return;
        const card = lasilistaCardValues(source[key]);
        if (card.orderBundles === 1 && card.alertMeters === 0) return;
        cards[type] = card;
    });
    return cards;
}

function loadLasilistaCards() {
    return parseLasilistaCards(readLasilistaVarastoRaw().cards);
}

function lasilistaCardStored(type) {
    const key = normalizeLasilistaType(type);
    const card = key ? loadLasilistaCards()[key] : null;
    return card || { orderBundles: 1, alertMeters: 0 };
}

function withLasilistaCards(payload, cards) {
    const parsed = parseLasilistaCards(cards);
    if (Object.keys(parsed).length) payload.cards = parsed;
    return payload;
}

function saveLasilistaVarasto(items) {
    const sorted = collectLasilistaStockItems(items);
    const raw = readLasilistaVarastoRaw();
    const payload = { items: sorted };
    if (Object.prototype.hasOwnProperty.call(raw, 'wastePercent')) {
        const percent = parseLasilistaWasteInput(raw.wastePercent);
        payload.wastePercent = percent == null ? LASILISTA_WASTE_DEFAULT : percent;
    }
    withLasilistaCards(payload, raw.cards);
    localStorage.setItem(LASILISTA_VARASTO_KEY, JSON.stringify(payload));
    queueLasilistaVarastoSync();
    return sorted;
}

function saveLasilistaWastePercent(percent) {
    const raw = readLasilistaVarastoRaw();
    const items = collectLasilistaStockItems(Array.isArray(raw.items) ? raw.items : []);
    const payload = { items, wastePercent: percent };
    withLasilistaCards(payload, raw.cards);
    localStorage.setItem(LASILISTA_VARASTO_KEY, JSON.stringify(payload));
    queueLasilistaVarastoSync();
}

function saveLasilistaCard(type, card) {
    const key = normalizeLasilistaType(type);
    if (!key) return;
    const next = lasilistaCardValues(card);
    const current = lasilistaCardStored(key);
    if (current.orderBundles === next.orderBundles && current.alertMeters === next.alertMeters) return;
    const cards = loadLasilistaCards();
    if (next.orderBundles === 1 && next.alertMeters === 0) delete cards[key];
    else cards[key] = next;
    const raw = readLasilistaVarastoRaw();
    const payload = { items: Array.isArray(raw.items) ? raw.items : [] };
    if (Object.prototype.hasOwnProperty.call(raw, 'wastePercent')) payload.wastePercent = raw.wastePercent;
    withLasilistaCards(payload, cards);
    localStorage.setItem(LASILISTA_VARASTO_KEY, JSON.stringify(payload));
    queueLasilistaVarastoSync();
}

function parseLasilistaVarastoEvents(source) {
    return (Array.isArray(source) ? source : []).map((event) => {
        const kind = event?.kind === 'lisays' ? 'lisays' : (event?.kind === 'sahaus' ? 'sahaus' : '');
        const type = normalizeLasilistaType(event?.type);
        const meters = Math.round(Number(event?.meters) * 100) / 100;
        if (!kind || !type || !Number.isFinite(meters) || meters <= 0) return null;
        const at = Number(event?.at);
        return {
            id: String(event?.id || `${at || Date.now()}`),
            kind,
            type,
            meters,
            dayKey: event?.dayKey || lapivientiDayKey(new Date(Number.isFinite(at) ? at : Date.now())),
            at: Number.isFinite(at) && at > 0 ? at : Date.now(),
            checkKey: String(event?.checkKey || '')
        };
    }).filter(Boolean);
}

function loadLasilistaVarastoEvents() {
    try {
        return parseLasilistaVarastoEvents(JSON.parse(localStorage.getItem(LASILISTA_VARASTO_EVENTS_KEY) || '[]'));
    } catch (error) {
        return [];
    }
}

function saveLasilistaVarastoEvents(events) {
    localStorage.setItem(LASILISTA_VARASTO_EVENTS_KEY, JSON.stringify(parseLasilistaVarastoEvents(events)));
    queueLasilistaVarastoSync();
}

function recordLasilistaVarastoEvents(entries) {
    if (lasilistaVarastoApplyingRemote) return;
    const events = loadLasilistaVarastoEvents();
    const at = Date.now();
    const dayKey = lapivientiDayKey();
    let added = 0;
    (entries || []).forEach((entry) => {
        const kind = entry?.kind === 'lisays' ? 'lisays' : 'sahaus';
        const type = normalizeLasilistaType(entry?.type);
        const meters = Math.round(Number(entry?.meters) * 100) / 100;
        if (!type || !Number.isFinite(meters) || meters <= 0) return;
        added += 1;
        events.push({
            id: `${at}-${added}-${Math.random().toString(36).slice(2, 8)}`,
            kind,
            type,
            meters,
            dayKey,
            at,
            checkKey: String(entry?.checkKey || '')
        });
    });
    if (added) saveLasilistaVarastoEvents(events);
}

function removeLasilistaVarastoEventsForCheck(checkKey) {
    if (lasilistaVarastoApplyingRemote) return;
    const key = String(checkKey || '');
    if (!key) return;
    const events = loadLasilistaVarastoEvents();
    const next = events.filter((event) => event.checkKey !== key);
    if (next.length === events.length) return;
    saveLasilistaVarastoEvents(next);
}

function parseLasilistaIncoming(source) {
    const rows = [];
    (Array.isArray(source) ? source : []).forEach((row) => {
        const type = normalizeLasilistaType(row?.type);
        const bundles = Math.floor(Number(row?.bundles));
        if (!type || !Number.isFinite(bundles) || bundles <= 0) return;
        const existing = rows.find((item) => item.type === type);
        if (existing) existing.bundles += bundles;
        else rows.push({ type, bundles });
    });
    return rows.sort((a, b) => a.type.localeCompare(b.type, 'fi', { numeric: true }));
}

function loadLasilistaIncoming() {
    try {
        return parseLasilistaIncoming(JSON.parse(localStorage.getItem(LASILISTA_VARASTO_INCOMING_KEY) || '[]'));
    } catch (error) {
        return [];
    }
}

function saveLasilistaIncoming(rows) {
    localStorage.setItem(LASILISTA_VARASTO_INCOMING_KEY, JSON.stringify(parseLasilistaIncoming(rows)));
    queueLasilistaVarastoSync();
}

function orderLasilistaBundle(type, count) {
    if (lasilistaVarastoApplyingRemote) return false;
    const normalized = normalizeLasilistaType(type);
    const bundles = Number(count);
    if (!normalized || !Number.isInteger(bundles) || bundles <= 0) return false;
    const rows = loadLasilistaIncoming();
    const existing = rows.find((row) => row.type === normalized);
    if (existing) existing.bundles += bundles;
    else rows.push({ type: normalized, bundles });
    saveLasilistaIncoming(rows);
    return true;
}

function acknowledgeLasilistaIncoming(type) {
    if (lasilistaVarastoApplyingRemote) return;
    const normalized = normalizeLasilistaType(type);
    if (!normalized) return;
    const rows = loadLasilistaIncoming();
    const row = rows.find((item) => item.type === normalized);
    if (!row) return;
    const meters = row.bundles * LASILISTA_BUNDLE_METERS;
    saveLasilistaIncoming(rows.filter((item) => item.type !== normalized));
    const stock = loadLasilistaVarasto();
    const existing = stock.find((item) => item.type === normalized);
    if (existing) existing.meters += meters;
    else stock.push({ type: normalized, meters });
    saveLasilistaVarasto(stock);
    recordLasilistaVarastoEvents([{ kind: 'lisays', type: normalized, meters }]);
}

function buildLasilistaVarastoPayload() {
    return {
        items: loadLasilistaVarasto(),
        wastePercent: loadLasilistaWastePercent(),
        cards: loadLasilistaCards(),
        events: loadLasilistaVarastoEvents(),
        incoming: loadLasilistaIncoming()
    };
}

function lasilistaVarastoPayloadFromRemote(data) {
    const items = collectLasilistaStockItems(Array.isArray(data?.items) ? data.items : []);
    const percent = parseLasilistaWasteInput(data?.wastePercent);
    return {
        items,
        wastePercent: percent == null ? LASILISTA_WASTE_DEFAULT : percent,
        cards: parseLasilistaCards(data?.cards),
        events: parseLasilistaVarastoEvents(data?.events),
        incoming: parseLasilistaIncoming(data?.incoming)
    };
}

function lasilistaVarastoStateKey(state) {
    return JSON.stringify({
        items: (state?.items || []).map((item) => ({ type: item.type, meters: item.meters })),
        wastePercent: state?.wastePercent,
        cards: Object.keys(state?.cards || {}).sort().map((type) => ({
            type,
            orderBundles: state.cards[type].orderBundles,
            alertMeters: state.cards[type].alertMeters
        })),
        events: (state?.events || []).map((event) => ({
            id: event.id,
            kind: event.kind,
            type: event.type,
            meters: event.meters,
            dayKey: event.dayKey,
            at: event.at,
            checkKey: event.checkKey || ''
        })),
        incoming: (state?.incoming || []).map((row) => ({ type: row.type, bundles: row.bundles }))
    });
}

function lasilistaVarastoLocalHasData() {
    const raw = readLasilistaVarastoRaw();
    const items = collectLasilistaStockItems(Array.isArray(raw.items) ? raw.items : []);
    return items.length > 0
        || Object.prototype.hasOwnProperty.call(raw, 'wastePercent')
        || Object.keys(loadLasilistaCards()).length > 0
        || loadLasilistaVarastoEvents().length > 0
        || loadLasilistaIncoming().length > 0;
}

function applyLasilistaVarastoPayload(state) {
    lasilistaVarastoApplyingRemote = true;
    try {
        localStorage.setItem(LASILISTA_VARASTO_KEY, JSON.stringify(withLasilistaCards({
            items: state.items || [],
            wastePercent: state.wastePercent
        }, state.cards)));
        localStorage.setItem(LASILISTA_VARASTO_EVENTS_KEY, JSON.stringify(state.events || []));
        localStorage.setItem(LASILISTA_VARASTO_INCOMING_KEY, JSON.stringify(state.incoming || []));
    } finally {
        lasilistaVarastoApplyingRemote = false;
    }
}

function queueLasilistaVarastoSync() {
    if (lasilistaVarastoApplyingRemote || lasilistaVarastoSyncQueued) return;
    lasilistaVarastoSyncQueued = true;
    queueMicrotask(() => {
        lasilistaVarastoSyncQueued = false;
        void syncLasilistaVarastoToFirestore();
    });
}

async function syncLasilistaVarastoToFirestore() {
    if (lasilistaVarastoApplyingRemote || !lasilistaVarastoLoaded) return;
    if (!window.firebase || !window.firebase.db || !currentUser) return;
    try {
        const { db, doc, setDoc, serverTimestamp } = window.firebase;
        const payload = buildLasilistaVarastoPayload();
        payload.updatedBy = currentUser.email;
        payload.updatedAt = serverTimestamp();
        await setDoc(doc(db, 'mitatState', 'lasilistaVarasto'), payload);
    } catch (error) {
        console.error('❌ Lasilista varasto -synkka epäonnistui:', error);
    }
}

function parseLasilistaLine(line) {
    const trimmed = String(line || '').trim();
    if (!trimmed) return null;
    const match = trimmed.match(/^(\d+)\s*x\s*(\d+)\s+(\d+)\s*m?\s*$/i);
    if (!match) return { invalid: true };
    const type = `${parseInt(match[1], 10)}x${parseInt(match[2], 10)}`;
    const meters = parseInt(match[3], 10);
    if (!type || !Number.isFinite(meters) || meters <= 0) return { invalid: true };
    return { type, meters };
}

function parseLasilistaBatch(text) {
    const additions = [];
    let skipped = 0;
    String(text || '').split(/\r?\n/).forEach((line) => {
        if (!String(line || '').trim()) return;
        const parsed = parseLasilistaLine(line);
        if (!parsed || parsed.invalid || !parsed.type) {
            skipped += 1;
            return;
        }
        const existing = additions.find((row) => row.type === parsed.type);
        if (existing) existing.meters += parsed.meters;
        else additions.push({ type: parsed.type, meters: parsed.meters });
    });
    return { additions, skipped };
}

function mergeLasilistaAdditions(items, additions) {
    const next = (items || []).map((item) => ({ type: item.type, meters: item.meters }));
    (additions || []).forEach((add) => {
        const existing = next.find((row) => row.type === add.type);
        if (existing) existing.meters += add.meters;
        else next.push({ type: add.type, meters: add.meters });
    });
    return sortLasilistaStock(next);
}

function collectProductionLasilistaMetersBySize(jobNumber) {
    const sahatutBySize = {};
    const sahaamattomatBySize = {};
    const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
    collectVisibleProductionItems(jobNumber).forEach(({ key, jobNumber: sourceJob, item }) => {
        if (!jobNumber && isKuormaKoeJob(sourceJob)) return;
        (item?.data || []).forEach((section) => {
            if (!isLasilistaSectionTitle(section.title)) return;
            const displayTitle = getLasilistaSectionTitle(section.title, item);
            const size = parseSizeFromSectionTitle(displayTitle) || String(item?.lasilistaSize || '').trim();
            if (!size) return;
            const metersBySize = checkedMitat[key] ? sahatutBySize : sahaamattomatBySize;
            (section.items || []).forEach((row) => {
                const parsed = parseLasilistaRow(row?.label || '');
                if (!parsed) return;
                metersBySize[size] = (metersBySize[size] || 0) + (parsed.length * parsed.count);
            });
        });
    });
    return { sahatutBySize, sahaamattomatBySize };
}

function collectSahaamattomatMetersByType() {
    const mmByType = {};
    const { sahaamattomatBySize } = collectProductionLasilistaMetersBySize();
    Object.keys(sahaamattomatBySize).forEach((size) => {
        const type = normalizeLasilistaType(size);
        const mm = Number(sahaamattomatBySize[size]);
        if (!type || !Number.isFinite(mm) || mm <= 0) return;
        mmByType[type] = (mmByType[type] || 0) + mm;
    });
    return mmByType;
}

function displayedLasilistaMeters(mm) {
    const meters = Number(mm) / 1000;
    if (!Number.isFinite(meters) || meters <= 0) return 0;
    return Math.round(meters * 100) / 100;
}

function formatLasilistaTableMeters(meters) {
    const amount = Number(meters);
    const rounded = Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0;
    return `${rounded.toLocaleString('fi-FI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}m`;
}

function formatLasilistaStockCompact(meters) {
    return formatLasilistaTableMeters(meters);
}

function formatLasilistaCapacityInput(meters) {
    const amount = Number(meters);
    const rounded = Number.isFinite(amount) ? Math.round(amount * 10) / 10 : 0;
    return String(rounded).replace('.', ',');
}

function parseLasilistaCapacityInput(value) {
    const trimmed = String(value || '').trim().replace(/m\s*$/i, '').replace(/\s/g, '').replace(',', '.');
    if (!trimmed || !/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
    const amount = Number(trimmed);
    if (!Number.isFinite(amount)) return null;
    return Math.round(amount * 100) / 100;
}

function commitLasilistaCapacity(input, summary) {
    const type = normalizeLasilistaType(input.dataset.lasilistaType);
    const stock = loadLasilistaVarasto();
    const existing = type ? stock.find((row) => row.type === type) : null;
    const current = existing ? existing.meters : 0;
    const parsed = parseLasilistaCapacityInput(input.value);
    if (!type || parsed == null) {
        input.value = formatLasilistaTableMeters(current);
        showToast('Kirjoita metrimäärä, esimerkiksi 500.', 'warning');
        return;
    }
    if (parsed === current) {
        input.value = formatLasilistaTableMeters(current);
        return;
    }
    if (existing) existing.meters = parsed;
    else stock.push({ type, meters: parsed });
    saveLasilistaVarasto(stock);
    refreshLasilistaVarastoList(summary);
}

function collectItemLasilistaMetersByType(item) {
    const mmByType = {};
    (item?.data || []).forEach((section) => {
        if (!isLasilistaSectionTitle(section.title)) return;
        const displayTitle = getLasilistaSectionTitle(section.title, item);
        const size = parseSizeFromSectionTitle(displayTitle) || String(item?.lasilistaSize || '').trim();
        const type = normalizeLasilistaType(size);
        if (!type) return;
        (section.items || []).forEach((row) => {
            const parsed = parseLasilistaRow(row?.label || '');
            if (!parsed) return;
            mmByType[type] = (mmByType[type] || 0) + (parsed.length * parsed.count);
        });
    });
    return mmByType;
}

function itemFromLasilistaCheckKey(checkKey) {
    const jobNumber = jobNumberFromCheckKey(checkKey);
    if (!jobNumber) return null;
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const itemName = String(checkKey || '').slice(jobNumber.length + 1);
    return mittatData[jobNumber]?.[itemName] || null;
}

function applyLasilistaCheckpointToVarasto(checkKey, checked) {
    const item = itemFromLasilistaCheckKey(checkKey);
    if (!itemHasLasilistat(item)) return;
    if (!checked) removeLasilistaVarastoEventsForCheck(checkKey);
    const mmByType = collectItemLasilistaMetersByType(item);
    const sign = checked ? -1 : 1;
    const stock = loadLasilistaVarasto();
    const factor = 1 + loadLasilistaWastePercent() / 100;
    const sawn = [];
    let changed = false;
    Object.keys(mmByType).forEach((type) => {
        const meters = displayedLasilistaMeters(Number(mmByType[type]) * factor);
        if (!meters) return;
        changed = true;
        const existing = stock.find((row) => row.type === type);
        if (existing) existing.meters += meters * sign;
        else stock.push({ type, meters: meters * sign });
        if (checked) sawn.push({ kind: 'sahaus', type, meters, checkKey });
    });
    if (changed) saveLasilistaVarasto(stock);
    if (checked && sawn.length) recordLasilistaVarastoEvents(sawn);
}

function buildLasilistaVarastoListHtml(items) {
    const stock = items || [];
    const uncutMm = collectSahaamattomatMetersByType();
    const rows = stock.map((item) => ({ type: item.type, meters: item.meters }));
    Object.keys(uncutMm).forEach((type) => {
        if (!rows.some((row) => row.type === type)) rows.push({ type, meters: 0 });
    });
    const visible = sortLasilistaStock(rows);
    if (visible.length === 0) {
        return '<p class="maali-varasto-empty">Varastossa ei ole lasilistoja.</p>';
    }
    let html = '<table class="lasilista-varasto-table">';
    html += '<thead><tr>';
    html += '<th scope="col"><span class="visually-hidden">tyyppi</span></th>';
    html += '<th scope="col">varaston kapasiteetti</th>';
    html += '<th scope="col">tuotannossa sahaamatta</th>';
    html += '<th scope="col">ylimäärä kapasiteetti</th>';
    html += '<th scope="col">lasilistan tilaus</th>';
    html += '</tr></thead><tbody>';
    const wastePercent = loadLasilistaWastePercent();
    visible.forEach((item) => {
        const uncut = displayedLasilistaMeters(uncutMm[item.type] || 0);
        const wasteMeters = Math.round((uncut * wastePercent / 100) * 100) / 100;
        const spare = Math.round((item.meters - uncut - wasteMeters) * 100) / 100;
        const card = lasilistaCardStored(item.type);
        const short = spare < card.alertMeters;
        const type = escapeHtmlText(item.type);
        const uncutLabel = `${formatLasilistaTableMeters(uncut)}${formatLasilistaWasteSuffix(uncut, wastePercent)}`;
        html += `<tr${short ? ' class="is-zero"' : ''}>`;
        html += `<th scope="row"><button type="button" class="lasilista-tuotekortti-btn" data-lasilista-card="${type}" aria-label="Tuotekortti, ${type}">${type}</button></th>`;
        html += '<td class="lasilista-varasto-capacity-cell">';
        html += `<input type="text" class="lasilista-varasto-capacity" inputmode="decimal" data-lasilista-type="${type}" value="${formatLasilistaTableMeters(item.meters)}" aria-label="${type} varaston kapasiteetti, metriä" autocomplete="off" spellcheck="false">`;
        html += '</td>';
        html += `<td>${uncutLabel}</td>`;
        html += `<td>${formatLasilistaStockCompact(spare)}</td>`;
        html += '<td class="lasilista-tilaus-cell">';
        html += `<span class="lasilista-tilaus-info">${LASILISTA_BUNDLE_LENGTH_M}m x ${LASILISTA_BUNDLE_COUNT} kpl = ${LASILISTA_BUNDLE_METERS}m</span>`;
        html += `<input type="number" class="lasilista-tilaus-qty" min="1" step="1" value="${card.orderBundles}" inputmode="numeric" aria-label="${type} nippujen määrä" autocomplete="off">`;
        html += `<button type="button" class="btn btn-primary btn-sm lasilista-tilaus-btn" data-lasilista-order="${type}">Tilaa</button>`;
        html += '</td>';
        html += '</tr>';
    });
    html += '</tbody></table>';
    return html;
}

function formatLasilistaWasteSuffix(uncutMeters, percent) {
    if (!(Number(percent) > 0)) return '';
    const waste = Math.round((Number(uncutMeters) * Number(percent) / 100) * 100) / 100;
    return ` (+ ${formatLasilistaCapacityInput(percent)}% = ${formatLasilistaStockCompact(waste)})`;
}

function buildLasilistaVarastoHtml(draft, open, wasteDraft) {
    const text = draft == null ? '' : String(draft);
    const wasteText = wasteDraft == null
        ? formatLasilistaCapacityInput(loadLasilistaWastePercent())
        : String(wasteDraft);
    let html = '<div class="tuotanto-content-block">';
    html += `<details data-section="lasilista-varasto"${open ? ' open' : ''}>`;
    html += '<summary class="tuotanto-content-row">Lasilista varasto</summary>';
    html += '<div class="tuotanto-content-panel">';
    html += `<div id="lasilistaVarastoResults">${buildLasilistaVarastoListHtml(loadLasilistaVarasto())}</div>`;
    html += `<div class="lasilista-tulevat" id="lasilistaVarastoIncoming">${buildLasilistaIncomingHtml()}</div>`;
    html += '<div class="maali-varasto-add">';
    html += '<label class="maali-varasto-label" for="lasilistaVarastoAdd">Lisää lasilistoja</label>';
    html += '<p class="maali-varasto-hint">Yksi tyyppi riville. Metrit merkitään 250m.</p>';
    html += `<textarea id="lasilistaVarastoAdd" class="maali-varasto-input" rows="4" spellcheck="false" placeholder="12x20 250m&#10;15x20 180m">${escapeHtmlText(text)}</textarea>`;
    html += '<div class="maali-varasto-add-actions">';
    html += '<button type="button" class="btn btn-primary btn-sm maali-varasto-add-btn" id="lasilistaVarastoAddBtn">Lisää varastoon</button>';
    html += '</div></div>';
    html += '<div class="lasilista-hukka">';
    html += '<label class="lasilista-hukka-label" for="lasilistaHukka">hukkamäärä</label>';
    html += `<input type="text" id="lasilistaHukka" class="lasilista-hukka-input" inputmode="decimal" value="${escapeHtmlText(wasteText)}" aria-label="Hukkamäärä prosentteina" autocomplete="off" spellcheck="false">`;
    html += '<span class="lasilista-hukka-unit">%</span>';
    html += '</div>';
    html += `<div class="maali-viikko" id="lasilistaVarastoWeek">${buildLasilistaViikkoHtml()}</div>`;
    html += '<dialog id="lasilistaTuotekortti" class="maali-tuotekortti" aria-labelledby="lasilistaTuotekorttiTitle">';
    html += '<h2 id="lasilistaTuotekorttiTitle" class="maali-tuotekortti-title"></h2>';
    html += '<dl class="maali-tuotekortti-fields">';
    html += '<div><dt>Koko</dt><dd data-lasilista-field="koko"></dd></div>';
    html += '<div><dt>Yleinen tilausmäärä</dt><dd class="maali-tuotekortti-edit"><input type="number" class="maali-tuotekortti-input" min="1" step="1" inputmode="numeric" data-lasilista-card-field="orderBundles" aria-label="Yleinen tilausmäärä nippuina"><span>nippua</span></dd></div>';
    html += '<div><dt>Hälyraja</dt><dd class="maali-tuotekortti-edit"><input type="text" class="maali-tuotekortti-input" inputmode="decimal" data-lasilista-card-field="alertMeters" aria-label="Hälyraja metreissä"><span>m</span></dd></div>';
    html += '</dl>';
    html += '<button type="button" class="maali-tuotekortti-close" id="lasilistaTuotekorttiClose">Sulje</button>';
    html += '</dialog>';
    html += '</div></details></div>';
    return html;
}

function refreshLasilistaVarastoList(root) {
    const scope = root || document.getElementById('materiaaliVarastoView');
    if (!scope) return;
    const results = scope.querySelector('#lasilistaVarastoResults');
    if (!results) return;
    results.innerHTML = buildLasilistaVarastoListHtml(loadLasilistaVarasto());
}

function buildLasilistaIncomingHtml() {
    const rows = loadLasilistaIncoming();
    let html = '<div class="maali-section-label">Tulevat paketit</div>';
    if (rows.length === 0) {
        html += '<p class="maali-varasto-empty">Ei tulevia paketteja.</p>';
        return html;
    }
    html += '<ul class="maali-tilaus-list">';
    rows.forEach((row) => {
        const type = escapeHtmlText(row.type);
        const bundleLabel = row.bundles === 1 ? '1 nippu' : `${row.bundles} nippua`;
        const meters = formatLasilistaTableMeters(row.bundles * LASILISTA_BUNDLE_METERS);
        html += '<li class="maali-tilaus-row">';
        html += `<span class="maali-tilaus-text">${type}  ${bundleLabel}, ${meters}</span>`;
        html += `<button type="button" class="maali-tilaus-ack" data-lasilista-ack="${type}">Kuittaa</button>`;
        html += '</li>';
    });
    html += '</ul>';
    return html;
}

function refreshLasilistaIncoming(root) {
    const scope = root || document.getElementById('materiaaliVarastoView');
    const incoming = scope && scope.querySelector('#lasilistaVarastoIncoming');
    if (incoming) incoming.innerHTML = buildLasilistaIncomingHtml();
}

function resolveLasilistaVarastoWeek() {
    return selectedLasilistaVarastoWeek || currentIsoWeekKey();
}

function collectLasilistaVarastoWeekKeys(extraWeekKey) {
    const weeks = new Set();
    loadLasilistaVarastoEvents().forEach((event) => {
        const key = dayKeyToIsoWeekKey(event.dayKey);
        if (key) weeks.add(key);
    });
    if (extraWeekKey) weeks.add(extraWeekKey);
    return [...weeks].sort().reverse();
}

function lasilistaVarastoWeekDays(weekKey) {
    const byDay = new Map();
    loadLasilistaVarastoEvents().forEach((event) => {
        if (dayKeyToIsoWeekKey(event.dayKey) !== weekKey) return;
        const day = byDay.get(event.dayKey) || { dayKey: event.dayKey, sahaus: new Map(), lisays: new Map() };
        const bucket = event.kind === 'lisays' ? day.lisays : day.sahaus;
        bucket.set(event.type, (bucket.get(event.type) || 0) + event.meters);
        byDay.set(event.dayKey, day);
    });
    const toRows = (bucket) => [...bucket.entries()]
        .map(([type, meters]) => ({ type, meters: Math.round(meters * 100) / 100 }))
        .filter((row) => row.meters > 0)
        .sort((a, b) => a.type.localeCompare(b.type, 'fi', { numeric: true }));
    return [...byDay.values()]
        .map((day) => ({ dayKey: day.dayKey, sahaus: toRows(day.sahaus), lisays: toRows(day.lisays) }))
        .filter((day) => day.sahaus.length || day.lisays.length)
        .sort((a, b) => dayKeySortValue(a.dayKey) - dayKeySortValue(b.dayKey));
}

function formatLasilistaWeekLines(rows, separator) {
    return (rows || []).map((row) => `${row.type} ${formatLasilistaTableMeters(row.meters)}`).join(separator);
}

function buildLasilistaViikkoHtml() {
    const weekKey = resolveLasilistaVarastoWeek();
    const weeks = collectLasilistaVarastoWeekKeys(weekKey);
    const days = lasilistaVarastoWeekDays(weekKey);
    let html = '<div class="maali-viikko-header">';
    html += '<div class="maali-section-label">Viikkonäkymä</div>';
    html += '<div class="maali-viikko-controls">';
    html += '<button type="button" class="maali-viikko-btn" data-lasilista-week="-1" aria-label="Edellinen viikko">‹</button>';
    html += '<select id="lasilistaVarastoWeekSelect" class="maali-viikko-select" aria-label="Viikko">';
    weeks.forEach((week) => {
        const selected = week === weekKey ? ' selected' : '';
        html += `<option value="${escapeHtmlText(week)}"${selected}>${escapeHtmlText(formatIsoWeekLabel(week))}</option>`;
    });
    html += '</select>';
    html += '<button type="button" class="maali-viikko-btn" data-lasilista-week="1" aria-label="Seuraava viikko">›</button>';
    html += '</div></div>';
    html += '<table class="maali-viikko-table"><thead><tr>';
    html += '<th scope="col">päivä</th>';
    html += '<th scope="col">sahaus</th>';
    html += '<th scope="col">lisäys</th>';
    html += '</tr></thead><tbody>';
    if (days.length === 0) {
        html += '<tr><td colspan="3" class="maali-viikko-empty">Ei muutoksia tällä viikolla.</td></tr>';
    } else {
        days.forEach((day) => {
            html += '<tr>';
            html += `<td>${escapeHtmlText(dayKeyToFinnishDate(day.dayKey))}</td>`;
            html += `<td class="lasilista-viikko-cell">${escapeHtmlText(formatLasilistaWeekLines(day.sahaus, '\n'))}</td>`;
            html += `<td class="lasilista-viikko-cell">${escapeHtmlText(formatLasilistaWeekLines(day.lisays, '\n'))}</td>`;
            html += '</tr>';
        });
    }
    html += '</tbody></table>';
    html += '<button type="button" class="btn btn-outline-secondary btn-sm maali-viikko-copy" id="lasilistaVarastoWeekCopy">Kopioi</button>';
    return html;
}

function refreshLasilistaViikko(root) {
    const scope = root || document.getElementById('materiaaliVarastoView');
    const week = scope && scope.querySelector('#lasilistaVarastoWeek');
    if (week) week.innerHTML = buildLasilistaViikkoHtml();
}

async function copyLasilistaVarastoWeek(btn) {
    const days = lasilistaVarastoWeekDays(resolveLasilistaVarastoWeek());
    const lines = ['päivä\tsahaus\tlisäys'];
    days.forEach((day) => {
        lines.push([
            dayKeyToFinnishDate(day.dayKey),
            formatLasilistaWeekLines(day.sahaus, ', '),
            formatLasilistaWeekLines(day.lisays, ', ')
        ].map(lapivientiTsvCell).join('\t'));
    });
    try {
        await copyPakettiTextToClipboard(lines.join('\n'));
        flashPakettiCopyButton(btn);
    } catch (error) {
        showToast('Kopiointi epäonnistui.', 'error');
    }
}

function addLasilistatFromInput(summary) {
    const area = summary.querySelector('#lasilistaVarastoAdd');
    if (!area) return;
    const { additions, skipped } = parseLasilistaBatch(area.value);
    if (additions.length === 0) {
        showToast(skipped > 0 ? 'Riveistä puuttui tyyppi tai metrit.' : 'Kirjoita vähintään yksi lasilista.', 'warning');
        return;
    }
    saveLasilistaVarasto(mergeLasilistaAdditions(loadLasilistaVarasto(), additions));
    recordLasilistaVarastoEvents(additions.map((add) => ({
        kind: 'lisays',
        type: add.type,
        meters: add.meters
    })));
    area.value = '';
    refreshLasilistaVarastoList(summary);
    refreshLasilistaViikko(summary);
    showToast(skipped > 0 ? 'Lisätty varastoon. Osa riveistä ohitettiin.' : 'Lisätty varastoon.', 'success');
}

function openLasilistaTuotekortti(type) {
    const key = normalizeLasilistaType(type);
    const dialog = document.getElementById('lasilistaTuotekortti');
    if (!key || !dialog) return;
    const card = lasilistaCardStored(key);
    dialog.dataset.lasilistaType = key;
    const title = dialog.querySelector('#lasilistaTuotekorttiTitle');
    if (title) title.textContent = key;
    const koko = dialog.querySelector('[data-lasilista-field="koko"]');
    if (koko) koko.textContent = key;
    const order = dialog.querySelector('[data-lasilista-card-field="orderBundles"]');
    const alertMeters = dialog.querySelector('[data-lasilista-card-field="alertMeters"]');
    if (order) order.value = String(card.orderBundles);
    if (alertMeters) alertMeters.value = formatLasilistaCapacityInput(card.alertMeters);
    if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
}

function saveOpenLasilistaKortti(dialog) {
    const type = normalizeLasilistaType(dialog?.dataset?.lasilistaType);
    if (!type) return;
    const orderRaw = Math.floor(Number(dialog.querySelector('[data-lasilista-card-field="orderBundles"]')?.value));
    const alertRaw = parseLasilistaCapacityInput(dialog.querySelector('[data-lasilista-card-field="alertMeters"]')?.value);
    if (!Number.isInteger(orderRaw) || orderRaw <= 0 || alertRaw == null || alertRaw < 0) return;
    saveLasilistaCard(type, { orderBundles: orderRaw, alertMeters: alertRaw });
    refreshLasilistaVarastoList(document.getElementById('materiaaliVarastoView'));
}

function bindLasilistaVarastoOnce() {
    const summary = document.getElementById('materiaaliVarastoView');
    if (!summary || summary.dataset.lasilistaBound === '1') return;
    summary.dataset.lasilistaBound = '1';
    summary.addEventListener('click', (event) => {
        const cardBtn = event.target.closest ? event.target.closest('[data-lasilista-card]') : null;
        if (cardBtn && summary.contains(cardBtn)) {
            openLasilistaTuotekortti(cardBtn.dataset.lasilistaCard);
            return;
        }
        const closeCard = event.target.closest ? event.target.closest('#lasilistaTuotekorttiClose') : null;
        if (closeCard && summary.contains(closeCard)) {
            const dialog = summary.querySelector('#lasilistaTuotekortti');
            if (dialog && dialog.open) dialog.close();
            return;
        }
        const addBtn = event.target.closest ? event.target.closest('#lasilistaVarastoAddBtn') : null;
        if (addBtn && summary.contains(addBtn)) {
            addLasilistatFromInput(summary);
            return;
        }
        const orderBtn = event.target.closest ? event.target.closest('[data-lasilista-order]') : null;
        if (orderBtn && summary.contains(orderBtn)) {
            const cell = orderBtn.closest('.lasilista-tilaus-cell');
            const qtyInput = cell && cell.querySelector('.lasilista-tilaus-qty');
            const qty = qtyInput ? Number(String(qtyInput.value).trim().replace(',', '.')) : 1;
            if (!orderLasilistaBundle(orderBtn.dataset.lasilistaOrder, qty)) {
                showToast('Kirjoita nippujen määrä, esimerkiksi 2.', 'warning');
                return;
            }
            if (qtyInput) qtyInput.value = String(lasilistaCardStored(orderBtn.dataset.lasilistaOrder).orderBundles);
            refreshLasilistaIncoming(summary);
            return;
        }
        const ackBtn = event.target.closest ? event.target.closest('[data-lasilista-ack]') : null;
        if (ackBtn && summary.contains(ackBtn)) {
            acknowledgeLasilistaIncoming(ackBtn.dataset.lasilistaAck);
            refreshLasilistaVarastoList(summary);
            refreshLasilistaIncoming(summary);
            refreshLasilistaViikko(summary);
            return;
        }
        const weekBtn = event.target.closest ? event.target.closest('[data-lasilista-week]') : null;
        if (weekBtn && summary.contains(weekBtn)) {
            const delta = Number(weekBtn.dataset.lasilistaWeek);
            if (!delta) return;
            selectedLasilistaVarastoWeek = shiftIsoWeekKey(resolveLasilistaVarastoWeek(), delta);
            refreshLasilistaViikko(summary);
            return;
        }
        const copyBtn = event.target.closest ? event.target.closest('#lasilistaVarastoWeekCopy') : null;
        if (copyBtn && summary.contains(copyBtn)) {
            void copyLasilistaVarastoWeek(copyBtn);
        }
    });
    summary.addEventListener('input', (event) => {
        const target = event.target;
        if (!target || !summary.contains(target)) return;
        const cardField = target.closest ? target.closest('[data-lasilista-card-field]') : null;
        const dialog = summary.querySelector('#lasilistaTuotekortti');
        if (cardField && dialog && dialog.contains(cardField)) {
            saveOpenLasilistaKortti(dialog);
            return;
        }
        if (target.id !== 'lasilistaHukka') return;
        target.dataset.dirty = '1';
        previewLasilistaWaste(target, summary);
    });
    summary.addEventListener('change', (event) => {
        const target = event.target;
        if (!target || !summary.contains(target)) return;
        const cardField = target.closest ? target.closest('[data-lasilista-card-field]') : null;
        const dialog = summary.querySelector('#lasilistaTuotekortti');
        if (cardField && dialog && dialog.contains(cardField)) {
            saveOpenLasilistaKortti(dialog);
            return;
        }
        if (target.id === 'lasilistaHukka') {
            commitLasilistaWaste(target, summary);
            return;
        }
        if (target.id === 'lasilistaVarastoWeekSelect') {
            const parsed = parseIsoWeekKey(target.value);
            if (!parsed) return;
            selectedLasilistaVarastoWeek = `${parsed.year}-W${String(parsed.week).padStart(2, '0')}`;
            refreshLasilistaViikko(summary);
            return;
        }
        const input = target.closest ? target.closest('.lasilista-varasto-capacity') : null;
        if (input && summary.contains(input)) commitLasilistaCapacity(input, summary);
    });
    summary.addEventListener('keydown', (event) => {
        const target = event.target;
        if (!target || !summary.contains(target) || event.key !== 'Enter') return;
        const capacity = target.closest ? target.closest('.lasilista-varasto-capacity') : null;
        const cardField = target.closest ? target.closest('[data-lasilista-card-field]') : null;
        if (target.id !== 'lasilistaHukka' && !capacity && !cardField) return;
        event.preventDefault();
        target.blur();
    });
}

function previewLasilistaWaste(input, summary) {
    const parsed = parseLasilistaWasteInput(input.value);
    if (parsed == null || parsed === loadLasilistaWastePercent()) return;
    saveLasilistaWastePercent(parsed);
    refreshLasilistaVarastoList(summary);
}

function commitLasilistaWaste(input, summary) {
    const current = loadLasilistaWastePercent();
    const formatted = formatLasilistaCapacityInput(current);
    if (input.dataset.dirty !== '1') {
        input.value = formatted;
        return;
    }
    const parsed = parseLasilistaWasteInput(input.value);
    if (parsed == null) {
        input.value = formatted;
        delete input.dataset.dirty;
        showToast('Kirjoita hukkaprosentti väliltä 0–100.', 'warning');
        return;
    }
    input.value = formatLasilistaCapacityInput(parsed);
    delete input.dataset.dirty;
    if (parsed === current) return;
    saveLasilistaWastePercent(parsed);
    refreshLasilistaVarastoList(summary);
}

function buildTuotantoContentSummary(jobNumber, openSections, options) {
    const visibleItems = collectVisibleProductionItems(jobNumber);
    const doneMitat = JSON.parse(localStorage.getItem('doneMitat') || '{}');
    const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
    const checkedKulmalistat = JSON.parse(localStorage.getItem('checkedKulmalistat') || '{}');
    const checkedPaneelit = JSON.parse(localStorage.getItem('checkedPaneelit') || '{}');
    const typeOrder = [
        { key: 'ovi', label: 'Ovia' },
        { key: 'ikkuna', label: 'Ikkunoita' },
        { key: 'verkko-ovi', label: 'Verkko-ovia' },
        { key: 'verkkoseina', label: 'Verkkoseiniä' },
        { key: 'paneliovi', label: 'Paneliovia' }
    ];
    const stageOrder = [
        { key: 'tehty', label: 'Tehty' },
        { key: 'lasilistat', label: 'Lasilistat' },
        { key: 'kulmalistat', label: 'Kulmalistat' },
        { key: 'paneelit', label: 'Paneelit' }
    ];
    const counts = {
        ovi: 0,
        ikkuna: 0,
        'verkko-ovi': 0,
        verkkoseina: 0,
        paneliovi: 0
    };
    const stagesByType = {
        ovi: { tehty: 0, lasilistat: 0, kulmalistat: 0, paneelit: 0 },
        ikkuna: { tehty: 0, lasilistat: 0, kulmalistat: 0, paneelit: 0 },
        'verkko-ovi': { tehty: 0, lasilistat: 0, kulmalistat: 0, paneelit: 0 },
        verkkoseina: { tehty: 0, lasilistat: 0, kulmalistat: 0, paneelit: 0 },
        paneliovi: { tehty: 0, lasilistat: 0, kulmalistat: 0, paneelit: 0 }
    };
    const colors = new Set();
    const { sahatutBySize, sahaamattomatBySize } = collectProductionLasilistaMetersBySize(jobNumber);

    visibleItems.forEach(({ key, item }) => {
        const type = classifyProductionItem(item);
        if (counts[type] !== undefined) counts[type] += 1;
        const typeStages = stagesByType[type];
        const isDone = !!doneMitat[key];
        if (typeStages) {
            if (isDone) {
                typeStages.tehty += 1;
            } else {
                if (itemHasLasilistat(item) && checkedMitat[key]) typeStages.lasilistat += 1;
                if (itemHasKulmalistat(item) && checkedKulmalistat[key]) typeStages.kulmalistat += 1;
                if (itemHasPaneelit(item) && checkedPaneelit[key]) typeStages.paneelit += 1;
            }
        }
        const color = String(item?.lasilistaColor || '').trim();
        if (color) colors.add(color);
    });

    const sectionOpen = (id) => (openSections instanceof Set && openSections.has(id)) ? ' open' : '';

    let html = '<div class="tuotanto-content-summary-inner">';
    if (!jobNumber) {
        html += '<h3 class="tuotanto-content-heading">Tuotantosivun sisältö</h3>';
    }
    html += '<div class="tuotanto-content-block">';
    html += `<details data-section="tuotteet"${sectionOpen('tuotteet')}>`;
    html += '<summary class="tuotanto-content-row tuotanto-content-row--total">Tuotteita</summary>';
    html += '<div class="tuotanto-content-panel">';
    html += '<table class="tuotanto-content-grid">';
    html += '<thead><tr>';
    html += '<th scope="col"></th>';
    html += '<th scope="col">kpl</th>';
    html += '<th scope="col">Tehty</th>';
    html += '<th scope="col">Lasilistat</th>';
    html += '<th scope="col">Kulmalistat</th>';
    html += '<th scope="col">Paneelit</th>';
    html += '</tr></thead><tbody>';
    const stageTotals = { tehty: 0, lasilistat: 0, kulmalistat: 0, paneelit: 0 };
    typeOrder.forEach(({ key, label }) => {
        if (counts[key] <= 0) return;
        const typeStages = stagesByType[key];
        stageOrder.forEach(({ key: stageKey }) => {
            stageTotals[stageKey] += typeStages[stageKey];
        });
        html += '<tr>';
        html += `<th scope="row">${label}</th>`;
        html += `<td>${counts[key]}</td>`;
        stageOrder.forEach(({ key: stageKey }) => {
            const stageCount = typeStages[stageKey];
            html += stageCount > 0
                ? `<td>${stageCount}</td>`
                : '<td class="is-empty">–</td>';
        });
        html += '</tr>';
    });
    html += '</tbody><tfoot><tr>';
    html += '<th scope="row">Yhteensä</th>';
    html += `<td>${visibleItems.length}</td>`;
    stageOrder.forEach(({ key: stageKey }) => {
        const stageCount = stageTotals[stageKey];
        html += stageCount > 0
            ? `<td>${stageCount}</td>`
            : '<td class="is-empty">–</td>';
    });
    html += '</tr></tfoot></table></div></details></div>';

    const productionColors = !!(options && options.productionColors);
    const colorList = Array.from(colors).sort((a, b) => a.localeCompare(b, 'fi'));
    html += '<div class="tuotanto-content-block">';
    html += `<details data-section="varit"${sectionOpen('varit')}>`;
    html += `<summary class="tuotanto-content-row">${productionColors ? 'Tuotannossa olevien tuotteiden värit' : 'Värit'}</summary>`;
    const colorListHtml = colorList.length === 0
        ? '<p class="text-muted small mb-0">Ei merkittyjä lasilistavärejä.</p>'
        : `<ul class="tuotanto-content-sublist">${colorList.map((color) => `<li>${escapeHtmlText(color)}</li>`).join('')}</ul>`;
    html += `<div class="tuotanto-content-panel">${colorListHtml}</div></details></div>`;

    const renderLasilistaGroup = (title, metersBySize) => {
        const sizes = Object.keys(metersBySize).sort((a, b) => a.localeCompare(b, 'fi', { numeric: true }));
        let groupHtml = `<div class="tuotanto-content-subrow">${title}</div>`;
        if (sizes.length === 0) {
            groupHtml += '<p class="text-muted small mb-0">Ei lasilistoja.</p>';
        } else {
            groupHtml += '<ul class="tuotanto-content-sublist">';
            sizes.forEach((size) => {
                groupHtml += `<li>${escapeHtmlText(size)} ${formatLasilistaMeters(metersBySize[size])} m</li>`;
            });
            groupHtml += '</ul>';
        }
        return groupHtml;
    };
    const hasLasilistaMeters = Object.keys(sahatutBySize).length > 0 || Object.keys(sahaamattomatBySize).length > 0;
    html += '<div class="tuotanto-content-block">';
    html += `<details data-section="lasilista"${sectionOpen('lasilista')}>`;
    html += '<summary class="tuotanto-content-row">Lasilista</summary>';
    html += '<div class="tuotanto-content-panel">';
    if (!hasLasilistaMeters) {
        html += '<p class="text-muted small mb-0">Ei lasilistoja.</p>';
    } else {
        html += renderLasilistaGroup('Sahatut', sahatutBySize);
        html += renderLasilistaGroup('Sahaamattomat', sahaamattomatBySize);
    }
    html += '</div></details></div></div>';
    return html;
}

function applyTuotantoContentViewUi() {
    const nakyma = isTuotantoketjuView
        ? 'tuotantoketju'
        : (isYleistaulukkoView
            ? 'yleistaulukko'
            : (isKuormaKapasiteettiView
                ? 'kuorma'
                : (isMateriaaliVarastoView
                    ? 'materiaali'
                    : (isLapivientiView ? 'lapivienti' : (isTuotantoContentView ? 'sisalto' : 'lista')))));
    document.querySelectorAll('input[data-tuotanto-nakyma]').forEach((input) => {
        input.checked = input.value === nakyma;
    });
    const overlay = isTuotantoContentView || isLapivientiView || isMateriaaliVarastoView || isKuormaKapasiteettiView || isYleistaulukkoView || isTuotantoketjuView;
    const view = document.getElementById('mittatView');
    if (view) {
        view.classList.toggle('mittat-nakyma-overlay', overlay);
        view.classList.toggle('mittat-nakyma-yleistaulukko', isYleistaulukkoView);
        view.classList.toggle('mittat-nakyma-tuotantoketju', isTuotantoketjuView);
    }
    const kokoonpanijatBtn = document.getElementById('osastoValikkoHeader');
    const toolbar = document.getElementById('tuotantoToolbarActions');
    const searchRow = document.getElementById('mitatSearchRow');
    const splitHost = document.getElementById('mitatSplitLayoutHost');
    const summary = document.getElementById('tuotantoContentSummary');
    const lapivienti = document.getElementById('lapivientiView');
    const materiaali = document.getElementById('materiaaliVarastoView');
    const kuorma = document.getElementById('kuormaKapasiteettiView');
    const yleistaulukko = document.getElementById('yleistaulukkoView');
    const tuotantoketju = document.getElementById('tuotantoketjuView');
    const koeQueueBar = isKuormaShownInProduction() && !overlay;
    if (kokoonpanijatBtn) kokoonpanijatBtn.style.display = (overlay || koeQueueBar) ? 'none' : '';
    if (toolbar) toolbar.style.display = (overlay || isKatseluMode()) ? 'none' : '';
    if (searchRow) searchRow.style.display = overlay ? 'none' : '';
    if (splitHost) splitHost.style.display = overlay ? 'none' : '';
    if (summary) {
        if (isTuotantoContentView) {
            const open = new Set();
            summary.querySelectorAll('details[data-section][open]').forEach((el) => {
                if (el.dataset.section) open.add(el.dataset.section);
            });
            summary.hidden = false;
            summary.innerHTML = buildTuotantoContentSummary(undefined, open, { productionColors: true });
        } else {
            summary.hidden = true;
            summary.innerHTML = '';
        }
    }
    if (lapivienti) {
        lapivienti.hidden = !isLapivientiView;
        lapivienti.innerHTML = isLapivientiView ? buildLapivientiTableHtml() : '';
    }
    if (materiaali) {
        if (isMateriaaliVarastoView) {
            const paintSearch = materiaali.querySelector('#maaliVarastoSearch');
            const paintAdd = materiaali.querySelector('#maaliVarastoAdd');
            const paintShowAll = materiaali.querySelector('#maaliVarastoShowAll');
            const lasilistaAdd = materiaali.querySelector('#lasilistaVarastoAdd');
            const lasilistaWaste = materiaali.querySelector('#lasilistaHukka');
            const keepWasteDraft = !!(lasilistaWaste
                && document.activeElement === lasilistaWaste
                && lasilistaWaste.dataset.dirty === '1');
            const paintOpen = !!materiaali.querySelector('details[data-section="maali"][open]');
            const lasilistaOpen = !!materiaali.querySelector('details[data-section="lasilista-varasto"][open]');
            materiaali.hidden = false;
            materiaali.innerHTML = buildMaaliVarastoHtml(
                paintSearch ? paintSearch.value : '',
                paintAdd ? paintAdd.value : '',
                !!(paintShowAll && paintShowAll.getAttribute('aria-expanded') === 'true'),
                paintOpen
            ) + buildLasilistaVarastoHtml(
                lasilistaAdd ? lasilistaAdd.value : '',
                lasilistaOpen,
                keepWasteDraft ? lasilistaWaste.value : null
            );
            if (keepWasteDraft) {
                const restoredWaste = materiaali.querySelector('#lasilistaHukka');
                if (restoredWaste) {
                    restoredWaste.dataset.dirty = '1';
                    restoredWaste.focus();
                    const end = restoredWaste.value.length;
                    restoredWaste.setSelectionRange(end, end);
                }
            }
            bindMaaliVarastoOnce();
            bindLasilistaVarastoOnce();
        } else {
            materiaali.hidden = true;
            materiaali.innerHTML = '';
        }
    }
    if (kuorma) {
        if (isKuormaKapasiteettiView && window.KuormaKapasiteetti) {
            kuorma.hidden = false;
            window.KuormaKapasiteetti.mount(kuorma);
        } else {
            kuorma.hidden = true;
            if (window.KuormaKapasiteetti) window.KuormaKapasiteetti.unmount(kuorma);
        }
    }
    if (yleistaulukko) {
        if (isYleistaulukkoView && window.Yleistaulukko) {
            yleistaulukko.hidden = false;
            window.Yleistaulukko.mount(yleistaulukko);
        } else {
            yleistaulukko.hidden = true;
            if (window.Yleistaulukko) window.Yleistaulukko.unmount(yleistaulukko);
        }
    }
    if (tuotantoketju) {
        if (isTuotantoketjuView && window.Tuotantoketju) {
            tuotantoketju.hidden = false;
            window.Tuotantoketju.mount(tuotantoketju);
        } else {
            tuotantoketju.hidden = true;
            if (window.Tuotantoketju) window.Tuotantoketju.unmount(tuotantoketju);
        }
    }
}

function setTuotantoDisplayMode(mode) {
    tuotantoDisplayMode = mode === 'tuotanto' ? 'tuotanto' : 'katselu';
    if (isKatseluMode()) {
        isPackingListMode = false;
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
        isLasilistaPdfMode = false;
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
        isKulmalistaPdfMode = false;
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
        isPaneeliPdfMode = false;
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
        isBlockAssignMode = false;
        selectedBlockJobNumber = null;
        selectedBlockItems = {};
        isShowingHiddenItems = false;
    }
    closeTuotantoDisplayOptionsMenu();
    showMitatForDisplayOptions();
}

function createKokoonpanijaId() {
    return `kp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// Poistettujen kokoonpanijoiden tunnukset ovat pysyviä hautakiviä. Ne tallennetaan
// paikallisesti ja molempiin Firestore-dokumentteihin, jotta kumpikaan dokumentti
// ei voi tuoda poistettua henkilöä takaisin ennen toista.
const KOKOONPANIJA_DELETED_KEY = 'kokoonpanijaDeletedIds';
let pendingKokoonpanijaDeletes = loadDeletedKokoonpanijaIds();

function loadDeletedKokoonpanijaIds() {
    try {
        const raw = JSON.parse(localStorage.getItem(KOKOONPANIJA_DELETED_KEY) || '[]');
        return new Set(Array.isArray(raw) ? raw.filter(Boolean).map(String) : []);
    } catch (error) {
        return new Set();
    }
}

function persistDeletedKokoonpanijaIds() {
    try {
        localStorage.setItem(KOKOONPANIJA_DELETED_KEY, JSON.stringify([...pendingKokoonpanijaDeletes]));
    } catch (error) {
        // Muistissa oleva joukko estää poistetun henkilön tämän sivun ajan.
    }
}

function normalizeDeletedKokoonpanijaIds(ids) {
    return Array.isArray(ids) ? ids.filter(Boolean).map(String) : [];
}

function deletedKokoonpanijaIdList() {
    return [...pendingKokoonpanijaDeletes].sort();
}

// Yhdistää etäältä saadut tunnukset omaan joukkoon. Palauttaa true, jos omassa joukossa on tunnuksia, joita etänä ei vielä ole.
function mergeDeletedKokoonpanijaIds(remoteIds) {
    const remote = new Set(normalizeDeletedKokoonpanijaIds(remoteIds));
    let added = false;
    remote.forEach((id) => {
        if (pendingKokoonpanijaDeletes.has(id)) return;
        pendingKokoonpanijaDeletes.add(id);
        added = true;
    });
    if (added) persistDeletedKokoonpanijaIds();
    return [...pendingKokoonpanijaDeletes].some((id) => !remote.has(id));
}

function isKokoonpanijaDeletePending(id) {
    return pendingKokoonpanijaDeletes.has(String(id || ''));
}

function markKokoonpanijaDelete(id) {
    const key = String(id || '');
    if (!key || pendingKokoonpanijaDeletes.has(key)) return;
    pendingKokoonpanijaDeletes.add(key);
    persistDeletedKokoonpanijaIds();
}

function omitPendingKokoonpanijaWorkers(workers) {
    return (Array.isArray(workers) ? workers : []).filter((worker) => worker && !isKokoonpanijaDeletePending(worker.id));
}

function omitPendingKokoonpanijatState(state) {
    const users = (state.users || []).filter((user) => user && !isKokoonpanijaDeletePending(user.id));
    const assignments = {};
    Object.keys(state.assignments || {}).forEach((jobNumber) => {
        const ids = (state.assignments[jobNumber] || []).filter((id) => !isKokoonpanijaDeletePending(id));
        if (ids.length) assignments[jobNumber] = ids;
    });
    const greenJobs = {};
    Object.keys(state.greenJobs || {}).forEach((userId) => {
        if (isKokoonpanijaDeletePending(userId)) return;
        greenJobs[userId] = state.greenJobs[userId];
    });
    const karryVaraukset = {};
    Object.keys(state.karryVaraukset || {}).forEach((userId) => {
        if (isKokoonpanijaDeletePending(userId)) return;
        karryVaraukset[userId] = state.karryVaraukset[userId];
    });
    return {
        users: users,
        assignments: assignments,
        greenJobs: greenJobs,
        greenMarkedAt: state.greenMarkedAt || {},
        karryVaraukset: karryVaraukset,
        karryHitsaajat: state.karryHitsaajat || {},
        deletedIds: deletedKokoonpanijaIdList()
    };
}

function getKokoonpanijat() {
    const raw = JSON.parse(localStorage.getItem('kokoonpanijat') || '[]');
    if (!Array.isArray(raw)) return [];
    return raw
        .filter((user) => user && typeof user === 'object' && user.id && user.name && !isKokoonpanijaDeletePending(user.id))
        .map((user) => ({
            id: String(user.id),
            name: String(user.name),
            active: !!user.active
        }));
}

function saveKokoonpanijat(list) {
    const next = (Array.isArray(list) ? list : []).filter((user) => user && !isKokoonpanijaDeletePending(user.id));
    localStorage.setItem('kokoonpanijat', JSON.stringify(next));
    void syncKokoonpanijatToFirestore();
}

function getJobTekijatAll() {
    const raw = JSON.parse(localStorage.getItem('jobTekijat') || '{}');
    return raw && typeof raw === 'object' ? raw : {};
}

function saveJobTekijatAll(map) {
    localStorage.setItem('jobTekijat', JSON.stringify(map));
    void syncKokoonpanijatToFirestore();
}

function getJobTekijaIds(jobNumber) {
    const ids = getJobTekijatAll()[String(jobNumber)];
    return Array.isArray(ids) ? ids.filter(Boolean).map(String) : [];
}

function setJobTekijaIds(jobNumber, ids) {
    const all = getJobTekijatAll();
    const unique = [...new Set((ids || []).map(String).filter(Boolean))];
    if (unique.length === 0) {
        delete all[String(jobNumber)];
    } else {
        all[String(jobNumber)] = unique;
    }
    saveJobTekijatAll(all);
}

function remapJobTekijat(fromJob, toJob) {
    const all = getJobTekijatAll();
    if (fromJob in all) {
        all[toJob] = all[fromJob];
        delete all[fromJob];
        saveJobTekijatAll(all);
    }
    remapGreenJobs(fromJob, toJob);
}

function deleteJobTekijat(jobNumber) {
    const all = getJobTekijatAll();
    if (String(jobNumber) in all) {
        delete all[String(jobNumber)];
        saveJobTekijatAll(all);
    }
    clearGreenJobsForJob(jobNumber);
    clearHitsausKarryHitsaajatForJob(jobNumber);
}

function getGreenJobs() {
    const raw = JSON.parse(localStorage.getItem('kokoonpanijaGreenJobs') || '{}');
    return raw && typeof raw === 'object' ? raw : {};
}

function saveGreenJobs(map) {
    localStorage.setItem('kokoonpanijaGreenJobs', JSON.stringify(map));
    void syncKokoonpanijatToFirestore();
}

function normalizeHitsausKarryVaraukset(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach((userId) => {
        const row = raw[userId];
        if (!row || typeof row !== 'object') return;
        const jobNumber = String(row.jobNumber || '').trim();
        const cart = String(row.cart || '').trim();
        if (!String(userId).trim() || !jobNumber || !cart) return;
        out[String(userId)] = { jobNumber: jobNumber, cart: cart };
    });
    return out;
}

function getHitsausKarryVaraukset() {
    try {
        return normalizeHitsausKarryVaraukset(JSON.parse(localStorage.getItem('hitsausKarryVaraukset') || '{}'));
    } catch (error) {
        return {};
    }
}

function writeHitsausKarryVaraukset(map) {
    localStorage.setItem('hitsausKarryVaraukset', JSON.stringify(normalizeHitsausKarryVaraukset(map)));
}

function saveHitsausKarryVaraukset(map) {
    writeHitsausKarryVaraukset(map);
    void syncKokoonpanijatToFirestore();
}

function isHitsausWorkerId(userId) {
    return getHitsausWorkers().some((worker) => worker.id === String(userId));
}

function hitsausKarryHolder(jobNumber, cart) {
    const cartKey = String(cart || '').trim();
    if (!cartKey) return null;
    const map = getHitsausKarryVaraukset();
    const green = getGreenJobs();
    const holderId = Object.keys(map).find((userId) => {
        const row = map[userId];
        return row
            && String(row.jobNumber) === String(jobNumber)
            && row.cart === cartKey
            && String(green[userId] || '') === String(jobNumber);
    });
    if (!holderId) return null;
    const worker = getHitsausWorkers().find((item) => item.id === holderId);
    return { id: holderId, name: worker ? worker.name : '' };
}

function normalizeHitsausKarryHitsaajat(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach((jobNumber) => {
        const carts = raw[jobNumber];
        if (!carts || typeof carts !== 'object' || Array.isArray(carts)) return;
        const jobKey = String(jobNumber || '').trim();
        if (!jobKey) return;
        const next = {};
        Object.keys(carts).forEach((cart) => {
            const row = carts[cart];
            const cartKey = String(cart || '').trim();
            if (!cartKey || !row || typeof row !== 'object') return;
            const id = String(row.id || '').trim();
            const name = String(row.name || '').trim();
            if (!id && !name) return;
            next[cartKey] = { id: id, name: name };
        });
        if (Object.keys(next).length) out[jobKey] = next;
    });
    return out;
}

function getHitsausKarryHitsaajat() {
    try {
        return normalizeHitsausKarryHitsaajat(JSON.parse(localStorage.getItem('hitsausKarryHitsaajat') || '{}'));
    } catch (error) {
        return {};
    }
}

function writeHitsausKarryHitsaajat(map) {
    localStorage.setItem('hitsausKarryHitsaajat', JSON.stringify(normalizeHitsausKarryHitsaajat(map)));
}

function hitsausWorkerName(userId) {
    const key = String(userId || '');
    const worker = getHitsausWorkers().find((item) => item.id === key);
    if (worker && worker.name) return worker.name;
    const person = getKokoonpanijat().find((item) => item.id === key);
    return person && person.name ? person.name : '';
}

function recordHitsausKarryHitsaaja(jobNumber, cart, userId) {
    const jobKey = String(jobNumber || '').trim();
    const cartKey = String(cart || '').trim();
    const id = String(userId || '').trim();
    if (!jobKey || !cartKey || !id) return;
    const map = getHitsausKarryHitsaajat();
    if (!map[jobKey]) map[jobKey] = {};
    map[jobKey][cartKey] = { id: id, name: hitsausWorkerName(id) };
    writeHitsausKarryHitsaajat(map);
}

function hitsausKarryHitsaajaNimi(jobNumber, cart) {
    const holder = hitsausKarryHolder(jobNumber, cart);
    if (holder && holder.name) return String(holder.name);
    const jobKey = String(jobNumber || '').trim();
    const cartKey = String(cart || '').trim();
    const row = getHitsausKarryHitsaajat()[jobKey] && getHitsausKarryHitsaajat()[jobKey][cartKey];
    if (!row) return '';
    if (row.name) return String(row.name);
    return hitsausWorkerName(row.id);
}

function remapHitsausKarryHitsaajat(fromJob, toJob) {
    const map = getHitsausKarryHitsaajat();
    const fromKey = String(fromJob);
    if (!(fromKey in map)) return false;
    map[String(toJob)] = map[fromKey];
    delete map[fromKey];
    writeHitsausKarryHitsaajat(map);
    return true;
}

function clearHitsausKarryHitsaajatForJob(jobNumber) {
    const map = getHitsausKarryHitsaajat();
    const jobKey = String(jobNumber);
    if (!(jobKey in map)) return;
    delete map[jobKey];
    writeHitsausKarryHitsaajat(map);
    void syncKokoonpanijatToFirestore();
}

function removeHitsausTekijaFromJob(userId, jobNumber) {
    const userKey = String(userId || '');
    const jobKey = String(jobNumber || '');
    if (!userKey || !jobKey || !isHitsausWorkerId(userKey)) return false;
    const ids = getJobTekijaIds(jobKey);
    if (!ids.includes(userKey)) return false;
    const all = getJobTekijatAll();
    const next = ids.filter((id) => id !== userKey);
    if (next.length) all[jobKey] = next;
    else delete all[jobKey];
    localStorage.setItem('jobTekijat', JSON.stringify(all));
    return true;
}

function openHitsausCarts(jobNumber) {
    const sahattu = readJsonMap('checkedSahattu');
    const hitsattu = readJsonMap('checkedHitsattu');
    const karryt = readJsonMap('sahaKarryt');
    const prefix = String(jobNumber) + '-';
    const carts = new Set();
    Object.keys(karryt).forEach((key) => {
        if (!key.startsWith(prefix)) return;
        const cart = String(karryt[key] || '').trim();
        if (!cart || !sahattu[key] || hitsattu[key]) return;
        carts.add(cart);
    });
    return [...carts].sort((a, b) => a.localeCompare(b, 'fi', { numeric: true, sensitivity: 'base' }));
}

function takenOpenHitsausCarts(map, jobNumber, exceptUserId) {
    const open = new Set(openHitsausCarts(jobNumber));
    const taken = new Set();
    Object.keys(map).forEach((userId) => {
        if (String(userId) === String(exceptUserId)) return;
        const row = map[userId];
        if (!row || String(row.jobNumber) !== String(jobNumber)) return;
        if (String(getGreenJobs()[userId] || '') !== String(jobNumber)) return;
        if (open.has(row.cart)) taken.add(row.cart);
    });
    return taken;
}

function freeHitsausCarts(jobNumber, exceptUserId) {
    const taken = takenOpenHitsausCarts(getHitsausKarryVaraukset(), jobNumber, exceptUserId);
    return openHitsausCarts(jobNumber).filter((cart) => !taken.has(cart));
}

function claimHitsausKarry(userId, jobNumber) {
    if (!isHitsausWorkerId(userId)) return false;
    const map = getHitsausKarryVaraukset();
    const open = openHitsausCarts(jobNumber);
    const current = map[userId];
    if (current && String(current.jobNumber) === String(jobNumber) && open.includes(current.cart)) return false;
    const taken = takenOpenHitsausCarts(map, jobNumber, userId);
    const next = open.find((cart) => !taken.has(cart));
    if (!next) {
        if (!map[userId]) return false;
        delete map[userId];
        writeHitsausKarryVaraukset(map);
        return true;
    }
    map[userId] = { jobNumber: String(jobNumber), cart: next };
    writeHitsausKarryVaraukset(map);
    return true;
}

function releaseHitsausKarry(userId) {
    const map = getHitsausKarryVaraukset();
    if (!Object.prototype.hasOwnProperty.call(map, userId)) return false;
    delete map[userId];
    writeHitsausKarryVaraukset(map);
    return true;
}

function refreshHitsausKarryAfterWeld(jobNumber) {
    const map = getHitsausKarryVaraukset();
    const green = getGreenJobs();
    const openSet = new Set(openHitsausCarts(jobNumber));
    const finished = [];
    let cartChanged = false;
    let greenChanged = false;
    let namesChanged = false;
    Object.keys(map).forEach((userId) => {
        const row = map[userId];
        if (!row || String(row.jobNumber) !== String(jobNumber)) return;
        const stillGreen = String(green[userId] || '') === String(jobNumber);
        if (!stillGreen) {
            delete map[userId];
            cartChanged = true;
            return;
        }
        if (!openSet.has(row.cart)) {
            recordHitsausKarryHitsaaja(jobNumber, row.cart, userId);
            finished.push(userId);
            delete map[userId];
            cartChanged = true;
        }
    });
    finished.forEach((userId) => {
        if (String(green[userId] || '') === String(jobNumber)) {
            delete green[userId];
            greenChanged = true;
        }
        if (removeHitsausTekijaFromJob(userId, jobNumber)) namesChanged = true;
        if (pendingKarryPick && String(pendingKarryPick.userId) === String(userId)) pendingKarryPick = null;
    });
    if (greenChanged) {
        if (!jobHasGreenTekijaFrom(green, jobNumber)) removeGreenMarkedAt(jobNumber);
        localStorage.setItem('kokoonpanijaGreenJobs', JSON.stringify(green));
    }
    if (cartChanged) writeHitsausKarryVaraukset(map);
    if (cartChanged || greenChanged || namesChanged) void syncKokoonpanijatToFirestore();
}

function normalizeKokoonpanijatState(data) {
    const users = Array.isArray(data?.users)
        ? data.users
            .filter((user) => user && typeof user === 'object' && user.id && user.name)
            .map((user) => ({
                id: String(user.id),
                name: String(user.name),
                active: !!user.active
            }))
        : [];
    const assignments = {};
    const rawAssignments = data?.assignments && typeof data.assignments === 'object' ? data.assignments : {};
    Object.keys(rawAssignments).forEach((jobNumber) => {
        const ids = Array.isArray(rawAssignments[jobNumber])
            ? rawAssignments[jobNumber].filter(Boolean).map(String)
            : [];
        if (ids.length > 0) assignments[String(jobNumber)] = ids;
    });
    const greenJobs = {};
    const rawGreen = data?.greenJobs && typeof data.greenJobs === 'object' ? data.greenJobs : {};
    Object.keys(rawGreen).forEach((userId) => {
        if (rawGreen[userId]) greenJobs[String(userId)] = String(rawGreen[userId]);
    });
    const greenMarkedAt = {};
    const rawMarked = data?.greenMarkedAt && typeof data.greenMarkedAt === 'object' ? data.greenMarkedAt : {};
    Object.keys(rawMarked).forEach((jobNumber) => {
        const ts = Number(rawMarked[jobNumber]);
        if (Number.isFinite(ts)) greenMarkedAt[String(jobNumber)] = ts;
    });
    const karryVaraukset = normalizeHitsausKarryVaraukset(data?.karryVaraukset);
    const karryHitsaajat = data && Object.prototype.hasOwnProperty.call(data, 'karryHitsaajat')
        ? normalizeHitsausKarryHitsaajat(data.karryHitsaajat)
        : getHitsausKarryHitsaajat();
    return { users, assignments, greenJobs, greenMarkedAt, karryVaraukset, karryHitsaajat, deletedIds: normalizeDeletedKokoonpanijaIds(data?.deletedIds) };
}

function buildKokoonpanijatPayload() {
    return {
        users: getKokoonpanijat(),
        assignments: getJobTekijatAll(),
        greenJobs: getGreenJobs(),
        greenMarkedAt: getGreenMarkedAtAll(),
        karryVaraukset: getHitsausKarryVaraukset(),
        karryHitsaajat: getHitsausKarryHitsaajat(),
        deletedIds: deletedKokoonpanijaIdList()
    };
}

function stableStringifyKokoonpanijat(state) {
    const normalized = normalizeKokoonpanijatState(state);
    const users = normalized.users
        .slice()
        .sort((a, b) => a.id.localeCompare(b.id));
    const assignments = {};
    Object.keys(normalized.assignments).sort().forEach((jobNumber) => {
        assignments[jobNumber] = [...normalized.assignments[jobNumber]].sort();
    });
    const greenJobs = {};
    Object.keys(normalized.greenJobs).sort().forEach((userId) => {
        greenJobs[userId] = normalized.greenJobs[userId];
    });
    const greenMarkedAt = {};
    Object.keys(normalized.greenMarkedAt).sort().forEach((jobNumber) => {
        greenMarkedAt[jobNumber] = normalized.greenMarkedAt[jobNumber];
    });
    const karryVaraukset = {};
    Object.keys(normalized.karryVaraukset || {}).sort().forEach((userId) => {
        const row = normalized.karryVaraukset[userId];
        karryVaraukset[userId] = { jobNumber: row.jobNumber, cart: row.cart };
    });
    const karryHitsaajat = {};
    Object.keys(normalized.karryHitsaajat || {}).sort().forEach((jobNumber) => {
        const carts = normalized.karryHitsaajat[jobNumber] || {};
        karryHitsaajat[jobNumber] = {};
        Object.keys(carts).sort().forEach((cart) => {
            karryHitsaajat[jobNumber][cart] = { id: carts[cart].id, name: carts[cart].name };
        });
    });
    const deletedIds = [...new Set(normalized.deletedIds)].sort();
    return JSON.stringify({ users, assignments, greenJobs, greenMarkedAt, karryVaraukset, karryHitsaajat, deletedIds });
}

function kokoonpanijatStateEqual(a, b) {
    return stableStringifyKokoonpanijat(a) === stableStringifyKokoonpanijat(b);
}

function applyKokoonpanijatPayloadToLocalStorage(data) {
    const normalized = normalizeKokoonpanijatState(data);
    localStorage.setItem('kokoonpanijat', JSON.stringify(normalized.users));
    localStorage.setItem('jobTekijat', JSON.stringify(normalized.assignments));
    localStorage.setItem('kokoonpanijaGreenJobs', JSON.stringify(normalized.greenJobs));
    localStorage.setItem('kokoonpanijaGreenMarkedAt', JSON.stringify(normalized.greenMarkedAt));
    localStorage.setItem('hitsausKarryVaraukset', JSON.stringify(normalized.karryVaraukset || {}));
    localStorage.setItem('hitsausKarryHitsaajat', JSON.stringify(normalized.karryHitsaajat || {}));
}

async function syncKokoonpanijatToFirestore() {
    if (!window.firebase || !window.firebase.db || !currentUser || !kokoonpanijatLoaded) {
        return;
    }
    try {
        const { db, doc, setDoc, serverTimestamp } = window.firebase;
        const payload = buildKokoonpanijatPayload();
        payload.updatedBy = currentUser.email;
        payload.updatedAt = serverTimestamp();
        await setDoc(doc(db, 'mitatState', 'kokoonpanijat'), payload);
    } catch (error) {
        console.error('❌ Kokoonpanijat-synkka epäonnistui:', error);
    }
}

function refreshKokoonpanijatOpenModals() {
    const modalEl = document.getElementById('kokoonpanijatModal');
    if (modalEl && modalEl.classList.contains('show')) renderKokoonpanijatModalList();
    else renderKokoonpanijaOsastoSwitch();
    const pickEl = document.getElementById('valitseTekijaModal');
    if (pickEl && pickEl.classList.contains('show')) {
        renderValitseTekijaList();
    }
}

function isTekijaGreenOnJob(userId, jobNumber) {
    return String(getGreenJobs()[userId] || '') === String(jobNumber);
}

function jobHasGreenTekija(jobNumber) {
    return jobHasGreenTekijaFrom(getGreenJobs(), jobNumber);
}

function jobHasGreenTekijaFrom(green, jobNumber) {
    return getJobTekijaIds(jobNumber).some((id) => String(green[id] || '') === String(jobNumber));
}

function jobShowsGreenOnOsasto(jobNumber, osasto) {
    if (osasto !== 'hitsaus' && osasto !== 'listotus') return false;
    const green = getGreenJobs();
    return getJobTekijaIds(jobNumber).some((id) => {
        if (String(green[id] || '') !== String(jobNumber)) return false;
        const hitsaaja = isHitsausWorkerId(id);
        return osasto === 'hitsaus' ? hitsaaja : !hitsaaja;
    });
}

function getGreenMarkedAtAll() {
    const raw = JSON.parse(localStorage.getItem('kokoonpanijaGreenMarkedAt') || '{}');
    return raw && typeof raw === 'object' ? raw : {};
}

function writeGreenMarkedAtAll(map) {
    localStorage.setItem('kokoonpanijaGreenMarkedAt', JSON.stringify(map));
}

function getGreenMarkedAt(jobNumber) {
    const ts = Number(getGreenMarkedAtAll()[String(jobNumber)]);
    return Number.isFinite(ts) ? ts : 0;
}

function touchGreenMarkedAt(jobNumber) {
    const map = getGreenMarkedAtAll();
    map[String(jobNumber)] = Date.now();
    writeGreenMarkedAtAll(map);
}

function removeGreenMarkedAt(jobNumber) {
    const map = getGreenMarkedAtAll();
    if (!(String(jobNumber) in map)) return;
    delete map[String(jobNumber)];
    writeGreenMarkedAtAll(map);
}

function clearTekijaGreenJob(userId) {
    const green = getGreenJobs();
    if (!(userId in green)) return;
    const oldJob = String(green[userId]);
    delete green[userId];
    if (oldJob && !jobHasGreenTekijaFrom(green, oldJob)) removeGreenMarkedAt(oldJob);
    localStorage.setItem('kokoonpanijaGreenJobs', JSON.stringify(green));
    releaseHitsausKarry(userId);
    removeHitsausTekijaFromJob(userId, oldJob);
    if (pendingKarryPick && String(pendingKarryPick.userId) === String(userId)) pendingKarryPick = null;
    void syncKokoonpanijatToFirestore();
}

function remapGreenJobs(fromJob, toJob) {
    const green = getGreenJobs();
    let changed = false;
    Object.keys(green).forEach((userId) => {
        if (String(green[userId]) !== String(fromJob)) return;
        green[userId] = String(toJob);
        changed = true;
    });
    const marked = getGreenMarkedAtAll();
    if (String(fromJob) in marked) {
        marked[String(toJob)] = marked[String(fromJob)];
        delete marked[String(fromJob)];
        writeGreenMarkedAtAll(marked);
        changed = true;
    }
    const karryt = getHitsausKarryVaraukset();
    Object.keys(karryt).forEach((userId) => {
        if (String(karryt[userId].jobNumber) !== String(fromJob)) return;
        karryt[userId] = { jobNumber: String(toJob), cart: karryt[userId].cart };
        changed = true;
    });
    if (remapHitsausKarryHitsaajat(fromJob, toJob)) changed = true;
    if (!changed) return;
    localStorage.setItem('kokoonpanijaGreenJobs', JSON.stringify(green));
    writeHitsausKarryVaraukset(karryt);
    void syncKokoonpanijatToFirestore();
}

function clearGreenJobsForJob(jobNumber) {
    const green = getGreenJobs();
    let changed = false;
    Object.keys(green).forEach((userId) => {
        if (String(green[userId]) !== String(jobNumber)) return;
        delete green[userId];
        changed = true;
    });
    if (changed) removeGreenMarkedAt(jobNumber);
    const karryt = getHitsausKarryVaraukset();
    Object.keys(karryt).forEach((userId) => {
        if (String(karryt[userId].jobNumber) !== String(jobNumber)) return;
        delete karryt[userId];
        changed = true;
    });
    if (!changed) return;
    localStorage.setItem('kokoonpanijaGreenJobs', JSON.stringify(green));
    writeHitsausKarryVaraukset(karryt);
    void syncKokoonpanijatToFirestore();
}

let pendingKarryPick = null;

function beginHitsausKarryPick(userId, jobNumber) {
    if (!isHitsausWorkerId(userId)) return;
    const free = freeHitsausCarts(jobNumber, userId);
    if (!free.length) {
        if (pendingKarryPick && String(pendingKarryPick.userId) === String(userId)) pendingKarryPick = null;
        showToast('Ei vapaata kärryä.', 'warning');
        return;
    }
    pendingKarryPick = { userId: String(userId), jobNumber: String(jobNumber) };
    showToast('Valitse kärry tuotelistasta.', 'info');
}

function assignHitsausCartToWelder(userId, jobNumber, cart) {
    const userKey = String(userId || '');
    const cartKey = String(cart || '').trim();
    const thisJob = String(jobNumber || '');
    if (!isHitsausWorkerId(userKey) || !cartKey || !thisJob) return false;
    if (!freeHitsausCarts(thisJob, userKey).includes(cartKey)) {
        showToast('Kärry ei ole enää vapaa.', 'warning');
        return false;
    }
    const ids = getJobTekijaIds(thisJob);
    if (!ids.includes(userKey)) {
        const all = getJobTekijatAll();
        all[thisJob] = ids.concat(userKey);
        localStorage.setItem('jobTekijat', JSON.stringify(all));
    }
    const green = getGreenJobs();
    const prevJob = green[userKey] ? String(green[userKey]) : '';
    green[userKey] = thisJob;
    if (prevJob !== thisJob) {
        touchGreenMarkedAt(thisJob);
        if (prevJob && !jobHasGreenTekijaFrom(green, prevJob)) removeGreenMarkedAt(prevJob);
    }
    localStorage.setItem('kokoonpanijaGreenJobs', JSON.stringify(green));
    if (prevJob !== thisJob) {
        releaseHitsausKarry(userKey);
        if (prevJob) removeHitsausTekijaFromJob(userKey, prevJob);
    }
    const map = getHitsausKarryVaraukset();
    map[userKey] = { jobNumber: thisJob, cart: cartKey };
    writeHitsausKarryVaraukset(map);
    if (pendingKarryPick && String(pendingKarryPick.userId) === userKey) pendingKarryPick = null;
    void syncKokoonpanijatToFirestore();
    return true;
}

function assignListotusJobToPerson(userId, jobNumber) {
    const userKey = String(userId || '');
    const thisJob = String(jobNumber || '');
    if (!userKey || !thisJob) return false;
    if (!getKokoonpanijat().some((user) => user.id === userKey)) return false;
    const ids = getJobTekijaIds(thisJob);
    if (!ids.includes(userKey)) {
        const all = getJobTekijatAll();
        all[thisJob] = ids.concat(userKey);
        localStorage.setItem('jobTekijat', JSON.stringify(all));
    }
    const green = getGreenJobs();
    const prevJob = green[userKey] ? String(green[userKey]) : '';
    green[userKey] = thisJob;
    if (prevJob !== thisJob) {
        touchGreenMarkedAt(thisJob);
        if (prevJob && !jobHasGreenTekijaFrom(green, prevJob)) removeGreenMarkedAt(prevJob);
    }
    localStorage.setItem('kokoonpanijaGreenJobs', JSON.stringify(green));
    if (pendingKarryPick && String(pendingKarryPick.userId) === userKey) pendingKarryPick = null;
    void syncKokoonpanijatToFirestore();
    return true;
}

function chooseHitsausKarry(userId, jobNumber, cart) {
    const cartKey = String(cart || '').trim();
    if (!isHitsausWorkerId(userId) || !isTekijaGreenOnJob(userId, jobNumber)) {
        showToast('Merkitse ensin nimi vihreäksi.', 'warning');
        return;
    }
    if (!freeHitsausCarts(jobNumber, userId).includes(cartKey)) {
        if (pendingKarryPick && String(pendingKarryPick.userId) === String(userId)) pendingKarryPick = null;
        showToast('Kärry ei ole enää vapaa.', 'warning');
        loadMittatView();
        return;
    }
    const map = getHitsausKarryVaraukset();
    map[String(userId)] = { jobNumber: String(jobNumber), cart: cartKey };
    writeHitsausKarryVaraukset(map);
    if (pendingKarryPick && String(pendingKarryPick.userId) === String(userId)) pendingKarryPick = null;
    void syncKokoonpanijatToFirestore();
    loadMittatView();
}

function toggleTekijaGreenJob(userId, jobNumber) {
    const green = getGreenJobs();
    const thisJob = String(jobNumber);
    const prevJob = green[userId] ? String(green[userId]) : '';
    if (prevJob === thisJob) {
        delete green[userId];
        if (!jobHasGreenTekijaFrom(green, thisJob)) removeGreenMarkedAt(thisJob);
        localStorage.setItem('kokoonpanijaGreenJobs', JSON.stringify(green));
        releaseHitsausKarry(userId);
        removeHitsausTekijaFromJob(userId, thisJob);
        if (pendingKarryPick && String(pendingKarryPick.userId) === String(userId)) pendingKarryPick = null;
    } else {
        green[userId] = thisJob;
        touchGreenMarkedAt(thisJob);
        if (prevJob && !jobHasGreenTekijaFrom(green, prevJob)) removeGreenMarkedAt(prevJob);
        localStorage.setItem('kokoonpanijaGreenJobs', JSON.stringify(green));
        releaseHitsausKarry(userId);
        if (prevJob && prevJob !== thisJob) removeHitsausTekijaFromJob(userId, prevJob);
        beginHitsausKarryPick(userId, thisJob);
    }
    void syncKokoonpanijatToFirestore();
    loadMittatView();
}

function namesEqualFi(a, b) {
    return String(a).localeCompare(String(b), 'fi', { sensitivity: 'accent' }) === 0;
}

function addKokoonpanija(name) {
    const trimmed = String(name || '').trim();
    if (!trimmed) {
        showToast('Anna kokoonpanijan nimi.', 'warning');
        return false;
    }
    const list = getKokoonpanijat();
    if (list.some((user) => namesEqualFi(user.name, trimmed))) {
        showToast('Tämänniminen kokoonpanija on jo olemassa.', 'warning');
        return false;
    }
    list.push({ id: createKokoonpanijaId(), name: trimmed, active: false });
    saveKokoonpanijat(list);
    reconcileKokoonpanoRoster('people');
    return true;
}

function removeKokoonpanija(id) {
    const key = String(id || '');
    if (!key) return;
    markKokoonpanijaDelete(key);
    saveKokoonpanijat(getKokoonpanijat().filter((user) => user.id !== key));
    const all = getJobTekijatAll();
    Object.keys(all).forEach((jobNumber) => {
        all[jobNumber] = (all[jobNumber] || []).filter((userId) => String(userId) !== key);
        if (all[jobNumber].length === 0) delete all[jobNumber];
    });
    saveJobTekijatAll(all);
    clearTekijaGreenJob(key);
    if (String(selectedKokoonpanijaId || '') === key) selectedKokoonpanijaId = null;
    removeKokoonpanoWorker(key);
    reconcileKokoonpanoRoster('people');
    if (!koeApplyingShared) void syncKoeKapasiteettiFromLocal();
}

function dropPendingKokoonpanoWorkersLocally() {
    if (pendingKokoonpanijaDeletes.size === 0) return false;
    const workers = readKokoonpanoWorkers().workers;
    const next = omitPendingKokoonpanijaWorkers(workers);
    if (next.length === workers.length) return false;
    writeKokoonpanoWorkers(next);
    return true;
}

let linkingKokoonpano = false;

function kokoonpanoNameKey(name) {
    return String(name || '').trim().toLocaleLowerCase('fi');
}

function readKokoonpanoWorkers() {
    const data = readKuormaKapasiteettiStorage();
    const kapasiteetti = data.kapasiteetti && typeof data.kapasiteetti === 'object' ? data.kapasiteetti : {};
    const source = kapasiteetti.kokoonpano;
    const workers = source && Array.isArray(source.workers) ? source.workers.slice() : [];
    return { data, workers };
}

function defaultKokoonpanoWeekHours() {
    const week = currentIsoWeekKey();
    const days = { ma: 6.5, ti: 6.5, ke: 6.5, to: 6.5, pe: 6.5, la: 0, su: 0 };
    return week ? { [week]: days } : {};
}

function writeKokoonpanoWorkers(workers) {
    const data = readKuormaKapasiteettiStorage();
    if (!data.kapasiteetti || typeof data.kapasiteetti !== 'object' || Array.isArray(data.kapasiteetti)) {
        data.kapasiteetti = {};
    }
    const current = data.kapasiteetti.kokoonpano && Array.isArray(data.kapasiteetti.kokoonpano.workers)
        ? data.kapasiteetti.kokoonpano.workers
        : [];
    if (JSON.stringify(current) === JSON.stringify(workers)) return false;
    data.kapasiteetti.kokoonpano = Object.assign({}, data.kapasiteetti.kokoonpano, { workers: workers });
    localStorage.setItem('kuormaKapasiteetti', JSON.stringify(data));
    if (window.KuormaKapasiteetti && typeof KuormaKapasiteetti.reloadFromStorage === 'function') {
        KuormaKapasiteetti.reloadFromStorage();
    }
    return true;
}

function removeKokoonpanoWorker(id) {
    const workers = readKokoonpanoWorkers().workers.filter((worker) => String(worker && worker.id) !== String(id));
    writeKokoonpanoWorkers(workers);
}

function readDepartmentWorkers(department) {
    const data = readKuormaKapasiteettiStorage();
    const kapasiteetti = data.kapasiteetti && typeof data.kapasiteetti === 'object' ? data.kapasiteetti : {};
    const source = kapasiteetti[department];
    return source && Array.isArray(source.workers) ? source.workers.slice() : [];
}

function writeDepartmentWorkers(department, workers) {
    const data = readKuormaKapasiteettiStorage();
    if (!data.kapasiteetti || typeof data.kapasiteetti !== 'object' || Array.isArray(data.kapasiteetti)) {
        data.kapasiteetti = {};
    }
    const current = data.kapasiteetti[department] && Array.isArray(data.kapasiteetti[department].workers)
        ? data.kapasiteetti[department].workers
        : [];
    if (JSON.stringify(current) === JSON.stringify(workers)) return false;
    data.kapasiteetti[department] = Object.assign({}, data.kapasiteetti[department], { workers: workers });
    localStorage.setItem('kuormaKapasiteetti', JSON.stringify(data));
    if (window.KuormaKapasiteetti && typeof KuormaKapasiteetti.reloadFromStorage === 'function') {
        KuormaKapasiteetti.reloadFromStorage();
    }
    return true;
}

function getHitsausWorkers() {
    return readDepartmentWorkers('hitsaus')
        .filter((worker) => worker && worker.id && String(worker.name || '').trim())
        .map((worker) => ({
            id: String(worker.id),
            name: String(worker.name).trim(),
            active: worker.active === true
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'fi'));
}

function addHitsausWorker(name) {
    const trimmed = String(name || '').trim();
    if (!trimmed) {
        showToast('Anna tekijän nimi.', 'warning');
        return false;
    }
    const workers = readDepartmentWorkers('hitsaus');
    if (workers.some((worker) => namesEqualFi(worker.name, trimmed))) {
        showToast('Tämänniminen tekijä on jo olemassa.', 'warning');
        return false;
    }
    workers.push({
        id: 'w_' + Date.now().toString(36),
        name: trimmed,
        active: false,
        weeks: defaultKokoonpanoWeekHours(),
        absence: {}
    });
    const changed = writeDepartmentWorkers('hitsaus', workers);
    if (changed && !koeApplyingShared) void syncKoeKapasiteettiFromLocal();
    return true;
}

function stripTekijaFromJobs(id) {
    const all = getJobTekijatAll();
    let changed = false;
    Object.keys(all).forEach((jobNumber) => {
        const next = (all[jobNumber] || []).filter((userId) => String(userId) !== String(id));
        if (next.length === (all[jobNumber] || []).length) return;
        changed = true;
        if (next.length) all[jobNumber] = next;
        else delete all[jobNumber];
    });
    if (changed) saveJobTekijatAll(all);
    clearTekijaGreenJob(id);
    if (selectedKokoonpanijaId === id) selectedKokoonpanijaId = null;
}

function removeHitsausWorker(id) {
    const workers = readDepartmentWorkers('hitsaus').filter((worker) => String(worker && worker.id) !== String(id));
    const changed = writeDepartmentWorkers('hitsaus', workers);
    stripTekijaFromJobs(id);
    if (changed && !koeApplyingShared) void syncKoeKapasiteettiFromLocal();
}

function toggleHitsausActive(id) {
    const workers = readDepartmentWorkers('hitsaus');
    const worker = workers.find((item) => String(item && item.id) === String(id));
    if (!worker) return;
    worker.active = worker.active !== true;
    const changed = writeDepartmentWorkers('hitsaus', workers);
    if (changed && !koeApplyingShared) void syncKoeKapasiteettiFromLocal();
}

function renameKokoonpanija(id, name) {
    const trimmed = String(name || '').trim();
    if (!trimmed) return false;
    const list = getKokoonpanijat();
    const user = list.find((item) => item.id === id);
    if (!user) return true;
    if (list.some((item) => item.id !== id && namesEqualFi(item.name, trimmed))) {
        showToast('Tämänniminen kokoonpanija on jo olemassa.', 'warning');
        return false;
    }
    if (user.name !== trimmed) {
        user.name = trimmed;
        saveKokoonpanijat(list);
    }
    const workers = readKokoonpanoWorkers().workers;
    const worker = workers.find((item) => String(item && item.id) === String(id));
    if (worker && worker.name !== trimmed) {
        worker.name = trimmed;
        const changed = writeKokoonpanoWorkers(workers);
        if (changed && !koeApplyingShared) void syncKoeKapasiteettiFromLocal();
    }
    return true;
}

function adoptListotusAssignments(people) {
    const sheet = readYleistaulukkoSheet();
    const all = getJobTekijatAll();
    let jobsChanged = false;
    let sheetChanged = false;
    Object.keys(sheet).forEach((jobNumber) => {
        const entry = sheet[jobNumber];
        const listotusNames = entry && Array.isArray(entry.listotus) ? entry.listotus : [];
        const hitsausNames = entry && Array.isArray(entry.hitsaus) ? entry.hitsaus : [];
        if (!listotusNames.length && !hitsausNames.length) return;
        if (typeof isKuormaKoeJob !== 'function' || isKuormaKoeJob(jobNumber)) {
            const ids = Array.isArray(all[jobNumber]) ? all[jobNumber].map(String) : [];
            const hitsaus = getHitsausWorkers();
            listotusNames.forEach((name) => {
                const person = people.find((user) => namesEqualFi(user.name, name));
                if (person && !ids.includes(person.id)) ids.push(person.id);
            });
            hitsausNames.forEach((name) => {
                const person = hitsaus.find((user) => namesEqualFi(user.name, name));
                if (person && !ids.includes(person.id)) ids.push(person.id);
            });
            if (ids.length) {
                all[jobNumber] = ids;
                jobsChanged = true;
            }
        }
        delete entry.listotus;
        delete entry.hitsaus;
        if (!entry.week && !entry.recipient && !entry.start) {
            delete sheet[jobNumber];
        }
        sheetChanged = true;
    });
    if (jobsChanged) saveJobTekijatAll(all);
    if (sheetChanged) writeYleistaulukkoSheet(sheet);
}

function reconcileKokoonpanoRoster(prefer) {
    if (linkingKokoonpano) return;
    linkingKokoonpano = true;
    let peopleChanged = false;
    let workersChanged = false;
    try {
        const people = getKokoonpanijat();
        const workers = [];
        readKokoonpanoWorkers().workers.forEach((worker) => {
            if (!worker || !worker.id) return;
            if (isKokoonpanijaDeletePending(worker.id)) {
                workersChanged = true;
                return;
            }
            workers.push(worker);
        });
        const peopleById = new Map(people.map((person) => [person.id, person]));
        const peopleByName = new Map();
        people.forEach((person) => {
            const key = kokoonpanoNameKey(person.name);
            if (key && !peopleByName.has(key)) peopleByName.set(key, person);
        });
        const usedPeople = new Set();
        const nextWorkers = [];
        workers.forEach((worker) => {
            if (!worker || !worker.id) return;
            const workerName = String(worker.name || '').trim();
            if (!workerName) return;
            let person = peopleById.get(String(worker.id));
            let next = worker;
            if (!person) {
                const named = peopleByName.get(kokoonpanoNameKey(workerName));
                if (named && !usedPeople.has(named.id)) {
                    person = named;
                    if (String(worker.id) !== String(named.id)) {
                        next = Object.assign({}, worker, { id: named.id });
                        workersChanged = true;
                    }
                }
            }
            if (!person) {
                if (peopleByName.has(kokoonpanoNameKey(workerName))) {
                    nextWorkers.push(worker);
                    return;
                }
                person = { id: String(worker.id), name: workerName, active: false };
                people.push(person);
                peopleById.set(person.id, person);
                peopleByName.set(kokoonpanoNameKey(workerName), person);
                peopleChanged = true;
            }
            usedPeople.add(person.id);
            const personName = String(person.name || '').trim();
            if (personName !== String(next.name || '').trim()) {
                if (prefer === 'hours') {
                    person.name = String(next.name || '').trim();
                    peopleChanged = true;
                } else {
                    next = Object.assign({}, next, { name: personName });
                    workersChanged = true;
                }
            }
            nextWorkers.push(next);
        });
        people.forEach((person) => {
            if (usedPeople.has(person.id)) return;
            nextWorkers.push({
                id: person.id,
                name: String(person.name || '').trim(),
                weeks: defaultKokoonpanoWeekHours(),
                absence: {}
            });
            usedPeople.add(person.id);
            workersChanged = true;
        });
        if (peopleChanged) saveKokoonpanijat(people);
        if (workersChanged) writeKokoonpanoWorkers(nextWorkers);
        adoptListotusAssignments(getKokoonpanijat());
    } finally {
        linkingKokoonpano = false;
    }
    if (workersChanged && !koeApplyingShared) void syncKoeKapasiteettiFromLocal();
}

function toggleKokoonpanijaActive(id) {
    const list = getKokoonpanijat();
    const user = list.find((item) => item.id === id);
    if (!user) return;
    user.active = !user.active;
    saveKokoonpanijat(list);
    if (!user.active && selectedKokoonpanijaId === id) {
        selectedKokoonpanijaId = null;
    }
}

function toggleJobTekija(jobNumber, userId) {
    const ids = getJobTekijaIds(jobNumber);
    const index = ids.indexOf(userId);
    if (index >= 0) {
        ids.splice(index, 1);
        if (isTekijaGreenOnJob(userId, jobNumber)) clearTekijaGreenJob(userId);
    } else {
        ids.push(userId);
    }
    setJobTekijaIds(jobNumber, ids);
}

function jobHasSelectedTekija(jobNumber) {
    if (isKatseluMode() || !selectedKokoonpanijaId) return true;
    return getJobTekijaIds(jobNumber).includes(selectedKokoonpanijaId);
}

function selectedKokoonpanijaOsasto() {
    if (!isKuormaShownInProduction()) return 'listotus';
    const value = localStorage.getItem('kokoonpanijaOsasto');
    if (value === 'saha' || value === 'hitsaus' || value === 'maalaamo' || value === 'sahauslista') return value;
    return 'listotus';
}

function isHitsausOsastoView() {
    return selectedKokoonpanijaOsasto() === 'hitsaus';
}

function clearPackingListMode() {
    isPackingListMode = false;
    selectedPackingJobNumber = null;
    selectedPackingItems = {};
}

function clearKarryMode() {
    isKarryMode = false;
    selectedKarryJobNumber = null;
    selectedKarryItems = {};
}

function clearSahauslistaMode() {
    isLasilistaPdfMode = false;
    selectedLasilistaPdfJobNumber = null;
    selectedLasilistaPdfItems = {};
    clearKulmaAndPaneeliPdfMode();
}

function clearKulmaAndPaneeliPdfMode() {
    isKulmalistaPdfMode = false;
    selectedKulmalistaPdfJobNumber = null;
    selectedKulmalistaPdfItems = {};
    isPaneeliPdfMode = false;
    selectedPaneeliPdfJobNumber = null;
    selectedPaneeliPdfItems = {};
}

function setKokoonpanijaOsasto(value) {
    const next = value === 'saha' || value === 'hitsaus' || value === 'maalaamo' || value === 'sahauslista' ? value : 'listotus';
    localStorage.setItem('kokoonpanijaOsasto', next);
    selectedKokoonpanijaId = null;
    if (next !== 'listotus') clearPackingListMode();
    if (next === 'saha' || next === 'hitsaus' || next === 'maalaamo') clearSahauslistaMode();
    renderKokoonpanijatModalList();
    loadMittatView();
}

function osastoKapasiteettiKey(osasto) {
    if (osasto === 'hitsaus') return 'hitsaus';
    if (osasto === 'listotus') return 'kokoonpano';
    return '';
}

function workerAbsentThisWeek(worker) {
    const week = currentIsoWeekKey();
    if (!week || !worker || !worker.absence) return false;
    const mark = worker.absence[week];
    return !!(mark && typeof mark === 'object');
}

function currentRosterPeople() {
    if (!isKuormaShownInProduction()) return getKokoonpanijat().filter((user) => user.active);
    const key = osastoKapasiteettiKey(selectedKokoonpanijaOsasto());
    if (!key) return [];
    let workers = readDepartmentWorkers(key);
    if (key === 'kokoonpano') workers = omitPendingKokoonpanijaWorkers(workers);
    return workers
        .filter((worker) => worker && worker.id && String(worker.name || '').trim() && !workerAbsentThisWeek(worker))
        .map((worker) => ({
            id: String(worker.id),
            name: String(worker.name).trim(),
            active: true
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'fi'));
}

function renderKokoonpanijaOsastoSwitch() {
    const current = isKuormaShownInProduction() ? selectedKokoonpanijaOsasto() : '';
    document.querySelectorAll('.osasto-valikko [data-osasto]').forEach((btn) => {
        const on = !!current && btn.dataset.osasto === current;
        btn.classList.toggle('is-selected', on);
        btn.setAttribute('aria-pressed', String(on));
    });
}

function getTekijatForJob(jobNumber) {
    const users = getKokoonpanijat();
    return getJobTekijaIds(jobNumber)
        .map((id) => users.find((user) => user.id === id))
        .filter(Boolean);
}

function getHitsausTekijatForJob(jobNumber) {
    const users = getHitsausWorkers();
    const ids = new Set(getJobTekijaIds(jobNumber));
    return users.filter((user) => ids.has(user.id));
}

function getVisibleTekijatForJob(jobNumber) {
    const users = currentRosterPeople();
    const ids = new Set(getJobTekijaIds(jobNumber));
    const visible = users.filter((user) => ids.has(user.id));
    if (selectedKokoonpanijaOsasto() === 'hitsaus') {
        return visible.filter((user) => isTekijaGreenOnJob(user.id, jobNumber));
    }
    return visible;
}

function getTekijaNamesForJob(jobNumber) {
    return getTekijatForJob(jobNumber).map((user) => user.name);
}

function buildTekijaBadgesHtml(jobNumber) {
    const tekijat = getVisibleTekijatForJob(jobNumber);
    if (tekijat.length === 0) return '';
    const safeJob = sanitizeForAttribute(jobNumber);
    let html = '<span class="kokoonpanija-badges">';
    tekijat.forEach((user) => {
        const green = isTekijaGreenOnJob(user.id, jobNumber);
        const cls = green ? 'kokoonpanija-badge kokoonpanija-badge--green' : 'kokoonpanija-badge';
        html += `<button type="button" class="${cls}" aria-pressed="${green ? 'true' : 'false'}" onclick="event.stopPropagation(); toggleTekijaGreenJob('${sanitizeForAttribute(user.id)}', '${safeJob}')">${escapeHtmlText(user.name)}</button>`;
    });
    html += '</span>';
    return html;
}

function appendTekijaBadgesToSidebar(parent, jobNumber) {
    const tekijat = getVisibleTekijatForJob(jobNumber);
    if (tekijat.length === 0) return;
    const wrap = document.createElement('span');
    wrap.className = 'kokoonpanija-badges kokoonpanija-badges--sidebar';
    tekijat.forEach((user) => {
        const green = isTekijaGreenOnJob(user.id, jobNumber);
        const badge = document.createElement('span');
        badge.className = `kokoonpanija-badge${green ? ' kokoonpanija-badge--green' : ''}`;
        badge.textContent = user.name;
        wrap.appendChild(badge);
    });
    parent.appendChild(wrap);
}

function renderKokoonpanijatBar() {
    renderKokoonpanijaOsastoSwitch();
    const chips = document.getElementById('kokoonpanijatActiveRow');
    if (!chips) return;
    if (isKatseluMode() || isTuotantoContentView || isLapivientiView || isMateriaaliVarastoView || isKuormaKapasiteettiView || isYleistaulukkoView || isTuotantoketjuView) {
        chips.innerHTML = '';
        chips.hidden = true;
        return;
    }
    const active = currentRosterPeople();
    if (selectedKokoonpanijaId && !active.some((user) => user.id === selectedKokoonpanijaId)) {
        selectedKokoonpanijaId = null;
    }
    chips.innerHTML = '';
    if (active.length === 0) {
        chips.hidden = true;
        return;
    }
    chips.hidden = false;
    active.forEach((user) => {
        const selected = selectedKokoonpanijaId === user.id;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `kokoonpanija-chip${selected ? ' kokoonpanija-chip--selected' : ''}`;
        btn.setAttribute('aria-pressed', String(selected));
        btn.textContent = user.name;
        btn.addEventListener('click', () => selectKokoonpanijaFilter(user.id));
        chips.appendChild(btn);
    });
}

function selectKokoonpanijaFilter(id) {
    selectedKokoonpanijaId = selectedKokoonpanijaId === id ? null : id;
    loadMittatView();
}

function updateKokoonpanijaAddDisabled() {
    const btn = document.getElementById('kokoonpanijaAddBtn');
    if (btn) btn.disabled = false;
}

function renderKokoonpanijatModalList() {
    renderKokoonpanijaOsastoSwitch();
    const list = document.getElementById('kokoonpanijatList');
    if (!list) return;
    const osasto = selectedKokoonpanijaOsasto();
    const roster = osasto === 'hitsaus' || osasto === 'listotus';
    const nameInput = document.getElementById('kokoonpanijaNameInput');
    const addGroup = nameInput ? nameInput.closest('.input-group') : null;
    const help = addGroup ? addGroup.nextElementSibling : null;
    if (addGroup) addGroup.hidden = !roster;
    if (help && help.classList.contains('form-text')) help.hidden = !roster;
    list.hidden = !roster;
    const hitsaus = false;
    const users = getKokoonpanijat();
    list.innerHTML = '';
    if (!roster) return;
    if (users.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'text-muted small mb-0';
        empty.textContent = hitsaus ? 'Ei hitsaajia. Lisää nimi alla.' : 'Ei kokoonpanijoita. Lisää nimi alla.';
        list.appendChild(empty);
        updateKokoonpanijaAddDisabled();
        return;
    }
    users.forEach((user) => {
        const row = document.createElement('div');
        row.className = 'kokoonpanija-modal-row';

        const nameEl = document.createElement('span');
        nameEl.className = 'kokoonpanija-modal-name';
        nameEl.textContent = user.name;

        const activeWrap = document.createElement('div');
        activeWrap.className = 'kokoonpanija-modal-active';
        const label = document.createElement('span');
        label.className = 'mitat-mini-label';
        label.textContent = 'aktiivinen';
        const check = document.createElement('div');
        check.className = `preset-checkbox${user.active ? ' checked' : ''}`;
        check.setAttribute('role', 'checkbox');
        check.setAttribute('tabindex', '0');
        check.setAttribute('aria-checked', String(!!user.active));
        check.setAttribute('aria-label', `Aktiivinen ${user.name}`);
        check.textContent = user.active ? '✓' : '';
        const toggleActive = () => {
            if (hitsaus) toggleHitsausActive(user.id);
            else toggleKokoonpanijaActive(user.id);
            renderKokoonpanijatModalList();
            loadMittatView();
        };
        check.addEventListener('click', toggleActive);
        check.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                toggleActive();
            }
        });
        activeWrap.appendChild(label);
        activeWrap.appendChild(check);

        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-sm btn-outline-danger';
        del.textContent = 'Poista';
        del.addEventListener('click', () => {
            if (hitsaus) deleteHitsausWorkerWithConfirm(user.id, user.name);
            else deleteKokoonpanijaWithConfirm(user.id, user.name);
        });

        row.appendChild(nameEl);
        row.appendChild(activeWrap);
        row.appendChild(del);
        list.appendChild(row);
    });
    updateKokoonpanijaAddDisabled();
}

function openKokoonpanijatModal() {
    renderKokoonpanijatModalList();
    const input = document.getElementById('kokoonpanijaNameInput');
    if (input) input.value = '';
    updateKokoonpanijaAddDisabled();
    const modalEl = document.getElementById('kokoonpanijatModal');
    if (modalEl && window.bootstrap?.Modal) {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

function confirmAddKokoonpanija() {
    const input = document.getElementById('kokoonpanijaNameInput');
    const hitsaus = selectedKokoonpanijaOsasto() === 'hitsaus';
    const added = hitsaus ? addHitsausWorker(input ? input.value : '') : addKokoonpanija(input ? input.value : '');
    if (!added) return;
    if (input) input.value = '';
    renderKokoonpanijatModalList();
    loadMittatView();
    showToast(hitsaus ? 'Tekijä lisätty.' : 'Kokoonpanija lisätty.', 'success');
}

function deleteHitsausWorkerWithConfirm(id, name) {
    if (!confirm(`Poistetaanko tekijä "${name}"?`)) return;
    removeHitsausWorker(id);
    renderKokoonpanijatModalList();
    loadMittatView();
    showToast(`Tekijä "${name}" poistettu.`, 'info');
}

function deleteKokoonpanijaWithConfirm(id, name) {
    if (!confirm(`Poistetaanko kokoonpanija "${name}"?`)) return;
    removeKokoonpanija(id);
    renderKokoonpanijatModalList();
    loadMittatView();
    showToast(`Kokoonpanija "${name}" poistettu.`, 'info');
}

function renderValitseTekijaList() {
    const list = document.getElementById('valitseTekijaList');
    if (!list || !pendingTekijaJobNumber) return;
    const assigned = new Set(getJobTekijaIds(pendingTekijaJobNumber));
    list.innerHTML = '';
    currentRosterPeople().forEach((user) => {
        const selected = assigned.has(user.id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `btn w-100 mb-2 ${selected ? 'btn-success' : 'btn-outline-primary'}`;
        btn.textContent = selected ? `${user.name} (valittu)` : user.name;
        btn.addEventListener('click', () => {
            toggleJobTekija(pendingTekijaJobNumber, user.id);
            renderValitseTekijaList();
            loadMittatView();
        });
        list.appendChild(btn);
    });
}

function openValitseTekijaModal(jobNumber, btn) {
    const menu = btn?.closest('.dropdown-menu');
    const dropdownToggle = menu?.previousElementSibling;
    if (dropdownToggle && window.bootstrap?.Dropdown) {
        bootstrap.Dropdown.getInstance(dropdownToggle)?.hide();
    }
    if (currentRosterPeople().length === 0) {
        showToast('Luo ensin tekijä Kokoonpanijat-valikosta.', 'warning');
        return;
    }
    pendingTekijaJobNumber = jobNumber;
    renderValitseTekijaList();
    const title = document.getElementById('valitseTekijaTitle');
    if (title) title.textContent = `Valitse tekijä — ${jobNumber}`;
    const modalEl = document.getElementById('valitseTekijaModal');
    if (modalEl && window.bootstrap?.Modal) {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

function parseItemUnitCount(item) {
    const n = parseInt(item?.unitCount, 10);
    if (!Number.isFinite(n) || n < 1) return null;
    return n;
}

function formatProductionAddedLabel(timestamp) {
    const date = new Date(timestamp);
    if (!Number.isFinite(date.getTime())) return '';
    const pad = (value) => String(value).padStart(2, '0');
    const day = pad(date.getDate());
    const month = pad(date.getMonth() + 1);
    const year = pad(date.getFullYear() % 100);
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    return `lisätty tuotantosivulle ${day}.${month}.${year} / ${hours}.${minutes}`;
}

function formatItemUnitPhrase(item) {
    const n = parseItemUnitCount(item);
    if (n == null) return '';
    return `${n} yksikköä`;
}

let mitatFrozenItemOrder = null;

function sortMitatItemsByProductionState(jobNumber, names, packedMitat, doneMitat, checkedMitat) {
    const productionRank = (itemName) => {
        const key = `${jobNumber}-${itemName}`;
        if (packedMitat[key]) return 3;
        if (doneMitat[key]) return 0;
        if (checkedMitat[key]) return 1;
        return 2;
    };
    return names.slice().sort((a, b) => {
        const rankDiff = productionRank(a) - productionRank(b);
        if (rankDiff !== 0) return rankDiff;
        return a.localeCompare(b, 'fi', { numeric: true, sensitivity: 'base' });
    });
}

function applyFrozenMitatItemOrder(visibleNames, frozenNames, liveSorted) {
    const index = new Map(frozenNames.map((name, i) => [name, i]));
    const known = [];
    const unknown = [];
    visibleNames.forEach((name) => {
        if (index.has(name)) known.push(name);
        else unknown.push(name);
    });
    known.sort((a, b) => index.get(a) - index.get(b));
    const liveIndex = new Map(liveSorted.map((name, i) => [name, i]));
    unknown.sort((a, b) => (liveIndex.get(a) ?? 0) - (liveIndex.get(b) ?? 0));
    if (unknown.length > 0) frozenNames.push(...unknown);
    return known.concat(unknown);
}

function jobOsastoProgress(jobNumber, itemNames, osasto, maps) {
    const names = itemNames || [];
    if (osasto === 'sahauslista') {
        const job = (maps && maps.job) || {};
        const checked = (maps && maps.lasilistat) || {};
        const withLists = names.filter((itemName) => itemHasLasilistat(job[itemName]));
        const count = withLists.filter((itemName) => checked[`${jobNumber}-${itemName}`]).length;
        return { count: count, total: withLists.length, label: 'lasilistat' };
    }
    const label = osasto === 'saha' ? 'sahattu'
        : (osasto === 'hitsaus' ? 'hitsattu'
            : (osasto === 'maalaamo' ? 'maalattu' : 'tehty'));
    const store = osasto === 'saha' ? maps && maps.sahattu
        : (osasto === 'hitsaus' ? maps && maps.hitsattu
            : (osasto === 'maalaamo' ? maps && maps.maalattu : maps && maps.tehty));
    const source = store || {};
    const count = names.filter((itemName) => source[`${jobNumber}-${itemName}`]).length;
    return { count: count, total: names.length, label: label };
}

function readMitatMenuMap(name) {
    try {
        const parsed = JSON.parse(localStorage.getItem(name) || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
        return {};
    }
}

function buildMitatJobNumberMenuHtml(jobNumber) {
    const safeJobAttr = sanitizeForAttribute(jobNumber);
    const jobOwnShipLabel = formatShipDateLabel(readMitatMenuMap('jobShipDates')[jobNumber]);
    const jobBlockList = readMitatMenuMap('jobBlocks')[jobNumber];
    const hasJobBlocks = Array.isArray(jobBlockList) && jobBlockList.length > 0;
    const isBlockSelectedForJob = isBlockAssignMode && selectedBlockJobNumber === jobNumber;
    let html = `<div class="dropdown d-inline-block mitat-item-actions">`;
    html += `<button type="button" class="mitat-job-number-btn" data-bs-toggle="dropdown" data-bs-auto-close="outside" onclick="event.stopPropagation();" aria-haspopup="true" aria-expanded="false" aria-label="Työn ${escapeHtmlText(jobNumber)} toiminnot" title="Työn toiminnot">${escapeHtmlText(jobNumber)}</button>`;
    html += `<ul class="dropdown-menu p-2 mitat-job-actions-menu" onclick="event.stopPropagation();">`;
    html += `<li><button class="btn btn-sm btn-outline-secondary w-100" type="button" onclick="showJobDetails('${safeJobAttr}', this)">Tiedot</button></li>`;
    if (isKuormaKoeJob(jobNumber)) {
        html += `<li class="mt-1"><button class="btn btn-sm btn-outline-secondary w-100" type="button" onclick="showMitatJobKuorma('${safeJobAttr}', this)">Yhteiskuorma</button></li>`;
        html += `<li class="mt-1"><button class="btn btn-sm btn-outline-secondary w-100" type="button" onclick="event.stopPropagation(); openSavedArkScanner('${safeJobAttr}')">ARK-Tiedosto</button></li>`;
    }
    const shipMenuLabel = jobOwnShipLabel || 'Lähetyspvm';
    html += `<li class="mt-1"><button class="btn btn-sm btn-outline-secondary w-100" type="button" onclick="openShipDateModal('${safeJobAttr}', '', this)">${escapeHtmlText(shipMenuLabel)}</button></li>`;
    const viewFilter = getMitatJobViewFilter(jobNumber);
    const showAllView = !viewFilter.unmarked && !viewFilter.lasilistat && !viewFilter.done && !viewFilter.packed;
    html += `<li class="mt-1">`;
    html += `<button class="btn btn-sm btn-outline-secondary w-100 mitat-job-view-toggle" type="button" aria-expanded="false" onclick="toggleMitatJobViewMenu(event, this)">Näkymä</button>`;
    html += `<ul class="mitat-job-view-submenu list-unstyled mb-0 mt-1" hidden>`;
    html += buildMitatJobViewFilterRow(safeJobAttr, 'all', 'Näytä kaikki', showAllView);
    html += buildMitatJobViewFilterRow(safeJobAttr, 'unmarked', 'Näytä merkkaamattomat', viewFilter.unmarked);
    html += buildMitatJobViewFilterRow(safeJobAttr, 'lasilistat', 'Näytä sahatut lasilistat', viewFilter.lasilistat);
    html += buildMitatJobViewFilterRow(safeJobAttr, 'done', 'Näytä tehdyt', viewFilter.done);
    html += buildMitatJobViewFilterRow(safeJobAttr, 'packed', 'Näytä pakatut', viewFilter.packed);
    html += `</ul></li>`;
    html += `<li class="mt-1"><button class="btn btn-sm btn-outline-secondary w-100" type="button" onclick="renameMitatJob('${safeJobAttr}', this)">Muokkaa työnumeroa</button></li>`;
    html += `<li class="mt-1"><button class="btn btn-sm btn-outline-secondary w-100" type="button" onclick="startJobBlocksFlow('${safeJobAttr}')">Jaa tuotteet lohkoihin</button></li>`;
    if (hasJobBlocks) {
        const jobBlockBtnClass = isBlockSelectedForJob ? 'btn btn-sm btn-success w-100' : 'btn btn-sm btn-outline-secondary w-100';
        const jobBlockBtnText = isBlockSelectedForJob ? '✅ Vie lohkoon -tila päällä' : 'Vie lohkoon';
        html += `<li class="mt-1"><button class="${jobBlockBtnClass}" type="button" onclick="startBlockAssignForJob('${safeJobAttr}')">${jobBlockBtnText}</button></li>`;
    }
    html += `<li class="mt-1"><button class="btn btn-sm btn-outline-secondary w-100" type="button" onclick="openValitseTekijaModal('${safeJobAttr}', this)">Valitse tekijä</button></li>`;
    html += `</ul>`;
    html += `</div>`;
    return html;
}

function buildMitatItemActionsMenuHtml(jobNumber, itemName, katselu) {
    if (katselu) return '';
    const safeJobAttr = sanitizeForAttribute(jobNumber);
    const safeItemAttr = sanitizeForAttribute(itemName);
    const isHidden = !!readMitatMenuMap('hiddenMitatItems')[`${jobNumber}-${itemName}`];
    const hideLabel = isHidden && isShowingHiddenItems ? 'Palauta näkyviin' : 'Piilota';
    const hideCls = isHidden && isShowingHiddenItems ? 'btn btn-sm btn-outline-success w-100' : 'btn btn-sm btn-outline-danger w-100';
    let html = `<div class="dropdown mitat-item-actions">`;
    html += `<button class="btn-item-actions" type="button" data-bs-toggle="dropdown" data-bs-auto-close="outside" onclick="event.stopPropagation();" title="Toiminnot">⚙️</button>`;
    html += `<ul class="dropdown-menu p-2" onclick="event.stopPropagation();">`;
    html += `<li class="d-flex align-items-center gap-2">`;
    html += `<button class="btn btn-sm btn-primary" onclick="cloneMitatItem('${safeJobAttr}', '${safeItemAttr}', this)">Clone</button>`;
    html += `<input type="number" class="form-control form-control-sm clone-count-input" value="1" min="1" max="99">`;
    html += `<span class="small">x</span>`;
    html += `</li>`;
    html += `<li class="mt-1">`;
    html += `<button class="btn btn-sm btn-outline-secondary w-100" onclick="showMitatItemInputs('${safeJobAttr}', '${safeItemAttr}')">Syötteet</button>`;
    html += `</li>`;
    if (isKuormaKoeJob(jobNumber)) {
        html += `<li class="mt-1">`;
        html += `<button class="btn btn-sm btn-outline-secondary w-100" type="button" onclick="showMitatItemKuorma('${safeJobAttr}', '${safeItemAttr}')">Kuorma</button>`;
        html += `</li>`;
        html += `<li class="mt-1">`;
        html += `<button class="btn btn-sm btn-outline-secondary w-100" type="button" onclick="event.stopPropagation(); openSavedArkScanner('${safeJobAttr}', '${safeItemAttr}')">ARK-Tiedosto</button>`;
        html += `</li>`;
    }
    html += `<li class="mt-1">`;
    html += `<button class="btn btn-sm btn-outline-warning w-100" onclick="renameMitatItem('${safeJobAttr}', '${safeItemAttr}', this)">Muokkaa nimeä</button>`;
    html += `</li>`;
    html += `<li class="mt-1">`;
    html += `<button class="${hideCls}" type="button" onclick="hideMitatItem('${safeJobAttr}', '${safeItemAttr}')">${hideLabel}</button>`;
    html += `</li>`;
    html += `</ul>`;
    html += `</div>`;
    return html;
}

// Load and display Mitat view
function buildMitatJobSectionHtml(jobNumber, ctx) {
    const mittatData = ctx.mittatData;
    const checkedMitat = ctx.checkedMitat;
    const checkedKulmalistat = ctx.checkedKulmalistat;
    const checkedPaneelit = ctx.checkedPaneelit;
    const doneMitat = ctx.doneMitat;
    const packedMitat = ctx.packedMitat;
    const hiddenMitatItems = ctx.hiddenMitatItems;
    const jobBlocksAll = ctx.jobBlocksAll;
    const jobShipDatesAll = ctx.jobShipDatesAll;
    const itemBlocksAll = ctx.itemBlocksAll;
    const osasto = ctx.osasto === 'saha' || ctx.osasto === 'hitsaus' || ctx.osasto === 'maalaamo' || ctx.osasto === 'listotus' || ctx.osasto === 'sahauslista'
        ? ctx.osasto
        : (ctx.hitsausOsastoView ? 'hitsaus' : 'listotus');
    const hitsausOsastoView = osasto === 'hitsaus';
    const koeListotus = osasto === 'listotus' && isKuormaShownInProduction();
    const checkedSahattuAll = readJsonMap('checkedSahattu');
    const sahaKarrytAll = readJsonMap('sahaKarryt');
    const checkedHitsattuAll = ctx.checkedHitsattuAll;
    const katselu = !!ctx.katselu;
    const liveSortedByJob = ctx.liveSortedByJob;
    const forceExpanded = !!ctx.forceExpanded;
    const ignorePackedSkip = !!ctx.ignorePackedSkip;
    const ignoreTekijaSkip = !!ctx.ignoreTekijaSkip;
    let html = '';
        const jobId = `job-${jobNumber.replace(/[^a-zA-Z0-9]/g, '_')}`;
        
        // Check if job has notes
        const mittatNotes = JSON.parse(localStorage.getItem('mittatNotes') || '{}');
        const jobNoteKey = `job-${jobNumber}`;
        const hasJobNote = mittatNotes[jobNoteKey] && mittatNotes[jobNoteKey].trim() !== '';
        const jobNoteClass = hasJobNote ? 'btn-note-active' : 'btn-note-empty';
        
        const itemNames = Object.keys(mittatData[jobNumber]).sort((a, b) => a.localeCompare(b, 'fi', { numeric: true, sensitivity: 'base' }));
        const jobHasHiddenItems = itemNames.some((itemName) => hiddenMitatItems[`${jobNumber}-${itemName}`]);
        const searchVisibleNames = itemNames.filter((itemName) => {
            const checkKey = `${jobNumber}-${itemName}`;
            const passesHidden = isShowingHiddenItems || !hiddenMitatItems[checkKey];
            if (!passesHidden) return false;
            return matchesMitatSearch(jobNumber, itemName, mittatData[jobNumber][itemName], mitatSearchQuery, jobBlocksAll, itemBlocksAll);
        });
        if (mitatSearchQuery && searchVisibleNames.length === 0) return '';
        const visibleItemNames = searchVisibleNames.filter((itemName) =>
            itemMatchesJobViewFilter(jobNumber, itemName, packedMitat, doneMitat, checkedMitat, checkedKulmalistat, checkedPaneelit)
        );
        const liveSortedNames = sortMitatItemsByProductionState(jobNumber, visibleItemNames, packedMitat, doneMitat, checkedMitat);
        liveSortedByJob.set(String(jobNumber), liveSortedNames);
        const orderedNames = mitatFrozenItemOrder
            && String(mitatFrozenItemOrder.jobNumber) === String(jobNumber)
            && String(selectedMitatJobNumber) === String(jobNumber)
            ? applyFrozenMitatItemOrder(visibleItemNames, mitatFrozenItemOrder.names, liveSortedNames)
            : liveSortedNames;
        visibleItemNames.splice(0, visibleItemNames.length, ...orderedNames);
        const karryOnly = String(ctx.karryCart || '').trim();
        if (karryOnly) {
            const onCart = visibleItemNames.filter((itemName) =>
                String(sahaKarrytAll[`${jobNumber}-${itemName}`] || '').trim() === karryOnly
            );
            visibleItemNames.splice(0, visibleItemNames.length, ...onCart);
        }
        if (ketjuQueueFilter && ketjuQueueFilter.onlyDone && !ketjuQueueFilter.showAll) {
            const doneOnly = visibleItemNames.filter((itemName) => {
                const key = `${jobNumber}-${itemName}`;
                return !!doneMitat[key] && !packedMitat[key];
            });
            if (!doneOnly.length) return '';
            visibleItemNames.splice(0, visibleItemNames.length, ...doneOnly);
        }
        const progress = jobOsastoProgress(jobNumber, itemNames, osasto, {
            sahattu: checkedSahattuAll,
            hitsattu: checkedHitsattuAll,
            maalattu: osasto === 'maalaamo' ? readJsonMap('checkedMaalattu') : null,
            tehty: doneMitat,
            job: mittatData[jobNumber],
            lasilistat: checkedMitat
        });
        const totalCount = progress.total;
        const doneCount = progress.count;

        const isFullyPacked = itemNames.length > 0 &&
            itemNames.every((itemName) => packedMitat[`${jobNumber}-${itemName}`]);
        if (isFullyPacked && !ignorePackedSkip) return '';
        if (!ignoreTekijaSkip && !jobHasSelectedTekija(jobNumber)) return '';

        const safeJobAttr = sanitizeForAttribute(jobNumber);
        const jobOwnShipLabel = formatShipDateLabel(jobShipDatesAll[jobNumber]);
        const jobBlockList = Array.isArray(jobBlocksAll[jobNumber]) ? jobBlocksAll[jobNumber] : [];
        const hasJobBlocks = jobBlockList.length > 0;
        const isBlockSelectedForJob = isBlockAssignMode && selectedBlockJobNumber === jobNumber;

        html += `<div class="mitat-job-section" data-job-number="${encodeURIComponent(jobNumber)}">`;
        html += `<div class="mitat-job-sticky">`;
        html += `<div class="mitat-job-header" onclick="toggleJobDetails('${jobId}')" role="button" tabindex="0" aria-expanded="false" aria-controls="${jobId}" aria-label="Avaa/sulje työ ${jobNumber}">`;
        html += `<div class="d-flex align-items-center gap-2 flex-wrap">`;
        html += `<div class="mitat-job-heading">`;
        const jobTitleClass = [
            'mitat-job-title',
            isShowingHiddenItems && jobHasHiddenItems ? 'mitat-job-title-blink' : '',
            jobShowsGreenOnOsasto(jobNumber, osasto) ? 'mitat-job-title--green' : ''
        ].filter(Boolean).join(' ');
        html += `<h4 class="${jobTitleClass}">`;
        html += `<span>Työ </span>`;
        html += buildMitatJobNumberMenuHtml(jobNumber);
        html += `</h4>`;
        if (jobOwnShipLabel) {
            html += `<div class="mitat-job-ship-date">${escapeHtmlText(jobOwnShipLabel)}</div>`;
        }
        html += `</div>`;
        html += buildTekijaBadgesHtml(jobNumber);
        html += `<button class="btn-note ${jobNoteClass}" onclick="event.stopPropagation(); openMittatNote('job', '${jobNumber}', '', this)" title="Muistiinpano">📝</button>`;
        const progressCircumference = 2 * Math.PI * 15.5;
        const progressPercent = totalCount > 0 ? doneCount / totalCount : 0;
        const progressOffset = (progressCircumference * (1 - progressPercent)).toFixed(2);
        html += `<div class="mitat-job-progress" id="${jobId}-done-counter" title="${doneCount}/${totalCount} ${progress.label}">`;
        html += `<svg viewBox="0 0 36 36" class="mitat-job-progress-ring" aria-hidden="true">`;
        html += `<circle class="mitat-job-progress-track" cx="18" cy="18" r="15.5"></circle>`;
        html += `<circle class="mitat-job-progress-fill" id="${jobId}-progress-fill" cx="18" cy="18" r="15.5" stroke-dasharray="${progressCircumference.toFixed(2)}" stroke-dashoffset="${progressOffset}"></circle>`;
        html += `</svg>`;
        html += `<span class="mitat-job-progress-text" id="${jobId}-progress-text">${doneCount}/${totalCount}</span>`;
        html += `</div>`;
        if (mitatSearchQuery) {
            html += `<span class="mitat-job-search-hits">osumat ${searchVisibleNames.length}</span>`;
        }
        if (isBlockSelectedForJob) {
            html += `<button type="button" class="btn btn-sm mitat-job-block-exit-btn" onclick="event.stopPropagation(); startBlockAssignForJob('${safeJobAttr}')">Poistu lohko tilasta</button>`;
        }
        const viewFilterLabel = formatMitatJobViewFilterLabel(getMitatJobViewFilter(jobNumber));
        if (viewFilterLabel) {
            html += `<span class="mitat-job-view-status">${escapeHtmlText(viewFilterLabel)} · ${visibleItemNames.length}</span>`;
        }
        if (!katselu && isPackingListMode) {
            const isSelectedJob = selectedPackingJobNumber === jobNumber;
            const selectClass = isSelectedJob ? 'btn-success' : 'btn-outline-primary';
            const selectText = isSelectedJob ? 'Valittu' : 'Valitse';
            html += `<button class="btn btn-sm ${selectClass}" onclick="event.stopPropagation(); selectPackingJob('${sanitizeForAttribute(jobNumber)}')">${selectText}</button>`;
            if (isSelectedJob) {
                html += `<button class="btn btn-sm btn-warning" onclick="event.stopPropagation(); downloadPackingList('${sanitizeForAttribute(jobNumber)}')">Lataa pakkausluettelo</button>`;
            }
        } else if (!katselu && isKarryMode) {
            const isSelectedJob = selectedKarryJobNumber === jobNumber;
            const selectClass = isSelectedJob ? 'btn-success' : 'btn-outline-primary';
            const selectText = isSelectedJob ? 'Valittu' : 'Valitse';
            html += `<button class="btn btn-sm ${selectClass}" onclick="event.stopPropagation(); selectKarryJob('${sanitizeForAttribute(jobNumber)}')">${selectText}</button>`;
            if (isSelectedJob) {
                html += `<button class="btn btn-sm btn-warning" onclick="event.stopPropagation(); commitKarry('${sanitizeForAttribute(jobNumber)}')">Vie kärryyn</button>`;
            }
        } else if (!katselu && !koeListotus && isLasilistaPdfMode) {
            const isSelectedJob = selectedLasilistaPdfJobNumber === jobNumber;
            const selectClass = isSelectedJob ? 'btn-success' : 'btn-outline-primary';
            const selectText = isSelectedJob ? 'Valittu' : 'Valitse';
            html += `<button class="btn btn-sm ${selectClass}" onclick="event.stopPropagation(); selectLasilistaPdfJob('${sanitizeForAttribute(jobNumber)}')">${selectText}</button>`;
            if (isSelectedJob) {
                html += `<button class="btn btn-sm btn-warning" onclick="event.stopPropagation(); downloadLasilistaSummaryPdf('${sanitizeForAttribute(jobNumber)}')">Lataa Lasilistat PDF</button>`;
            }
        } else if (!katselu && !koeListotus && isKulmalistaPdfMode) {
            const isSelectedJob = selectedKulmalistaPdfJobNumber === jobNumber;
            const selectClass = isSelectedJob ? 'btn-success' : 'btn-outline-primary';
            const selectText = isSelectedJob ? 'Valittu' : 'Valitse';
            html += `<button class="btn btn-sm ${selectClass}" onclick="event.stopPropagation(); selectKulmalistaPdfJob('${sanitizeForAttribute(jobNumber)}')">${selectText}</button>`;
            if (isSelectedJob) {
                html += `<button class="btn btn-sm btn-warning" onclick="event.stopPropagation(); downloadKulmalistaSummaryPdf('${sanitizeForAttribute(jobNumber)}')">Lataa Kulmalistat PDF</button>`;
            }
        } else if (!katselu && !koeListotus && isPaneeliPdfMode) {
            const isSelectedJob = selectedPaneeliPdfJobNumber === jobNumber;
            const selectClass = isSelectedJob ? 'btn-success' : 'btn-outline-primary';
            const selectText = isSelectedJob ? 'Valittu' : 'Valitse';
            html += `<button class="btn btn-sm ${selectClass}" onclick="event.stopPropagation(); selectPaneeliPdfJob('${sanitizeForAttribute(jobNumber)}')">${selectText}</button>`;
            if (isSelectedJob) {
                html += `<button class="btn btn-sm btn-warning" onclick="event.stopPropagation(); downloadPaneeliSummaryPdf('${sanitizeForAttribute(jobNumber)}')">Lataa Paneelit PDF</button>`;
            }
        }
        html += `</div>`;
        html += `<div class="d-flex align-items-center gap-2">`;
        if (isAdmin && !katselu) {
            html += `<button class="mitat-job-delete-btn" onclick="event.stopPropagation(); deleteJobMitat('${jobNumber}')" title="Poista työ">🗑️</button>`;
        }
        const isSearchExpanded = forceExpanded || mitatSearchQuery.length > 0;
        html += `<span class="mitat-job-expand-btn"><span class="mitat-toggle-icon${isSearchExpanded ? ' rotated' : ''}" id="${jobId}-icon">${isSearchExpanded ? '▲' : '▼'}</span></span>`;
        html += `</div>`;
        html += `</div>`;

        const isPackingSelectedForJob = isPackingListMode && selectedPackingJobNumber === jobNumber;
        const isLasilistaSelectedForJob = isLasilistaPdfMode && selectedLasilistaPdfJobNumber === jobNumber;
        const isKulmalistaSelectedForJob = isKulmalistaPdfMode && selectedKulmalistaPdfJobNumber === jobNumber;
        const isPaneeliSelectedForJob = isPaneeliPdfMode && selectedPaneeliPdfJobNumber === jobNumber;
        const jobPackingBtnClass = isPackingSelectedForJob ? 'btn btn-success' : 'btn btn-primary';
        const jobPackingBtnText = isPackingSelectedForJob ? '✅ Pakkausluettelo-tila päällä' : '📦 Tee pakkausluettelo';
        const jobLasilistaBtnClass = isLasilistaSelectedForJob ? 'btn btn-success' : 'btn btn-info';
        const jobLasilistaBtnText = isLasilistaSelectedForJob ? '✅ Lasilistat PDF -tila päällä' : '📄 Lasilistat PDF';
        const jobKulmalistaBtnClass = isKulmalistaSelectedForJob ? 'btn btn-success' : 'btn btn-info';
        const jobKulmalistaBtnText = isKulmalistaSelectedForJob ? '✅ Kulmalistat PDF -tila päällä' : '📄 Kulmalistat PDF';
        const jobPaneeliBtnClass = isPaneeliSelectedForJob ? 'btn btn-success' : 'btn btn-info';
        const jobPaneeliBtnText = isPaneeliSelectedForJob ? '✅ Paneelit PDF -tila päällä' : '📄 Paneelit PDF';
        const isSahauslistaSelectedForJob = isLasilistaSelectedForJob || isKulmalistaSelectedForJob || isPaneeliSelectedForJob;
        const jobSahauslistaBtnClass = isSahauslistaSelectedForJob ? 'btn btn-success' : 'btn btn-info';
        const jobSahauslistaBtnText = isSahauslistaSelectedForJob ? '✅ Sahauslista-tila päällä' : 'Tee Sahauslista';
        const hidePackingActions = osasto !== 'listotus';
        const hideSahauslistaActions = osasto === 'saha' || osasto === 'hitsaus' || osasto === 'maalaamo' || osasto === 'sahauslista' || koeListotus;
        const showSahauslistaOsastoActions = osasto === 'sahauslista';
        const showKarryActions = osasto === 'saha';
        const isKarrySelectedForJob = isKarryMode && selectedKarryJobNumber === jobNumber;
        const jobKarryBtnClass = isKarrySelectedForJob ? 'btn btn-success' : 'btn btn-primary';
        const jobKarryBtnText = isKarrySelectedForJob ? '✅ Kärry-tila päällä' : 'Valitse kärry';
        if (!katselu && (!hidePackingActions || !hideSahauslistaActions || showKarryActions || showSahauslistaOsastoActions)) {
            html += `<div class="mitat-job-quick-actions d-flex flex-wrap gap-2">`;
            if (showKarryActions) {
                html += `<button class="${jobKarryBtnClass}" style="font-size: 0.75rem; padding: 5px 10px;" onclick="event.stopPropagation(); startKarryForJob('${sanitizeForAttribute(jobNumber)}')">${jobKarryBtnText}</button>`;
            }
            if (!hidePackingActions) {
                html += `<button class="${jobPackingBtnClass}" style="font-size: 0.75rem; padding: 5px 10px;" onclick="event.stopPropagation(); startPackingListForJob('${sanitizeForAttribute(jobNumber)}')">${jobPackingBtnText}</button>`;
            }
            if (showSahauslistaOsastoActions) {
                const sahauslistaOsastoText = isLasilistaSelectedForJob ? '✅ Sahauslista-tila päällä' : 'Tee sahauslista';
                html += `<button class="${jobLasilistaBtnClass}" style="font-size: 0.75rem; padding: 5px 10px;" onclick="event.stopPropagation(); startLasilistaPdfForJob('${sanitizeForAttribute(jobNumber)}')">${sahauslistaOsastoText}</button>`;
            }
            if (!hideSahauslistaActions) {
                html += `<div class="dropdown">`;
                html += `<button class="${jobSahauslistaBtnClass}" type="button" data-bs-toggle="dropdown" aria-expanded="false" style="font-size: 0.75rem; padding: 5px 10px;" onclick="event.stopPropagation();">${jobSahauslistaBtnText}</button>`;
                html += `<ul class="dropdown-menu p-2" onclick="event.stopPropagation();">`;
                html += `<li><button type="button" class="${jobLasilistaBtnClass} w-100" style="font-size: 0.75rem; padding: 5px 10px;" onclick="event.stopPropagation(); startLasilistaPdfForJob('${sanitizeForAttribute(jobNumber)}')">${jobLasilistaBtnText}</button></li>`;
                html += `<li class="mt-1"><button type="button" class="${jobKulmalistaBtnClass} w-100" style="font-size: 0.75rem; padding: 5px 10px;" onclick="event.stopPropagation(); startKulmalistaPdfForJob('${sanitizeForAttribute(jobNumber)}')">${jobKulmalistaBtnText}</button></li>`;
                html += `<li class="mt-1"><button type="button" class="${jobPaneeliBtnClass} w-100" style="font-size: 0.75rem; padding: 5px 10px;" onclick="event.stopPropagation(); startPaneeliPdfForJob('${sanitizeForAttribute(jobNumber)}')">${jobPaneeliBtnText}</button></li>`;
                html += `</ul>`;
                html += `</div>`;
            }
            html += `</div>`;
        }
        html += `</div>`;

        // Job items container (auto-expanded when searching)
        html += `<div class="mitat-job-items" id="${jobId}" style="${isSearchExpanded ? '' : 'display: none;'}">`;

        if (visibleItemNames.length === 0) {
            const emptyMsg = searchVisibleNames.length > 0
                ? 'Ei tuotteita tässä näkymässä.'
                : 'Kaikki tuotteet on piilotettu.';
            html += `<p class="text-muted small mb-0 px-2 py-2">${emptyMsg}</p>`;
        }

        const showMaalausReady = osasto === 'maalaamo' && isKuormaKoeJob(jobNumber);
        const showKarryGroups = osasto === 'saha' || osasto === 'hitsaus' || osasto === 'sahauslista';
        const itemGroups = showMaalausReady
            ? getMitatMaalausReadyGroups(jobNumber, visibleItemNames, checkedHitsattuAll, readJsonMap('checkedMaalattu'))
            : (showKarryGroups
                ? getMitatItemKarryGroups(jobNumber, visibleItemNames, sahaKarrytAll)
                : getMitatItemBlockGroups(jobNumber, visibleItemNames, jobBlockList, itemBlocksAll));
        const visibleGroups = ketjuQueueFilter && ketjuQueueFilter.onlyDone && !ketjuQueueFilter.showAll
            ? itemGroups.filter((group) => (group.items || []).length > 0)
            : itemGroups;
        const karryPick = osasto === 'hitsaus'
            && pendingKarryPick
            && String(pendingKarryPick.jobNumber) === String(jobNumber)
            ? pendingKarryPick
            : null;
        const freePickCarts = karryPick ? new Set(freeHitsausCarts(jobNumber, karryPick.userId)) : null;
        if (karryPick) {
            html += `<p class="mitat-karry-pick-note">Valitse kärry</p>`;
        }
        visibleGroups.forEach((group) => {
            const showReadyHeader = showMaalausReady && !!group.name;
            const showKarryHeader = showKarryGroups && !!group.name;
            const showBlockHeader = !showKarryGroups && !showMaalausReady && hasJobBlocks && group.name;
            if (showReadyHeader) {
                const readyCountLabel = group.items.length === 1 ? 'tuote' : 'tuotetta';
                const readyGroupClass = group.tone === 'blocked'
                    ? 'mitat-karry-group mitat-karry-group--muu'
                    : 'mitat-karry-group';
                html += `<div class="${readyGroupClass}">`;
                html += `<div class="mitat-karry-header">`;
                html += `<span class="mitat-karry-name">${escapeHtmlText(group.name)}</span>`;
                html += `<span class="mitat-karry-count">${group.items.length} ${readyCountLabel}</span>`;
                html += `</div>`;
            }
            if (showKarryHeader) {
                const karryCountLabel = group.items.length === 1 ? 'tuote' : 'tuotetta';
                const holder = (osasto === 'hitsaus' || osasto === 'sahauslista') ? hitsausKarryHolder(jobNumber, group.cart) : null;
                const karryLabel = holder && holder.name ? `${group.name} (${holder.name})` : group.name;
                const viewerId = karryPick ? karryPick.userId : selectedKokoonpanijaId;
                const otherHolder = !!(holder && (!viewerId || String(holder.id) !== String(viewerId)));
                const canPick = !!(karryPick && group.cart && !holder && freePickCarts.has(String(group.cart)));
                const karryGroupClass = (!group.cart
                    ? 'mitat-karry-group mitat-karry-group--ei'
                    : (otherHolder ? 'mitat-karry-group mitat-karry-group--varattu' : 'mitat-karry-group'))
                    + (canPick ? ' mitat-karry-group--pick' : '');
                const karryNameHtml = `<span class="mitat-karry-name">${escapeHtmlText(karryLabel)}</span>`;
                const sahauslistaCartPick = osasto === 'sahauslista'
                    && !katselu
                    && !!group.cart
                    && isLasilistaPdfMode
                    && selectedLasilistaPdfJobNumber === jobNumber;
                let cartPickHtml = '';
                if (sahauslistaCartPick) {
                    const selectable = lasilistaPdfSelectableNames(jobNumber, group.cart, mittatData[jobNumber], sahaKarrytAll, checkedMitat);
                    const allSelected = selectable.length > 0 && selectable.every((itemName) => selectedLasilistaPdfItems[`${jobNumber}||${itemName}`]);
                    const pickClass = allSelected ? 'btn btn-sm btn-success' : 'btn btn-sm btn-outline-primary';
                    const pickText = allSelected ? 'Valittu' : 'Valitse';
                    const pickDisabled = selectable.length ? '' : ' disabled';
                    const pickTitle = selectable.length ? '' : ' title="Kärryssä ei ole valittavia lasilistoja"';
                    cartPickHtml = `<button type="button" class="${pickClass}"${pickDisabled}${pickTitle} onclick="event.stopPropagation(); toggleLasilistaPdfCart('${safeJobAttr}', '${sanitizeForAttribute(group.cart)}')">${pickText}</button>`;
                }
                if (canPick) {
                    cartPickHtml = `<button type="button" class="btn btn-sm btn-outline-primary" onclick="event.stopPropagation(); chooseHitsausKarry('${sanitizeForAttribute(karryPick.userId)}', '${safeJobAttr}', '${sanitizeForAttribute(group.cart)}')">Valitse</button>`;
                }
                html += `<div class="${karryGroupClass}">`;
                html += `<div class="mitat-karry-header">`;
                html += `<div class="d-flex align-items-center gap-2">`;
                html += karryNameHtml;
                html += cartPickHtml;
                html += `</div>`;
                html += `<span class="mitat-karry-count">${group.items.length} ${karryCountLabel}</span>`;
                html += `</div>`;
            }
            if (showBlockHeader) {
                const blockShipLabel = group.shipDate ? formatShipDateLabel(group.shipDate) : '';
                html += `<div class="mitat-block-group">`;
                html += `<div class="mitat-block-header">`;
                html += `<div class="mitat-block-heading">`;
                if (group.id) {
                    const blockMenuLabel = blockShipLabel || 'Lähetyspvm';
                    html += `<div class="dropdown d-inline-block">`;
                    html += `<button type="button" class="mitat-block-name-btn" data-bs-toggle="dropdown" onclick="event.stopPropagation();" aria-haspopup="true" aria-expanded="false" aria-label="Lohkon ${escapeHtmlText(group.name)} toiminnot" title="Lohkon toiminnot">${escapeHtmlText(group.name)}</button>`;
                    html += `<ul class="dropdown-menu p-2" onclick="event.stopPropagation();">`;
                    html += `<li><button class="btn btn-sm btn-outline-secondary w-100" type="button" onclick="openShipDateModal('${safeJobAttr}', '${sanitizeForAttribute(group.id)}', this)">${escapeHtmlText(blockMenuLabel)}</button></li>`;
                    html += `</ul>`;
                    html += `</div>`;
                } else {
                    html += `<span class="mitat-block-name">${escapeHtmlText(group.name)}</span>`;
                }
                const blockDone = countBlockDoneItems(jobNumber, group, itemNames, itemBlocksAll, doneMitat, jobBlockList);
                html += `<span class="mitat-block-done-count">${blockDone.done} / ${blockDone.total} tehty</span>`;
                if (blockShipLabel) {
                    html += `<span class="mitat-block-ship-date">${escapeHtmlText(blockShipLabel)}</span>`;
                }
                html += `</div>`;
                if (group.id && !katselu) {
                    html += `<button type="button" class="mitat-block-delete-btn" title="Poista lohko" aria-label="Poista lohko ${escapeHtmlText(group.name)}" onclick="event.stopPropagation(); deleteJobBlock('${safeJobAttr}', '${sanitizeForAttribute(group.id)}')">×</button>`;
                }
                html += `</div>`;
            }
            const listotusTulevat = isKuormaKoeJob(jobNumber) && osasto === 'listotus';
            const renderEntries = [];
            if (listotusTulevat) {
                const hitsatut = [];
                const tulevat = [];
                group.items.forEach((itemName) => {
                    if (checkedHitsattuAll[`${jobNumber}-${itemName}`]) hitsatut.push(itemName);
                    else tulevat.push(itemName);
                });
                hitsatut.forEach((itemName) => renderEntries.push({ itemName, upcoming: false }));
                if (tulevat.length) {
                    renderEntries.push({ heading: true });
                    tulevat.forEach((itemName) => renderEntries.push({ itemName, upcoming: true }));
                }
            } else {
                group.items.forEach((itemName) => renderEntries.push({ itemName, upcoming: false }));
            }
            renderEntries.forEach((entry) => {
            if (entry.heading) {
                html += `<div class="mitat-tulevat-heading">Tulevat</div>`;
                return;
            }
            const itemName = entry.itemName;
            const item = mittatData[jobNumber][itemName];
            const addedAtLabel = formatProductionAddedLabel(item.timestamp);
            const uniqueId = `mitat-${jobNumber.replace(/[^a-zA-Z0-9]/g, '_')}-${itemName.replace(/[^a-zA-Z0-9]/g, '_')}`;
            const checkKey = `${jobNumber}-${itemName}`;
            const isHidden = !!hiddenMitatItems[checkKey];
            
            // Get checked state
            const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
            const isChecked = checkedMitat[checkKey] || false;
            const checkboxClass = isChecked ? 'preset-checkbox checked' : 'preset-checkbox';
            const checkedKulmalistat = JSON.parse(localStorage.getItem('checkedKulmalistat') || '{}');
            const isKulmalistatChecked = checkedKulmalistat[checkKey] || false;
            const kulmalistatCheckboxClass = isKulmalistatChecked ? 'preset-checkbox checked' : 'preset-checkbox';
            const checkedPaneelit = JSON.parse(localStorage.getItem('checkedPaneelit') || '{}');
            const isPaneelitChecked = checkedPaneelit[checkKey] || false;
            const paneelitCheckboxClass = isPaneelitChecked ? 'preset-checkbox checked' : 'preset-checkbox';
            const hasLasilistat = itemHasLasilistat(item);
            const hasKulmalistat = itemHasKulmalistat(item);
            const hasPaneelit = itemHasPaneelit(item);
            const lasilistatOk = !hasLasilistat || isChecked;
            const kulmalistatOk = !hasKulmalistat || isKulmalistatChecked;
            const paneelitOk = !hasPaneelit || isPaneelitChecked;
            const checkpointsOk = lasilistatOk && kulmalistatOk && paneelitOk;
            const doneChecked = doneMitat[checkKey] || false;
            const doneCheckboxClass = !checkpointsOk && !doneChecked
                ? 'preset-checkbox disabled'
                : (doneChecked ? 'preset-checkbox checked' : 'preset-checkbox');
            
            // Check if item has notes
            const itemNoteKey = `item-${jobNumber}-${itemName}`;
            const hasItemNote = mittatNotes[itemNoteKey] && mittatNotes[itemNoteKey].trim() !== '';
            const itemNoteClass = hasItemNote ? 'btn-note-active' : 'btn-note-empty';
            
            html += `<div class="mitat-item-section${entry.upcoming ? ' mitat-item-section--tuleva' : ''}">`;
            html += `<div class="mitat-item-header" onclick="toggleMitatDetails('${uniqueId}')" role="button" tabindex="0" aria-expanded="false" aria-controls="${uniqueId}" aria-label="Avaa/sulje ${itemName}">`;
            html += `<div class="mitat-item-header-main">`;
            const isKoeItem = isKuormaKoeJob(jobNumber);
            html += `<div class="d-flex align-items-center gap-2 mitat-checkpoints${isKoeItem ? ' is-koe' : ''}">`;
            if (isKoeItem) {
                html += `<div class="koe-item-lead">`;
                html += `<span class="koe-name-sizer" aria-hidden="true"><span class="koe-name-sizer-prefix">- </span><span class="koe-name-sizer-chars"></span></span>`;
                html += `<div class="koe-item-lead-row">`;
            }
            const hitsattuMarked = isKoeItem && hitsausOsastoView && !!checkedHitsattuAll[checkKey];
            const itemTitleClass = [
                'mitat-item-title',
                isShowingHiddenItems && isHidden ? 'mitat-item-title-hidden' : '',
                hitsattuMarked ? 'mitat-item-title--hitsattu' : ''
            ].filter(Boolean).join(' ');
            const itemTitleAttr = isKoeItem ? ` title="${escapeHtmlText(itemName)}"` : '';
            html += `<h5 class="${itemTitleClass}"${itemTitleAttr}>- ${itemName}</h5>`;
            if (hitsattuMarked) {
                html += `<span class="mitat-hitsattu-label">(Hitsattu)</span>`;
            }
            const safeItemAttr = sanitizeForAttribute(itemName);
            html += buildMitatItemActionsMenuHtml(jobNumber, itemName, katselu);
            html += `<button class="btn-note ${itemNoteClass}" onclick="event.stopPropagation(); openMittatNote('item', '${jobNumber}', '${itemName}', this)" title="Muistiinpano">📝</button>`;
            if (isKoeItem) {
                html += `</div></div>`;
                html += `<div class="koe-item-stage">`;
                const koeCheckpointCtx = {
                    jobNumber,
                    itemName,
                    checkKey,
                    katselu,
                    hasLasilistat,
                    hasKulmalistat,
                    hasPaneelit,
                    isChecked,
                    isKulmalistatChecked,
                    isPaneelitChecked,
                    doneChecked,
                    checkpointsOk,
                    lasilistatOk,
                    kulmalistatOk
                };
                html += renderDepartmentItemCheckpoints(koeCheckpointCtx, osasto);
                html += `</div>`;
            } else if (katselu) {
                const visibleCheckpoints = [];
                if (hasLasilistat && isChecked) {
                    visibleCheckpoints.push({ label: 'lasilistat', aria: `Lasilistat tehty ${itemName}` });
                }
                if (hasKulmalistat && isKulmalistatChecked) {
                    visibleCheckpoints.push({ label: 'kulmalistat', aria: `Kulmalistat tehty ${itemName}` });
                }
                if (hasPaneelit && isPaneelitChecked) {
                    visibleCheckpoints.push({ label: 'paneelit', aria: `Paneelit tehty ${itemName}` });
                }
                if (doneChecked) {
                    visibleCheckpoints.push({ label: 'tehty', aria: `Tehty ${itemName}` });
                }
                visibleCheckpoints.forEach((checkpoint, index) => {
                    html += `<span class="mitat-mini-label">${checkpoint.label}</span>`;
                    html += `<div class="preset-checkbox checked mitat-checkpoint-readonly" role="img" aria-label="${checkpoint.aria}">✓</div>`;
                    if (index < visibleCheckpoints.length - 1) {
                        html += `<span class="mitat-checkpoint-separator">/</span>`;
                    }
                });
            } else {
                if (hasLasilistat) {
                    html += `<span class="mitat-mini-label">lasilistat</span>`;
                    html += `<div class="${checkboxClass}" role="checkbox" tabindex="0" aria-checked="${isChecked}" aria-label="Lasilistat tehty ${itemName}" onclick="event.stopPropagation(); toggleMittatCheck('${checkKey}', this)">`;
                    html += `${isChecked ? '✓' : ''}`;
                    html += `</div>`;
                    html += `<span class="mitat-checkpoint-separator">/</span>`;
                }
                if (hasKulmalistat) {
                    html += `<span class="mitat-mini-label">kulmalistat</span>`;
                    html += `<div class="${kulmalistatCheckboxClass}" role="checkbox" tabindex="0" aria-checked="${isKulmalistatChecked}" aria-label="Kulmalistat tehty ${itemName}" onclick="event.stopPropagation(); toggleKulmalistatCheck('${checkKey}', this)">`;
                    html += `${isKulmalistatChecked ? '✓' : ''}`;
                    html += `</div>`;
                    html += `<span class="mitat-checkpoint-separator">/</span>`;
                }
                if (hasPaneelit) {
                    html += `<span class="mitat-mini-label">paneelit</span>`;
                    html += `<div class="${paneelitCheckboxClass}" role="checkbox" tabindex="0" aria-checked="${isPaneelitChecked}" aria-label="Paneelit tehty ${itemName}" onclick="event.stopPropagation(); togglePaneelitCheck('${checkKey}', this)">`;
                    html += `${isPaneelitChecked ? '✓' : ''}`;
                    html += `</div>`;
                    html += `<span class="mitat-checkpoint-separator">/</span>`;
                }
                html += `<span class="mitat-mini-label">tehty</span>`;
                const doneDisabled = !checkpointsOk && !doneChecked;
                const doneTitle = checkpointsOk || doneChecked
                    ? 'Merkitse tehdyksi'
                    : (!lasilistatOk ? 'Merkitse ensin lasilistat' : (!kulmalistatOk ? 'Merkitse ensin kulmalistat' : 'Merkitse ensin paneelit'));
                html += `<div class="${doneCheckboxClass}" role="checkbox" tabindex="${doneDisabled ? '-1' : '0'}" aria-checked="${doneChecked}" aria-disabled="${doneDisabled}" aria-label="Tehty ${itemName}" title="${doneTitle}" onclick="event.stopPropagation(); toggleMittatDone('${checkKey}', '${sanitizeForAttribute(jobNumber)}', this)">`;
                html += `${doneChecked ? '✓' : ''}`;
                html += `</div>`;
            }
            if (!katselu && isKarryMode && selectedKarryJobNumber === jobNumber) {
                const karryKey = `${jobNumber}||${itemName}`;
                const karrySelected = !!selectedKarryItems[karryKey];
                const sahattuNow = !!checkedSahattuAll[checkKey];
                const alreadyInKarry = !!sahaKarrytAll[checkKey];
                const karryBlocked = !sahattuNow || alreadyInKarry;
                const karryTitle = !sahattuNow ? 'Merkitse ensin sahatuksi' : (alreadyInKarry ? 'Tuote on jo kärryssä' : '');
                const karryClass = karrySelected ? 'btn btn-sm btn-success' : 'btn btn-sm btn-outline-primary';
                const karryText = karrySelected ? 'Valittu' : 'Valitse';
                const karryDisabled = karryBlocked ? ' disabled' : '';
                const karryTitleAttr = karryTitle ? ` title="${karryTitle}"` : '';
                html += `<button class="${karryClass}"${karryDisabled}${karryTitleAttr} onclick="event.stopPropagation(); toggleKarryItem('${sanitizeForAttribute(jobNumber)}', '${sanitizeForAttribute(itemName)}')">${karryText}</button>`;
            }
            if (!katselu && isPackingListMode && selectedPackingJobNumber === jobNumber) {
                const packingKey = `${jobNumber}||${itemName}`;
                const packingChecked = !!selectedPackingItems[packingKey];
                const btnClass = packingChecked ? 'btn btn-sm btn-success' : 'btn btn-sm btn-outline-primary';
                const btnText = packingChecked ? 'Valittu' : 'Valitse';
                const disabledAttr = doneChecked ? '' : ' disabled';
                const titleAttr = doneChecked ? '' : ' title="Merkitse ensin tehdyksi"';
                html += `<button class="${btnClass}"${disabledAttr}${titleAttr} onclick="event.stopPropagation(); togglePackingItem('${sanitizeForAttribute(jobNumber)}', '${sanitizeForAttribute(itemName)}')">${btnText}</button>`;
            }
            if (hasLasilistat && !katselu && !koeListotus && isLasilistaPdfMode && selectedLasilistaPdfJobNumber === jobNumber) {
                const pdfKey = `${jobNumber}||${itemName}`;
                const pdfChecked = !!selectedLasilistaPdfItems[pdfKey];
                const btnClass = pdfChecked ? 'btn btn-sm btn-success' : 'btn btn-sm btn-outline-primary';
                const btnText = pdfChecked ? 'Valittu' : 'Valitse';
                const disabledAttr = isChecked ? ' disabled' : '';
                const titleAttr = isChecked ? ' title="Lasilistat jo merkitty"' : '';
                html += `<button class="${btnClass}"${disabledAttr}${titleAttr} onclick="event.stopPropagation(); toggleLasilistaPdfItem('${sanitizeForAttribute(jobNumber)}', '${sanitizeForAttribute(itemName)}')">${btnText}</button>`;
            }
            if (hasKulmalistat && !katselu && !koeListotus && isKulmalistaPdfMode && selectedKulmalistaPdfJobNumber === jobNumber) {
                const pdfKey = `${jobNumber}||${itemName}`;
                const pdfChecked = !!selectedKulmalistaPdfItems[pdfKey];
                const btnClass = pdfChecked ? 'btn btn-sm btn-success' : 'btn btn-sm btn-outline-primary';
                const btnText = pdfChecked ? 'Valittu' : 'Valitse';
                const disabledAttr = isKulmalistatChecked ? ' disabled' : '';
                const titleAttr = isKulmalistatChecked ? ' title="Kulmalistat jo merkitty"' : '';
                html += `<button class="${btnClass}"${disabledAttr}${titleAttr} onclick="event.stopPropagation(); toggleKulmalistaPdfItem('${sanitizeForAttribute(jobNumber)}', '${sanitizeForAttribute(itemName)}')">${btnText}</button>`;
            }
            if (hasPaneelit && !katselu && !koeListotus && isPaneeliPdfMode && selectedPaneeliPdfJobNumber === jobNumber) {
                const pdfKey = `${jobNumber}||${itemName}`;
                const pdfChecked = !!selectedPaneeliPdfItems[pdfKey];
                const btnClass = pdfChecked ? 'btn btn-sm btn-success' : 'btn btn-sm btn-outline-primary';
                const btnText = pdfChecked ? 'Valittu' : 'Valitse';
                const disabledAttr = isPaneelitChecked ? ' disabled' : '';
                const titleAttr = isPaneelitChecked ? ' title="Paneelit jo merkitty"' : '';
                html += `<button class="${btnClass}"${disabledAttr}${titleAttr} onclick="event.stopPropagation(); togglePaneeliPdfItem('${sanitizeForAttribute(jobNumber)}', '${sanitizeForAttribute(itemName)}')">${btnText}</button>`;
            }
            if (isBlockAssignMode && selectedBlockJobNumber === jobNumber) {
                const blockKey = `${jobNumber}||${itemName}`;
                const blockChecked = !!selectedBlockItems[blockKey];
                const btnClass = blockChecked ? 'btn btn-sm btn-success' : 'btn btn-sm btn-outline-primary';
                const btnText = blockChecked ? 'Valittu' : 'Liitä lohkoon';
                html += `<button class="${btnClass}" onclick="event.stopPropagation(); toggleBlockAssignItem('${safeJobAttr}', '${safeItemAttr}')">${btnText}</button>`;
            }
            if (doneChecked && packedMitat[checkKey]) {
                html += `<span class="mitat-packed-label">(Pakattu!)</span>`;
            }
            if (osasto === 'saha' && sahaKarrytAll[checkKey]) {
                html += `<span class="mitat-packed-label">(Kärryssä!)</span>`;
            }
            html += `</div>`;
            html += `<div class="d-flex align-items-center gap-2">`;
            if (isAdmin && !katselu) {
                html += `<button class="btn btn-danger" style="font-size: 0.7rem; padding: 3px 6px;" onclick="event.stopPropagation(); deleteMitta('${jobNumber}', '${itemName}')">🗑️</button>`;
            }
            html += `<span class="mitat-toggle-icon" id="${uniqueId}-icon">▼</span>`;
            html += `</div>`;
            html += `</div>`;
            const itemColor = String(item?.lasilistaColor || '').trim();
            const unitPhrase = formatItemUnitPhrase(item);
            const itemMetaParts = [];
            if (itemColor) itemMetaParts.push(itemColor);
            if (unitPhrase) itemMetaParts.push(unitPhrase);
            if (itemMetaParts.length) {
                html += `<div class="mitat-item-header-secondary">${escapeHtmlText(itemMetaParts.join(' / '))}</div>`;
            }
            html += `</div>`;
            
            // Render results (hidden by default)
            html += `<div class="mitat-details" id="${uniqueId}" style="display: none;">`;
            item.data.forEach(section => {
                const sectionTitle = getLasilistaSectionTitle(section.title, item);
                html += `<div class="mitat-result-section">`;
                html += `<h6>${sectionTitle}</h6>`;
                html += `<div class="mitat-result-items">`;
                
                section.items.forEach(resultItem => {
                    html += `<div class="mitat-result-item">`;
                    html += `<span class="mitat-result-label">${resultItem.label}</span>`;
                    html += `<span class="mitat-result-value">${resultItem.value}</span>`;
                    html += `</div>`;
                });
                
                html += `</div>`;
                html += `</div>`;
            });
            if (addedAtLabel) {
                html += `<p class="mitat-added-at">${addedAtLabel}</p>`;
            }
            if (!katselu) {
                html += `<div class="d-flex justify-content-end align-items-center gap-2 mt-2">`;
                html += `<button class="btn btn-primary btn-sm" onclick="event.stopPropagation(); copyMittaResults('${jobNumber}', '${itemName}', event)">📋 Kopioi</button>`;
                html += `<button class="btn btn-danger btn-sm" onclick="event.stopPropagation(); exportMittaToPDF('${jobNumber}', '${itemName}')">📄 PDF</button>`;
                html += `</div>`;
            }
            html += `</div>`;
            
            html += `</div>`;
            });
            if (showReadyHeader || showKarryHeader || showBlockHeader) {
                html += `</div>`;
            }
        });
        
        html += `</div>`; // Close mitat-job-items
        html += `</div>`; // Close mitat-job-section
    return html;
}

function buildTuotantoketjuJobCardHtml(jobNumber, osasto, cart) {
    const key = String(jobNumber || '');
    let mittatData = {};
    try {
        mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    } catch (error) {
        mittatData = {};
    }
    if (!mittatData[key] || typeof mittatData[key] !== 'object') return '';
    const read = (name) => {
        try {
            const parsed = JSON.parse(localStorage.getItem(name) || '{}');
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (error) {
            return {};
        }
    };
    return buildMitatJobSectionHtml(key, {
        mittatData: mittatData,
        checkedMitat: read('checkedMitat'),
        checkedKulmalistat: read('checkedKulmalistat'),
        checkedPaneelit: read('checkedPaneelit'),
        doneMitat: read('doneMitat'),
        packedMitat: read('packedMitat'),
        hiddenMitatItems: read('hiddenMitatItems'),
        jobBlocksAll: read('jobBlocks'),
        jobShipDatesAll: read('jobShipDates'),
        itemBlocksAll: read('itemBlocks'),
        osasto: osasto === 'hitsaus' ? 'hitsaus' : 'listotus',
        hitsausOsastoView: osasto === 'hitsaus',
        checkedHitsattuAll: read('checkedHitsattu'),
        katselu: false,
        liveSortedByJob: new Map(),
        forceExpanded: true,
        ignorePackedSkip: true,
        ignoreTekijaSkip: true,
        karryCart: osasto === 'hitsaus' ? cart : ''
    });
}

function loadMittatView() {
    if (!isTuotantoketjuView && window.Tuotantoketju && typeof Tuotantoketju.releaseHold === 'function') {
        Tuotantoketju.releaseHold();
    }
    syncKetjuQueueFilterBar();
    const katselu = isKatseluMode();
    applyTuotantoDisplayModeUi();
    const container = document.getElementById('mittatContainer');
    const openState = captureMitatOpenState();
    if (pendingKarryPick && pendingKarryPick.jobNumber) {
        const pickJobId = `job-${String(pendingKarryPick.jobNumber).replace(/[^a-zA-Z0-9]/g, '_')}`;
        if (!openState.openJobs.includes(pickJobId)) openState.openJobs.push(pickJobId);
    }
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
    const checkedKulmalistat = JSON.parse(localStorage.getItem('checkedKulmalistat') || '{}');
    const checkedPaneelit = JSON.parse(localStorage.getItem('checkedPaneelit') || '{}');
    const doneMitat = JSON.parse(localStorage.getItem('doneMitat') || '{}');
    const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
    const hiddenMitatItems = JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}');
    const jobBlocksAll = JSON.parse(localStorage.getItem('jobBlocks') || '{}');
    const jobShipDatesAll = JSON.parse(localStorage.getItem('jobShipDates') || '{}');
    const itemBlocksAll = JSON.parse(localStorage.getItem('itemBlocks') || '{}');
    let hiddenItemsCount = 0;
    Object.keys(mittatData).forEach((jobNumber) => {
        Object.keys(mittatData[jobNumber]).forEach((itemName) => {
            if (hiddenMitatItems[`${jobNumber}-${itemName}`]) {
                hiddenItemsCount++;
            }
        });
    });
    const osasto = selectedKokoonpanijaOsasto();
    const hitsausOsastoView = osasto === 'hitsaus';
    const checkedHitsattuAll = readJsonMap('checkedHitsattu');
    const chainHoldsOsasto = !!(isTuotantoketjuView && window.Tuotantoketju
        && typeof Tuotantoketju.isHoldingOsasto === 'function'
        && Tuotantoketju.isHoldingOsasto());
    if (osasto !== 'listotus' && isPackingListMode && !chainHoldsOsasto) clearPackingListMode();
    if (osasto !== 'saha' && isKarryMode && !chainHoldsOsasto) clearKarryMode();
    if ((osasto === 'saha' || osasto === 'hitsaus' || osasto === 'maalaamo') && !chainHoldsOsasto) clearSahauslistaMode();
    if (osasto === 'sahauslista' && !chainHoldsOsasto) clearKulmaAndPaneeliPdfMode();
    if (osasto === 'listotus' && isKuormaShownInProduction() && !chainHoldsOsasto) clearSahauslistaMode();
    const toggleKarryBtn = document.getElementById('toggleKarryBtn');
    const togglePackingBtn = document.getElementById('togglePackingListBtn');
    const toggleSahauslistaBtn = document.getElementById('toggleSahauslistaBtn');
    const toggleSahauslistaOsastoBtn = document.getElementById('toggleSahauslistaOsastoBtn');
    const toggleLasilistaPdfBtn = document.getElementById('toggleLasilistaPdfBtn');
    const toggleKulmalistaPdfBtn = document.getElementById('toggleKulmalistaPdfBtn');
    const togglePaneeliPdfBtn = document.getElementById('togglePaneeliPdfBtn');
    const toggleShowHiddenItemsBtn = document.getElementById('toggleShowHiddenItemsBtn');
    const tuotantoBackupBtn = document.getElementById('tuotantoBackupBtn');
    if (tuotantoBackupBtn) {
        tuotantoBackupBtn.style.display = isAdmin ? '' : 'none';
    }
    if (toggleKarryBtn) {
        toggleKarryBtn.style.display = osasto === 'saha' ? '' : 'none';
        toggleKarryBtn.classList.toggle('btn-primary', !isKarryMode);
        toggleKarryBtn.classList.toggle('btn-success', isKarryMode);
        toggleKarryBtn.textContent = isKarryMode ? '✅ Kärry-tila päällä' : 'Valitse kärry';
    }
    if (togglePackingBtn) {
        togglePackingBtn.style.display = osasto === 'listotus' ? '' : 'none';
        togglePackingBtn.classList.toggle('btn-primary', !isPackingListMode);
        togglePackingBtn.classList.toggle('btn-success', isPackingListMode);
        togglePackingBtn.textContent = isPackingListMode ? '✅ Pakkausluettelo-tila päällä' : '📦 Tee pakkausluettelo';
    }
    const isSahauslistaMode = isLasilistaPdfMode || isKulmalistaPdfMode || isPaneeliPdfMode;
    if (toggleSahauslistaBtn) {
        toggleSahauslistaBtn.style.display = (osasto === 'listotus' && !isKuormaShownInProduction()) ? '' : 'none';
        toggleSahauslistaBtn.classList.toggle('btn-info', !isSahauslistaMode);
        toggleSahauslistaBtn.classList.toggle('btn-success', isSahauslistaMode);
        toggleSahauslistaBtn.textContent = isSahauslistaMode ? '✅ Sahauslista-tila päällä' : 'Tee Sahauslista';
    }
    if (toggleSahauslistaOsastoBtn) {
        toggleSahauslistaOsastoBtn.style.display = osasto === 'sahauslista' ? '' : 'none';
        toggleSahauslistaOsastoBtn.classList.toggle('btn-info', !isLasilistaPdfMode);
        toggleSahauslistaOsastoBtn.classList.toggle('btn-success', isLasilistaPdfMode);
        toggleSahauslistaOsastoBtn.textContent = isLasilistaPdfMode ? '✅ Sahauslista-tila päällä' : 'Tee sahauslista';
    }
    if (toggleLasilistaPdfBtn) {
        toggleLasilistaPdfBtn.classList.toggle('btn-info', !isLasilistaPdfMode);
        toggleLasilistaPdfBtn.classList.toggle('btn-success', isLasilistaPdfMode);
        toggleLasilistaPdfBtn.textContent = isLasilistaPdfMode ? '✅ Lasilistat PDF -tila päällä' : '📄 Lasilistat PDF';
    }
    if (toggleKulmalistaPdfBtn) {
        toggleKulmalistaPdfBtn.classList.toggle('btn-info', !isKulmalistaPdfMode);
        toggleKulmalistaPdfBtn.classList.toggle('btn-success', isKulmalistaPdfMode);
        toggleKulmalistaPdfBtn.textContent = isKulmalistaPdfMode ? '✅ Kulmalistat PDF -tila päällä' : '📄 Kulmalistat PDF';
    }
    if (togglePaneeliPdfBtn) {
        togglePaneeliPdfBtn.classList.toggle('btn-info', !isPaneeliPdfMode);
        togglePaneeliPdfBtn.classList.toggle('btn-success', isPaneeliPdfMode);
        togglePaneeliPdfBtn.textContent = isPaneeliPdfMode ? '✅ Paneelit PDF -tila päällä' : '📄 Paneelit PDF';
    }
    if (toggleShowHiddenItemsBtn) {
        toggleShowHiddenItemsBtn.classList.toggle('btn-outline-secondary', !isShowingHiddenItems);
        toggleShowHiddenItemsBtn.classList.toggle('btn-secondary', isShowingHiddenItems);
        toggleShowHiddenItemsBtn.textContent = isShowingHiddenItems ? `Piilota piilotetut (${hiddenItemsCount})` : `Näytä piilotetut (${hiddenItemsCount})`;
    }

    renderKokoonpanijatBar();
    applyTuotantoContentViewUi();
    if (isTuotantoketjuView && container) container.innerHTML = '';
    if (isTuotantoContentView || isLapivientiView || isMateriaaliVarastoView || isKuormaKapasiteettiView || isYleistaulukkoView || isTuotantoketjuView) {
        if (isTuotantoketjuView && window.Tuotantoketju && typeof Tuotantoketju.refresh === 'function') {
            Tuotantoketju.refresh();
        }
        return;
    }

    if (ketjuQueueFilter && ketjuQueueFilter.stage && window.Tuotantoketju && typeof Tuotantoketju.queueJobIds === 'function') {
        ketjuQueueFilter.ids = Tuotantoketju.queueJobIds(ketjuQueueFilter.stage);
    }
    
    const showKoeJobs = !!(window.KuormaKapasiteetti
        && typeof KuormaKapasiteetti.isShownInProduction === 'function'
        && KuormaKapasiteetti.isShownInProduction());
    const visibleSourceJobs = Object.keys(mittatData).filter((jobNumber) => {
        if (ketjuQueueFilter && !ketjuQueueFilter.showAll && !ketjuQueueFilter.ids.has(String(jobNumber))) return false;
        return showKoeJobs ? isKuormaKoeJob(jobNumber) : !isKuormaKoeJob(jobNumber);
    });
    if (visibleSourceJobs.length === 0) {
        showMitatSplitMessage(ketjuQueueFilter && !ketjuQueueFilter.showAll
            ? 'Jonossa ei ole työnumeroita.'
            : (showKoeJobs
                ? 'Ei koetöitä.'
                : 'Ei tallennettuja mittoja. Käytä laskimessa "Siirrä"-nappia siirtääksesi tuloksia tänne.'));
        return;
    }
    
    // Build HTML
    let html = '';
    
    // Sort job numbers by latest added/updated item timestamp:
    // oldest first, newest last (newest appears on the bottom row).
    const getJobLatestTimestamp = (jobNumber) => {
        const jobData = mittatData[jobNumber];
        if (!jobData || typeof jobData !== 'object') return Number.NEGATIVE_INFINITY;

        let latestTimestamp = Number.NEGATIVE_INFINITY;
        let fallbackTimestamp = Number.NEGATIVE_INFINITY;

        Object.values(jobData).forEach((itemData) => {
            if (!itemData || typeof itemData !== 'object') return;

            // Fallback to latest observed object order when timestamp is missing/invalid.
            fallbackTimestamp += 1;

            const parsedTimestamp = Date.parse(String(itemData?.timestamp || ''));
            if (Number.isFinite(parsedTimestamp) && parsedTimestamp > latestTimestamp) {
                latestTimestamp = parsedTimestamp;
            }
        });

        return Number.isFinite(latestTimestamp) ? latestTimestamp : fallbackTimestamp;
    };

    const jobNumbers = visibleSourceJobs.sort((a, b) => {
        const aShip = getJobEffectiveShipDate(a, jobShipDatesAll, jobBlocksAll);
        const bShip = getJobEffectiveShipDate(b, jobShipDatesAll, jobBlocksAll);
        if (aShip !== bShip) {
            if (!aShip) return 1;
            if (!bShip) return -1;
            return aShip < bShip ? -1 : 1;
        }
        const aGreen = jobShowsGreenOnOsasto(a, osasto);
        const bGreen = jobShowsGreenOnOsasto(b, osasto);
        if (aGreen !== bGreen) return aGreen ? -1 : 1;
        if (aGreen && bGreen) {
            const markedDiff = getGreenMarkedAt(b) - getGreenMarkedAt(a);
            if (markedDiff !== 0) return markedDiff;
        }
        const aLatest = getJobLatestTimestamp(a);
        const bLatest = getJobLatestTimestamp(b);
        if (aLatest !== bLatest) return aLatest - bLatest;
        return a.localeCompare(b, 'fi', { numeric: true, sensitivity: 'base' });
    });
    
    const liveSortedByJob = new Map();
    jobNumbers.forEach(jobNumber => {
        html += buildMitatJobSectionHtml(jobNumber, {
            mittatData: mittatData,
            checkedMitat: checkedMitat,
            checkedKulmalistat: checkedKulmalistat,
            checkedPaneelit: checkedPaneelit,
            doneMitat: doneMitat,
            packedMitat: packedMitat,
            hiddenMitatItems: hiddenMitatItems,
            jobBlocksAll: jobBlocksAll,
            jobShipDatesAll: jobShipDatesAll,
            itemBlocksAll: itemBlocksAll,
            osasto: osasto,
            hitsausOsastoView: hitsausOsastoView,
            checkedHitsattuAll: checkedHitsattuAll,
            katselu: katselu,
            liveSortedByJob: liveSortedByJob
        });
    });
    
    if (html === '' && mitatSearchQuery) {
        showMitatSplitMessage(`Ei hakutuloksia haulle "<strong>${mitatSearchQuery}</strong>".`);
        applyPendingJobDeepLink();
        return;
    }
    if (html === '' && ketjuQueueFilter && !ketjuQueueFilter.showAll) {
        showMitatSplitMessage('Jonossa ei ole työnumeroita.');
        applyPendingJobDeepLink();
        return;
    }
    if (html === '' && selectedKokoonpanijaId) {
        const filterName = getKokoonpanijat().find((user) => user.id === selectedKokoonpanijaId)?.name || '';
        showMitatSplitMessage(`Ei töitä kokoonpanijalle "${escapeHtmlText(filterName)}".`);
        applyPendingJobDeepLink();
        return;
    }
    if (html === '') {
        showMitatSplitMessage('Kaikki työnumerot on pakattu. Katso Paketit-sivu.');
        applyPendingJobDeepLink();
        return;
    }
    container.innerHTML = html;
    if (!mitatSearchQuery) {
        if (mitatSearchWasActive) {
            mitatSearchWasActive = false;
        } else {
            restoreMitatOpenState(openState);
        }
    }
    setupMitatSplitLayout();
    const openJobNumber = selectedMitatJobNumber == null ? '' : String(selectedMitatJobNumber);
    if (openJobNumber && (!mitatFrozenItemOrder || String(mitatFrozenItemOrder.jobNumber) !== openJobNumber)) {
        const names = liveSortedByJob.get(openJobNumber);
        if (names) mitatFrozenItemOrder = { jobNumber: openJobNumber, names: names.slice() };
    }
    applyPendingJobDeepLink();
}

function showMitatSplitMessage(message) {
    const container = document.getElementById('mittatContainer');
    const sidebar = document.getElementById('mitatJobSidebar');
    const panel = document.getElementById('mitatJobPanel');
    if (container) container.innerHTML = '';
    if (sidebar) sidebar.innerHTML = '';
    if (panel) panel.innerHTML = `<p class="text-muted text-center">${message}</p>`;
    applyMitatSidebarWidth(readMitatSidebarWidth(), false);
}

const MITAT_SIDEBAR_WIDTH_KEY = 'mitatSidebarWidth';
const MITAT_SIDEBAR_DEFAULT = 230;
const MITAT_SIDEBAR_MIN = 180;
const MITAT_PANEL_MIN = 280;
const MITAT_SIDEBAR_STEP = 16;

function readMitatSidebarWidth() {
    const width = parseInt(localStorage.getItem(MITAT_SIDEBAR_WIDTH_KEY) || '', 10);
    return Number.isFinite(width) ? width : MITAT_SIDEBAR_DEFAULT;
}

function mitatSidebarWidthLimits(layout) {
    const handle = layout.querySelector('.mitat-split-handle');
    const handleWidth = handle ? handle.offsetWidth : 0;
    const room = layout.clientWidth - MITAT_PANEL_MIN - handleWidth;
    if (room < MITAT_SIDEBAR_MIN) return null;
    return { min: MITAT_SIDEBAR_MIN, max: room };
}

function applyMitatSidebarWidth(width, persist) {
    const layout = document.querySelector('.mitat-split-layout');
    if (!layout) return;
    const limits = mitatSidebarWidthLimits(layout);
    let next = Math.round(width);
    if (!Number.isFinite(next)) next = MITAT_SIDEBAR_DEFAULT;
    next = Math.max(MITAT_SIDEBAR_MIN, next);
    if (limits) next = Math.min(limits.max, next);
    layout.style.setProperty('--mitat-sidebar-width', `${next}px`);
    const handle = document.getElementById('mitatSplitHandle');
    if (handle) {
        handle.setAttribute('aria-valuemin', String(MITAT_SIDEBAR_MIN));
        handle.setAttribute('aria-valuenow', String(next));
        if (limits) handle.setAttribute('aria-valuemax', String(Math.round(limits.max)));
    }
    if (!persist) return;
    try {
        localStorage.setItem(MITAT_SIDEBAR_WIDTH_KEY, String(next));
    } catch (error) {
        // leveys jää muistiin vain tälle sivulataukselle
    }
}

function bindMitatSplitHandle() {
    const handle = document.getElementById('mitatSplitHandle');
    if (!handle || handle.dataset.bound === '1') return;
    handle.dataset.bound = '1';
    applyMitatSidebarWidth(readMitatSidebarWidth(), false);

    let drag = null;

    handle.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || window.innerWidth <= 768) return;
        const sidebar = document.getElementById('mitatJobSidebar');
        if (!sidebar) return;
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        handle.classList.add('is-dragging');
        document.body.classList.add('mitat-split-dragging');
        drag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startWidth: sidebar.getBoundingClientRect().width
        };
    });

    handle.addEventListener('pointermove', (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        applyMitatSidebarWidth(drag.startWidth + event.clientX - drag.startX, false);
    });

    const endDrag = (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        drag = null;
        handle.classList.remove('is-dragging');
        document.body.classList.remove('mitat-split-dragging');
        const sidebar = document.getElementById('mitatJobSidebar');
        if (sidebar) applyMitatSidebarWidth(sidebar.getBoundingClientRect().width, true);
    };

    handle.addEventListener('pointerup', endDrag);
    handle.addEventListener('pointercancel', endDrag);

    handle.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        if (window.innerWidth <= 768) return;
        event.preventDefault();
        const sidebar = document.getElementById('mitatJobSidebar');
        if (!sidebar) return;
        const delta = event.key === 'ArrowRight' ? MITAT_SIDEBAR_STEP : -MITAT_SIDEBAR_STEP;
        applyMitatSidebarWidth(sidebar.getBoundingClientRect().width + delta, true);
    });

    window.addEventListener('resize', () => {
        if (drag || window.innerWidth <= 768) return;
        applyMitatSidebarWidth(readMitatSidebarWidth(), false);
    });
}

function readMitatSectionJobNumber(section) {
    if (!section) return '';
    try {
        return decodeURIComponent(section.dataset.jobNumber || '');
    } catch (error) {
        return section.dataset.jobNumber || '';
    }
}

function captureMitatPanelAnchor(panel) {
    const section = panel.querySelector('.mitat-job-section');
    if (!section) return null;
    const sticky = section.querySelector('.mitat-job-sticky');
    const stickyBottom = sticky
        ? sticky.getBoundingClientRect().bottom
        : panel.getBoundingClientRect().top;
    let itemId = '';
    let offset = 0;
    const rows = section.querySelectorAll('.mitat-item-section');
    for (let i = 0; i < rows.length; i += 1) {
        const rect = rows[i].getBoundingClientRect();
        if (rect.bottom <= stickyBottom + 0.5) continue;
        const header = rows[i].querySelector('.mitat-item-header');
        itemId = header ? (header.getAttribute('aria-controls') || '') : '';
        offset = rect.top - stickyBottom;
        break;
    }
    return {
        jobNumber: readMitatSectionJobNumber(section),
        scrollTop: panel.scrollTop,
        itemId,
        offset
    };
}

function restoreMitatPanelAnchor(panel, anchor) {
    if (!anchor) return;
    const section = panel.querySelector('.mitat-job-section');
    const shownJob = readMitatSectionJobNumber(section);
    if (!shownJob || shownJob !== anchor.jobNumber || shownJob !== String(selectedMitatJobNumber ?? '')) return;

    const item = anchor.itemId ? document.getElementById(anchor.itemId) : null;
    const row = item ? item.closest('.mitat-item-section') : null;
    if (row && panel.contains(row)) {
        const sticky = section.querySelector('.mitat-job-sticky');
        const stickyBottom = sticky
            ? sticky.getBoundingClientRect().bottom
            : panel.getBoundingClientRect().top;
        panel.scrollTop += row.getBoundingClientRect().top - stickyBottom - anchor.offset;
        return;
    }
    panel.scrollTop = anchor.scrollTop;
}

function setupMitatSplitLayout() {
    const container = document.getElementById('mittatContainer');
    const sidebar = document.getElementById('mitatJobSidebar');
    const panel = document.getElementById('mitatJobPanel');
    if (!container || !sidebar || !panel) return;
    applyMitatSidebarWidth(readMitatSidebarWidth(), false);
    const panelAnchor = captureMitatPanelAnchor(panel);

    const jobSections = Array.from(container.querySelectorAll('.mitat-job-section'));
    if (jobSections.length === 0) return;

    const visibleJobNumbers = jobSections.map((section) => decodeURIComponent(section.dataset.jobNumber));
    if (!visibleJobNumbers.includes(selectedMitatJobNumber)) {
        selectedMitatJobNumber = visibleJobNumbers[visibleJobNumbers.length - 1];
    }

    sidebar.innerHTML = '';
    panel.innerHTML = '';

    jobSections.forEach((section) => {
        const jobNumber = decodeURIComponent(section.dataset.jobNumber);
        const isSelected = jobNumber === selectedMitatJobNumber;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `mitat-sidebar-item${isSelected ? ' mitat-sidebar-item--selected' : ''}`;
        button.setAttribute('aria-current', isSelected ? 'true' : 'false');
        button.setAttribute('aria-label', `Avaa työ ${jobNumber}`);

        const progress = section.querySelector('.mitat-job-progress');
        if (progress) {
            const progressClone = progress.cloneNode(true);
            progressClone.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
            button.appendChild(progressClone);
        }

        const textWrap = document.createElement('span');
        textWrap.className = 'mitat-sidebar-text';
        const title = document.createElement('span');
        title.className = 'mitat-sidebar-title';
        title.textContent = `Työ ${jobNumber}`;
        if (section.querySelector('.mitat-job-title-blink')) {
            title.classList.add('mitat-job-title-blink');
        }
        if (section.querySelector('.mitat-job-title--green')) {
            title.classList.add('mitat-job-title--green');
        }
        textWrap.appendChild(title);
        const shipDateEl = section.querySelector('.mitat-job-ship-date');
        if (shipDateEl) textWrap.appendChild(shipDateEl.cloneNode(true));
        appendTekijaBadgesToSidebar(textWrap, jobNumber);
        button.appendChild(textWrap);

        const chevron = document.createElement('span');
        chevron.className = 'mitat-sidebar-chevron';
        chevron.setAttribute('aria-hidden', 'true');
        chevron.textContent = '›';
        button.appendChild(chevron);

        button.addEventListener('click', () => selectMitatJob(jobNumber));
        sidebar.appendChild(button);

        if (!isSelected) {
            section.remove();
            return;
        }

        const jobItems = section.querySelector('.mitat-job-items');
        const jobIcon = section.querySelector('.mitat-job-expand-btn .mitat-toggle-icon');
        const jobHeader = section.querySelector('.mitat-job-header');
        if (jobItems) jobItems.style.display = 'block';
        if (jobIcon) {
            jobIcon.textContent = '▲';
            jobIcon.classList.add('rotated');
        }
        if (jobHeader) jobHeader.setAttribute('aria-expanded', 'true');
        panel.appendChild(section);
        addMitatPanelFullscreenControl(jobHeader);
    });

    syncMitatFullscreenDom();
    restorePendingMitatViewMenu();
    restoreMitatPanelAnchor(panel, panelAnchor);
}

function selectMitatJob(jobNumber) {
    if (selectedMitatJobNumber === jobNumber) return;
    selectedMitatJobNumber = jobNumber;
    loadMittatView();
}

function addMitatPanelFullscreenControl(jobHeader) {
    if (!jobHeader || jobHeader.querySelector('.mitat-job-fullscreen-btn')) return;

    const actions = jobHeader.children[1];
    if (!actions) return;

    const fullscreenButton = document.createElement('button');
    fullscreenButton.type = 'button';
    fullscreenButton.className = 'mitat-job-fullscreen-btn';
    fullscreenButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        toggleMitatPanelFullscreen();
    });
    actions.insertBefore(fullscreenButton, actions.firstChild);

    jobHeader.addEventListener('dblclick', (event) => {
        if (event.target.closest('button, input, a, [role="checkbox"]')) return;
        toggleMitatPanelFullscreen();
    });

    updateMitatPanelFullscreenControl();
}

function updateMitatPanelFullscreenTop() {
    const headerCard = document.querySelector('#mittatView > .card');
    const root = getMitatFullscreenRoot();
    if (!headerCard || !root) return;

    root.style.setProperty(
        '--mitat-fullscreen-top',
        `${Math.max(0, Math.ceil(headerCard.getBoundingClientRect().bottom))}px`
    );
}

function getMitatFullscreenRoot() {
    const root = document.getElementById('mitatFullscreenRoot');
    if (root && root.parentElement !== document.body) {
        document.body.appendChild(root);
    }
    return root;
}

function getMitatSplitLayout() {
    const root = getMitatFullscreenRoot();
    return root?.querySelector('.mitat-split-layout')
        || document.querySelector('#mitatSplitLayoutHost .mitat-split-layout');
}

function syncMitatFullscreenDom() {
    const host = document.getElementById('mitatSplitLayoutHost');
    const root = getMitatFullscreenRoot();
    const layout = getMitatSplitLayout();
    if (!host || !root || !layout) return;

    if (isMitatPanelFullscreen && layout.parentElement !== root) {
        root.appendChild(layout);
    } else if (!isMitatPanelFullscreen && layout.parentElement !== host) {
        host.appendChild(layout);
    }
}

function setMitatPanelFullscreen(enabled) {
    const host = document.getElementById('mitatSplitLayoutHost');
    const root = getMitatFullscreenRoot();
    const layout = getMitatSplitLayout();
    if (!host || !root || !layout) return;

    if (isMitatPanelFullscreen === enabled) {
        syncMitatFullscreenDom();
        return;
    }

    if (enabled) {
        isMitatPanelFullscreen = true;
        mitatFullscreenPreviousBodyOverflow = document.body.style.overflow;
        mitatFullscreenPreviousDocumentOverflow = document.documentElement.style.overflow;
        layout.classList.add('mitat-split-layout--fullscreen');
        root.appendChild(layout);
        updateMitatPanelFullscreenTop();
        root.hidden = false;
        root.setAttribute('aria-hidden', 'false');
        document.body.style.overflow = 'hidden';
        document.documentElement.style.overflow = 'hidden';
        mitatFullscreenResizeHandler = updateMitatPanelFullscreenTop;
        window.addEventListener('resize', mitatFullscreenResizeHandler);
    } else {
        root.hidden = true;
        root.setAttribute('aria-hidden', 'true');
        layout.classList.remove('mitat-split-layout--fullscreen');
        host.appendChild(layout);
        document.body.style.overflow = mitatFullscreenPreviousBodyOverflow;
        document.documentElement.style.overflow = mitatFullscreenPreviousDocumentOverflow;
        mitatFullscreenPreviousBodyOverflow = '';
        mitatFullscreenPreviousDocumentOverflow = '';
        root.style.removeProperty('--mitat-fullscreen-top');
        if (mitatFullscreenResizeHandler) {
            window.removeEventListener('resize', mitatFullscreenResizeHandler);
            mitatFullscreenResizeHandler = null;
        }
        isMitatPanelFullscreen = false;
    }

    updateMitatPanelFullscreenControl();
}

function toggleMitatPanelFullscreen() {
    setMitatPanelFullscreen(!isMitatPanelFullscreen);
}

function updateMitatPanelFullscreenControl() {
    const isFullscreen = isMitatPanelFullscreen;
    document.querySelectorAll('.mitat-job-fullscreen-btn').forEach((button) => {
        button.textContent = isFullscreen ? '×' : '⛶';
        button.title = isFullscreen ? 'Poistu koko näytön tilasta' : 'Näytä tuotelista koko näytössä';
        button.setAttribute('aria-label', button.title);
        button.setAttribute('aria-pressed', String(isFullscreen));
    });
}

// Capture currently open Mitat accordion state before rerender
function captureMitatOpenState() {
    const state = { openJobs: [], openItems: [] };

    document.querySelectorAll('.mitat-job-items').forEach((el) => {
        if (el.style.display !== 'none') {
            state.openJobs.push(el.id);
        }
    });

    document.querySelectorAll('.mitat-details').forEach((el) => {
        if (el.style.display !== 'none') {
            state.openItems.push(el.id);
        }
    });

    return state;
}

// Restore open Mitat accordion state after rerender
function restoreMitatOpenState(state) {
    if (!state) return;

    (state.openJobs || []).forEach((jobId) => {
        const jobEl = document.getElementById(jobId);
        const jobIcon = document.getElementById(`${jobId}-icon`);
        if (jobEl) {
            jobEl.style.display = 'block';
        }
        if (jobIcon) {
            jobIcon.textContent = '▲';
            jobIcon.classList.add('rotated');
        }
    });

    (state.openItems || []).forEach((itemId) => {
        const itemEl = document.getElementById(itemId);
        const itemIcon = document.getElementById(`${itemId}-icon`);
        if (itemEl) {
            itemEl.style.display = 'block';
        }
        if (itemIcon) {
            itemIcon.textContent = '▲';
            itemIcon.classList.add('rotated');
        }
    });
}

function parsePaketitTimeMs(ts) {
    if (ts == null || ts === '') return NaN;
    if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
    if (typeof ts.toDate === 'function') {
        const date = ts.toDate();
        return date instanceof Date ? date.getTime() : NaN;
    }
    if (typeof ts === 'object' && ts.seconds != null) {
        return Number(ts.seconds) * 1000;
    }
    return Date.parse(String(ts));
}

function formatPaketitDate(ts) {
    const parsed = parsePaketitTimeMs(ts);
    if (!Number.isFinite(parsed)) return '';
    const d = new Date(parsed);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    return `${day}.${month}.${d.getFullYear()}`;
}

function matchesPaketitIndexSearch(row, query) {
    if (!query) return true;
    const q = String(query).toLowerCase().trim();
    const rangeMatch = q.match(PAKETIT_DATE_RANGE_REGEX);
    if (rangeMatch) {
        const [, d1, m1, y1, d2, m2, y2] = rangeMatch;
        let start = new Date(Number(y1), Number(m1) - 1, Number(d1), 0, 0, 0, 0).getTime();
        let end = new Date(Number(y2), Number(m2) - 1, Number(d2), 23, 59, 59, 999).getTime();
        if (start > end) [start, end] = [end, start];
        const parsed = parsePaketitTimeMs(row && row.lastPackedAt);
        return Number.isFinite(parsed) && parsed >= start && parsed <= end;
    }
    const formatted = formatPaketitDate(row && row.lastPackedAt);
    if (formatted && formatted.includes(q)) return true;
    if (String(row.jobNumber || '').toLowerCase().includes(q)) return true;
    return (row.itemNames || []).some((name) => String(name).toLowerCase().includes(q));
}

function paketitTimestampLookup(jobNumber, payload) {
    const payloadTs = (payload && payload.packedTimestamps) || {};
    return (pkgKey) => {
        if (payloadTs[pkgKey] != null) return payloadTs[pkgKey];
        if (payloadTs[String(pkgKey)] != null) return payloadTs[String(pkgKey)];
        const local = JSON.parse(localStorage.getItem('packedTimestamps') || '{}');
        return local[`${jobNumber}-${pkgKey}`];
    };
}

function buildPakettiCopyText(jobNumber, pkgKey, itemNames, ts) {
    const dateStr = formatPaketitDate(ts);
    const pkgLabel = Number(pkgKey) === 0
        ? 'Pakattu'
        : (dateStr ? `Paketti ${pkgKey} (${dateStr})` : `Paketti ${pkgKey}`);
    return [`Työ ${jobNumber}`, '', pkgLabel, ...(itemNames || [])].join('\n');
}

async function resolvePakettiCopySource(jobNumber, pkgKey) {
    const key = Number(pkgKey);
    let payload = await fetchPaketitJobPayload(jobNumber);
    let packedItems;
    let timestampForPkg;
    if (payload) {
        packedItems = getPackedItemsFromJobPayload(payload);
        timestampForPkg = paketitTimestampLookup(jobNumber, payload);
    } else {
        const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
        const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
        const packedPackageNumbers = JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}');
        const hiddenMitatItems = JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}');
        packedItems = getPackedItemsForJob(
            jobNumber, mittatData, packedMitat, packedPackageNumbers, hiddenMitatItems
        );
        timestampForPkg = paketitTimestampLookup(jobNumber, null);
    }
    const itemNames = packedItems
        .filter((item) => (item.packageNumber ?? 0) === key)
        .map((item) => item.itemName);
    const ts = key === 0 ? null : timestampForPkg(key);
    return { itemNames, ts };
}

function copyPakettiTextToClipboard(text) {
    const fallback = () => new Promise((resolve, reject) => {
        try {
            const textArea = document.createElement('textarea');
            textArea.value = text;
            textArea.style.position = 'fixed';
            textArea.style.left = '-999999px';
            document.body.appendChild(textArea);
            textArea.focus();
            textArea.select();
            const successful = document.execCommand('copy');
            document.body.removeChild(textArea);
            if (successful) resolve();
            else reject(new Error('copy failed'));
        } catch (error) {
            reject(error);
        }
    });
    if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text).catch(() => fallback());
    }
    return fallback();
}

function flashPakettiCopyButton(btn) {
    if (!btn) return;
    if (!btn.dataset.originalLabel) btn.dataset.originalLabel = btn.textContent;
    btn.textContent = 'Kopioitu!';
    btn.classList.add('is-copied');
    if (btn._pakettiCopyTimer) clearTimeout(btn._pakettiCopyTimer);
    btn._pakettiCopyTimer = setTimeout(() => {
        btn.textContent = btn.dataset.originalLabel || 'Kopioi';
        btn.classList.remove('is-copied');
        btn._pakettiCopyTimer = null;
    }, 1500);
}

async function copyPakettiList(jobNumber, pkgKey, btn) {
    const source = await resolvePakettiCopySource(jobNumber, pkgKey);
    if (!source.itemNames.length) {
        showToast('Paketista ei löytynyt tuotteita.', 'warning');
        return;
    }
    const text = buildPakettiCopyText(jobNumber, pkgKey, source.itemNames, source.ts);
    try {
        await copyPakettiTextToClipboard(text);
        flashPakettiCopyButton(btn);
    } catch (error) {
        showToast('Kopiointi epäonnistui.', 'error');
    }
}

async function downloadPakettiListPdf(jobNumber, pkgKey) {
    const source = await resolvePakettiCopySource(jobNumber, pkgKey);
    if (!source.itemNames.length) {
        showToast('Paketista ei löytynyt tuotteita.', 'warning');
        return;
    }
    const { jsPDF } = window.jspdf || {};
    if (!jsPDF) {
        showToast('PDF-lataus ei ole saatavilla.', 'error');
        return;
    }
    const text = buildPakettiCopyText(jobNumber, pkgKey, source.itemNames, source.ts);
    const doc = new jsPDF('p', 'mm', 'a4');
    const margin = 16;
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const maxWidth = pageWidth - margin * 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    const lines = doc.splitTextToSize(text, maxWidth);
    let y = margin;
    const lineHeight = 6;
    lines.forEach((line) => {
        if (y > pageHeight - margin) {
            doc.addPage();
            y = margin;
        }
        doc.text(line, margin, y);
        y += lineHeight;
    });
    const pkgPart = Number(pkgKey) === 0 ? 'Pakattu' : `Paketti_${pkgKey}`;
    const safeJob = String(jobNumber).replace(/[^\w.-]+/g, '_');
    doc.save(`Työ_${safeJob}_${pkgPart}.pdf`);
}

async function openPakettiArkTiedosto(jobNumber, packageNumber) {
    try {
        await syncArkPackageNames(jobNumber, packedItemsForArkPackages(jobNumber));
    } catch (error) {
        console.error('ARK-pakettinimien päivitys epäonnistui:', error);
    }
    const url = new URL('asennus.html', window.location.href);
    url.searchParams.set('tyo', String(jobNumber || '').trim());
    const pkg = Number(packageNumber);
    if (Number.isFinite(pkg) && pkg > 0) url.searchParams.set('paketti', String(pkg));
    window.open(url.toString(), '_blank', 'noopener');
}

function renderPaketitJobBodyHtml(jobNumber, packedItems, timestampForPkg, isRangeQuery) {
    let html = '';
    const packageGroups = new Map();
    packedItems.forEach((packedItem) => {
        const key = packedItem.packageNumber ?? 0;
        if (!packageGroups.has(key)) packageGroups.set(key, []);
        packageGroups.get(key).push(packedItem);
    });
    const sortedPackageKeys = Array.from(packageGroups.keys()).sort((a, b) => {
        if (isRangeQuery) {
            const tsA = a === 0 ? Number.POSITIVE_INFINITY : (parsePaketitTimeMs(timestampForPkg(a)) || Number.POSITIVE_INFINITY);
            const tsB = b === 0 ? Number.POSITIVE_INFINITY : (parsePaketitTimeMs(timestampForPkg(b)) || Number.POSITIVE_INFINITY);
            if (tsA !== tsB) return tsA - tsB;
            return a - b;
        }
        if (a === 0) return 1;
        if (b === 0) return -1;
        return b - a;
    });
    sortedPackageKeys.forEach((pkgKey) => {
        const groupItems = packageGroups.get(pkgKey);
        const groupLabel = pkgKey === 0 ? 'Pakattu' : `Paketti ${pkgKey}`;
        let groupTimestamp = '';
        if (pkgKey !== 0) {
            const ts = timestampForPkg(pkgKey);
            const parsed = parsePaketitTimeMs(ts);
            if (Number.isFinite(parsed)) {
                const d = new Date(parsed);
                const day = String(d.getDate()).padStart(2, '0');
                const month = String(d.getMonth() + 1).padStart(2, '0');
                const year = d.getFullYear();
                const hours = String(d.getHours()).padStart(2, '0');
                const minutes = String(d.getMinutes()).padStart(2, '0');
                groupTimestamp = ` (${day}.${month}.${year} klo ${hours}.${minutes})`;
            }
        }
        const dropZoneAttrs = isAdmin
            ? ` paketit-drop-zone" data-job-number="${sanitizeForAttribute(jobNumber)}" data-pkg-key="${pkgKey}`
            : '';
        const safeJob = sanitizeForAttribute(jobNumber);
        html += `<div class="paketit-package-group${dropZoneAttrs}">`;
        html += `<div class="paketit-package-header">`;
        html += `<span>${groupLabel}${groupTimestamp}</span>`;
        html += `<span class="paketit-copy-actions">`;
        html += `<button type="button" class="paketit-copy-btn" title="Kopioi lista" onclick="event.stopPropagation(); copyPakettiList('${safeJob}', ${pkgKey}, this)">Kopioi</button>`;
        html += `<button type="button" class="paketit-copy-btn" title="Lataa PDF" onclick="event.stopPropagation(); downloadPakettiListPdf('${safeJob}', ${pkgKey})">PDF</button>`;
        if (isKoePakettiJob(jobNumber)) {
            html += `<button type="button" class="paketit-copy-btn" title="Avaa pohjapiirustus" onclick="event.stopPropagation(); openPakettiArkTiedosto('${safeJob}', ${pkgKey})">ARK-tiedosto</button>`;
        }
        html += `</span>`;
        html += `</div>`;
        groupItems.forEach((packedItem) => {
            const draggableAttrs = isAdmin
                ? ` draggable="true" data-job-number="${sanitizeForAttribute(jobNumber)}" data-item-name="${sanitizeForAttribute(packedItem.itemName)}" data-pkg-key="${pkgKey}"`
                : '';
            html += `<div class="mitat-item-section${isAdmin ? ' paketit-item-draggable' : ''}"${draggableAttrs}>`;
            html += `<div class="mitat-item-header-main">`;
            html += `<div class="d-flex align-items-center gap-2">`;
            html += `<h5 class="mitat-item-title">- ${packedItem.itemName}</h5>`;
            if (isAdmin) {
                const safeJob = sanitizeForAttribute(jobNumber);
                const safeItem = sanitizeForAttribute(packedItem.itemName);
                html += `<div class="dropdown mitat-item-actions">`;
                html += `<button class="btn-item-actions" type="button" data-bs-toggle="dropdown" data-bs-auto-close="outside" onclick="event.stopPropagation();" title="Toiminnot">⚙️</button>`;
                html += `<ul class="dropdown-menu p-2" onclick="event.stopPropagation();">`;
                html += `<li>`;
                html += `<button class="btn btn-sm btn-outline-info w-100" onclick="showPaketitItemDetails('${safeJob}', '${safeItem}', this)">Tiedot</button>`;
                html += `</li>`;
                html += `<li class="mt-1">`;
                html += `<button class="btn btn-sm btn-outline-warning w-100" onclick="renamePaketitItem('${safeJob}', '${safeItem}', this)">Muokkaa nimeä</button>`;
                html += `</li>`;
                html += `</ul>`;
                html += `</div>`;
            }
            html += `</div>`;
            html += `</div>`;
            html += `</div>`;
        });
        html += `</div>`;
    });
    return html;
}

function captureOpenPaketitJobNumbers() {
    const open = [];
    document.querySelectorAll('#paketitContainer .mitat-job-items').forEach((el) => {
        if (el.style.display === 'none') return;
        const encoded = el.dataset.jobNumber;
        if (!encoded) return;
        try {
            open.push(decodeURIComponent(encoded));
        } catch (error) {
            open.push(encoded);
        }
    });
    return open;
}

function setPaketitJobOpenState(jobId, isOpen) {
    const jobItemsElement = document.getElementById(jobId);
    const iconElement = document.getElementById(`${jobId}-icon`);
    const headerElement = jobItemsElement ? jobItemsElement.previousElementSibling : null;
    if (jobItemsElement) {
        jobItemsElement.style.display = isOpen ? 'block' : 'none';
    }
    if (iconElement) {
        iconElement.textContent = isOpen ? '▲' : '▼';
        iconElement.classList.toggle('rotated', isOpen);
    }
    if (headerElement && headerElement.classList.contains('mitat-job-header')) {
        headerElement.setAttribute('aria-expanded', String(isOpen));
    }
}

async function fillPaketitJobBody(jobId, jobNumber) {
    const el = document.getElementById(jobId);
    if (!el) return false;
    el.innerHTML = '<p class="text-muted text-center mb-0 py-2">Ladataan…</p>';
    const payload = await fetchPaketitJobPayload(jobNumber);
    const still = document.getElementById(jobId);
    if (!still) return false;
    if (!payload) {
        still.innerHTML = '<p class="text-muted text-center mb-0 py-2">Työtä ei löytynyt.</p>';
        return false;
    }
    let packedItems = getPackedItemsFromJobPayload(payload);
    if (isKoePakettiJob(jobNumber)) void syncArkPackageNames(jobNumber, packedItems);
    const isRangeQuery = PAKETIT_DATE_RANGE_REGEX.test((paketitSearchQuery || '').toLowerCase().trim());
    const timestampForPkg = paketitTimestampLookup(jobNumber, payload);
    if (paketitSearchQuery) {
        const packedTimestamps = {};
        packedItems.forEach((item) => {
            if (item.packageNumber == null) return;
            packedTimestamps[`${jobNumber}-${item.packageNumber}`] = timestampForPkg(item.packageNumber);
        });
        packedItems = packedItems.filter((item) =>
            matchesPaketitSearch(jobNumber, item, paketitSearchQuery, packedTimestamps)
        );
    }
    still.innerHTML = renderPaketitJobBodyHtml(jobNumber, packedItems, timestampForPkg, isRangeQuery);
    still.dataset.loaded = '1';
    if (isAdmin) {
        initPaketitDragAndDrop(still);
    }
    return true;
}

async function togglePaketitJobDetails(jobId) {
    const el = document.getElementById(jobId);
    if (!el) return;
    const encoded = el.dataset.jobNumber || '';
    let jobNumber = encoded;
    try {
        jobNumber = decodeURIComponent(encoded);
    } catch (error) {
        jobNumber = encoded;
    }
    const isOpening = el.style.display === 'none';
    if (!isOpening) {
        setPaketitJobOpenState(jobId, false);
        return;
    }
    if (el.dataset.loaded !== '1') {
        await fillPaketitJobBody(jobId, jobNumber);
    }
    setPaketitJobOpenState(jobId, true);
}

function prefetchNewestPaketitJobs(rows) {
    (rows || []).slice(0, PAKETIT_PREFETCH_COUNT).forEach((row) => {
        if (!row || !row.jobNumber) return;
        if (paketitJobCache.has(String(row.jobNumber))) return;
        void fetchPaketitJobPayload(row.jobNumber);
    });
}

function loadPaketitView() {
    updatePaketitDateReportButtons();
    const container = document.getElementById('paketitContainer');
    if (!container) return;

    const paketitBackupBtn = document.getElementById('paketitBackupBtn');
    if (paketitBackupBtn) {
        paketitBackupBtn.style.display = isAdmin ? '' : 'none';
    }

    syncKetjuPaketitBar();
    if (!paketitIndexLoaded) {
        container.innerHTML = '<p class="text-muted text-center">Ladataan paketteja…</p>';
        return;
    }

    const previouslyOpen = captureOpenPaketitJobNumbers();
    const showKoePaketit = isKuormaShownInProduction();
    let rows = showKoePaketit
        ? koePaketitIndexJobs.filter(Boolean).map((row) => Object.assign({}, row, { koe: true }))
        : paketitIndexJobs.slice();

    if (pendingJobDeepLink) {
        const deepRow = rows.find((row) => String(row.jobNumber) === String(pendingJobDeepLink));
        const deepKey = String(pendingJobDeepLink);
        const deepIsKoe = isKuormaKoeJob(deepKey) || koePaketitIndexJobs.some((row) => String(row.jobNumber) === deepKey);
        if (!deepRow && showKoePaketit === deepIsKoe) {
            const indexed = showKoePaketit
                ? koePaketitIndexJobs.find((row) => String(row.jobNumber) === deepKey)
                : null;
            const fallback = indexed || buildPaketitIndexRow(deepKey);
            if (fallback) rows.push(showKoePaketit ? Object.assign({}, fallback, { koe: true }) : fallback);
        }
    }

    if (paketitSearchQuery) {
        rows = rows.filter((row) => matchesPaketitIndexSearch(row, paketitSearchQuery));
    }

    const isRangeQuery = PAKETIT_DATE_RANGE_REGEX.test((paketitSearchQuery || '').toLowerCase().trim());
    rows.sort((a, b) => {
        const aMs = parsePaketitTimeMs(a.lastPackedAt);
        const bMs = parsePaketitTimeMs(b.lastPackedAt);
        const aVal = Number.isFinite(aMs) ? aMs : (isRangeQuery ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY);
        const bVal = Number.isFinite(bMs) ? bMs : (isRangeQuery ? Number.POSITIVE_INFINITY : Number.NEGATIVE_INFINITY);
        if (isRangeQuery) {
            const diff = aVal - bVal;
            if (diff !== 0) return diff;
        } else {
            const diff = bVal - aVal;
            if (diff !== 0) return diff;
        }
        return String(b.jobNumber).localeCompare(String(a.jobNumber), 'fi', { numeric: true, sensitivity: 'base' });
    });

    if (pendingJobDeepLink) {
        const deepIdx = rows.findIndex((row) => String(row.jobNumber) === String(pendingJobDeepLink));
        if (deepIdx >= PAKETIT_HEADER_LIMIT) {
            const [deepRow] = rows.splice(deepIdx, 1);
            rows.unshift(deepRow);
        }
    }

    rows = rows.slice(0, PAKETIT_HEADER_LIMIT);

    if (rows.length === 0) {
        if (paketitSearchQuery) {
            container.innerHTML = `<p class="text-muted text-center">Ei hakutuloksia haulle "<strong>${paketitSearchQuery}</strong>".</p>`;
        } else {
            container.innerHTML = '<p class="text-muted text-center">Ei pakattuja tuotteita. Tuotteet siirtyvät tänne, kun niistä tehdään pakkausluettelo.</p>';
        }
        applyPendingJobDeepLink();
        return;
    }

    let html = '';
    rows.forEach((row) => {
        const jobNumber = row.jobNumber;
        const jobId = jobDomId('paketit-job', jobNumber);
        const encodedJob = encodeURIComponent(jobNumber);
        const itemCount = Number(row.itemCount) || 0;
        const packageCount = Number(row.packageCount) || 0;

        html += `<div class="mitat-job-section">`;
        html += `<div class="mitat-job-header" onclick="togglePaketitJobDetails('${jobId}')" role="button" tabindex="0" aria-expanded="false" aria-controls="${jobId}" aria-label="Avaa/sulje työ ${jobNumber}">`;
        html += `<div class="d-flex align-items-center gap-2">`;
        html += `<h4 class="mitat-job-title">Työ ${jobNumber}${row.koe ? ' · Koetyö' : ''}</h4>`;
        html += `<span class="mitat-mini-label">(${itemCount} PAKATTU / ${packageCount} PAKETTIA)</span>`;
        html += `</div>`;
        html += `<div class="d-flex align-items-center gap-2">`;
        if (isAdmin) {
            html += `<button class="btn btn-danger" style="font-size: 0.7rem; padding: 3px 6px;" onclick="event.stopPropagation(); deleteJobMitat('${sanitizeForAttribute(jobNumber)}')">🗑️</button>`;
        }
        html += `<span class="mitat-toggle-icon" id="${jobId}-icon">▼</span>`;
        html += `</div>`;
        html += `</div>`;
        html += `<div class="mitat-job-items" id="${jobId}" data-job-number="${encodedJob}" style="display: none;"></div>`;
        html += `</div>`;
    });

    container.innerHTML = html;

    previouslyOpen.forEach((jobNumber) => {
        const jobId = jobDomId('paketit-job', jobNumber);
        if (!document.getElementById(jobId)) return;
        void togglePaketitJobDetails(jobId);
    });

    if (!paketitSearchQuery) {
        prefetchNewestPaketitJobs(rows);
    }
    applyPendingJobDeepLink();
}

// ============================================
// PAKETIT DRAG-AND-DROP (admin only)
// ============================================

let paketitDraggedJobNumber = null;
let paketitDraggedItemName = null;

function initPaketitDragAndDrop(container) {
    const draggables = container.querySelectorAll('.paketit-item-draggable[draggable="true"]');
    const dropZones = container.querySelectorAll('.paketit-drop-zone');

    draggables.forEach((el) => {
        el.addEventListener('dragstart', (e) => {
            paketitDraggedJobNumber = el.dataset.jobNumber;
            paketitDraggedItemName = el.dataset.itemName;
            e.dataTransfer.effectAllowed = 'move';
            el.classList.add('paketit-dragging');
        });
        el.addEventListener('dragend', () => {
            el.classList.remove('paketit-dragging');
            dropZones.forEach((z) => z.classList.remove('drag-over', 'drag-invalid'));
        });
    });

    dropZones.forEach((zone) => {
        zone.addEventListener('dragover', (e) => {
            if (zone.dataset.jobNumber !== paketitDraggedJobNumber) {
                zone.classList.add('drag-invalid');
                return;
            }
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            zone.classList.add('drag-over');
            zone.classList.remove('drag-invalid');
        });
        zone.addEventListener('dragleave', (e) => {
            if (!zone.contains(e.relatedTarget)) {
                zone.classList.remove('drag-over', 'drag-invalid');
            }
        });
        zone.addEventListener('drop', (e) => {
            e.preventDefault();
            zone.classList.remove('drag-over', 'drag-invalid');

            if (zone.dataset.jobNumber !== paketitDraggedJobNumber) return;

            const newPkgKey = Number(zone.dataset.pkgKey);
            const currentPkgKey = Number(
                container.querySelector(
                    `.paketit-item-draggable[data-job-number="${paketitDraggedJobNumber}"][data-item-name="${paketitDraggedItemName}"]`
                )?.dataset.pkgKey ?? 0
            );
            if (newPkgKey === currentPkgKey) return;

            const jobNumber = paketitDraggedJobNumber;
            const itemName = paketitDraggedItemName;
            const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
            if (mittatData[jobNumber]?.[itemName]) {
                const checkKey = `${jobNumber}-${itemName}`;
                const packedPackageNumbers = JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}');
                if (newPkgKey === 0) {
                    delete packedPackageNumbers[checkKey];
                } else {
                    packedPackageNumbers[checkKey] = newPkgKey;
                }
                localStorage.setItem('packedPackageNumbers', JSON.stringify(packedPackageNumbers));
                dualWriteMitatState(jobNumber);
                if (isKuormaKoeJob(jobNumber)) void syncKoePaketitIndexFromLocal(jobNumber);
                loadPaketitView();
                return;
            }

            void (async () => {
                const payload = await fetchPaketitJobPayload(jobNumber);
                if (!payload || !payload.items || !payload.items[itemName]) {
                    showToast('Mittaa ei löydetty.', 'warning');
                    return;
                }
                if (!payload.checks) payload.checks = {};
                if (!payload.checks.packageNumbers) payload.checks.packageNumbers = {};
                if (newPkgKey === 0) {
                    delete payload.checks.packageNumbers[itemName];
                } else {
                    payload.checks.packageNumbers[itemName] = newPkgKey;
                }
                if (isKoePakettiJob(jobNumber)) await persistKoePakettiPayload(jobNumber, payload);
                else await writeJobPayloadToFirestore(jobNumber, payload);
                loadPaketitView();
            })();
        });
    });
}

async function renamePaketitItem(jobNumber, itemName, btn) {
    const newName = prompt('Anna uusi nimi:', itemName);
    if (!newName || newName.trim() === itemName) return;
    const trimmedName = newName.trim();

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    if (mittatData[jobNumber]?.[itemName]) {
        if (mittatData[jobNumber][trimmedName]) {
            showToast(`Nimi "${trimmedName}" on jo käytössä.`, 'warning');
            return;
        }

        mittatData[jobNumber][trimmedName] = mittatData[jobNumber][itemName];
        delete mittatData[jobNumber][itemName];
        localStorage.setItem('mittatData', JSON.stringify(mittatData));

        const oldKey = `${jobNumber}-${itemName}`;
        const newKey = `${jobNumber}-${trimmedName}`;
        ['checkedMitat', 'checkedKulmalistat', 'checkedPaneelit', 'checkedSahattu', 'checkedHitsattu', 'checkedMaalattu', 'doneMitat', 'packedMitat', 'packedPackageNumbers', 'sahaKarryt', 'hiddenMitatItems'].forEach((storeKey) => {
            const obj = JSON.parse(localStorage.getItem(storeKey) || '{}');
            if (oldKey in obj) {
                obj[newKey] = obj[oldKey];
                delete obj[oldKey];
                localStorage.setItem(storeKey, JSON.stringify(obj));
            }
        });

        const notes = JSON.parse(localStorage.getItem('mittatNotes') || '{}');
        const oldNoteKey = `item-${jobNumber}-${itemName}`;
        const newNoteKey = `item-${jobNumber}-${trimmedName}`;
        if (oldNoteKey in notes) {
            notes[newNoteKey] = notes[oldNoteKey];
            delete notes[oldNoteKey];
            localStorage.setItem('mittatNotes', JSON.stringify(notes));
        }

        dualWriteMitatState(jobNumber);
        syncMitatInputsToFirestore(jobNumber);
        if (isKuormaKoeJob(jobNumber)) void syncKoePaketitIndexFromLocal(jobNumber);
    } else if (isKoePakettiJob(jobNumber)) {
        const payload = await fetchKoePakettiPayload(jobNumber);
        if (!payload || !payload.items || !payload.items[itemName]) {
            showToast('Mittaa ei löydetty.', 'warning');
            return;
        }
        if (payload.items[trimmedName]) {
            showToast(`Nimi "${trimmedName}" on jo käytössä.`, 'warning');
            return;
        }
        remapJobPayloadItemName(payload, itemName, trimmedName);
        await persistKoePakettiPayload(jobNumber, payload);
    } else {
        const payload = await fetchPaketitJobPayload(jobNumber);
        if (!payload || !payload.items || !payload.items[itemName]) {
            showToast('Mittaa ei löydetty.', 'warning');
            return;
        }
        if (payload.items[trimmedName]) {
            showToast(`Nimi "${trimmedName}" on jo käytössä.`, 'warning');
            return;
        }
        remapJobPayloadItemName(payload, itemName, trimmedName);
        await writeJobPayloadToFirestore(jobNumber, payload);
    }

    await renameArkGradusName(jobNumber, itemName, trimmedName);

    const menu = btn.closest('.dropdown-menu');
    const dropdownToggle = menu?.previousElementSibling;
    if (dropdownToggle && window.bootstrap?.Dropdown) {
        const instance = bootstrap.Dropdown.getInstance(dropdownToggle);
        if (instance) instance.hide();
    }

    loadPaketitView();

    showToast(`Nimi muutettu: "${trimmedName}"`, 'success');
}

async function showPaketitItemDetails(jobNumber, itemName, btn, editEntryIdx = -1, editMeta = false) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    let item = mittatData[jobNumber]?.[itemName];
    if (!item) {
        const payload = await fetchPaketitJobPayload(jobNumber);
        item = payload?.items?.[itemName];
    }
    if (!item) {
        showToast('Mittaa ei löytynyt.', 'warning');
        return;
    }

    if (btn) {
        const menu = btn.closest('.dropdown-menu');
        const toggle = menu?.previousElementSibling;
        if (toggle && window.bootstrap?.Dropdown) {
            bootstrap.Dropdown.getInstance(toggle)?.hide();
        }
    }

    const fallback = JSON.parse(localStorage.getItem('mitatInputs') || '{}')?.[jobNumber]?.[itemName] || {};
    const inputsHistory = item.inputsHistory || fallback.inputsHistory || null;
    const singleInputs = item.inputs || fallback.inputs || null;
    const calcLabel = itemUsesPystypaneli(item, inputsHistory, singleInputs)
        ? `${getCalculatorLabel(item.calculator)} (pystypaneli)`
        : getCalculatorLabel(item.calculator);
    const date = item.timestamp ? new Date(item.timestamp).toLocaleString('fi-FI') : '—';
    const safeJob = sanitizeForAttribute(jobNumber);
    const safeItem = sanitizeForAttribute(itemName);

    let html = '';

    // Syötteet-osio
    html += `<h6 class="fw-bold mb-2">Syötteet</h6>`;
    html += `<div class="mitat-inputs-list">`;
    const headerRows = [
        { label: 'Laskin', value: calcLabel },
        { label: 'Siirretty', value: date }
    ];
    if (editMeta) {
        html += renderInputsRows(headerRows);
        html += buildLasilistaMetaEditForm(item, jobNumber, itemName, 'paketit');
    } else {
        if (item.lasilistaSize) headerRows.push({ label: 'Lasilistan koko', value: item.lasilistaSize });
        if (item.lasilistaColor) headerRows.push({ label: 'Lasilistan väri', value: item.lasilistaColor });
        headerRows.push({ label: 'Yksikkömäärä', value: parseItemUnitCount(item) != null ? String(parseItemUnitCount(item)) : '—' });
        html += renderInputsRows(headerRows);
        html += `<div class="mt-2 mb-2"><button class="btn btn-sm btn-outline-secondary" onclick="showPaketitItemDetails('${safeJob}','${safeItem}',null,-1,true)">Muokkaa lasilistaa</button></div>`;
    }

    if (inputsHistory && inputsHistory.length > 1) {
        inputsHistory.forEach((entry, idx) => {
            const entryDate = entry._mergedAt ? new Date(entry._mergedAt).toLocaleString('fi-FI') : '—';
            const entryCalcLabel = calculatorLabelWithPanel(entry.calculator || item.calculator, entry);
            const entryCalc = entry.calculator || '';
            const entryIsWindow = entryCalc.includes('ikkuna');
            const entryIsPariovi = entryCalc.includes('pariovi');
            const editBtn = editEntryIdx !== idx
                ? `<button class="btn btn-sm mitat-edit-btn btn-outline-secondary" onclick="showPaketitItemDetails('${safeJob}','${safeItem}',null,${idx})">Muokkaa</button>`
                : '';
            const partLabel = entryIsWindow ? 'Ikkuna' : 'Ovi';
            html += `<div class="mitat-inputs-section-header d-flex justify-content-between align-items-center">
                <span>${partLabel} — ${entryCalcLabel} — ${entryDate}</span>${editBtn}
            </div>`;
            if (editEntryIdx === idx) {
                html += buildInputsEditForm(entry, entryIsWindow, entryIsPariovi, idx, jobNumber, itemName, 'paketit');
            } else {
                html += renderInputsRows(buildInputsRows(entry, entryIsWindow, entryIsPariovi));
            }
        });
    } else {
        const inputs = (inputsHistory && inputsHistory.length === 1) ? inputsHistory[0] : singleInputs;
        const inputsCalc = (inputs && inputs.calculator) || (item.calculator || '');
        const inputsIsWindow = inputsCalc.includes('ikkuna');
        const inputsIsPariovi = inputsCalc.includes('pariovi');
        if (editEntryIdx === 0 && inputs) {
            html += buildInputsEditForm(inputs, inputsIsWindow, inputsIsPariovi, 0, jobNumber, itemName, 'paketit');
        } else {
            html += renderInputsRows(buildInputsRows(inputs, inputsIsWindow, inputsIsPariovi));
            if (!inputs) {
                html += `<div class="mitat-inputs-note text-muted small mt-2">Alkuperäisiä syötteitä ei ole tallennettu tälle mitalle.</div>`;
            } else {
                html += `<div class="mt-3"><button class="btn btn-sm btn-outline-secondary" onclick="showPaketitItemDetails('${safeJob}','${safeItem}',null,0)">Muokkaa syötteitä</button></div>`;
            }
        }
    }
    html += `</div>`;

    // Mitat-osio
    if (item.data && item.data.length > 0) {
        html += `<hr><h6 class="fw-bold mb-2">Mitat</h6>`;
        item.data.forEach((section) => {
            html += `<div class="mitat-result-section">`;
            html += `<h6>${getLasilistaSectionTitle(section.title, item)}</h6>`;
            html += `<div class="mitat-result-items">`;
            section.items.forEach((row) => {
                html += `<div class="mitat-result-item">`;
                html += `<span class="mitat-result-label">${row.label}</span>`;
                html += `<span class="mitat-result-value">${row.value}</span>`;
                html += `</div>`;
            });
            html += `</div></div>`;
        });
    }

    document.getElementById('mitatInputsTitle').textContent = `${jobNumber} — ${itemName}`;
    document.getElementById('mitatInputsBody').innerHTML = html;
    bootstrap.Modal.getOrCreateInstance(document.getElementById('mitatInputsModal')).show();
}

// ============================================
// MITAT NOTES FUNCTIONALITY
// ============================================

let currentNoteType = null;
let currentNoteJobNumber = null;
let currentNoteItemName = null;
let currentNoteButtonElement = null;
let isPackingListMode = false;
let isKarryMode = false;
let selectedKarryJobNumber = null;
let selectedKarryItems = {};
let selectedPackingJobNumber = null;
let selectedPackingItems = {};
let isLasilistaPdfMode = false;
let selectedLasilistaPdfJobNumber = null;
let selectedLasilistaPdfItems = {};
let isKulmalistaPdfMode = false;
let selectedKulmalistaPdfJobNumber = null;
let selectedKulmalistaPdfItems = {};
let isPaneeliPdfMode = false;
let selectedPaneeliPdfJobNumber = null;
let selectedPaneeliPdfItems = {};
let isBlockAssignMode = false;
let selectedBlockJobNumber = null;
let selectedBlockItems = {};
let pendingJobBlocksJobNumber = null;
let pendingShipDateTarget = null;
let isShowingHiddenItems = false;
let mitatSearchQuery = '';
let mitatSearchWasActive = false;
let selectedMitatJobNumber = null;
let mitatJobViewFilters = {};
let pendingMitatViewMenuJob = null;
let selectedKokoonpanijaId = null;
let pendingTekijaJobNumber = null;
let isMitatPanelFullscreen = false;
let mitatFullscreenResizeHandler = null;
let mitatFullscreenPreviousBodyOverflow = '';
let mitatFullscreenPreviousDocumentOverflow = '';
let paketitSearchQuery = '';

function getMitatJobViewFilter(jobNumber) {
    const filter = mitatJobViewFilters[jobNumber];
    return {
        unmarked: !!filter?.unmarked,
        lasilistat: !!filter?.lasilistat,
        done: !!filter?.done,
        packed: !!filter?.packed
    };
}

function emptyMitatJobViewFilter() {
    return { unmarked: false, lasilistat: false, done: false, packed: false };
}

function formatMitatJobViewFilterLabel(filter) {
    const names = [];
    if (filter.unmarked) names.push('Merkkaamattomat');
    if (filter.lasilistat) names.push('sahatut lasilistat');
    if (filter.done) names.push('tehdyt');
    if (filter.packed) names.push('pakatut');
    if (names.length === 0) return null;
    names[0] = names[0].charAt(0).toUpperCase() + names[0].slice(1);
    return names.join(', ');
}

function itemHasAnyCheckpoint(checkKey, packedMitat, doneMitat, checkedMitat, checkedKulmalistat, checkedPaneelit) {
    return !!(
        checkedMitat[checkKey] ||
        checkedKulmalistat[checkKey] ||
        checkedPaneelit[checkKey] ||
        doneMitat[checkKey] ||
        packedMitat[checkKey]
    );
}

function itemMatchesJobViewFilter(jobNumber, itemName, packedMitat, doneMitat, checkedMitat, checkedKulmalistat, checkedPaneelit) {
    const filter = getMitatJobViewFilter(jobNumber);
    if (!filter.unmarked && !filter.lasilistat && !filter.done && !filter.packed) return true;
    const checkKey = `${jobNumber}-${itemName}`;
    const isPacked = !!packedMitat[checkKey];
    const isDone = !!doneMitat[checkKey];
    const isLasilistat = !!checkedMitat[checkKey];
    if (filter.unmarked && !itemHasAnyCheckpoint(checkKey, packedMitat, doneMitat, checkedMitat, checkedKulmalistat, checkedPaneelit)) return true;
    if (filter.lasilistat && isLasilistat && !isDone && !isPacked) return true;
    if (filter.done && isDone && !isPacked) return true;
    if (filter.packed && isPacked) return true;
    return false;
}

function buildMitatJobViewFilterRow(safeJobAttr, key, label, checked) {
    const boxClass = checked ? 'preset-checkbox checked' : 'preset-checkbox';
    const mark = checked ? '✓' : '';
    return `<li><button type="button" class="mitat-job-view-row" onclick="event.stopPropagation(); toggleMitatJobViewFilter('${safeJobAttr}', '${key}')"><span>${label}</span><span class="${boxClass}" role="checkbox" aria-checked="${checked}">${mark}</span></button></li>`;
}

function toggleMitatJobViewMenu(event, btn) {
    event?.preventDefault();
    event?.stopPropagation();
    const submenu = btn?.closest('li')?.querySelector('.mitat-job-view-submenu');
    if (!submenu) return;
    submenu.hidden = !submenu.hidden;
    btn?.setAttribute('aria-expanded', submenu.hidden ? 'false' : 'true');
}

function toggleMitatJobViewFilter(jobNumber, key) {
    const current = getMitatJobViewFilter(jobNumber);
    const specificKeys = ['unmarked', 'lasilistat', 'done', 'packed'];
    const activeCount = specificKeys.filter((item) => current[item]).length;

    if (key === 'all') {
        if (activeCount === 0) return;
        mitatJobViewFilters[jobNumber] = emptyMitatJobViewFilter();
    } else if (specificKeys.includes(key)) {
        if (current[key]) {
            mitatJobViewFilters[jobNumber] = activeCount === 1
                ? emptyMitatJobViewFilter()
                : { ...current, [key]: false };
        } else {
            mitatJobViewFilters[jobNumber] = { ...current, [key]: true };
        }
    } else {
        return;
    }

    pendingMitatViewMenuJob = jobNumber;
    loadMittatView();
}

function restorePendingMitatViewMenu() {
    const jobNumber = pendingMitatViewMenuJob;
    if (!jobNumber) return;
    pendingMitatViewMenuJob = null;
    const section = document.querySelector(`.mitat-job-section[data-job-number="${encodeURIComponent(jobNumber)}"]`);
    const toggle = section?.querySelector('.mitat-job-number-btn');
    if (toggle && window.bootstrap?.Dropdown) {
        bootstrap.Dropdown.getOrCreateInstance(toggle).show();
    }
    const submenu = section?.querySelector('.mitat-job-view-submenu');
    const menuBtn = section?.querySelector('.mitat-job-view-toggle');
    if (submenu) submenu.hidden = false;
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'true');
}

function remapMitatJobViewFilter(oldJobNumber, newJobNumber) {
    if (oldJobNumber in mitatJobViewFilters) {
        mitatJobViewFilters[newJobNumber] = mitatJobViewFilters[oldJobNumber];
        delete mitatJobViewFilters[oldJobNumber];
    }
    if (pendingMitatViewMenuJob === oldJobNumber) pendingMitatViewMenuJob = newJobNumber;
}

function handlePaketitSearchInput(value) {
    paketitSearchQuery = value.trim();
    loadPaketitView();
}

const PAKETIT_DATE_RANGE_REGEX = /^(\d{1,2})\.(\d{1,2})\.(\d{4})\s*-\s*(\d{1,2})\.(\d{1,2})\.(\d{4})$/;

function matchesPaketitSearch(jobNumber, packedItem, query, packedTimestamps) {
    if (!query) return true;
    const q = query.toLowerCase().trim();

    // Päivämääräväli, esim. "01.06.2026-15.06.2026" -> osuu pakkausaikaan välillä (molemmat päivät mukaan lukien)
    const rangeMatch = q.match(PAKETIT_DATE_RANGE_REGEX);
    if (rangeMatch) {
        const [, d1, m1, y1, d2, m2, y2] = rangeMatch;
        let start = new Date(Number(y1), Number(m1) - 1, Number(d1), 0, 0, 0, 0).getTime();
        let end = new Date(Number(y2), Number(m2) - 1, Number(d2), 23, 59, 59, 999).getTime();
        if (start > end) [start, end] = [end, start];

        if (packedItem.packageNumber != null && packedTimestamps) {
            const ts = packedTimestamps[`${jobNumber}-${packedItem.packageNumber}`];
            const parsed = ts ? new Date(ts).getTime() : NaN;
            if (Number.isFinite(parsed) && parsed >= start && parsed <= end) return true;
        }
        return false;
    }

    if (String(jobNumber).toLowerCase().includes(q)) return true;
    if (String(packedItem.itemName).toLowerCase().includes(q)) return true;

    if (packedItem.packageNumber != null) {
        if (String(packedItem.packageNumber).includes(q)) return true;
        if (`paketti ${packedItem.packageNumber}`.includes(q)) return true;

        const ts = packedTimestamps && packedTimestamps[`${jobNumber}-${packedItem.packageNumber}`];
        if (ts) {
            const d = new Date(ts);
            const day = String(d.getDate()).padStart(2, '0');
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const year = d.getFullYear();
            if (`${day}.${month}.${year}`.includes(q)) return true;
        }
    }

    return false;
}

function isPaketitDateQuery(query) {
    const q = String(query || '').trim();
    if (!q) return false;
    if (PAKETIT_DATE_RANGE_REGEX.test(q.toLowerCase())) return true;
    if (/^\d{4}$/.test(q)) return true;
    if (/^\d{1,2}\.\d{4}$/.test(q)) return true;
    if (/^\d{1,2}\.\d{1,2}$/.test(q)) return true;
    if (/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(q)) return true;
    return false;
}

function updatePaketitDateReportButtons() {
    const bar = document.getElementById('paketitDateReport');
    if (!bar) return;
    const visible = isPaketitDateQuery(paketitSearchQuery);
    bar.classList.toggle('is-visible', visible);
    bar.setAttribute('aria-hidden', visible ? 'false' : 'true');
    const container = document.getElementById('paketitContainer');
    if (container) container.style.paddingBottom = visible ? '4.5rem' : '';
}

function paketitDateReportTotals(rows) {
    return (rows || []).reduce((totals, row) => {
        const units = Number(row.units) || 0;
        if (row.column === 'ikkuna') {
            totals.ikkuna += 1;
            totals.ikkunaYksikot += units;
        } else {
            totals.ovi += 1;
            totals.oviYksikot += units;
        }
        return totals;
    }, { ovi: 0, oviYksikot: 0, ikkuna: 0, ikkunaYksikot: 0 });
}

function paketitDateReportCells(row) {
    const isWindow = row.column === 'ikkuna';
    return {
        pvm: formatPaketitDate(row.packedAt),
        tyonro: String(row.jobNumber),
        tuote: String(row.itemName),
        ovi: isWindow ? '' : '1',
        oviYks: !isWindow && row.units ? String(row.units) : '',
        ikk: isWindow ? '1' : '',
        ikkYks: isWindow && row.units ? String(row.units) : ''
    };
}

async function mapPaketitJobs(jobs, limit, mapper) {
    const results = new Array(jobs.length);
    let next = 0;
    const workers = Array.from({ length: Math.min(limit, jobs.length) }, async () => {
        while (next < jobs.length) {
            const index = next;
            next += 1;
            results[index] = await mapper(jobs[index]);
        }
    });
    await Promise.all(workers);
    return results;
}

async function collectPaketitDateReport(query) {
    const title = String(query || '').trim();
    const rows = [];
    let failed = 0;
    await mapPaketitJobs(paketitIndexJobs, 6, async (job) => {
        const jobNumber = String(job.jobNumber || '');
        if (!jobNumber) return;
        let payload = null;
        try {
            payload = await fetchPaketitJobPayload(jobNumber);
        } catch (error) {
            failed += 1;
            return;
        }
        if (!payload) {
            failed += 1;
            return;
        }
        const packedItems = getPackedItemsFromJobPayload(payload);
        const timestampForPkg = paketitTimestampLookup(jobNumber, payload);
        const packedTimestamps = {};
        packedItems.forEach((item) => {
            if (item.packageNumber == null) return;
            packedTimestamps[`${jobNumber}-${item.packageNumber}`] = timestampForPkg(item.packageNumber);
        });
        packedItems.forEach((packedItem) => {
            if (!matchesPaketitSearch(jobNumber, packedItem, title, packedTimestamps)) return;
            const packedAt = parsePaketitTimeMs(timestampForPkg(packedItem.packageNumber));
            if (!Number.isFinite(packedAt)) return;
            const liveItem = (payload.items && payload.items[packedItem.itemName]) || {};
            rows.push({
                packedAt,
                dayKey: lapivientiDayKey(new Date(packedAt)),
                jobNumber,
                itemName: packedItem.itemName,
                column: lapivientiColumn(liveItem),
                units: parseItemUnitCount(liveItem) || 0
            });
        });
    });
    rows.sort((a, b) => {
        const dayDiff = dayKeySortValue(a.dayKey) - dayKeySortValue(b.dayKey);
        if (dayDiff !== 0) return dayDiff;
        if (a.packedAt !== b.packedAt) return a.packedAt - b.packedAt;
        const jobCmp = String(a.jobNumber).localeCompare(String(b.jobNumber), 'fi', { numeric: true, sensitivity: 'base' });
        if (jobCmp !== 0) return jobCmp;
        return String(a.itemName).localeCompare(String(b.itemName), 'fi', { numeric: true, sensitivity: 'base' });
    });
    return { title, rows, failed };
}

function buildPaketitDateReportTsv(title, rows) {
    const lines = [
        lapivientiTsvCell(title),
        'pvm:\ttyönro:\ttuote:\tovi kpl:\tyksiköt:\tikkuna kpl:\tyksiköt:'
    ];
    (rows || []).forEach((row) => {
        const cells = paketitDateReportCells(row);
        lines.push([
            cells.pvm,
            cells.tyonro,
            cells.tuote,
            cells.ovi,
            cells.oviYks,
            cells.ikk,
            cells.ikkYks
        ].map(lapivientiTsvCell).join('\t'));
    });
    const totals = paketitDateReportTotals(rows);
    lines.push([
        'yhteensä',
        '',
        '',
        String(totals.ovi),
        String(totals.oviYksikot),
        String(totals.ikkuna),
        String(totals.ikkunaYksikot)
    ].map(lapivientiTsvCell).join('\t'));
    return lines.join('\n');
}

function paketitDateReportFileName(title) {
    const safe = String(title || '')
        .trim()
        .replace(/\s+/g, '')
        .replace(/[\\/:*?"<>|]+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^[._]+|[._]+$/g, '');
    return `pakatut-tuotteet_${safe || 'aikavali'}.pdf`;
}

let paketitReportLogoDataUrl = null;

async function rasterizeGradusLogo() {
    if (paketitReportLogoDataUrl) return paketitReportLogoDataUrl;
    try {
        const response = await fetch('gradus-logo.svg?v=20260609R2');
        if (!response.ok) return null;
        const svgText = (await response.text()).replace('<svg ', '<svg width="180" height="40" ');
        const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
        try {
            const dataUrl = await new Promise((resolve, reject) => {
                const image = new Image();
                image.onload = () => {
                    const canvas = document.createElement('canvas');
                    canvas.width = 720;
                    canvas.height = 160;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
                    resolve(canvas.toDataURL('image/png'));
                };
                image.onerror = () => reject(new Error('logo'));
                image.src = url;
            });
            paketitReportLogoDataUrl = dataUrl;
            return dataUrl;
        } finally {
            URL.revokeObjectURL(url);
        }
    } catch (error) {
        return null;
    }
}

function savePaketitDateReportPdf(report, logoDataUrl) {
    const { jsPDF } = window.jspdf || {};
    if (!jsPDF) throw new Error('PDF-lataus ei ole saatavilla.');

    const doc = new jsPDF('l', 'mm', 'a4');
    doc.setProperties({
        title: String(report.title || 'Pakatut tuotteet'),
        creator: 'Gradus'
    });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 14;
    const footerReserve = 12;
    const tableWidth = pageWidth - margin * 2;
    const columns = [
        { key: 'pvm', label: 'pvm:', width: 26, align: 'left' },
        { key: 'tyonro', label: 'työnro:', width: 28, align: 'left' },
        { key: 'tuote', label: 'tuote:', width: 0, align: 'left' },
        { key: 'ovi', label: 'ovi kpl:', width: 22, align: 'right' },
        { key: 'oviYks', label: 'yksiköt:', width: 20, align: 'right' },
        { key: 'ikk', label: 'ikkuna kpl:', width: 26, align: 'right' },
        { key: 'ikkYks', label: 'yksiköt:', width: 20, align: 'right' }
    ];
    const fixedWidth = columns.reduce((sum, col) => sum + col.width, 0);
    columns.find((col) => col.key === 'tuote').width = tableWidth - fixedWidth;
    const totals = paketitDateReportTotals(report.rows);
    const pageLimit = pageHeight - footerReserve;

    function drawTableHeader(y) {
        const headerH = 8;
        doc.setFillColor(243, 244, 246);
        doc.setDrawColor(190, 190, 190);
        doc.setLineWidth(0.15);
        doc.rect(margin, y, tableWidth, headerH, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(26, 26, 26);
        let x = margin;
        columns.forEach((col, index) => {
            if (index > 0) doc.line(x, y, x, y + headerH);
            const pad = 1.6;
            const textX = col.align === 'right' ? x + col.width - pad : x + pad;
            doc.text(col.label, textX, y + 5.2, { align: col.align === 'right' ? 'right' : 'left' });
            x += col.width;
        });
        return y + headerH;
    }

    function ensureRoom(y, height) {
        if (y + height <= pageLimit) return y;
        if (y <= margin + 8.5) return y;
        doc.addPage();
        return drawTableHeader(margin);
    }

    let y = margin;
    const logoH = 5;
    const logoW = logoH * (180 / 40);
    if (logoDataUrl) {
        try {
            doc.addImage(logoDataUrl, 'PNG', margin, y, logoW, logoH);
        } catch (error) {
            logoDataUrl = null;
        }
    }
    if (!logoDataUrl) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7);
        doc.setTextColor(26, 26, 46);
        doc.text('GRADUS', margin, y + 3.6);
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(110, 110, 110);
    doc.text(formatFinnishDate(new Date()), pageWidth - margin, y + 3.6, { align: 'right' });
    y += logoH + 14;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(26, 26, 26);
    const reportHeading = `pakatut teräspuolen tuotteet ajalta: ${report.title || ''}`.toLocaleUpperCase('fi');
    doc.splitTextToSize(reportHeading, tableWidth).forEach((line) => {
        doc.text(line, margin, y);
        y += 7;
    });
    y += 1;
    doc.setDrawColor(26, 26, 26);
    doc.setLineWidth(0.35);
    doc.line(margin, y, margin + tableWidth, y);
    y += 4;
    y = drawTableHeader(y);

    (report.rows || []).forEach((row) => {
        const cells = paketitDateReportCells(row);
        const tuoteCol = columns.find((col) => col.key === 'tuote');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        const nameLines = doc.splitTextToSize(cells.tuote || '', Math.max(10, tuoteCol.width - 3.2));
        const lineStep = 3.7;
        const rowH = Math.max(7, nameLines.length * lineStep + 2.6);
        y = ensureRoom(y, rowH);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(214, 214, 214);
        doc.setLineWidth(0.1);
        doc.rect(margin, y, tableWidth, rowH, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(26, 26, 26);
        let x = margin;
        columns.forEach((col, index) => {
            if (index > 0) doc.line(x, y, x, y + rowH);
            const pad = 1.6;
            if (col.key === 'tuote') {
                nameLines.forEach((line, lineIndex) => {
                    doc.text(line, x + pad, y + 4.5 + lineIndex * lineStep);
                });
            } else {
                const textX = col.align === 'right' ? x + col.width - pad : x + pad;
                doc.text(cells[col.key] || '', textX, y + rowH / 2 + 1.1, { align: col.align === 'right' ? 'right' : 'left' });
            }
            x += col.width;
        });
        y += rowH;
    });

    const totalH = 8;
    y = ensureRoom(y, totalH);
    doc.setFillColor(236, 236, 236);
    doc.setDrawColor(170, 170, 170);
    doc.setLineWidth(0.2);
    doc.rect(margin, y, tableWidth, totalH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(26, 26, 26);
    const totalCells = {
        pvm: 'yhteensä',
        tyonro: '',
        tuote: '',
        ovi: String(totals.ovi),
        oviYks: String(totals.oviYksikot),
        ikk: String(totals.ikkuna),
        ikkYks: String(totals.ikkunaYksikot)
    };
    let totalX = margin;
    columns.forEach((col, index) => {
        if (index > 0) doc.line(totalX, y, totalX, y + totalH);
        const pad = 1.6;
        const textX = col.align === 'right' ? totalX + col.width - pad : totalX + pad;
        doc.text(totalCells[col.key] || '', textX, y + 5.2, { align: col.align === 'right' ? 'right' : 'left' });
        totalX += col.width;
    });

    const pageCount = doc.internal.getNumberOfPages();
    for (let page = 1; page <= pageCount; page += 1) {
        doc.setPage(page);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(110, 110, 110);
        doc.text(`${page} / ${pageCount}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
    }

    doc.save(paketitDateReportFileName(report.title));
}

let paketitDateReportBusy = false;

async function runPaketitDateReport(btn, onReport) {
    if (paketitDateReportBusy) return;
    if (!isPaketitDateQuery(paketitSearchQuery)) return;
    if (!paketitIndexLoaded) {
        showToast('Paketteja ladataan vielä.', 'warning');
        return;
    }
    const query = paketitSearchQuery;
    paketitDateReportBusy = true;
    const buttons = document.querySelectorAll('#paketitDateReport button');
    if (btn && !btn.dataset.originalLabel) btn.dataset.originalLabel = btn.textContent;
    if (btn) btn.textContent = 'Haetaan…';
    buttons.forEach((button) => {
        button.disabled = true;
    });
    try {
        const report = await collectPaketitDateReport(query);
        if (!report.rows.length) {
            if (report.failed > 0) showToast('Tuotteita ei saatu ladattua.', 'error');
            else showToast('Ei pakattuja tuotteita tältä aikaväliltä.', 'warning');
            return;
        }
        if (report.failed > 0) {
            const noun = report.failed === 1 ? 'työ' : 'työtä';
            showToast(`Raportista puuttuu ${report.failed} ${noun}, koska niiden tietoja ei saatu ladattua.`, 'warning');
        }
        await onReport(report);
        return true;
    } catch (error) {
        console.error('Paketit-aikaväliraportti epäonnistui:', error);
        showToast('Raportin teko epäonnistui.', 'error');
    } finally {
        paketitDateReportBusy = false;
        buttons.forEach((button) => {
            button.disabled = false;
        });
        if (btn && btn.dataset.originalLabel) btn.textContent = btn.dataset.originalLabel;
    }
}

async function copyPaketitDateReport(btn) {
    const copied = await runPaketitDateReport(btn, async (report) => {
        await copyPakettiTextToClipboard(buildPaketitDateReportTsv(report.title, report.rows));
    });
    if (copied) flashPakettiCopyButton(btn);
}

async function downloadPaketitDateReportPdf(btn) {
    await runPaketitDateReport(btn, async (report) => {
        const { jsPDF } = window.jspdf || {};
        if (!jsPDF) {
            showToast('PDF-lataus ei ole saatavilla.', 'error');
            return;
        }
        const logo = await rasterizeGradusLogo();
        savePaketitDateReportPdf(report, logo);
    });
}

function handleMitatSearchInput(value) {
    const trimmed = value.trim();
    if (trimmed) mitatSearchWasActive = true;
    mitatSearchQuery = trimmed;
    loadMittatView();
}

function matchesMitatSearch(jobNumber, itemName, item, query, jobBlocksAll = {}, itemBlocksAll = {}) {
    if (!query) return true;
    const q = query.toLowerCase().trim();

    // Lasilista-pituushaku: "lasilista 798" tai "lasilista 798mm"
    const lasilistaLengthMatch = q.match(/^lasilista\s+(\d+(?:[.,]\d+)?)\s*(?:mm)?$/i);
    if (lasilistaLengthMatch) {
        const targetLength = Number(lasilistaLengthMatch[1].replace(',', '.'));
        for (const section of (item.data || [])) {
            if (!isLasilistaSectionTitle(section.title)) continue;
            for (const row of (section.items || [])) {
                const parsed = parseLasilistaRow(row.label);
                if (parsed && Math.abs(parsed.length - targetLength) < 0.5) return true;
            }
        }
        return false;
    }

    if (String(jobNumber).toLowerCase().includes(q)) return true;
    if (String(itemName).toLowerCase().includes(q)) return true;

    const blockId = itemBlocksAll[`${jobNumber}-${itemName}`];
    const blocks = Array.isArray(jobBlocksAll[jobNumber]) ? jobBlocksAll[jobNumber] : [];
    const blockName = blocks.find((block) => block.id === blockId)?.name || (blockId ? '' : 'Ei lohkoa');
    if (blockName && blockName.toLowerCase().includes(q)) return true;

    if (String(item.lasilistaColor || '').toLowerCase().includes(q)) return true;
    if (String(item.lasilistaSize || '').toLowerCase().includes(q)) return true;

    for (const section of (item.data || [])) {
        if (String(section.title || '').toLowerCase().includes(q)) return true;
        if (isKulmalistatSectionTitle(section.title)) continue;
        for (const row of (section.items || [])) {
            const label = String(row.label || '');
            const value = String(row.value || '');
            if (!parseLasilistaRow(label) && label.toLowerCase().includes(q)) return true;
            if (!parseLasilistaRow(value) && value.toLowerCase().includes(q)) return true;
        }
    }

    return false;
}

function sanitizeForAttribute(value) {
    return String(value).replace(/'/g, "\\'");
}

function escapeHtmlText(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function toggleShowHiddenItems() {
    isShowingHiddenItems = !isShowingHiddenItems;
    loadMittatView();
}

function hideMitatItem(jobNumber, itemName) {
    const checkKey = `${jobNumber}-${itemName}`;
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');

    if (!mittatData[jobNumber]?.[itemName]) {
        showToast('Tuotetta ei löytynyt.', 'warning');
        return;
    }

    const hiddenMitatItems = JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}');
    const wasHidden = !!hiddenMitatItems[checkKey];
    if (wasHidden) {
        delete hiddenMitatItems[checkKey];
    } else {
        hiddenMitatItems[checkKey] = true;
    }
    localStorage.setItem('hiddenMitatItems', JSON.stringify(hiddenMitatItems));
    dualWriteMitatState(jobNumber);

    const mittatView = document.getElementById('mittatView');
    if (mittatView && !mittatView.classList.contains('d-none')) {
        loadMittatView();
    }
    const paketitView = document.getElementById('paketitView');
    if (paketitView && !paketitView.classList.contains('d-none')) {
        loadPaketitView();
    }
    showToast(wasHidden ? 'Tuote palautettu näkyviin' : 'Tuote piilotettu', 'info');
}

function formatFinnishDate(date) {
    return `${date.getDate()}.${date.getMonth() + 1}.${date.getFullYear()}`;
}

function normalizeShipDate(value) {
    const text = String(value || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
    const [year, month, day] = text.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
    return text;
}

function formatShipDateLabel(value) {
    const iso = normalizeShipDate(value);
    if (!iso) return '';
    const [year, month, day] = iso.split('-').map(Number);
    return `Lähetyspvm ${formatFinnishDate(new Date(year, month - 1, day))}`;
}

function getJobOwnShipDate(jobNumber, jobShipDates) {
    const map = jobShipDates || JSON.parse(localStorage.getItem('jobShipDates') || '{}');
    return normalizeShipDate(map[jobNumber]);
}

function getEarliestBlockShipDate(blocks) {
    let earliest = '';
    (blocks || []).forEach((block) => {
        const date = normalizeShipDate(block && block.shipDate);
        if (date && (!earliest || date < earliest)) earliest = date;
    });
    return earliest;
}

function getJobEffectiveShipDate(jobNumber, jobShipDates, jobBlocksAll) {
    const own = getJobOwnShipDate(jobNumber, jobShipDates);
    if (own) return own;
    const blocks = jobBlocksAll && Array.isArray(jobBlocksAll[jobNumber]) ? jobBlocksAll[jobNumber] : [];
    return getEarliestBlockShipDate(blocks);
}

function deleteJobShipDate(jobNumber) {
    const dates = JSON.parse(localStorage.getItem('jobShipDates') || '{}');
    if (!Object.prototype.hasOwnProperty.call(dates, jobNumber)) return;
    delete dates[jobNumber];
    localStorage.setItem('jobShipDates', JSON.stringify(dates));
}

function openShipDateModal(jobNumber, blockId, btn) {
    const menu = btn?.closest('.dropdown-menu');
    const dropdownToggle = menu?.previousElementSibling;
    if (dropdownToggle && window.bootstrap?.Dropdown) {
        bootstrap.Dropdown.getInstance(dropdownToggle)?.hide();
    }

    const blockKey = String(blockId || '');
    pendingShipDateTarget = { jobNumber, blockId: blockKey };
    const titleEl = document.getElementById('shipDateTitle');
    const input = document.getElementById('shipDateInput');
    const clearBtn = document.getElementById('shipDateClearBtn');
    let current = '';
    if (blockKey) {
        const block = getJobBlocks(jobNumber).find((entry) => entry.id === blockKey);
        current = normalizeShipDate(block && block.shipDate);
        if (titleEl) titleEl.textContent = `Lähetyspvm — ${block?.name || 'lohko'}`;
    } else {
        current = getJobOwnShipDate(jobNumber);
        if (titleEl) titleEl.textContent = `Lähetyspvm — työ ${jobNumber}`;
    }
    if (input) input.value = current;
    if (clearBtn) clearBtn.hidden = !current;

    const modalEl = document.getElementById('shipDateModal');
    if (modalEl && window.bootstrap?.Modal) {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

function confirmShipDate() {
    if (!pendingShipDateTarget) return;
    const input = document.getElementById('shipDateInput');
    const iso = normalizeShipDate(input && input.value);
    if (!iso) {
        showToast('Valitse päivämäärä.', 'warning');
        return;
    }
    saveShipDate(pendingShipDateTarget, iso);
}

function clearShipDate() {
    if (!pendingShipDateTarget) return;
    saveShipDate(pendingShipDateTarget, '');
}

function saveShipDate(target, iso) {
    const jobNumber = target.jobNumber;
    const blockId = target.blockId;
    if (blockId) {
        const jobBlocks = JSON.parse(localStorage.getItem('jobBlocks') || '{}');
        const blocks = Array.isArray(jobBlocks[jobNumber]) ? jobBlocks[jobNumber] : [];
        const block = blocks.find((entry) => entry.id === blockId);
        if (!block) {
            showToast('Lohkoa ei löytynyt.', 'warning');
            return;
        }
        if (iso) block.shipDate = iso;
        else delete block.shipDate;
        jobBlocks[jobNumber] = blocks;
        localStorage.setItem('jobBlocks', JSON.stringify(jobBlocks));
    } else {
        const dates = JSON.parse(localStorage.getItem('jobShipDates') || '{}');
        if (iso) dates[jobNumber] = iso;
        else delete dates[jobNumber];
        localStorage.setItem('jobShipDates', JSON.stringify(dates));
    }

    dualWriteMitatState(jobNumber);
    const modalEl = document.getElementById('shipDateModal');
    bootstrap.Modal.getInstance(modalEl)?.hide();
    pendingShipDateTarget = null;
    loadMittatView();
    showToast(iso ? 'Lähetyspäivä tallennettu' : 'Lähetyspäivä poistettu', iso ? 'success' : 'info');
}

function getJobBlocks(jobNumber) {
    const jobBlocks = JSON.parse(localStorage.getItem('jobBlocks') || '{}');
    return Array.isArray(jobBlocks[jobNumber]) ? jobBlocks[jobNumber] : [];
}

function countBlockDoneItems(jobNumber, group, itemNames, itemBlocksAll, doneMitat, jobBlockList) {
    const blockIds = new Set((jobBlockList || []).map((block) => block.id));
    const names = (itemNames || []).filter((itemName) => {
        const blockId = itemBlocksAll[`${jobNumber}-${itemName}`];
        if (group.id) return blockId === group.id;
        return !blockId || !blockIds.has(blockId);
    });
    const done = names.filter((itemName) => doneMitat[`${jobNumber}-${itemName}`]).length;
    return { done, total: names.length };
}

function getMitatItemBlockGroups(jobNumber, visibleItemNames, jobBlockList, itemBlocksAll) {
    if (!Array.isArray(jobBlockList) || jobBlockList.length === 0) {
        return [{ id: null, name: null, items: visibleItemNames.slice() }];
    }
    const groups = jobBlockList.map((block) => ({
        id: block.id,
        name: block.name,
        shipDate: normalizeShipDate(block.shipDate),
        items: []
    }));
    const byId = {};
    groups.forEach((group) => {
        byId[group.id] = group;
    });
    const unassigned = [];
    visibleItemNames.forEach((itemName) => {
        const blockId = itemBlocksAll[`${jobNumber}-${itemName}`];
        if (blockId && byId[blockId]) {
            byId[blockId].items.push(itemName);
        } else {
            unassigned.push(itemName);
        }
    });
    if (unassigned.length > 0) {
        groups.push({ id: null, name: 'Ei lohkoa', shipDate: getJobOwnShipDate(jobNumber), items: unassigned });
    }
    return sortBlockGroupsByShipDate(groups);
}

function getMitatItemKarryGroups(jobNumber, itemNames, karryt) {
    const buckets = new Map();
    (itemNames || []).forEach((itemName) => {
        const cart = String((karryt && karryt[`${jobNumber}-${itemName}`]) || '').trim();
        if (!buckets.has(cart)) buckets.set(cart, []);
        buckets.get(cart).push(itemName);
    });
    const carts = [...buckets.keys()]
        .filter((cart) => cart)
        .sort((a, b) => a.localeCompare(b, 'fi', { numeric: true, sensitivity: 'base' }));
    const groups = carts.map((cart) => ({
        name: `Kärry ${cart}`,
        cart: cart,
        items: buckets.get(cart)
    }));
    if (buckets.has('')) {
        groups.push({ name: 'Ei kärryssä', cart: '', items: buckets.get('') });
    }
    return groups;
}

function getMitatMaalausReadyGroups(jobNumber, itemNames, hitsattuMap, maalattuMap) {
    const ready = [];
    const blocked = [];
    const painted = [];
    (itemNames || []).forEach((itemName) => {
        const key = `${jobNumber}-${itemName}`;
        const hitsattu = !!(hitsattuMap && hitsattuMap[key]);
        const maalattu = !!(maalattuMap && maalattuMap[key]);
        if (hitsattu && !maalattu) ready.push(itemName);
        else if (!hitsattu && !maalattu) blocked.push(itemName);
        else painted.push(itemName);
    });
    const groups = [];
    if (ready.length) groups.push({ name: 'Maalattavissa', tone: 'ready', items: ready });
    if (blocked.length) groups.push({ name: 'Tulossa hitsauksesta', tone: 'blocked', items: blocked });
    if (painted.length) groups.push({ name: null, tone: 'plain', items: painted });
    return groups;
}

function sortBlockGroupsByShipDate(groups) {
    const dated = [];
    const undated = [];
    groups.forEach((group) => {
        if (normalizeShipDate(group.shipDate)) dated.push(group);
        else undated.push(group);
    });
    dated.sort((a, b) => (a.shipDate < b.shipDate ? -1 : a.shipDate > b.shipDate ? 1 : 0));
    return dated.concat(undated);
}

function persistMitatBlockState(jobNumber) {
    dualWriteMitatState(jobNumber || pendingJobBlocksJobNumber || selectedBlockJobNumber);
    syncMitatInputsToFirestore(jobNumber || pendingJobBlocksJobNumber || selectedBlockJobNumber);
}

function deleteJobBlock(jobNumber, blockId) {
    const jobBlocks = JSON.parse(localStorage.getItem('jobBlocks') || '{}');
    const blocks = Array.isArray(jobBlocks[jobNumber]) ? jobBlocks[jobNumber] : [];
    const block = blocks.find((entry) => entry.id === blockId);
    if (!block) {
        showToast('Lohkoa ei löytynyt.', 'warning');
        return;
    }
    if (!confirm(`Poistetaanko lohko ${block.name}? Tuotteet siirtyvät Ei lohkoa -listalle.`)) {
        return;
    }

    const remaining = blocks.filter((entry) => entry.id !== blockId);
    if (remaining.length === 0) {
        delete jobBlocks[jobNumber];
    } else {
        jobBlocks[jobNumber] = remaining;
    }
    localStorage.setItem('jobBlocks', JSON.stringify(jobBlocks));

    const itemBlocks = JSON.parse(localStorage.getItem('itemBlocks') || '{}');
    const keyPrefix = `${jobNumber}-`;
    Object.keys(itemBlocks).forEach((key) => {
        if (itemBlocks[key] === blockId && key.startsWith(keyPrefix)) {
            delete itemBlocks[key];
        }
    });
    localStorage.setItem('itemBlocks', JSON.stringify(itemBlocks));

    persistMitatBlockState(jobNumber);

    if (remaining.length === 0 && selectedBlockJobNumber === jobNumber) {
        clearBlockAssignMode();
    }

    loadMittatView();
    showToast(`Lohko "${block.name}" poistettu.`, 'info');
}

function clearBlockAssignMode() {
    isBlockAssignMode = false;
    selectedBlockJobNumber = null;
    selectedBlockItems = {};
}

function enterBlockAssignMode(jobNumber) {
    isPackingListMode = false;
    selectedPackingJobNumber = null;
    selectedPackingItems = {};
    isLasilistaPdfMode = false;
    selectedLasilistaPdfJobNumber = null;
    selectedLasilistaPdfItems = {};
    isKulmalistaPdfMode = false;
    selectedKulmalistaPdfJobNumber = null;
    selectedKulmalistaPdfItems = {};
    isPaneeliPdfMode = false;
    selectedPaneeliPdfJobNumber = null;
    selectedPaneeliPdfItems = {};
    isBlockAssignMode = true;
    selectedBlockJobNumber = jobNumber;
    selectedBlockItems = {};
    selectedMitatJobNumber = jobNumber;
}

function startJobBlocksFlow(jobNumber) {
    openJobBlocksCreateModal(jobNumber);
}

function startBlockAssignForJob(jobNumber) {
    if (getJobBlocks(jobNumber).length === 0) {
        showToast('Luo ensin lohkot työnumerosta.', 'warning');
        return;
    }
    const isAlreadySelected = isBlockAssignMode && selectedBlockJobNumber === jobNumber;
    if (isAlreadySelected) {
        clearBlockAssignMode();
    } else {
        enterBlockAssignMode(jobNumber);
    }
    loadMittatView();
}

function toggleBlockAssignItem(jobNumber, itemName) {
    if (!isBlockAssignMode || selectedBlockJobNumber !== jobNumber) return;
    const itemKey = `${jobNumber}||${itemName}`;
    if (selectedBlockItems[itemKey]) {
        delete selectedBlockItems[itemKey];
    } else {
        selectedBlockItems[itemKey] = true;
    }
    loadMittatView();
}

function createJobBlockId() {
    return `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function getJobBlocksCountMin() {
    const existing = pendingJobBlocksJobNumber ? getJobBlocks(pendingJobBlocksJobNumber) : [];
    return existing.length > 0 ? existing.length : 2;
}

function parseJobBlocksCount(raw) {
    const count = parseInt(String(raw ?? '').trim(), 10);
    return Number.isFinite(count) ? count : null;
}

function openJobBlocksCreateModal(jobNumber) {
    pendingJobBlocksJobNumber = jobNumber;
    const existing = getJobBlocks(jobNumber);
    const minCount = existing.length > 0 ? existing.length : 2;
    const countInput = document.getElementById('jobBlocksCount');
    if (countInput) {
        countInput.min = String(minCount);
        countInput.max = '20';
        countInput.value = String(minCount);
    }
    const container = document.getElementById('jobBlocksNameFields');
    if (container) container.innerHTML = '';
    renderJobBlocksNameFields();
    const modalEl = document.getElementById('jobBlocksCreateModal');
    if (modalEl && window.bootstrap?.Modal) {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

function renderJobBlocksNameFields() {
    const container = document.getElementById('jobBlocksNameFields');
    const countInput = document.getElementById('jobBlocksCount');
    if (!container || !countInput) return;

    const existing = pendingJobBlocksJobNumber ? getJobBlocks(pendingJobBlocksJobNumber) : [];
    const minCount = getJobBlocksCountMin();
    countInput.min = String(minCount);

    const parsed = parseJobBlocksCount(countInput.value);
    if (parsed === null) return;

    const count = Math.max(minCount, Math.min(20, parsed));

    const previousInputs = Array.from(container.querySelectorAll('.job-block-name-input'));
    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
        const wrapper = document.createElement('div');
        wrapper.className = 'mb-2';
        const label = document.createElement('label');
        label.className = 'form-label';
        label.setAttribute('for', `jobBlockName_${i}`);
        label.textContent = `Lohko ${i + 1}`;
        const input = document.createElement('input');
        input.type = 'text';
        input.className = 'form-control job-block-name-input';
        input.id = `jobBlockName_${i}`;
        const previous = previousInputs[i];
        const previousName = (previous?.value || '').trim();
        const existingName = (existing[i]?.name || '').trim();
        input.value = previousName || existingName || `ERÄ ${i + 1}`;
        const blockId = previous?.dataset.blockId || existing[i]?.id || '';
        if (blockId) input.dataset.blockId = blockId;
        wrapper.appendChild(label);
        wrapper.appendChild(input);
        container.appendChild(wrapper);
    }
}

function commitJobBlocksCount() {
    const countInput = document.getElementById('jobBlocksCount');
    if (!countInput) return;
    const minCount = getJobBlocksCountMin();
    const parsed = parseJobBlocksCount(countInput.value);
    const committed = parsed === null ? minCount : Math.max(minCount, Math.min(20, parsed));
    countInput.value = String(committed);
    renderJobBlocksNameFields();
}

function confirmJobBlocksCreate() {
    const jobNumber = pendingJobBlocksJobNumber;
    if (!jobNumber) {
        showToast('Työnumero puuttuu.', 'warning');
        return;
    }

    const existing = getJobBlocks(jobNumber);
    const isFirstCreate = existing.length === 0;
    const parsedCount = parseJobBlocksCount(document.getElementById('jobBlocksCount')?.value);
    if (parsedCount === null) {
        showToast('Anna lohkojen määrä.', 'warning');
        return;
    }
    commitJobBlocksCount();
    const existingIds = new Set(existing.map((block) => block.id));
    const nameInputs = Array.from(document.querySelectorAll('#jobBlocksNameFields .job-block-name-input'));
    const entries = nameInputs.map((input) => ({
        name: input.value.trim(),
        id: input.dataset.blockId || ''
    }));

    if (entries.some((entry) => !entry.name)) {
        showToast('Anna kaikille lohkoille nimi.', 'warning');
        return;
    }
    if (isFirstCreate && entries.length < 2) {
        showToast('Anna vähintään kahdelle lohkolle nimi.', 'warning');
        return;
    }
    const uniqueNames = new Set(entries.map((entry) => entry.name.toLowerCase()));
    if (uniqueNames.size !== entries.length) {
        showToast('Lohkojen nimien pitää olla yksilöllisiä.', 'warning');
        return;
    }

    const existingById = {};
    existing.forEach((block) => {
        if (block && block.id) existingById[block.id] = block;
    });
    const blocks = entries.map((entry) => {
        const id = existingIds.has(entry.id) ? entry.id : createJobBlockId();
        const block = { id, name: entry.name };
        const previousDate = normalizeShipDate(existingById[entry.id] && existingById[entry.id].shipDate);
        if (previousDate && id === entry.id) block.shipDate = previousDate;
        return block;
    });
    const jobBlocks = JSON.parse(localStorage.getItem('jobBlocks') || '{}');
    jobBlocks[jobNumber] = blocks;
    localStorage.setItem('jobBlocks', JSON.stringify(jobBlocks));
    persistMitatBlockState(jobNumber);

    const modalEl = document.getElementById('jobBlocksCreateModal');
    bootstrap.Modal.getInstance(modalEl)?.hide();
    pendingJobBlocksJobNumber = null;

    if (isFirstCreate) {
        enterBlockAssignMode(jobNumber);
    }
    loadMittatView();
    showToast(
        isFirstCreate
            ? 'Lohkot luotu. Valitse tuotteet ja paina Enter.'
            : 'Lohkot päivitetty.',
        'success'
    );
}

function openJobBlocksPickModal() {
    if (!isBlockAssignMode || !selectedBlockJobNumber) return;
    const selectedKeys = Object.keys(selectedBlockItems).filter((key) => selectedBlockItems[key]);
    if (selectedKeys.length === 0) {
        showToast('Valitse ensin vähintään yksi tuote.', 'warning');
        return;
    }

    const blocks = getJobBlocks(selectedBlockJobNumber);
    if (blocks.length === 0) {
        showToast('Työlle ei ole lohkoja.', 'warning');
        return;
    }

    const list = document.getElementById('jobBlocksPickList');
    if (!list) return;
    list.innerHTML = '';
    blocks.forEach((block) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-outline-primary w-100 mb-2';
        btn.textContent = block.name;
        btn.addEventListener('click', () => confirmJobBlocksPick(block.id));
        list.appendChild(btn);
    });

    const modalEl = document.getElementById('jobBlocksPickModal');
    if (modalEl && window.bootstrap?.Modal) {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

function confirmJobBlocksPick(blockId) {
    if (!isBlockAssignMode || !selectedBlockJobNumber) return;
    const blocks = getJobBlocks(selectedBlockJobNumber);
    if (!blocks.some((block) => block.id === blockId)) {
        showToast('Lohkoa ei löytynyt.', 'warning');
        return;
    }

    const itemBlocks = JSON.parse(localStorage.getItem('itemBlocks') || '{}');
    Object.keys(selectedBlockItems).forEach((key) => {
        if (!selectedBlockItems[key]) return;
        const separator = key.indexOf('||');
        if (separator === -1) return;
        const jobNumber = key.slice(0, separator);
        const itemName = key.slice(separator + 2);
        itemBlocks[`${jobNumber}-${itemName}`] = blockId;
    });
    localStorage.setItem('itemBlocks', JSON.stringify(itemBlocks));
    persistMitatBlockState(selectedBlockJobNumber);

    selectedBlockItems = {};
    bootstrap.Modal.getInstance(document.getElementById('jobBlocksPickModal'))?.hide();
    loadMittatView();
    showToast('Tuotteet liitetty lohkoon.', 'success');
}

function toggleKarryMode() {
    isKarryMode = !isKarryMode;
    if (isKarryMode) {
        clearPackingListMode();
        clearSahauslistaMode();
        clearBlockAssignMode();
        selectedKarryJobNumber = null;
        selectedKarryItems = {};
    } else {
        selectedKarryJobNumber = null;
        selectedKarryItems = {};
    }
    loadMittatView();
}

function selectSawnKarryItems(jobNumber) {
    const items = readJsonMap('mittatData')[jobNumber] || {};
    const sahattu = readJsonMap('checkedSahattu');
    const karryt = readJsonMap('sahaKarryt');
    const hidden = readJsonMap('hiddenMitatItems');
    const selected = {};
    Object.keys(items).forEach((itemName) => {
        const checkKey = `${jobNumber}-${itemName}`;
        if (!sahattu[checkKey] || karryt[checkKey]) return;
        if (!isShowingHiddenItems && hidden[checkKey]) return;
        selected[`${jobNumber}||${itemName}`] = true;
    });
    return selected;
}

function startKarryForJob(jobNumber) {
    const already = isKarryMode && selectedKarryJobNumber === jobNumber;
    if (already) {
        clearKarryMode();
    } else {
        clearPackingListMode();
        clearSahauslistaMode();
        clearBlockAssignMode();
        isKarryMode = true;
        selectedKarryJobNumber = jobNumber;
        selectedKarryItems = selectSawnKarryItems(jobNumber);
    }
    loadMittatView();
}

function selectKarryJob(jobNumber) {
    if (!isKarryMode) return;
    if (selectedKarryJobNumber === jobNumber) {
        selectedKarryJobNumber = null;
        selectedKarryItems = {};
    } else {
        selectedKarryJobNumber = jobNumber;
        selectedKarryItems = selectSawnKarryItems(jobNumber);
    }
    loadMittatView();
}

function toggleKarryItem(jobNumber, itemName) {
    if (!isKarryMode || selectedKarryJobNumber !== jobNumber) return;
    const checkKey = `${jobNumber}-${itemName}`;
    if (!readJsonMap('checkedSahattu')[checkKey]) {
        showToast('Merkitse tuote ensin sahatuksi.', 'warning');
        return;
    }
    if (readJsonMap('sahaKarryt')[checkKey]) {
        showToast('Tuote on jo kärryssä.', 'warning');
        return;
    }
    const itemKey = `${jobNumber}||${itemName}`;
    selectedKarryItems[itemKey] = !selectedKarryItems[itemKey];
    if (!selectedKarryItems[itemKey]) delete selectedKarryItems[itemKey];
    loadMittatView();
}

function commitKarry(jobNumber) {
    if (!isKarryMode || selectedKarryJobNumber !== jobNumber) {
        showToast('Valitse ensin työnumero.', 'warning');
        return;
    }
    const selectedItemNames = Object.keys(selectedKarryItems)
        .filter((key) => key.startsWith(`${jobNumber}||`) && selectedKarryItems[key])
        .map((key) => key.split('||')[1]);
    if (selectedItemNames.length === 0) {
        showToast('Valitse vähintään yksi tuote kärryyn.', 'warning');
        return;
    }
    const input = window.prompt('Anna kärryn numero:');
    if (input === null) {
        showToast('Kärryyn vienti peruttu.', 'info');
        return;
    }
    const number = input.trim();
    if (!number) {
        showToast('Anna kärryn numero.', 'warning');
        return;
    }
    const karryt = readJsonMap('sahaKarryt');
    const sahattu = readJsonMap('checkedSahattu');
    let saved = 0;
    selectedItemNames.forEach((itemName) => {
        const checkKey = `${jobNumber}-${itemName}`;
        if (!sahattu[checkKey] || karryt[checkKey]) return;
        karryt[checkKey] = number;
        saved += 1;
    });
    if (!saved) {
        showToast('Valitse sahattuja tuotteita, jotka eivät ole vielä kärryssä.', 'warning');
        return;
    }
    localStorage.setItem('sahaKarryt', JSON.stringify(karryt));
    dualWriteMitatState(jobNumber);
    clearKarryMode();
    loadMittatView();
    showToast(`Tuotteet viety kärryyn ${number}.`, 'success');
}

function startPackingListForJob(jobNumber) {
    const isAlreadySelected = isPackingListMode && selectedPackingJobNumber === jobNumber;
    if (isAlreadySelected) {
        isPackingListMode = false;
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
    } else {
        isPackingListMode = true;
        clearKarryMode();
        isLasilistaPdfMode = false;
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
        isKulmalistaPdfMode = false;
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
        isPaneeliPdfMode = false;
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
        clearBlockAssignMode();
        selectedPackingJobNumber = jobNumber;
        selectedPackingItems = {};
    }
    loadMittatView();
}

function startLasilistaPdfForJob(jobNumber) {
    const isAlreadySelected = isLasilistaPdfMode && selectedLasilistaPdfJobNumber === jobNumber;
    if (isAlreadySelected) {
        isLasilistaPdfMode = false;
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
    } else {
        isLasilistaPdfMode = true;
        isPackingListMode = false;
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
        isKulmalistaPdfMode = false;
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
        isPaneeliPdfMode = false;
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
        clearBlockAssignMode();
        selectedLasilistaPdfJobNumber = jobNumber;
        selectedLasilistaPdfItems = {};
    }
    loadMittatView();
}

function togglePackingListMode() {
    isPackingListMode = !isPackingListMode;

    if (isPackingListMode) {
        clearKarryMode();
        isLasilistaPdfMode = false;
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
        isKulmalistaPdfMode = false;
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
        isPaneeliPdfMode = false;
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
        clearBlockAssignMode();
    }

    if (!isPackingListMode) {
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
    }

    loadMittatView();
}

function selectPackingJob(jobNumber) {
    if (!isPackingListMode) return;

    if (selectedPackingJobNumber === jobNumber) {
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
    } else {
        selectedPackingJobNumber = jobNumber;
        selectedPackingItems = {};
    }

    loadMittatView();
}

function togglePackingItem(jobNumber, itemName) {
    if (!isPackingListMode || selectedPackingJobNumber !== jobNumber) return;

    const doneMitat = JSON.parse(localStorage.getItem('doneMitat') || '{}');
    const doneKey = `${jobNumber}-${itemName}`;
    if (!doneMitat[doneKey]) {
        showToast('Merkitse tuote ensin tehdyksi ennen pakkausta.', 'warning');
        return;
    }

    const itemKey = `${jobNumber}||${itemName}`;
    selectedPackingItems[itemKey] = !selectedPackingItems[itemKey];

    if (!selectedPackingItems[itemKey]) {
        delete selectedPackingItems[itemKey];
    }

    loadMittatView();
}

function toggleLasilistaPdfMode() {
    isLasilistaPdfMode = !isLasilistaPdfMode;

    if (isLasilistaPdfMode) {
        isPackingListMode = false;
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
        isKulmalistaPdfMode = false;
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
        isPaneeliPdfMode = false;
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
        clearBlockAssignMode();
    } else {
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
    }

    loadMittatView();
}

function selectLasilistaPdfJob(jobNumber) {
    if (!isLasilistaPdfMode) return;

    if (selectedLasilistaPdfJobNumber === jobNumber) {
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
    } else {
        selectedLasilistaPdfJobNumber = jobNumber;
        selectedLasilistaPdfItems = {};
    }

    loadMittatView();
}

function lasilistaPdfSelectableNames(jobNumber, cart, jobData, karryt, checkedMitat) {
    const cartKey = String(cart || '').trim();
    if (!cartKey) return [];
    return Object.keys(jobData || {}).filter((itemName) => {
        if (String((karryt && karryt[`${jobNumber}-${itemName}`]) || '').trim() !== cartKey) return false;
        if (checkedMitat && checkedMitat[`${jobNumber}-${itemName}`]) return false;
        return itemHasLasilistat(jobData[itemName]);
    });
}

function toggleLasilistaPdfCart(jobNumber, cart) {
    if (!isLasilistaPdfMode || selectedLasilistaPdfJobNumber !== jobNumber) return;
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
    const selectable = lasilistaPdfSelectableNames(
        jobNumber,
        cart,
        mittatData[jobNumber],
        readJsonMap('sahaKarryt'),
        checkedMitat
    );
    if (!selectable.length) {
        showToast('Kärryssä ei ole valittavia lasilistoja.', 'warning');
        return;
    }
    const allSelected = selectable.every((itemName) => selectedLasilistaPdfItems[`${jobNumber}||${itemName}`]);
    selectable.forEach((itemName) => {
        const itemKey = `${jobNumber}||${itemName}`;
        if (allSelected) delete selectedLasilistaPdfItems[itemKey];
        else selectedLasilistaPdfItems[itemKey] = true;
    });
    loadMittatView();
}

function toggleLasilistaPdfItem(jobNumber, itemName) {
    if (!isLasilistaPdfMode || selectedLasilistaPdfJobNumber !== jobNumber) return;

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    if (!itemHasLasilistat(mittatData[jobNumber]?.[itemName])) {
        showToast('Tuotteessa ei ole lasilistoja.', 'warning');
        return;
    }

    const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
    if (checkedMitat[`${jobNumber}-${itemName}`]) {
        showToast('Tuote on jo merkitty lasilistat-checkpointilla.', 'warning');
        return;
    }

    const itemKey = `${jobNumber}||${itemName}`;
    selectedLasilistaPdfItems[itemKey] = !selectedLasilistaPdfItems[itemKey];

    if (!selectedLasilistaPdfItems[itemKey]) {
        delete selectedLasilistaPdfItems[itemKey];
    }

    loadMittatView();
}

function parseSizeFromSectionTitle(title) {
    const match = String(title || '').match(/lasilista\s+(\d+(?:x\d+|\s*mm))/i);
    return match ? match[1].replace(/\s+/g, '') : '';
}

function collectCombinedLasilistaRows(jobNumber, selectedItemNames) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const jobData = mittatData[jobNumber] || {};
    const grouped = {};

    selectedItemNames.forEach((itemName) => {
        const itemData = jobData[itemName];
        if (!itemData || !Array.isArray(itemData.data)) return;

        const lasilistaSections = itemData.data.filter((section) => isLasilistaSectionTitle(section.title));
        if (lasilistaSections.length === 0) return;

        lasilistaSections.forEach((section) => {
            if (!Array.isArray(section.items)) return;

            const displayTitle = getLasilistaSectionTitle(section.title, itemData);
            const size = parseSizeFromSectionTitle(displayTitle) || 'määrittämätön';

            if (!grouped[size]) {
                grouped[size] = {};
            }

            section.items.forEach((resultItem) => {
                const parsed = parseLasilistaRow(resultItem?.label || '');
                if (!parsed) return;
                const lengthKey = String(parsed.length);
                grouped[size][lengthKey] = (grouped[size][lengthKey] || 0) + parsed.count;
            });
        });
    });

    return grouped;
}

async function generateLasilistaSummaryPdf(jobNumber, groupedRows, lasilistaColor = '') {
    const { jsPDF } = window.jspdf || {};
    if (!jsPDF) {
        throw new Error('jsPDF ei ole saatavilla.');
    }

    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const dateText = formatFinnishDate(new Date());
    const textScale = 2.2;
    const lasilistaRowsScale = 1.4;
    const scaled = (value) => value * textScale;
    const ptToMm = (pt) => pt * 0.3528;
    const pageMargin = 12;

    const titleFontSize = scaled(22);
    const jobFontSize = scaled(12);
    const sizeFontSize = scaled(14 * lasilistaRowsScale);
    const rowFontSize = scaled(12 * lasilistaRowsScale * 0.85);

    const titleStep = scaled(11);
    const jobStep = scaled(9);
    const dateStep = scaled(9);
    const sizeHeaderStep = scaled(8);
    const afterSection = scaled(3);

    const rowFontHeightMm = ptToMm(rowFontSize);
    const rowGap = Math.max(0, scaled(9.8) - rowFontHeightMm);
    const rowStep = rowFontHeightMm + rowGap * 0.5;
    const titleAscentMm = ptToMm(titleFontSize) * 0.8;

    const jobLine = lasilistaColor ? `TYÖNRO: ${jobNumber} / ${lasilistaColor}` : `TYÖNRO: ${jobNumber}`;
    const sizeKeys = Object.keys(groupedRows).sort((a, b) =>
        a.localeCompare(b, 'fi', { numeric: true, sensitivity: 'base' })
    );
    const sections = sizeKeys.map((size) => {
        const lengths = Object.keys(groupedRows[size]).sort((a, b) => {
            const aNum = Number(a);
            const bNum = Number(b);
            if (Number.isFinite(aNum) && Number.isFinite(bNum)) {
                return bNum - aNum;
            }
            return sortByFinnishNumberString(a, b);
        });
        return { size, lengths };
    }).filter((section) => section.lengths.length > 0);

    const pageBottom = pageHeight - pageMargin;
    const continuationY = () => pageMargin + ptToMm(sizeFontSize) * 0.8;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(titleFontSize);
    let y = pageMargin + titleAscentMm;
    doc.text('LASILISTAT', pageWidth / 2, y, { align: 'center' });
    y += titleStep;

    doc.setFontSize(jobFontSize);
    doc.text(jobLine, 20, y);
    y += jobStep;
    doc.text(`PVM: ${dateText}`, pageWidth - 20, y, { align: 'right' });
    y += dateStep;

    sections.forEach((section, sectionIndex) => {
        if (y + sizeHeaderStep > pageBottom) {
            doc.addPage();
            y = continuationY();
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(sizeFontSize);
        doc.text(`Lasilista ${section.size}`, 20, y);
        y += sizeHeaderStep;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(rowFontSize);
        section.lengths.forEach((lengthKey) => {
            if (y + rowStep > pageBottom) {
                doc.addPage();
                y = continuationY();
            }
            const count = groupedRows[section.size][lengthKey];
            const lengthText = Number.isFinite(Number(lengthKey))
                ? String(Number(lengthKey))
                : lengthKey;
            doc.text(`${lengthText} x ${count}`, 28, y);
            y += rowStep;
        });

        if (sectionIndex < sections.length - 1) {
            y += afterSection;
        }
    });

    doc.addPage();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(56);
    const labelColor = String(lasilistaColor || '').trim();
    if (labelColor) {
        const lineGap = 22;
        doc.text(String(jobNumber), pageWidth / 2, pageHeight / 2 - lineGap / 2, {
            align: 'center',
            baseline: 'middle'
        });
        doc.text(labelColor, pageWidth / 2, pageHeight / 2 + lineGap / 2, {
            align: 'center',
            baseline: 'middle'
        });
    } else {
        doc.text(String(jobNumber), pageWidth / 2, pageHeight / 2, {
            align: 'center',
            baseline: 'middle'
        });
    }

    const cleanJob = String(jobNumber).replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanDate = dateText.replace(/\./g, '-');
    const cleanColor = labelColor.replace(/[^a-zA-Z0-9_-]/g, '_');
    const colorPart = cleanColor ? `_${cleanColor}` : '';
    doc.save(`lasilistat_${cleanJob}${colorPart}_${cleanDate}.pdf`);
}

async function downloadLasilistaSummaryPdf(jobNumber) {
    if (!isLasilistaPdfMode || !jobNumber) {
        showToast('Valitse ensin työnumero.', 'warning');
        return;
    }

    const selectedItemNames = Object.keys(selectedLasilistaPdfItems)
        .filter((key) => key.startsWith(`${jobNumber}||`) && selectedLasilistaPdfItems[key])
        .map((key) => key.split('||')[1]);

    if (selectedItemNames.length === 0) {
        showToast('Valitse vähintään yksi ovi tai ikkuna.', 'warning');
        return;
    }

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const jobData = mittatData[jobNumber] || {};
    const namesByColor = new Map();
    selectedItemNames.forEach((itemName) => {
        const color = String(jobData[itemName]?.lasilistaColor || '').trim();
        if (!namesByColor.has(color)) namesByColor.set(color, []);
        namesByColor.get(color).push(itemName);
    });

    const pdfGroups = [];
    namesByColor.forEach((names, color) => {
        const groupedRows = collectCombinedLasilistaRows(jobNumber, names);
        const hasRows = Object.values(groupedRows).some((rowsByLength) => Object.keys(rowsByLength).length > 0);
        if (hasRows) pdfGroups.push({ color, names, groupedRows });
    });
    if (!pdfGroups.length) {
        showToast('Valituista tuotteista ei löytynyt lasilistoja.', 'warning');
        return;
    }

    try {
        for (let index = 0; index < pdfGroups.length; index += 1) {
            const group = pdfGroups[index];
            if (index > 0) await new Promise((resolve) => setTimeout(resolve, 400));
            await generateLasilistaSummaryPdf(jobNumber, group.groupedRows, group.color);
        }

        const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
        pdfGroups.forEach((group) => {
            group.names.forEach((itemName) => {
                const checkKey = `${jobNumber}-${itemName}`;
                if (!checkedMitat[checkKey]) applyLasilistaCheckpointToVarasto(checkKey, true);
                checkedMitat[checkKey] = true;
            });
        });
        localStorage.setItem('checkedMitat', JSON.stringify(checkedMitat));
        dualWriteMitatState(jobNumber);

        isLasilistaPdfMode = false;
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
        const mittatView = document.getElementById('mittatView');
        if (mittatView && !mittatView.classList.contains('d-none')) {
            loadMittatView();
        }
        const fileWord = pdfGroups.length === 1 ? 'Lasilistat PDF ladattu.' : `${pdfGroups.length} lasilistojen PDF-tiedostoa ladattu.`;
        showToast(`${fileWord} Lasilistat merkitty.`, 'success');
    } catch (error) {
        console.error('❌ Lasilistat PDF -luonti epäonnistui:', error);
        showToast('Lasilistat PDF -luonti epäonnistui.', 'error');
    }
}

function startKulmalistaPdfForJob(jobNumber) {
    const isAlreadySelected = isKulmalistaPdfMode && selectedKulmalistaPdfJobNumber === jobNumber;
    if (isAlreadySelected) {
        isKulmalistaPdfMode = false;
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
    } else {
        isKulmalistaPdfMode = true;
        isPackingListMode = false;
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
        isLasilistaPdfMode = false;
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
        isPaneeliPdfMode = false;
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
        clearBlockAssignMode();
        selectedKulmalistaPdfJobNumber = jobNumber;
        selectedKulmalistaPdfItems = {};
    }
    loadMittatView();
}

function toggleKulmalistaPdfMode() {
    isKulmalistaPdfMode = !isKulmalistaPdfMode;

    if (isKulmalistaPdfMode) {
        isPackingListMode = false;
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
        isLasilistaPdfMode = false;
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
        isPaneeliPdfMode = false;
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
        clearBlockAssignMode();
    } else {
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
    }

    loadMittatView();
}

function selectKulmalistaPdfJob(jobNumber) {
    if (!isKulmalistaPdfMode) return;

    if (selectedKulmalistaPdfJobNumber === jobNumber) {
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
    } else {
        selectedKulmalistaPdfJobNumber = jobNumber;
        selectedKulmalistaPdfItems = {};
    }

    loadMittatView();
}

function toggleKulmalistaPdfItem(jobNumber, itemName) {
    if (!isKulmalistaPdfMode || selectedKulmalistaPdfJobNumber !== jobNumber) return;

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    if (!itemHasKulmalistat(mittatData[jobNumber]?.[itemName])) {
        showToast('Tuotteessa ei ole kulmalistoja.', 'warning');
        return;
    }

    const checkedKulmalistat = JSON.parse(localStorage.getItem('checkedKulmalistat') || '{}');
    if (checkedKulmalistat[`${jobNumber}-${itemName}`]) {
        showToast('Tuote on jo merkitty kulmalistat-checkpointilla.', 'warning');
        return;
    }

    const itemKey = `${jobNumber}||${itemName}`;
    selectedKulmalistaPdfItems[itemKey] = !selectedKulmalistaPdfItems[itemKey];

    if (!selectedKulmalistaPdfItems[itemKey]) {
        delete selectedKulmalistaPdfItems[itemKey];
    }

    loadMittatView();
}

function collectCombinedKulmalistaRows(jobNumber, selectedItemNames) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const jobData = mittatData[jobNumber] || {};
    const grouped = {};

    selectedItemNames.forEach((itemName) => {
        const itemData = jobData[itemName];
        if (!itemData || !Array.isArray(itemData.data)) return;

        const kulmalistaSections = itemData.data.filter((section) => isKulmalistatSectionTitle(section.title));
        if (kulmalistaSections.length === 0) return;

        kulmalistaSections.forEach((section) => {
            if (!Array.isArray(section.items)) return;
            section.items.forEach((resultItem) => {
                const parsed = parseKulmalistaRow(resultItem?.label || '');
                if (!parsed) return;
                const lengthKey = String(parsed.length);
                grouped[lengthKey] = (grouped[lengthKey] || 0) + parsed.count;
            });
        });
    });

    return grouped;
}

async function generateKulmalistaSummaryPdf(jobNumber, groupedRows) {
    const { jsPDF } = window.jspdf || {};
    if (!jsPDF) {
        throw new Error('jsPDF ei ole saatavilla.');
    }

    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const dateText = formatFinnishDate(new Date());
    const textScale = 2.2;
    const rowsScale = 1.4;
    const scaled = (value) => value * textScale;
    let y = scaled(24);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(scaled(22));
    doc.text('KULMALISTAT', pageWidth / 2, y, { align: 'center' });
    y += scaled(11);

    doc.setFontSize(scaled(12));
    doc.text(`TYÖNRO: ${jobNumber}`, 20, y);
    y += scaled(9);
    doc.text(`PVM: ${dateText}`, pageWidth - 20, y, { align: 'right' });
    y += scaled(9);

    const lengths = Object.keys(groupedRows).sort((a, b) => {
        const aNum = Number(a);
        const bNum = Number(b);
        if (Number.isFinite(aNum) && Number.isFinite(bNum)) {
            return bNum - aNum;
        }
        return sortByFinnishNumberString(a, b);
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(scaled(12 * rowsScale));
    lengths.forEach((lengthKey) => {
        if (y > pageHeight - scaled(20)) {
            doc.addPage();
            y = scaled(20);
        }
        const count = groupedRows[lengthKey];
        const lengthText = Number.isFinite(Number(lengthKey))
            ? String(Number(lengthKey))
            : lengthKey;
        doc.text(`${lengthText} x ${count}`, 28, y);
        y += scaled(9.8);
    });

    const cleanJob = String(jobNumber).replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanDate = dateText.replace(/\./g, '-');
    doc.save(`kulmalistat_${cleanJob}_${cleanDate}.pdf`);
}

async function downloadKulmalistaSummaryPdf(jobNumber) {
    if (!isKulmalistaPdfMode || !jobNumber) {
        showToast('Valitse ensin työnumero.', 'warning');
        return;
    }

    const selectedItemNames = Object.keys(selectedKulmalistaPdfItems)
        .filter((key) => key.startsWith(`${jobNumber}||`) && selectedKulmalistaPdfItems[key])
        .map((key) => key.split('||')[1]);

    if (selectedItemNames.length === 0) {
        showToast('Valitse vähintään yksi tuote.', 'warning');
        return;
    }

    const groupedRows = collectCombinedKulmalistaRows(jobNumber, selectedItemNames);
    if (Object.keys(groupedRows).length === 0) {
        showToast('Valituista tuotteista ei löytynyt kulmalistoja.', 'warning');
        return;
    }

    try {
        await generateKulmalistaSummaryPdf(jobNumber, groupedRows);

        const checkedKulmalistat = JSON.parse(localStorage.getItem('checkedKulmalistat') || '{}');
        selectedItemNames.forEach((itemName) => {
            checkedKulmalistat[`${jobNumber}-${itemName}`] = true;
        });
        localStorage.setItem('checkedKulmalistat', JSON.stringify(checkedKulmalistat));
        dualWriteMitatState(jobNumber);

        isKulmalistaPdfMode = false;
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
        const mittatView = document.getElementById('mittatView');
        if (mittatView && !mittatView.classList.contains('d-none')) {
            loadMittatView();
        }
        showToast('Kulmalistat PDF ladattu. Kulmalistat merkitty.', 'success');
    } catch (error) {
        console.error('❌ Kulmalistat PDF -luonti epäonnistui:', error);
        showToast('Kulmalistat PDF -luonti epäonnistui.', 'error');
    }
}

function startPaneeliPdfForJob(jobNumber) {
    const isAlreadySelected = isPaneeliPdfMode && selectedPaneeliPdfJobNumber === jobNumber;
    if (isAlreadySelected) {
        isPaneeliPdfMode = false;
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
    } else {
        isPaneeliPdfMode = true;
        isPackingListMode = false;
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
        isLasilistaPdfMode = false;
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
        isKulmalistaPdfMode = false;
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
        clearBlockAssignMode();
        selectedPaneeliPdfJobNumber = jobNumber;
        selectedPaneeliPdfItems = {};
    }
    loadMittatView();
}

function togglePaneeliPdfMode() {
    isPaneeliPdfMode = !isPaneeliPdfMode;

    if (isPaneeliPdfMode) {
        isPackingListMode = false;
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
        isLasilistaPdfMode = false;
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
        isKulmalistaPdfMode = false;
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
        clearBlockAssignMode();
    } else {
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
    }

    loadMittatView();
}

function selectPaneeliPdfJob(jobNumber) {
    if (!isPaneeliPdfMode) return;

    if (selectedPaneeliPdfJobNumber === jobNumber) {
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
    } else {
        selectedPaneeliPdfJobNumber = jobNumber;
        selectedPaneeliPdfItems = {};
    }

    loadMittatView();
}

function togglePaneeliPdfItem(jobNumber, itemName) {
    if (!isPaneeliPdfMode || selectedPaneeliPdfJobNumber !== jobNumber) return;

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    if (!itemHasPaneelit(mittatData[jobNumber]?.[itemName])) {
        showToast('Tuotteessa ei ole paneeleita.', 'warning');
        return;
    }

    const checkedPaneelit = JSON.parse(localStorage.getItem('checkedPaneelit') || '{}');
    if (checkedPaneelit[`${jobNumber}-${itemName}`]) {
        showToast('Tuote on jo merkitty paneelit-checkpointilla.', 'warning');
        return;
    }

    const itemKey = `${jobNumber}||${itemName}`;
    selectedPaneeliPdfItems[itemKey] = !selectedPaneeliPdfItems[itemKey];

    if (!selectedPaneeliPdfItems[itemKey]) {
        delete selectedPaneeliPdfItems[itemKey];
    }

    loadMittatView();
}

function collectCombinedPaneeliRows(jobNumber, selectedItemNames) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const jobData = mittatData[jobNumber] || {};
    const grouped = {};

    selectedItemNames.forEach((itemName) => {
        const itemData = jobData[itemName];
        if (!itemData || !Array.isArray(itemData.data)) return;

        const paneeliSections = itemData.data.filter((section) => isPaneelitSectionTitle(section.title));
        if (paneeliSections.length === 0) return;

        paneeliSections.forEach((section) => {
            if (!Array.isArray(section.items)) return;
            section.items.forEach((resultItem) => {
                const parsed = parsePaneeliRow(resultItem);
                if (!parsed) return;
                const lengthKey = String(parsed.length);
                grouped[lengthKey] = (grouped[lengthKey] || 0) + parsed.count;
            });
        });
    });

    return grouped;
}

async function generatePaneeliSummaryPdf(jobNumber, groupedRows) {
    const { jsPDF } = window.jspdf || {};
    if (!jsPDF) {
        throw new Error('jsPDF ei ole saatavilla.');
    }

    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const dateText = formatFinnishDate(new Date());
    const textScale = 2.2;
    const rowsScale = 1.4;
    const scaled = (value) => value * textScale;
    let y = scaled(24);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(scaled(22));
    doc.text('PANEELIT', pageWidth / 2, y, { align: 'center' });
    y += scaled(11);

    doc.setFontSize(scaled(12));
    doc.text(`TYÖNRO: ${jobNumber}`, 20, y);
    y += scaled(9);
    doc.text(`PVM: ${dateText}`, pageWidth - 20, y, { align: 'right' });
    y += scaled(9);

    const lengths = Object.keys(groupedRows).sort((a, b) => {
        const aNum = Number(a);
        const bNum = Number(b);
        if (Number.isFinite(aNum) && Number.isFinite(bNum)) {
            return bNum - aNum;
        }
        return sortByFinnishNumberString(a, b);
    });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(scaled(12 * rowsScale));
    lengths.forEach((lengthKey) => {
        if (y > pageHeight - scaled(20)) {
            doc.addPage();
            y = scaled(20);
        }
        const count = groupedRows[lengthKey];
        const lengthText = Number.isFinite(Number(lengthKey))
            ? String(Number(lengthKey))
            : lengthKey;
        doc.text(`${lengthText} x ${count}`, 28, y);
        y += scaled(9.8);
    });

    const cleanJob = String(jobNumber).replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanDate = dateText.replace(/\./g, '-');
    doc.save(`paneelit_${cleanJob}_${cleanDate}.pdf`);
}

async function downloadPaneeliSummaryPdf(jobNumber) {
    if (!isPaneeliPdfMode || !jobNumber) {
        showToast('Valitse ensin työnumero.', 'warning');
        return;
    }

    const selectedItemNames = Object.keys(selectedPaneeliPdfItems)
        .filter((key) => key.startsWith(`${jobNumber}||`) && selectedPaneeliPdfItems[key])
        .map((key) => key.split('||')[1]);

    if (selectedItemNames.length === 0) {
        showToast('Valitse vähintään yksi tuote.', 'warning');
        return;
    }

    const groupedRows = collectCombinedPaneeliRows(jobNumber, selectedItemNames);
    if (Object.keys(groupedRows).length === 0) {
        showToast('Valituista tuotteista ei löytynyt paneeleita.', 'warning');
        return;
    }

    try {
        await generatePaneeliSummaryPdf(jobNumber, groupedRows);

        const checkedPaneelit = JSON.parse(localStorage.getItem('checkedPaneelit') || '{}');
        selectedItemNames.forEach((itemName) => {
            checkedPaneelit[`${jobNumber}-${itemName}`] = true;
        });
        localStorage.setItem('checkedPaneelit', JSON.stringify(checkedPaneelit));
        dualWriteMitatState(jobNumber);

        isPaneeliPdfMode = false;
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
        const mittatView = document.getElementById('mittatView');
        if (mittatView && !mittatView.classList.contains('d-none')) {
            loadMittatView();
        }
        showToast('Paneelit PDF ladattu. Paneelit merkitty.', 'success');
    } catch (error) {
        console.error('❌ Paneelit PDF -luonti epäonnistui:', error);
        showToast('Paneelit PDF -luonti epäonnistui.', 'error');
    }
}

async function loadImageAsDataUrl(imagePath) {
    const response = await fetch(imagePath);
    if (!response.ok) {
        throw new Error(`Kuvan lataus epäonnistui: ${imagePath}`);
    }

    const blob = await response.blob();
    return await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

function packingInstallQrDataUrl(text) {
    if (typeof window.QRCode !== 'function') {
        throw new Error('QR-kirjasto ei ole saatavilla.');
    }
    const host = document.createElement('div');
    host.style.position = 'fixed';
    host.style.left = '-10000px';
    document.body.appendChild(host);
    try {
        const options = { text: String(text), width: 600, height: 600 };
        if (window.QRCode.CorrectLevel) options.correctLevel = window.QRCode.CorrectLevel.M;
        new window.QRCode(host, options);
        const canvas = host.querySelector('canvas');
        if (canvas) return canvas.toDataURL('image/png');
        const image = host.querySelector('img');
        if (image && image.src) return image.src;
        throw new Error('QR-koodia ei voitu piirtää.');
    } finally {
        host.remove();
    }
}

async function generatePackingListPdf(jobNumber, selectedItemNames, packerName, packageNumber) {
    const { jsPDF } = window.jspdf || {};
    if (!jsPDF) {
        throw new Error('jsPDF ei ole saatavilla.');
    }

    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const dateText = formatFinnishDate(new Date());

    const rowLeftX = 24;
    const rowRightX = 188;
    const rowHeight = 16;
    const itemRowFontSize = 22.4; // 20% smaller than previous 28
    const bottomReserve = 55;
    let rowY = 95;

    // Resolve image paths relative to current page so they work on localhost and GitHub Pages.
    const logoPath = new URL('assets/packing-logo.png', window.location.href).toString();
    const qrPath = new URL('assets/packing-qr.png', window.location.href).toString();

    // Shared page header block
    const drawHeader = () => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(36);
        doc.text('PAKKAUSLUETTELO', pageWidth / 2, 30, { align: 'center' });

        const infoFontSize = 16.8; // 30% smaller than previous 24
        doc.setFontSize(infoFontSize);
        doc.text('PAKKAUSPVM:', 22, 58);
        doc.text('PAKKAAJA:', 84, 58);
        doc.text('TYÖNRO:', 145, 58);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(infoFontSize);
        doc.text(dateText, 22, 75);
        doc.text(packerName, 84, 75);
        doc.text(jobNumber, 145, 75);
    };

    drawHeader();

    const sortedItems = [...selectedItemNames].sort((a, b) =>
        a.localeCompare(b, 'fi', { numeric: true, sensitivity: 'base' })
    );

    const kplPattern = /^(.*?)\s*\(\d+\.\)$/;
    const grouped = [];
    const groupedMap = {};
    sortedItems.forEach((name) => {
        const match = name.match(kplPattern);
        const baseName = match ? match[1].trim() : name;
        if (groupedMap[baseName] !== undefined) {
            grouped[groupedMap[baseName]].count++;
        } else {
            groupedMap[baseName] = grouped.length;
            grouped.push({ name: baseName, count: 1 });
        }
    });

    grouped.forEach(({ name, count }) => {
        if (rowY > pageHeight - bottomReserve) {
            doc.addPage();
            rowY = 30;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(itemRowFontSize);
        doc.text(name.toUpperCase(), rowLeftX, rowY);
        doc.text(`${count} KPL`, rowRightX, rowY, { align: 'right' });
        rowY += rowHeight;
    });

    const koeJob = String(jobNumber || '').trim().startsWith('#');
    const logoDataUrl = await loadImageAsDataUrl(logoPath);
    const logoWidth = 45;
    const logoHeight = 22;
    const imagesY = pageHeight - 40;

    doc.addImage(logoDataUrl, 'PNG', 38, imagesY, logoWidth, logoHeight);
    if (!koeJob) {
        const qrDataUrl = await loadImageAsDataUrl(qrPath);
        const qrSize = 35;
        doc.addImage(qrDataUrl, 'PNG', pageWidth - 38 - qrSize, imagesY - 6, qrSize, qrSize);
    }

    if (koeJob) {
        doc.addPage();
        const labelPageWidth = doc.internal.pageSize.getWidth();
        const labelPageHeight = doc.internal.pageSize.getHeight();
        const link = 'https://harro300.github.io/harrithemaster/asennus.html'
            + '?tyo=' + encodeURIComponent(String(jobNumber).trim())
            + '&paketti=' + encodeURIComponent(String(packageNumber));
        const installQr = packingInstallQrDataUrl(link);
        const qrSize = 90;
        const gapMm = 8;
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 0, 0);
        doc.setFontSize(48);
        const titleDim = doc.getTextDimensions('PAKETTI');
        doc.setFontSize(80);
        const numDim = doc.getTextDimensions(String(packageNumber));
        const blockHeight = titleDim.h + gapMm + numDim.h + gapMm + qrSize;
        let textY = (labelPageHeight - blockHeight) / 2 + titleDim.h;
        doc.setFontSize(48);
        doc.text('PAKETTI', labelPageWidth / 2, textY, { align: 'center' });
        textY += gapMm + numDim.h;
        doc.setFontSize(80);
        doc.text(String(packageNumber), labelPageWidth / 2, textY, { align: 'center' });
        doc.addImage(installQr, 'PNG', (labelPageWidth - qrSize) / 2, textY + gapMm, qrSize, qrSize);
    } else {
        doc.addPage('a4', 'l');
        const labelPageWidth = doc.internal.pageSize.getWidth();
        const labelPageHeight = doc.internal.pageSize.getHeight();
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(0, 0, 0);

        const gapMm = 12;
        doc.setFontSize(120);
        const titleDim = doc.getTextDimensions('PAKETTI');
        doc.setFontSize(200);
        const numDim = doc.getTextDimensions(String(packageNumber));
        const titleBaselineY = (labelPageHeight + titleDim.h - gapMm - numDim.h) / 2;
        const numberBaselineY = titleBaselineY + gapMm + numDim.h;

        doc.setFontSize(120);
        doc.text('PAKETTI', labelPageWidth / 2, titleBaselineY, { align: 'center' });
        doc.setFontSize(200);
        doc.text(String(packageNumber), labelPageWidth / 2, numberBaselineY, { align: 'center' });
    }

    const cleanJob = String(jobNumber).replace(/[^a-zA-Z0-9_-]/g, '_');
    const cleanDate = dateText.replace(/\./g, '-');
    doc.save(`pakkausluettelo_${cleanJob}_${cleanDate}.pdf`);
}

function maxPackageNumberInPayload(payload) {
    let max = 0;
    Object.values((payload && payload.checks && payload.checks.packageNumbers) || {}).forEach((value) => {
        const number = Number(value);
        if (Number.isFinite(number) && number > max) max = number;
    });
    Object.keys((payload && payload.packedTimestamps) || {}).forEach((key) => {
        const number = Number(key);
        if (Number.isFinite(number) && number > max) max = number;
    });
    return max;
}

async function nextPackageNumberForJob(jobNumber) {
    const packedPackageNumbers = JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}');
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const localNumbers = Object.entries(packedPackageNumbers)
        .filter(([key, value]) => key.startsWith(`${jobNumber}-`) && Number(value) > 0)
        .map(([, value]) => Number(value));
    let max = localNumbers.length > 0 ? Math.max(...localNumbers) : 0;
    const localNames = new Set(Object.keys(mittatData[jobNumber] || {}));
    const row = paketitIndexJobs.find((job) => String(job.jobNumber) === String(jobNumber));
    const missingArchive = !!(row && Array.isArray(row.itemNames)
        && row.itemNames.some((name) => !localNames.has(name)));
    if (missingArchive) {
        const payload = await fetchPaketitJobPayload(jobNumber);
        max = Math.max(max, maxPackageNumberInPayload(payload));
    }
    return max + 1;
}

async function downloadPackingList(jobNumber) {
    if (!isPackingListMode || !jobNumber) {
        showToast('Valitse ensin työnumero.', 'warning');
        return;
    }

    const selectedItemNames = Object.keys(selectedPackingItems)
        .filter((key) => key.startsWith(`${jobNumber}||`) && selectedPackingItems[key])
        .map((key) => key.split('||')[1]);

    if (selectedItemNames.length === 0) {
        showToast('Valitse vähintään yksi ovi pakkausluetteloon.', 'warning');
        return;
    }

    const selectedPacker = selectedKokoonpanijaId
        ? getKokoonpanijat().find((user) => user.id === selectedKokoonpanijaId)
        : null;
    let packerName = selectedPacker ? String(selectedPacker.name || '').trim() : '';
    if (!packerName) {
        const packerNameInput = window.prompt('Anna pakkaajan nimi:');
        if (packerNameInput === null) {
            showToast('Pakkausluettelon luonti peruttu.', 'info');
            return;
        }
        packerName = packerNameInput.trim();
        if (!packerName) {
            showToast('Anna pakkaajan nimi.', 'warning');
            return;
        }
    }

    try {
        const nextPackageNumber = await nextPackageNumberForJob(jobNumber);
        await generatePackingListPdf(jobNumber, selectedItemNames, packerName, nextPackageNumber);

        const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
        const packedPackageNumbers = JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}');

        selectedItemNames.forEach((itemName) => {
            const checkKey = `${jobNumber}-${itemName}`;
            packedMitat[checkKey] = true;
            packedPackageNumbers[checkKey] = nextPackageNumber;
        });
        localStorage.setItem('packedMitat', JSON.stringify(packedMitat));
        localStorage.setItem('packedPackageNumbers', JSON.stringify(packedPackageNumbers));
        const packedTimestamps = JSON.parse(localStorage.getItem('packedTimestamps') || '{}');
        packedTimestamps[`${jobNumber}-${nextPackageNumber}`] = new Date().toISOString();
        localStorage.setItem('packedTimestamps', JSON.stringify(packedTimestamps));
        dualWriteMitatState(jobNumber);
        if (isKuormaKoeJob(jobNumber)) void syncKoePaketitIndexFromLocal(jobNumber);
        isPackingListMode = false;
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
        const mittatView = document.getElementById('mittatView');
        const paketitView = document.getElementById('paketitView');
        if (mittatView && !mittatView.classList.contains('d-none')) {
            loadMittatView();
        }
        if (paketitView && !paketitView.classList.contains('d-none')) {
            loadPaketitView();
        }
        showToast('Pakkausluettelo ladattu.', 'success');
    } catch (error) {
        console.error('❌ Pakkausluettelon PDF-luonti epäonnistui:', error);
        showToast('Pakkausluettelon luonti epäonnistui.', 'error');
    }
}

async function downloadPackingListForItems(jobNumber, itemNames) {
    const names = (Array.isArray(itemNames) ? itemNames : []).map((name) => String(name || '')).filter(Boolean);
    if (!names.length) {
        showToast('Valitse vähintään yksi ovi pakkausluetteloon.', 'warning');
        return false;
    }
    const packedBefore = readJsonMap('packedMitat');
    isPackingListMode = true;
    selectedPackingJobNumber = jobNumber;
    selectedPackingItems = {};
    names.forEach((itemName) => {
        selectedPackingItems[`${jobNumber}||${itemName}`] = true;
    });
    try {
        await downloadPackingList(jobNumber);
    } finally {
        clearPackingListMode();
    }
    const packedAfter = readJsonMap('packedMitat');
    return names.some((itemName) => {
        const key = `${jobNumber}-${itemName}`;
        return !!packedAfter[key] && !packedBefore[key];
    });
}

function cloneMitatItem(jobNumber, itemName, btn) {
    const menu = btn.closest('.dropdown-menu');
    const countInput = menu?.querySelector('.clone-count-input');
    const count = Math.max(1, Math.min(99, parseInt(countInput?.value) || 1));

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const source = mittatData[jobNumber]?.[itemName];
    if (!source) {
        showToast('Alkuperäistä mittaa ei löytynyt.', 'warning');
        return;
    }

    const suffixPattern = /^(.*?)\s*\((\d+)\.\)$/;
    const baseMatch = itemName.match(suffixPattern);
    const baseName = baseMatch ? baseMatch[1].trim() : itemName;

    const usedNumbers = new Set();
    Object.keys(mittatData[jobNumber] || {}).forEach(name => {
        const m = name.match(suffixPattern);
        if (m && m[1].trim() === baseName) {
            usedNumbers.add(parseInt(m[2]));
        } else if (name === baseName) {
            usedNumbers.add(1);
        }
    });
    const next = (usedNumbers.size > 0 ? Math.max(...usedNumbers) : 0) + 1;

    for (let i = 0; i < count; i++) {
        const newName = `${baseName} (${next + i}.)`;
        const copy = JSON.parse(JSON.stringify(source));
        copy.timestamp = new Date().toISOString();
        mittatData[jobNumber][newName] = copy;
    }

    localStorage.setItem('mittatData', JSON.stringify(mittatData));
    dualWriteMitatState(jobNumber);

    const dropdownToggle = menu?.previousElementSibling;
    if (dropdownToggle && window.bootstrap?.Dropdown) {
        const instance = bootstrap.Dropdown.getInstance(dropdownToggle);
        if (instance) instance.hide();
    }

    loadMittatView();
    showToast(`Luotu ${count} kpl kopio${count === 1 ? '' : 'ita'}: ${baseName}`, 'success');
}

function renameMitatItem(jobNumber, itemName, btn) {
    const newName = prompt('Anna uusi nimi:', itemName);
    if (!newName || newName.trim() === itemName) return;
    const trimmedName = newName.trim();

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    if (!mittatData[jobNumber]?.[itemName]) {
        showToast('Mittaa ei löydetty.', 'warning');
        return;
    }
    if (mittatData[jobNumber][trimmedName]) {
        showToast(`Nimi "${trimmedName}" on jo käytössä.`, 'warning');
        return;
    }

    mittatData[jobNumber][trimmedName] = mittatData[jobNumber][itemName];
    delete mittatData[jobNumber][itemName];
    localStorage.setItem('mittatData', JSON.stringify(mittatData));

    const oldKey = `${jobNumber}-${itemName}`;
    const newKey = `${jobNumber}-${trimmedName}`;
    ['checkedMitat', 'checkedKulmalistat', 'checkedPaneelit', 'checkedSahattu', 'checkedHitsattu', 'checkedMaalattu', 'doneMitat', 'packedMitat', 'packedPackageNumbers', 'sahaKarryt', 'hiddenMitatItems', 'itemBlocks'].forEach(storeKey => {
        const obj = JSON.parse(localStorage.getItem(storeKey) || '{}');
        if (oldKey in obj) {
            obj[newKey] = obj[oldKey];
            delete obj[oldKey];
            localStorage.setItem(storeKey, JSON.stringify(obj));
        }
    });
    remapLapivientiItemKey(oldKey, newKey, jobNumber);

    const notes = JSON.parse(localStorage.getItem('mittatNotes') || '{}');
    const oldNoteKey = `item-${jobNumber}-${itemName}`;
    const newNoteKey = `item-${jobNumber}-${trimmedName}`;
    if (oldNoteKey in notes) {
        notes[newNoteKey] = notes[oldNoteKey];
        delete notes[oldNoteKey];
        localStorage.setItem('mittatNotes', JSON.stringify(notes));
    }

    dualWriteMitatState(jobNumber);
    syncMitatInputsToFirestore(jobNumber);
    void renameArkGradusName(jobNumber, itemName, trimmedName).then(() => {
        if (!isKuormaKoeJob(jobNumber) && !isKoePakettiJob(jobNumber)) return;
        arkPackageNamesWritten.delete(jobNumber);
        return syncArkPackageNames(jobNumber, packedItemsForArkPackages(jobNumber));
    });

    const menu = btn.closest('.dropdown-menu');
    const dropdownToggle = menu?.previousElementSibling;
    if (dropdownToggle && window.bootstrap?.Dropdown) {
        const instance = bootstrap.Dropdown.getInstance(dropdownToggle);
        if (instance) instance.hide();
    }

    loadMittatView();
    showToast(`Nimi muutettu: "${trimmedName}"`, 'success');
}

function remapSelectedJobItemKeys(map, oldJobNumber, newJobNumber) {
    const oldPrefix = `${oldJobNumber}||`;
    Object.keys(map).forEach((key) => {
        if (!key.startsWith(oldPrefix)) return;
        const itemName = key.slice(oldPrefix.length);
        map[`${newJobNumber}||${itemName}`] = map[key];
        delete map[key];
    });
}

async function renameMitatJob(jobNumber, btn) {
    const newJobNumber = prompt('Anna uusi työnumero:', jobNumber);
    if (!newJobNumber || newJobNumber.trim() === jobNumber) return;
    const trimmed = newJobNumber.trim();

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    if (!mittatData[jobNumber]) {
        showToast('Työtä ei löydetty.', 'warning');
        return;
    }
    if (mittatData[trimmed]) {
        showToast(`Työnumero "${trimmed}" on jo käytössä.`, 'warning');
        return;
    }

    const itemNames = Object.keys(mittatData[jobNumber]);
    mittatData[trimmed] = mittatData[jobNumber];
    delete mittatData[jobNumber];
    localStorage.setItem('mittatData', JSON.stringify(mittatData));

    ['checkedMitat', 'checkedKulmalistat', 'checkedPaneelit', 'checkedSahattu', 'checkedHitsattu', 'checkedMaalattu', 'doneMitat', 'packedMitat', 'packedPackageNumbers', 'sahaKarryt', 'hiddenMitatItems', 'itemBlocks'].forEach((storeKey) => {
        const obj = JSON.parse(localStorage.getItem(storeKey) || '{}');
        let changed = false;
        itemNames.forEach((itemName) => {
            const oldKey = `${jobNumber}-${itemName}`;
            if (!(oldKey in obj)) return;
            obj[`${trimmed}-${itemName}`] = obj[oldKey];
            delete obj[oldKey];
            changed = true;
        });
        if (changed) localStorage.setItem(storeKey, JSON.stringify(obj));
    });

    const notes = JSON.parse(localStorage.getItem('mittatNotes') || '{}');
    let notesChanged = false;
    const oldJobNoteKey = `job-${jobNumber}`;
    if (oldJobNoteKey in notes) {
        notes[`job-${trimmed}`] = notes[oldJobNoteKey];
        delete notes[oldJobNoteKey];
        notesChanged = true;
    }
    itemNames.forEach((itemName) => {
        const oldNoteKey = `item-${jobNumber}-${itemName}`;
        if (!(oldNoteKey in notes)) return;
        notes[`item-${trimmed}-${itemName}`] = notes[oldNoteKey];
        delete notes[oldNoteKey];
        notesChanged = true;
    });
    if (notesChanged) localStorage.setItem('mittatNotes', JSON.stringify(notes));

    const jobBlocks = JSON.parse(localStorage.getItem('jobBlocks') || '{}');
    if (jobNumber in jobBlocks) {
        jobBlocks[trimmed] = jobBlocks[jobNumber];
        delete jobBlocks[jobNumber];
        localStorage.setItem('jobBlocks', JSON.stringify(jobBlocks));
    }
    const jobShipDates = JSON.parse(localStorage.getItem('jobShipDates') || '{}');
    if (jobNumber in jobShipDates) {
        jobShipDates[trimmed] = jobShipDates[jobNumber];
        delete jobShipDates[jobNumber];
        localStorage.setItem('jobShipDates', JSON.stringify(jobShipDates));
    }
    remapJobTekijat(jobNumber, trimmed);
    remapLapivientiJob(jobNumber, trimmed, itemNames);

    const packedTimestamps = JSON.parse(localStorage.getItem('packedTimestamps') || '{}');
    const oldTsPrefix = `${jobNumber}-`;
    let timestampsChanged = false;
    Object.keys(packedTimestamps).forEach((key) => {
        if (!key.startsWith(oldTsPrefix)) return;
        const suffix = key.slice(oldTsPrefix.length);
        if (!/^\d+$/.test(suffix)) return;
        packedTimestamps[`${trimmed}-${suffix}`] = packedTimestamps[key];
        delete packedTimestamps[key];
        timestampsChanged = true;
    });
    if (timestampsChanged) localStorage.setItem('packedTimestamps', JSON.stringify(packedTimestamps));

    remapMitatJobViewFilter(jobNumber, trimmed);
    selectedMitatJobNumber = trimmed;
    loadMittatView();

    let renamedOk = false;
    try {
        renamedOk = await syncMitatJobRenameToFirestore(jobNumber, trimmed);
    } finally {
        const menu = btn?.closest('.dropdown-menu');
        const dropdownToggle = menu?.previousElementSibling;
        if (dropdownToggle && window.bootstrap?.Dropdown) {
            const instance = bootstrap.Dropdown.getInstance(dropdownToggle);
            if (instance) instance.hide();
        }

        if (selectedMitatJobNumber === jobNumber) selectedMitatJobNumber = trimmed;
        if (selectedPackingJobNumber === jobNumber) selectedPackingJobNumber = trimmed;
        if (selectedLasilistaPdfJobNumber === jobNumber) selectedLasilistaPdfJobNumber = trimmed;
        if (selectedKulmalistaPdfJobNumber === jobNumber) selectedKulmalistaPdfJobNumber = trimmed;
        if (selectedPaneeliPdfJobNumber === jobNumber) selectedPaneeliPdfJobNumber = trimmed;
        if (selectedBlockJobNumber === jobNumber) selectedBlockJobNumber = trimmed;
        if (pendingJobBlocksJobNumber === jobNumber) pendingJobBlocksJobNumber = trimmed;
        if (pendingTekijaJobNumber === jobNumber) pendingTekijaJobNumber = trimmed;
        remapSelectedJobItemKeys(selectedPackingItems, jobNumber, trimmed);
        remapSelectedJobItemKeys(selectedLasilistaPdfItems, jobNumber, trimmed);
        remapSelectedJobItemKeys(selectedKulmalistaPdfItems, jobNumber, trimmed);
        remapSelectedJobItemKeys(selectedPaneeliPdfItems, jobNumber, trimmed);
        remapSelectedJobItemKeys(selectedBlockItems, jobNumber, trimmed);

        loadMittatView();
        const paketitView = document.getElementById('paketitView');
        if (paketitView && !paketitView.classList.contains('d-none')) {
            loadPaketitView();
        }
    }
    if (renamedOk) {
        showToast(`Työnumero muutettu: "${trimmed}"`, 'success');
    } else {
        showToast('Työnumeron synkka epäonnistui. Tarkista yhteys ja yritä uudelleen.', 'warning');
    }
}

function showJobDetails(jobNumber, btn) {
    const menu = btn?.closest('.dropdown-menu');
    const dropdownToggle = menu?.previousElementSibling;
    if (dropdownToggle && window.bootstrap?.Dropdown) {
        bootstrap.Dropdown.getInstance(dropdownToggle)?.hide();
    }

    const titleEl = document.getElementById('jobDetailsTitle');
    if (titleEl) titleEl.textContent = `Työ ${jobNumber}`;
    const bodyEl = document.getElementById('jobDetailsBody');
    if (bodyEl) bodyEl.innerHTML = buildTuotantoContentSummary(jobNumber);

    const modalEl = document.getElementById('jobDetailsModal');
    if (modalEl && window.bootstrap?.Modal) {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

function getCalculatorLabel(type) {
    const labels = {
        'janisol-kayntiovi': 'Janisol Käyntiovi',
        'janisol-pariovi': 'Janisol Pariovi',
        'economy-kayntiovi': 'Economy Käyntiovi',
        'economy-pariovi': 'Economy Pariovi',
        'janisol-ikkuna': 'Janisol Ikkuna',
        'economy-ikkuna': 'Economy Ikkuna',
        'verkko-ovi': 'Verkko-ovi',
        'verkko-seina': 'Verkkoseinä'
    };
    return labels[type] || type || '—';
}

function calculatorLabelWithPanel(type, inputs) {
    const label = getCalculatorLabel(type);
    if (inputs && inputs.pystypaneliEnabled) return `${label} (pystypaneli)`;
    return label;
}

function itemUsesPystypaneli(item, history, singleInputs) {
    if (singleInputs?.pystypaneliEnabled || item?.inputs?.pystypaneliEnabled) return true;
    return Array.isArray(history) && history.some(entry => entry?.pystypaneliEnabled);
}

function buildInputsRows(inputs, isWindow, isPariovi) {
    if (!inputs) return [];
    const isVerkko = isVerkkoCalculatorType(inputs.calculator);
    const rows = [];
    if (!isVerkko) {
        rows.push({ label: 'Kaavasetti', value: inputs.formulaSet === 'default' ? 'Default Kaavat' : (inputs.formulaSet || 'default') });
    }
    if (isVerkko) {
        const isVerkkoSeina = inputs.calculator === 'verkko-seina';
        const paneHeights = inputs.paneHeights || [];
        const paneWidths = inputs.paneWidths || [];
        const paneCount = Math.max(
            Number(inputs.paneCount) || 0,
            paneHeights.length,
            isVerkkoSeina ? paneWidths.length : 0
        ) || 1;
        rows.push({ label: 'Ruutujen määrä', value: String(inputs.paneCount ?? paneCount) });
        if (isVerkkoSeina && paneCount > 1) {
            for (let i = 0; i < paneCount; i++) {
                const w = paneWidths[i] || '—';
                const h = paneHeights[i] || '—';
                rows.push({
                    label: `Ruutu ${i + 1}`,
                    value: `${w} × ${h} mm (L × K)`
                });
            }
        } else {
            rows.push({ label: 'Leveys (mm)', value: inputs.mainDoorWidth || paneWidths[0] || '—' });
            paneHeights.forEach((h, i) => {
                const lbl = paneHeights.length > 1 ? `Ruutu ${i + 1} korkeus (mm)` : 'Ruudun korkeus (mm)';
                rows.push({ label: lbl, value: h || '—' });
            });
        }
        return rows;
    }
    if (!isWindow) {
        const gapText = inputs.gapOption === 'saneeraus'
            ? 'Saneerauskynnys'
            : `${inputs.gapOption} mm rako`;
        rows.push({ label: 'Rako-asetus', value: gapText });
        rows.push({ label: 'Potkupelti', value: inputs.kickPlateEnabled ? 'Päällä' : 'Pois' });
        rows.push({ label: 'Tiivistekynnys', value: inputs.sealThresholdEnabled ? 'Päällä' : 'Pois' });
        rows.push({ label: 'Umpiovi', value: inputs.umpioviEnabled ? 'Päällä' : 'Pois' });
        if (isPariovi) {
            rows.push({ label: 'Umpivasikka', value: inputs.umpivasikkaEnabled ? 'Päällä' : 'Pois' });
        }
        if (inputs.pystypaneliEnabled) {
            rows.push({ label: 'Pystypanelilaskin', value: 'Päällä' });
            rows.push({
                label: 'Panelin peittoväli',
                value: inputs.pystypaneliY ? `${inputs.pystypaneliY} mm` : '—'
            });
        }
    } else {
        rows.push({ label: 'Potkupelti', value: inputs.kickPlateEnabled ? 'Päällä' : 'Pois' });
        rows.push({ label: 'Ruutujen määrä', value: String(inputs.paneCount ?? '—') });
    }
    if (!isWindow) {
        const paneCount = inputs.paneHeights?.length || 0;
        if (paneCount > 1) {
            rows.push({ label: 'Ruutujen määrä', value: String(paneCount) });
        }
        if (isPariovi && inputs.sideDoorWidth) {
            rows.push({ label: 'Lisäoven leveys', value: `${inputs.sideDoorWidth} mm` });
        }
        for (let i = 0; i < paneCount; i++) {
            const w = inputs.mainDoorWidth || '—';
            const h = inputs.paneHeights[i] || '—';
            rows.push({
                label: paneCount > 1 ? `Ruutu ${i + 1}` : 'Ruutu',
                value: `${w} × ${h} mm (L × K)`
            });
        }
        if (inputs.kickPlateEnabled && inputs.kickPlateHeight) {
            rows.push({ label: 'Potkupellin oletuskorkeus', value: `${inputs.kickPlateHeight} mm` });
        }
    } else {
        if (inputs.kickPlateEnabled && inputs.kickPlateHeight) {
            rows.push({ label: 'Potkupellin oletuskorkeus', value: `${inputs.kickPlateHeight} mm` });
        }
        const count = Math.max(inputs.paneHeights?.length || 0, inputs.paneWidths?.length || 0);
        for (let i = 0; i < count; i++) {
            const h = inputs.paneHeights?.[i] || '—';
            const w = inputs.paneWidths?.[i] || (isWindow ? (inputs.mainDoorWidth || '—') : '—');
            rows.push({
                label: count > 1 ? `Ruutu ${i + 1}` : 'Ruutu',
                value: `${w} × ${h} mm (L × K)`
            });
        }
    }
    return rows;
}

function renderInputsRows(rows) {
    return rows.map(r => {
        const safeLabel = String(r.label ?? '').replace(/[<>]/g, '');
        const safeValue = String(r.value ?? '').replace(/[<>]/g, '');
        return `<div class="mitat-inputs-row"><span class="mitat-inputs-label">${safeLabel}</span><span class="mitat-inputs-value">${safeValue}</span></div>`;
    }).join('');
}

// ============================================
// INPUTS EDIT — recalculate & save
// ============================================

function formatResultToData(result, calc, settingsSnap) {
    const data = [];
    if (isVerkkoCalculatorType(calc)) {
        const combined = combineKulmalistat(result.kulmalistat || []);
        if (combined.length > 0) {
            data.push({ title: 'Kulmalistat', items: combined.map(v => ({ label: v, value: '' })) });
        }
        return data;
    }
    const isWindow = calc.includes('ikkuna');
    const isUmpiovi = !isWindow && settingsSnap.umpioviEnabled;
    const panelOn = !!(settingsSnap.pystypaneliEnabled ?? pystypaneliEnabled);
    if (!isUmpiovi && !panelOn) {
        const combined = combineResults(result.lasilista || []);
        if (combined.length > 0)
            data.push({ title: 'Lasilista', items: combined.map(v => ({ label: v, value: '' })) });
    }
    if (!isUmpiovi && settingsSnap.kickPlateEnabled && (result.uretaani || []).length > 0)
        data.push({ title: 'Uretaani', items: result.uretaani.map(v => ({ label: v, value: '' })) });
    if (settingsSnap.kickPlateEnabled && (result.potkupelti || []).length > 0)
        data.push({ title: 'Potkupelti', items: result.potkupelti.map(v => ({ label: v, value: '' })) });
    if (!isWindow && (isUmpiovi || !settingsSnap.sealThresholdEnabled) && (result.harjalista || []).length > 0)
        data.push({ title: 'Harjalista', items: result.harjalista.map(v => ({ label: String(v), value: '' })) });
    if (panelOn) {
        const panelOpts = {
            calculator: calc,
            pystypaneliY: settingsSnap.pystypaneliY,
            umpioviEnabled: settingsSnap.umpioviEnabled,
            kickPlateEnabled: settingsSnap.kickPlateEnabled
        };
        if (settingsSnap.mainDoorWidth != null) {
            panelOpts.mainWidth = parseFloat(settingsSnap.mainDoorWidth) || 0;
            panelOpts.sideWidth = parseFloat(settingsSnap.sideDoorWidth) || 0;
            panelOpts.kickHeight = parseFloat(settingsSnap.kickPlateHeight) || 0;
            panelOpts.paneHeights = settingsSnap.paneHeights;
        }
        const panelSection = buildPystypaneliDataItems(panelOpts);
        if (panelSection) data.push(panelSection);
    }
    return data;
}

function recalculateFromInputs(inputs) {
    const savedSettings = { ...settings };
    const savedFormula = localStorage.getItem('activeFormulaSet');
    const savedPanel = pystypaneliEnabled;
    const savedCalc = currentCalculator;
    try {
        pystypaneliEnabled = !!inputs.pystypaneliEnabled;
        if (inputs.calculator) currentCalculator = inputs.calculator;
        Object.assign(settings, {
            gapOption: inputs.gapOption,
            paneCount: inputs.paneCount || 1,
            kickPlateEnabled: !!inputs.kickPlateEnabled,
            sealThresholdEnabled: !!inputs.sealThresholdEnabled,
            umpioviEnabled: !!inputs.umpioviEnabled,
            umpivasikkaEnabled: !!inputs.umpivasikkaEnabled
        });
        localStorage.setItem('activeFormulaSet', inputs.formulaSet || 'default');
        const c = inputs.calculator || '';
        const w = parseInt(inputs.mainDoorWidth) || 0;
        const s = parseInt(inputs.sideDoorWidth) || 0;
        const k = parseInt(inputs.kickPlateHeight) || 0;
        const ph = (inputs.paneHeights || []).map(v => parseInt(v) || 0);
        const pw = (inputs.paneWidths || []).map(v => parseInt(v) || 0);
        const umpi = settings.umpioviEnabled;
        let result;
        if      (c === 'economy-kayntiovi') result = umpi ? calculateUmpioviResults(w, 0, k, c) : calculateEconomyKayntiovi(w, k, ph);
        else if (c === 'economy-pariovi')   result = umpi ? calculateUmpioviResults(w, s, k, c) : calculateEconomyPariovi(w, s, k, ph);
        else if (c === 'janisol-kayntiovi') result = umpi ? calculateUmpioviResults(w, 0, k, c) : calculateJanisolKayntiovi(w, k, ph);
        else if (c === 'janisol-pariovi')   result = umpi ? calculateUmpioviResults(w, s, k, c) : calculateJanisolPariovi(w, s, k, ph);
        else if (c === 'economy-ikkuna')    result = calculateEconomyIkkuna(pw.length ? pw : [w], ph, k, !!inputs.yhdistettyLeveys);
        else if (c === 'janisol-ikkuna')    result = calculateJanisolIkkuna(pw.length ? pw : [w], ph, k, !!inputs.yhdistettyLeveys);
        else if (c === 'verkko-ovi') result = calculateVerkko(w, ph, null, c);
        else if (c === 'verkko-seina') result = calculateVerkko(w, ph, pw.length ? pw : [w], c);
        else result = { lasilista: [], uretaani: [], potkupelti: [], harjalista: [] };
        return formatResultToData(result, c, {
            ...settings,
            pystypaneliEnabled: !!inputs.pystypaneliEnabled,
            pystypaneliY: inputs.pystypaneliY,
            mainDoorWidth: w,
            sideDoorWidth: s,
            kickPlateHeight: k,
            paneHeights: ph
        });
    } finally {
        pystypaneliEnabled = savedPanel;
        currentCalculator = savedCalc;
        Object.assign(settings, savedSettings);
        savedFormula !== null
            ? localStorage.setItem('activeFormulaSet', savedFormula)
            : localStorage.removeItem('activeFormulaSet');
    }
}

function mergeDataArrays(dataArrays) {
    if (!dataArrays || dataArrays.length === 0) return [];
    if (dataArrays.length === 1) return dataArrays[0];
    let merged = JSON.parse(JSON.stringify(dataArrays[0]));
    for (let i = 1; i < dataArrays.length; i++) {
        (dataArrays[i] || []).forEach(section => {
            const isLasil = isLasilistaSectionTitle(section.title);
            const isKulma = isKulmalistatSectionTitle(section.title);
            const existing = merged.find(s =>
                isLasil ? isLasilistaSectionTitle(s.title)
                    : isKulma ? isKulmalistatSectionTitle(s.title)
                    : s.title === section.title
            );
            if (existing && isLasil)
                existing.items = mergeMeasurementItems(existing.items, section.items);
            else if (existing && isKulma)
                existing.items = mergeKulmalistaItems(existing.items, section.items);
            else if (existing)
                existing.items = existing.items.concat(JSON.parse(JSON.stringify(section.items)));
            else
                merged.push(JSON.parse(JSON.stringify(section)));
        });
    }
    return merged;
}

function buildInputsEditForm(inputs, isWindow, isPariovi, entryIdx, jobNumber, itemName, context = 'mitat') {
    if (!inputs) return '<p class="text-muted small">Syötteitä ei saatavilla muokkaukseen.</p>';
    const safeJob = sanitizeForAttribute(jobNumber);
    const safeItem = sanitizeForAttribute(itemName);
    const isVerkko = isVerkkoCalculatorType(inputs.calculator);

    function editRow(label, controlHtml) {
        return `<div class="mitat-inputs-row mitat-inputs-edit-row">
            <span class="mitat-inputs-label">${label}</span>
            <div class="mitat-inputs-edit-control">${controlHtml}</div>
        </div>`;
    }

    let html = `<div class="mitat-inputs-edit-form" data-entry-idx="${entryIdx}">`;

    if (isVerkko) {
        const isVerkkoSeina = inputs.calculator === 'verkko-seina';
        const paneHeights = inputs.paneHeights || [];
        const paneWidths = inputs.paneWidths || [];
        const paneCount = Math.max(
            Number(inputs.paneCount) || 0,
            paneHeights.length,
            isVerkkoSeina ? paneWidths.length : 0
        ) || 1;
        html += editRow('Ruutujen määrä', `<span class="mitat-inputs-value">${inputs.paneCount || paneCount}</span>`);
        if (isVerkkoSeina && paneCount > 1) {
            for (let i = 0; i < paneCount; i++) {
                const w = paneWidths[i] || '';
                const h = paneHeights[i] || '';
                html += editRow(`Ruutu ${i + 1} (L × K, mm)`,
                    `<span class="d-flex align-items-center gap-1">
                        <input type="number" name="paneWidth_${i}" class="form-control form-control-sm" value="${w}" min="100" style="width:78px">
                        <span class="text-muted">×</span>
                        <input type="number" name="paneHeight_${i}" class="form-control form-control-sm" value="${h}" min="100" style="width:78px">
                    </span>`
                );
            }
        } else {
            const widthMin = isVerkkoSeina ? '100' : '500';
            html += editRow('Leveys (mm)', `<input type="number" name="mainDoorWidth" class="form-control form-control-sm" value="${inputs.mainDoorWidth || paneWidths[0] || ''}" min="${widthMin}" style="width:90px">`);
            paneHeights.forEach((h, i) => {
                const lbl = paneHeights.length > 1 ? `Ruutu ${i + 1} korkeus (mm)` : 'Ruudun korkeus (mm)';
                html += editRow(lbl, `<input type="number" name="paneHeight_${i}" class="form-control form-control-sm" value="${h || ''}" min="100" style="width:90px">`);
            });
        }
    } else {
        const formulaSets = JSON.parse(localStorage.getItem('formulaSets') || '{}');
        let formulaOptions = `<option value="default"${!inputs.formulaSet || inputs.formulaSet === 'default' ? ' selected' : ''}>Default Kaavat</option>`;
        Object.keys(formulaSets).forEach(key => {
            formulaOptions += `<option value="${key}"${inputs.formulaSet === key ? ' selected' : ''}>${key}</option>`;
        });

        html += editRow('Kaavasetti', `<select name="formulaSet" class="form-select form-select-sm" style="width:auto">${formulaOptions}</select>`);

        if (!isWindow) {
            const gapVal = String(inputs.gapOption);
            const gapOpts = [
                ['8', '8 mm rako'], ['10', '10 mm rako'], ['15', '15 mm rako'], ['saneeraus', 'Saneerauskynnys']
            ].map(([v, l]) => `<option value="${v}"${gapVal === v ? ' selected' : ''}>${l}</option>`).join('');
            html += editRow('Rako-asetus', `<select name="gapOption" class="form-select form-select-sm" style="width:auto">${gapOpts}</select>`);
        }

        html += editRow('Potkupelti', `<input type="checkbox" name="kickPlateEnabled" class="form-check-input"${inputs.kickPlateEnabled ? ' checked' : ''}>`);
        html += editRow('Potkupellin korkeus (mm)', `<input type="number" name="kickPlateHeight" class="form-control form-control-sm" value="${inputs.kickPlateHeight || ''}" min="100" style="width:90px">`);

        if (!isWindow) {
            html += editRow('Tiivistekynnys', `<input type="checkbox" name="sealThresholdEnabled" class="form-check-input"${inputs.sealThresholdEnabled ? ' checked' : ''}>`);
            html += editRow('Umpiovi', `<input type="checkbox" name="umpioviEnabled" class="form-check-input"${inputs.umpioviEnabled ? ' checked' : ''}>`);
            if (isPariovi) {
                html += editRow('Umpivasikka', `<input type="checkbox" name="umpivasikkaEnabled" class="form-check-input"${inputs.umpivasikkaEnabled ? ' checked' : ''}>`);
            }
            if (inputs.pystypaneliEnabled) {
                html += editRow('Pystypanelilaskin', `<span class="mitat-inputs-value">Päällä</span>`);
                html += editRow('Panelin peittoväli (mm)', `<input type="number" name="pystypaneliY" class="form-control form-control-sm" value="${inputs.pystypaneliY || ''}" min="1" step="any" style="width:90px">`);
            }
            const widthLabel = isPariovi ? 'Käyntioven leveys (mm)' : 'Oven leveys (mm)';
            html += editRow(widthLabel, `<input type="number" name="mainDoorWidth" class="form-control form-control-sm" value="${inputs.mainDoorWidth || ''}" min="500" style="width:90px">`);
            if (isPariovi) {
                html += editRow('Lisäoven leveys (mm)', `<input type="number" name="sideDoorWidth" class="form-control form-control-sm" value="${inputs.sideDoorWidth || ''}" min="100" style="width:90px">`);
            }
            const paneHeights = inputs.paneHeights || [];
            paneHeights.forEach((h, i) => {
                const lbl = paneHeights.length > 1 ? `Ruutu ${i + 1} korkeus (mm)` : 'Ruudun korkeus (mm)';
                html += editRow(lbl, `<input type="number" name="paneHeight_${i}" class="form-control form-control-sm" value="${h || ''}" min="100" style="width:90px">`);
            });
        } else {
            const paneCount = inputs.paneCount || 1;
            html += editRow('Ruutujen määrä', `<span class="mitat-inputs-value">${paneCount}</span>`);
            for (let i = 0; i < paneCount; i++) {
                const w = (inputs.paneWidths || [])[i] || inputs.mainDoorWidth || '';
                const h = (inputs.paneHeights || [])[i] || '';
                const lbl = paneCount > 1 ? `Ruutu ${i + 1} (L × K, mm)` : 'Ruutu (L × K, mm)';
                html += editRow(lbl,
                    `<span class="d-flex align-items-center gap-1">
                        <input type="number" name="paneWidth_${i}" class="form-control form-control-sm" value="${w}" min="100" style="width:78px">
                        <span class="text-muted">×</span>
                        <input type="number" name="paneHeight_${i}" class="form-control form-control-sm" value="${h}" min="100" style="width:78px">
                    </span>`
                );
            }
        }
    }

    const saveCtx = context === 'paketit' ? `,'paketit'` : '';
    const cancelOnclick = context === 'paketit'
        ? `showPaketitItemDetails('${safeJob}','${safeItem}',null)`
        : `showMitatItemInputs('${safeJob}','${safeItem}')`;
    html += `<div class="d-flex gap-2 mt-3">
        <button class="btn btn-sm btn-primary" onclick="saveEditedMitatInputs('${safeJob}','${safeItem}',${entryIdx},this.closest('.mitat-inputs-edit-form')${saveCtx})">Tallenna ja laske</button>
        <button class="btn btn-sm btn-outline-secondary" onclick="${cancelOnclick}">Peruuta</button>
    </div>`;
    html += `</div>`;
    return html;
}

function collectInputsFromEditForm(formEl, baseInputs) {
    const get = n => formEl.querySelector(`[name="${n}"]`);
    const val = n => { const el = get(n); return el ? el.value : undefined; };
    const chk = n => { const el = get(n); return el ? el.checked : undefined; };
    const upd = (obj, key, v) => { if (v !== undefined) obj[key] = v; };

    const inp = { ...baseInputs };
    upd(inp, 'formulaSet', val('formulaSet'));
    const gapRaw = val('gapOption');
    if (gapRaw !== undefined) inp.gapOption = isNaN(parseInt(gapRaw)) ? gapRaw : parseInt(gapRaw);
    upd(inp, 'kickPlateEnabled', chk('kickPlateEnabled'));
    upd(inp, 'kickPlateHeight', val('kickPlateHeight'));
    upd(inp, 'sealThresholdEnabled', chk('sealThresholdEnabled'));
    upd(inp, 'umpioviEnabled', chk('umpioviEnabled'));
    upd(inp, 'umpivasikkaEnabled', chk('umpivasikkaEnabled'));
    upd(inp, 'mainDoorWidth', val('mainDoorWidth'));
    upd(inp, 'sideDoorWidth', val('sideDoorWidth'));
    upd(inp, 'pystypaneliY', val('pystypaneliY'));

    const newHeights = [], newWidths = [];
    for (let i = 0; get(`paneHeight_${i}`) !== null; i++) {
        newHeights.push(get(`paneHeight_${i}`).value);
        const wEl = get(`paneWidth_${i}`);
        if (wEl) newWidths.push(wEl.value);
    }
    if (newHeights.length > 0) inp.paneHeights = newHeights;
    if (newWidths.length > 0) inp.paneWidths = newWidths;

    return inp;
}

function shouldUseYhdistettyLeveys(inputs, allEntries) {
    if (inputs?.yhdistettyLeveys) return true;
    if (!isWindowCalculatorType(inputs?.calculator) || !inputs?.kickPlateEnabled) return false;
    return (allEntries || []).some(e => e && isDoorCalculatorType(e.calculator));
}

function applyInputEditsToItem(item, formEl, entryIdx) {
    const hasHistory = item.inputsHistory && item.inputsHistory.length > 0;
    const baseInputs = hasHistory
        ? (item.inputsHistory[entryIdx] || item.inputsHistory[0])
        : (item.inputs || {});
    const newInputs = collectInputsFromEditForm(formEl, baseInputs);

    if (hasHistory) {
        item.inputsHistory[entryIdx] = newInputs;
    } else {
        item.inputs = newInputs;
    }

    const entries = (item.inputsHistory && item.inputsHistory.length > 0)
        ? item.inputsHistory
        : [item.inputs];
    entries.forEach(e => {
        if (e && shouldUseYhdistettyLeveys(e, entries)) e.yhdistettyLeveys = true;
    });
    const allData = entries.map(e => {
        if (!e || !e.calculator) return null;
        try { return recalculateFromInputs(e); } catch (err) {
            console.error('Laskenta epäonnistui siirrolle:', e?.calculator, err);
            return null;
        }
    }).filter(Boolean);

    const calcOk = allData.length > 0;
    if (calcOk) item.data = mergeDataArrays(allData);
    return calcOk;
}

async function saveEditedMitatInputs(jobNumber, itemName, entryIdx, formEl, context = 'mitat') {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    let item = mittatData[jobNumber]?.[itemName];
    let packedPayload = null;
    if (!item) {
        packedPayload = await fetchPaketitJobPayload(jobNumber);
        item = packedPayload?.items?.[itemName];
    }
    if (!item) { showToast('Mittaa ei löytynyt.', 'warning'); return; }

    const calcOk = applyInputEditsToItem(item, formEl, entryIdx);

    if (packedPayload) {
        await writeJobPayloadToFirestore(jobNumber, packedPayload);
        await syncJobItemInputsToFirestore(jobNumber, itemName, item);
    } else {
        localStorage.setItem('mittatData', JSON.stringify(mittatData));
        dualWriteMitatState(jobNumber);
        syncMitatInputsToFirestore(jobNumber);
        void bumpPaketitIndexRev(jobNumber);
    }

    if (calcOk) {
        showToast('Syötteet päivitetty ja tulokset laskettu uudelleen.', 'success');
    } else {
        showToast('Syötteet tallennettu, mutta laskenta epäonnistui — tarkista syötteet.', 'warning');
    }

    if (context === 'paketit') {
        showPaketitItemDetails(jobNumber, itemName, null);
    } else {
        loadMittatView();
        showMitatItemInputs(jobNumber, itemName);
    }
}

function buildLasilistaMetaEditForm(item, jobNumber, itemName, context = 'mitat') {
    const safeJob = sanitizeForAttribute(jobNumber);
    const safeItem = sanitizeForAttribute(itemName);
    const currentSize = String(item?.lasilistaSize || '').trim();
    const sizeVal = currentSize || 'ei-lasilistaa';
    const colorVal = String(item?.lasilistaColor || '').replace(/"/g, '&quot;');
    const unitVal = parseItemUnitCount(item) ?? 1;
    const sizeOpts = [
        ['ei-lasilistaa', 'Ei lasilistaa'],
        ['12x20', '12x20'], ['15x20', '15x20'], ['20x20', '20x20'],
        ['25x20', '25x20'], ['30x20', '30x20'], ['35x20', '35x20'], ['40x20', '40x20']
    ].map(([v, l]) => `<option value="${v}"${sizeVal === v ? ' selected' : ''}>${l}</option>`).join('');

    const editRow = (label, controlHtml) =>
        `<div class="mitat-inputs-row mitat-inputs-edit-row">
            <span class="mitat-inputs-label">${label}</span>
            <div class="mitat-inputs-edit-control">${controlHtml}</div>
        </div>`;

    const saveCtx = context === 'paketit' ? `,'paketit'` : '';
    const cancelOnclick = context === 'paketit'
        ? `showPaketitItemDetails('${safeJob}','${safeItem}',null)`
        : `showMitatItemInputs('${safeJob}','${safeItem}')`;

    let html = `<div class="mitat-inputs-edit-form" data-meta-edit="1">`;
    html += editRow('Lasilistan koko',
        `<select name="lasilistaSize" class="form-select form-select-sm" style="width:auto">${sizeOpts}</select>`);
    html += editRow('Lasilistan väri',
        `<input type="text" name="lasilistaColor" class="form-control form-control-sm" value="${colorVal}" placeholder="esim. RAL 7024" style="width:140px">`);
    html += editRow('Yksikkömäärä',
        `<input type="number" name="unitCount" class="form-control form-control-sm" min="1" max="99" value="${unitVal}" style="width:80px; text-align:center">`);
    html += `<div class="d-flex gap-2 mt-3">
        <button class="btn btn-sm btn-primary" onclick="saveEditedMitatLasilistaMeta('${safeJob}','${safeItem}',this.closest('.mitat-inputs-edit-form')${saveCtx})">Tallenna</button>
        <button class="btn btn-sm btn-outline-secondary" onclick="${cancelOnclick}">Peruuta</button>
    </div>`;
    html += `</div>`;
    return html;
}

async function saveEditedMitatLasilistaMeta(jobNumber, itemName, formEl, context = 'mitat') {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    let item = mittatData[jobNumber]?.[itemName];
    let packedPayload = null;
    if (!item) {
        packedPayload = await fetchPaketitJobPayload(jobNumber);
        item = packedPayload?.items?.[itemName];
    }
    if (!item) { showToast('Mittaa ei löytynyt.', 'warning'); return; }

    const rawSize = formEl?.querySelector('[name="lasilistaSize"]')?.value || '';
    const rawColor = formEl?.querySelector('[name="lasilistaColor"]')?.value || '';
    item.lasilistaSize = rawSize === 'ei-lasilistaa' ? '' : rawSize;
    item.lasilistaColor = normalizeLasilistaColor(rawColor);
    item.unitCount = Math.max(1, Math.min(99, parseInt(formEl?.querySelector('[name="unitCount"]')?.value) || 1));
    updateLapivientiEventUnitCount(`${jobNumber}-${itemName}`, item.unitCount);

    if (packedPayload) {
        await writeJobPayloadToFirestore(jobNumber, packedPayload);
    } else {
        localStorage.setItem('mittatData', JSON.stringify(mittatData));
        dualWriteMitatState(jobNumber);
        syncMitatInputsToFirestore(jobNumber);
        void bumpPaketitIndexRev(jobNumber);
        if (context !== 'paketit') {
            noteMissingPaint(jobNumber, item.lasilistaColor);
            pruneMaaliHuomiot();
        }
    }

    if (context === 'paketit') {
        loadPaketitView();
        showToast('Lasilistan tiedot päivitetty.', 'success');
        showPaketitItemDetails(jobNumber, itemName, null);
    } else {
        loadMittatView();
        showToast('Lasilistan tiedot päivitetty.', 'success');
        showMitatItemInputs(jobNumber, itemName);
    }
}

function formatKuormaMinutes(amount) {
    if (typeof amount !== 'number') return '—';
    const hours = amount / 60;
    const text = hours.toLocaleString('fi-FI', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
    return text + ' h';
}

function kuormaMinutes(amount) {
    return typeof amount === 'number' && amount > 0 ? amount : 0;
}

function renderKuormaShareBars(kuorma) {
    const parts = [
        { label: 'Saha', raw: kuorma.saha },
        { label: 'Hitsaus', raw: kuorma.hitsaus },
        { label: 'Maalaus', raw: kuorma.maalaus },
        { label: 'Kokoonpano', raw: kuorma.kokoonpano }
    ].map((part) => ({ label: part.label, minutes: kuormaMinutes(part.raw), text: formatKuormaMinutes(part.raw) }));
    const total = parts.reduce((sum, part) => sum + part.minutes, 0);
    return `<div class="kuorma-share-list">${parts.map((part) => {
        const share = total > 0 ? Math.min(100, (part.minutes / total) * 100) : 0;
        return `<div class="kuorma-share">
            <span class="kuorma-share-label">${part.label}</span>
            <span class="kuorma-share-track" role="img" aria-label="${part.label} ${part.text}">
                <span class="kuorma-share-fill" style="width:${share}%"></span>
            </span>
            <span class="kuorma-share-value">${part.text}</span>
        </div>`;
    }).join('')}</div>`;
}

function showMitatJobKuorma(jobNumber, btn) {
    if (!isKuormaKoeJob(jobNumber)) return;
    const menu = btn?.closest('.dropdown-menu');
    const dropdownToggle = menu?.previousElementSibling;
    if (dropdownToggle && window.bootstrap?.Dropdown) {
        bootstrap.Dropdown.getInstance(dropdownToggle)?.hide();
    }
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const items = mittatData[jobNumber] && typeof mittatData[jobNumber] === 'object'
        ? Object.values(mittatData[jobNumber])
        : [];
    const kuorma = items.reduce((sum, item) => sumKuormaMinutes(sum, item && item.kuorma), {});
    document.getElementById('mitatInputsTitle').textContent = `Yhteiskuorma — ${jobNumber}`;
    document.getElementById('mitatInputsBody').innerHTML = renderKuormaShareBars(kuorma);
    bootstrap.Modal.getOrCreateInstance(document.getElementById('mitatInputsModal')).show();
}

function showMitatItemKuorma(jobNumber, itemName) {
    if (!isKuormaKoeJob(jobNumber)) return;
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const item = mittatData[jobNumber] && mittatData[jobNumber][itemName];
    if (!item) {
        showToast('Mittaa ei löytynyt.', 'warning');
        return;
    }
    const kuorma = item.kuorma || {};
    document.getElementById('mitatInputsTitle').textContent = `Kuorma — ${itemName}`;
    document.getElementById('mitatInputsBody').innerHTML = renderKuormaShareBars(kuorma);
    bootstrap.Modal.getOrCreateInstance(document.getElementById('mitatInputsModal')).show();
}

function showMitatItemInputs(jobNumber, itemName, editEntryIdx = -1, editMeta = false) {
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const item = mittatData[jobNumber] && mittatData[jobNumber][itemName];
    if (!item) {
        showToast('Mittaa ei löytynyt.', 'warning');
        return;
    }

    const fallbackEntry = (() => {
        const map = JSON.parse(localStorage.getItem('mitatInputs') || '{}');
        return map[jobNumber]?.[itemName] || {};
    })();
    const inputsHistory = item.inputsHistory || fallbackEntry.inputsHistory || null;
    const singleInputs = item.inputs || fallbackEntry.inputs || null;
    const calcLabel = itemUsesPystypaneli(item, inputsHistory, singleInputs)
        ? `${getCalculatorLabel(item.calculator)} (pystypaneli)`
        : getCalculatorLabel(item.calculator);
    const date = item.timestamp ? new Date(item.timestamp).toLocaleString('fi-FI') : '—';
    const safeJob = sanitizeForAttribute(jobNumber);
    const safeItem = sanitizeForAttribute(itemName);

    let html = `<div class="mitat-inputs-list">`;

    // Top-level item info (always shown)
    const headerRows = [
        { label: 'Laskin', value: calcLabel },
        { label: 'Siirretty', value: date }
    ];
    if (editMeta) {
        html += renderInputsRows(headerRows);
        html += buildLasilistaMetaEditForm(item, jobNumber, itemName, 'mitat');
    } else {
        if (item.lasilistaSize) {
            headerRows.push({ label: 'Lasilistan koko', value: item.lasilistaSize });
        } else if (item.lasilistaSize === '' && !item.metadataOnly) {
            headerRows.push({ label: 'Lasilistan koko', value: 'Ei lasilistaa' });
        }
        if (item.lasilistaColor) {
            headerRows.push({ label: 'Lasilistan väri', value: item.lasilistaColor });
        }
        headerRows.push({ label: 'Yksikkömäärä', value: parseItemUnitCount(item) != null ? String(parseItemUnitCount(item)) : '—' });
        html += renderInputsRows(headerRows);
        html += `<div class="mt-2 mb-2"><button class="btn btn-sm btn-outline-secondary" onclick="showMitatItemInputs('${safeJob}','${safeItem}',-1,true)">Muokkaa lasilistaa</button></div>`;
    }

    if (inputsHistory && inputsHistory.length > 1) {
        // Multi-transfer: show each set of inputs as a separate block
        inputsHistory.forEach((entry, idx) => {
            const entryDate = entry._mergedAt ? new Date(entry._mergedAt).toLocaleString('fi-FI') : '—';
            const entryCalcLabel = calculatorLabelWithPanel(entry.calculator || item.calculator, entry);
            const entryCalc = entry.calculator || '';
            const entryIsWindow = entryCalc.includes('ikkuna');
            const entryIsPariovi = entryCalc.includes('pariovi');
            const editBtn = editEntryIdx !== idx
                ? `<button class="btn btn-sm mitat-edit-btn btn-outline-secondary" onclick="showMitatItemInputs('${safeJob}','${safeItem}',${idx})">Muokkaa</button>`
                : '';
            html += `<div class="mitat-inputs-section-header d-flex justify-content-between align-items-center">
                <span>Siirto ${idx + 1} — ${entryCalcLabel} — ${entryDate}</span>${editBtn}
            </div>`;
            if (editEntryIdx === idx) {
                html += buildInputsEditForm(entry, entryIsWindow, entryIsPariovi, idx, jobNumber, itemName);
            } else {
                html += renderInputsRows(buildInputsRows(entry, entryIsWindow, entryIsPariovi));
            }
        });
    } else {
        // Single transfer
        const inputs = (inputsHistory && inputsHistory.length === 1) ? inputsHistory[0] : singleInputs;
        const inputsCalc = (inputs && inputs.calculator) || (item.calculator || '');
        const inputsIsWindow = inputsCalc.includes('ikkuna');
        const inputsIsPariovi = inputsCalc.includes('pariovi');
        if (editEntryIdx === 0 && inputs) {
            html += buildInputsEditForm(inputs, inputsIsWindow, inputsIsPariovi, 0, jobNumber, itemName);
        } else {
            html += renderInputsRows(buildInputsRows(inputs, inputsIsWindow, inputsIsPariovi));
            if (!inputs) {
                html += `<div class="mitat-inputs-note text-muted small mt-2">Alkuperäisiä syötteitä ei ole tallennettu tälle mitalle. Näytetään vain saatavilla olevat tiedot.</div>`;
            } else {
                html += `<div class="mt-3"><button class="btn btn-sm btn-outline-secondary" onclick="showMitatItemInputs('${safeJob}','${safeItem}',0)">Muokkaa syötteitä</button></div>`;
            }
        }
    }

    html += `</div>`;

    const modalEl = document.getElementById('mitatInputsModal');
    document.getElementById('mitatInputsTitle').textContent = `${jobNumber} — ${itemName}`;
    document.getElementById('mitatInputsBody').innerHTML = html;
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    modal.show();
}

// Open notes modal
function openMittatNote(type, jobNumber, itemName, buttonElement = null) {
    currentNoteType = type;
    currentNoteJobNumber = jobNumber;
    currentNoteItemName = itemName;
    currentNoteButtonElement = buttonElement;
    
    // Load existing note
    const mittatNotes = JSON.parse(localStorage.getItem('mittatNotes') || '{}');
    let noteKey;
    let title;
    
    if (type === 'job') {
        noteKey = `job-${jobNumber}`;
        title = `📝 Muistiinpano: Työ ${jobNumber}`;
    } else {
        noteKey = `item-${jobNumber}-${itemName}`;
        title = `📝 Muistiinpano: ${itemName} (Työ ${jobNumber})`;
    }
    
    const existingNote = mittatNotes[noteKey] || '';
    
    // Set modal content
    document.getElementById('mittatNotesTitle').textContent = title;
    document.getElementById('mittatNotesText').value = existingNote;
    
    // Open modal
    const modal = new bootstrap.Modal(document.getElementById('mittatNotesModal'));
    modal.show();
}

// Save note
function saveMittatNote() {
    const noteText = document.getElementById('mittatNotesText').value;
    
    // Get notes from localStorage
    const mittatNotes = JSON.parse(localStorage.getItem('mittatNotes') || '{}');
    
    // Build note key
    let noteKey;
    if (currentNoteType === 'job') {
        noteKey = `job-${currentNoteJobNumber}`;
    } else {
        noteKey = `item-${currentNoteJobNumber}-${currentNoteItemName}`;
    }
    
    // Save or delete note
    if (noteText.trim() === '') {
        delete mittatNotes[noteKey];
    } else {
        mittatNotes[noteKey] = noteText;
    }
    
    localStorage.setItem('mittatNotes', JSON.stringify(mittatNotes));
    dualWriteMitatState(currentNoteJobNumber);
    
    // Close modal
    const modal = bootstrap.Modal.getInstance(document.getElementById('mittatNotesModal'));
    modal.hide();
    
    // Update note button UI in-place so open panels don't collapse
    if (currentNoteButtonElement) {
        const hasNote = noteText.trim() !== '';
        currentNoteButtonElement.classList.remove('btn-note-empty', 'btn-note-active');
        currentNoteButtonElement.classList.add(hasNote ? 'btn-note-active' : 'btn-note-empty');
    }
    
    showToast('Muistiinpano tallennettu', 'success');
}

// Toggle job details visibility
function toggleJobDetails(jobId) {
    const jobItemsElement = document.getElementById(jobId);
    const iconElement = document.getElementById(`${jobId}-icon`);
    const headerElement = jobItemsElement
        ? jobItemsElement.closest('.mitat-job-section')?.querySelector('.mitat-job-header')
        : null;

    const isOpening = jobItemsElement.style.display === 'none';
    jobItemsElement.style.display = isOpening ? 'block' : 'none';
    if (iconElement) {
        iconElement.textContent = isOpening ? '▲' : '▼';
        iconElement.classList.toggle('rotated', isOpening);
    }
    if (headerElement && headerElement.classList.contains('mitat-job-header')) {
        headerElement.setAttribute('aria-expanded', String(isOpening));
    }
}

const KOE_CHAIN_IDS = ['sahattu', 'hitsattu', 'maalattu', 'tehty'];
const KOE_STAGE_STORES = {
    sahattu: 'checkedSahattu',
    hitsattu: 'checkedHitsattu',
    maalattu: 'checkedMaalattu'
};

function readJsonMap(storeKey) {
    try {
        const parsed = JSON.parse(localStorage.getItem(storeKey) || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (error) {
        return {};
    }
}

function itemDepartmentStage(jobNumber, itemName) {
    const key = `${jobNumber}-${itemName}`;
    return {
        sahattu: !!readJsonMap('checkedSahattu')[key],
        hitsattu: !!readJsonMap('checkedHitsattu')[key],
        maalattu: !!readJsonMap('checkedMaalattu')[key],
        tehty: !!readJsonMap('doneMitat')[key]
    };
}

function koeVisibleStages(stage) {
    const firstOpen = KOE_CHAIN_IDS.findIndex((id) => !stage[id]);
    if (firstOpen === -1) return [{ id: 'tehty', checked: true }];
    if (firstOpen === 0) return [{ id: 'sahattu', checked: false }];
    return [
        { id: KOE_CHAIN_IDS[firstOpen - 1], checked: true },
        { id: KOE_CHAIN_IDS[firstOpen], checked: false }
    ];
}

function clearDepartmentStoreKey(storeKey, checkKey) {
    const map = readJsonMap(storeKey);
    if (!Object.prototype.hasOwnProperty.call(map, checkKey)) return;
    delete map[checkKey];
    localStorage.setItem(storeKey, JSON.stringify(map));
}

function koeStageLabel(stageId) {
    return stageId;
}

function koeStageAria(stageId, itemName) {
    if (stageId === 'tehty') return `Tehty ${itemName}`;
    const label = koeStageLabel(stageId);
    return `${label.charAt(0).toUpperCase()}${label.slice(1)} ${itemName}`;
}

const KOE_BAR_LABELS = {
    sahattu: 'Saha',
    hitsattu: 'Hitsaus',
    maalattu: 'Maalaus',
    tehty: 'Tehty'
};

function koeStageBarStates(stage) {
    const firstOpen = KOE_CHAIN_IDS.findIndex((id) => !stage[id]);
    return KOE_CHAIN_IDS.map((id, index) => {
        if (stage[id]) return 'done';
        if (firstOpen > 0 && index === firstOpen) return 'next';
        return 'idle';
    });
}

function renderKoeStageBars(stage) {
    const states = koeStageBarStates(stage);
    const statusText = { idle: 'aloittamatta', next: 'seuraavana', done: 'valmis' };
    const bars = KOE_CHAIN_IDS.map((id, index) => {
        const label = KOE_BAR_LABELS[id];
        const status = statusText[states[index]];
        return `<span class="koe-stage-bar is-${states[index]}" title="${escapeHtmlText(`${label}, ${status}`)}"></span>`;
    }).join('');
    const summary = KOE_CHAIN_IDS.map((id, index) => {
        const name = index === 0 ? KOE_BAR_LABELS[id] : KOE_BAR_LABELS[id].toLowerCase();
        return `${name} ${statusText[states[index]]}`;
    }).join(', ');
    return `<span class="koe-stage-bars" role="img" aria-label="${escapeHtmlText(summary)}">${bars}</span>`;
}

function renderHitsausStageBox(stageId, itemName, checked, safeKey, katselu, blocked) {
    const aria = escapeHtmlText(koeStageAria(stageId, itemName));
    const mark = checked ? '✓' : '';
    if (katselu) {
        const boxClass = checked ? 'preset-checkbox checked' : 'preset-checkbox';
        return `<span class="mitat-mini-label">${stageId}</span><div class="${boxClass} mitat-checkpoint-readonly" role="img" aria-label="${aria}">${mark}</div>`;
    }
    const boxClass = blocked
        ? 'preset-checkbox disabled'
        : (checked ? 'preset-checkbox checked' : 'preset-checkbox');
    const blockedTitle = stageId === 'maalattu' ? 'Merkitse ensin hitsattu' : 'Merkitse ensin sahattu';
    const title = blocked ? ` title="${blockedTitle}"` : '';
    const tab = blocked ? '-1' : '0';
    return `<span class="mitat-mini-label">${stageId}</span><div class="${boxClass}" role="checkbox" tabindex="${tab}" aria-checked="${checked}" aria-disabled="${blocked}" aria-label="${aria}"${title} onclick="event.stopPropagation(); toggleKoeDepartmentCheck('${safeKey}', '${stageId}', this)">${mark}</div>`;
}

function renderFixedOsastoCheckpoints(ctx, stageIds) {
    const stage = itemDepartmentStage(ctx.jobNumber, ctx.itemName);
    const safeKey = sanitizeForAttribute(ctx.checkKey);
    const pieces = stageIds.map((stageId) => {
        const needsEarlier = (stageId === 'hitsattu' && !stage.sahattu) || (stageId === 'maalattu' && !stage.hitsattu);
        const blocked = !ctx.katselu && !stage[stageId] && needsEarlier;
        return renderHitsausStageBox(stageId, ctx.itemName, stage[stageId], safeKey, ctx.katselu, blocked);
    });
    return renderKoeStageBars(stage) + pieces.join('<span class="mitat-checkpoint-separator">/</span>');
}

function renderHitsausItemCheckpoints(ctx) {
    return renderFixedOsastoCheckpoints(ctx, ['sahattu', 'hitsattu']);
}

function renderSahattuOnlyCheckpoint(ctx) {
    const stage = itemDepartmentStage(ctx.jobNumber, ctx.itemName);
    const safeKey = sanitizeForAttribute(ctx.checkKey);
    return renderHitsausStageBox('sahattu', ctx.itemName, stage.sahattu, safeKey, ctx.katselu, false);
}

function renderMaalattuOnlyCheckpoint(ctx) {
    const stage = itemDepartmentStage(ctx.jobNumber, ctx.itemName);
    const safeKey = sanitizeForAttribute(ctx.checkKey);
    const blocked = !ctx.katselu && !stage.maalattu && !stage.hitsattu;
    return renderHitsausStageBox('maalattu', ctx.itemName, stage.maalattu, safeKey, ctx.katselu, blocked);
}

function renderDepartmentItemCheckpoints(ctx, osasto) {
    if (osasto === 'saha') return renderFixedOsastoCheckpoints(ctx, ['sahattu']);
    if (osasto === 'hitsaus') return renderHitsausItemCheckpoints(ctx);
    if (osasto === 'maalaamo') return renderFixedOsastoCheckpoints(ctx, ['sahattu', 'hitsattu', 'maalattu']);
    if (osasto === 'maalattu') return renderMaalattuOnlyCheckpoint(ctx);
    if (osasto === 'sahattu') return renderSahattuOnlyCheckpoint(ctx);
    if (osasto === 'sahauslista') return renderLasilistatOnlyCheckpoints(ctx);
    return renderKoeItemCheckpoints(ctx);
}

function renderLasilistatOnlyCheckpoints(ctx) {
    if (!ctx.hasLasilistat) return '';
    const aria = escapeHtmlText(`Lasilistat tehty ${ctx.itemName}`);
    const mark = ctx.isChecked ? '✓' : '';
    const safeKey = sanitizeForAttribute(ctx.checkKey);
    if (ctx.katselu) {
        const boxClass = ctx.isChecked ? 'preset-checkbox checked' : 'preset-checkbox';
        return `<span class="mitat-mini-label">lasilistat</span><div class="${boxClass} mitat-checkpoint-readonly" role="img" aria-label="${aria}">${mark}</div>`;
    }
    const boxClass = ctx.isChecked ? 'preset-checkbox checked' : 'preset-checkbox';
    return `<span class="mitat-mini-label">lasilistat</span><div class="${boxClass}" role="checkbox" tabindex="0" aria-checked="${ctx.isChecked}" aria-label="${aria}" onclick="event.stopPropagation(); toggleMittatCheck('${safeKey}', this)">${mark}</div>`;
}

function renderKoeItemCheckpoints(ctx) {
    const stage = itemDepartmentStage(ctx.jobNumber, ctx.itemName);
    const visible = koeVisibleStages(stage);
    const doneDisabled = !ctx.checkpointsOk && !ctx.doneChecked;
    const doneTitle = ctx.checkpointsOk || ctx.doneChecked
        ? 'Merkitse tehdyksi'
        : (!ctx.lasilistatOk ? 'Merkitse ensin lasilistat' : (!ctx.kulmalistatOk ? 'Merkitse ensin kulmalistat' : 'Merkitse ensin paneelit'));
    const safeKey = sanitizeForAttribute(ctx.checkKey);
    const stageHtml = (entry) => {
        const label = koeStageLabel(entry.id);
        const aria = escapeHtmlText(koeStageAria(entry.id, ctx.itemName));
        const mark = entry.checked ? '✓' : '';
        if (ctx.katselu) {
            const boxClass = entry.checked ? 'preset-checkbox checked' : 'preset-checkbox';
            return `<span class="mitat-mini-label">${label}</span><div class="${boxClass} mitat-checkpoint-readonly" role="img" aria-label="${aria}">${mark}</div>`;
        }
        const disabled = entry.id === 'tehty' && !entry.checked && doneDisabled;
        const boxClass = disabled
            ? 'preset-checkbox disabled'
            : (entry.checked ? 'preset-checkbox checked' : 'preset-checkbox');
        const title = entry.id === 'tehty' ? ` title="${doneTitle}"` : '';
        const tab = disabled ? '-1' : '0';
        return `<span class="mitat-mini-label">${label}</span><div class="${boxClass}" role="checkbox" tabindex="${tab}" aria-checked="${entry.checked}" aria-disabled="${disabled}" aria-label="${aria}"${title} onclick="event.stopPropagation(); toggleKoeDepartmentCheck('${safeKey}', '${entry.id}', this)">${mark}</div>`;
    };
    const materials = [
        ctx.hasLasilistat ? { label: 'lasilistat', checked: ctx.isChecked, aria: `Lasilistat tehty ${ctx.itemName}`, toggle: 'toggleMittatCheck' } : null,
        ctx.hasKulmalistat ? { label: 'kulmalistat', checked: ctx.isKulmalistatChecked, aria: `Kulmalistat tehty ${ctx.itemName}`, toggle: 'toggleKulmalistatCheck' } : null,
        ctx.hasPaneelit ? { label: 'paneelit', checked: ctx.isPaneelitChecked, aria: `Paneelit tehty ${ctx.itemName}`, toggle: 'togglePaneelitCheck' } : null
    ].filter(Boolean).map((material) => {
        const aria = escapeHtmlText(material.aria);
        const mark = material.checked ? '✓' : '';
        if (ctx.katselu) {
            const boxClass = material.checked ? 'preset-checkbox checked' : 'preset-checkbox';
            return `<span class="mitat-mini-label">${material.label}</span><div class="${boxClass} mitat-checkpoint-readonly" role="img" aria-label="${aria}">${mark}</div>`;
        }
        const boxClass = material.checked ? 'preset-checkbox checked' : 'preset-checkbox';
        return `<span class="mitat-mini-label">${material.label}</span><div class="${boxClass}" role="checkbox" tabindex="0" aria-checked="${material.checked}" aria-label="${aria}" onclick="event.stopPropagation(); ${material.toggle}('${safeKey}', this)">${mark}</div>`;
    });
    const beforeDone = visible.filter((entry) => entry.id !== 'tehty').map(stageHtml);
    const doneStage = visible.filter((entry) => entry.id === 'tehty').map(stageHtml);
    const checksHtml = beforeDone.concat(materials, doneStage).join('<span class="mitat-checkpoint-separator">/</span>');
    return `${renderKoeStageBars(stage)}${checksHtml}`;
}

function koeItemMatchesFilter(jobNumber, itemName) {
    return itemMatchesJobViewFilter(
        jobNumber,
        itemName,
        readJsonMap('packedMitat'),
        readJsonMap('doneMitat'),
        readJsonMap('checkedMitat'),
        readJsonMap('checkedKulmalistat'),
        readJsonMap('checkedPaneelit')
    );
}

function koeFilterWouldChange(jobNumber, itemName, matchedBefore) {
    const filter = getMitatJobViewFilter(jobNumber);
    if (!filter.unmarked && !filter.lasilistat && !filter.done && !filter.packed) return false;
    return matchedBefore !== koeItemMatchesFilter(jobNumber, itemName);
}

function buildKoeCheckpointCtx(jobNumber, itemName) {
    const checkKey = `${jobNumber}-${itemName}`;
    const item = (readJsonMap('mittatData')[jobNumber] || {})[itemName];
    const hasLasilistat = itemHasLasilistat(item);
    const hasKulmalistat = itemHasKulmalistat(item);
    const hasPaneelit = itemHasPaneelit(item);
    const isChecked = !!readJsonMap('checkedMitat')[checkKey];
    const isKulmalistatChecked = !!readJsonMap('checkedKulmalistat')[checkKey];
    const isPaneelitChecked = !!readJsonMap('checkedPaneelit')[checkKey];
    const doneChecked = !!readJsonMap('doneMitat')[checkKey];
    const lasilistatOk = !hasLasilistat || isChecked;
    const kulmalistatOk = !hasKulmalistat || isKulmalistatChecked;
    const paneelitOk = !hasPaneelit || isPaneelitChecked;
    return {
        jobNumber,
        itemName,
        checkKey,
        katselu: isKatseluMode(),
        hasLasilistat,
        hasKulmalistat,
        hasPaneelit,
        isChecked,
        isKulmalistatChecked,
        isPaneelitChecked,
        doneChecked,
        checkpointsOk: lasilistatOk && kulmalistatOk && paneelitOk,
        lasilistatOk,
        kulmalistatOk
    };
}

function refreshKoeItemStage(stageEl, jobNumber, itemName) {
    if (!stageEl) {
        loadMittatView();
        return;
    }
    const ctx = buildKoeCheckpointCtx(jobNumber, itemName);
    stageEl.innerHTML = renderDepartmentItemCheckpoints(ctx, selectedKokoonpanijaOsasto());
}

function refreshKoeBlockDoneCount(stageEl, jobNumber, itemName) {
    const groupEl = stageEl && stageEl.closest('.mitat-block-group');
    const countEl = groupEl && groupEl.querySelector('.mitat-block-done-count');
    if (!countEl) return;
    const itemBlocksAll = readJsonMap('itemBlocks');
    const jobBlockList = readJsonMap('jobBlocks')[jobNumber];
    const blocks = Array.isArray(jobBlockList) ? jobBlockList : [];
    const blockId = itemBlocksAll[`${jobNumber}-${itemName}`];
    const block = blocks.find((entry) => entry.id === blockId);
    const group = block ? { id: block.id } : { id: null };
    const itemNames = Object.keys(readJsonMap('mittatData')[jobNumber] || {});
    const counts = countBlockDoneItems(jobNumber, group, itemNames, itemBlocksAll, readJsonMap('doneMitat'), blocks);
    countEl.textContent = `${counts.done} / ${counts.total} tehty`;
}

function finishKoeCheckpointUi(stageEl, jobNumber, itemName, matchedBefore) {
    if (isKuormaKoeJob(jobNumber) || koeFilterWouldChange(jobNumber, itemName, matchedBefore)) {
        loadMittatView();
        return;
    }
    refreshKoeItemStage(stageEl, jobNumber, itemName);
}

function toggleKoeDepartmentCheck(checkKey, stage, sourceEl) {
    const jobNumber = jobNumberFromCheckKey(checkKey);
    if (!jobNumber || !isKuormaKoeJob(jobNumber) || !KOE_CHAIN_IDS.includes(stage)) return;
    const itemName = checkKey.slice(jobNumber.length + 1);
    const current = itemDepartmentStage(jobNumber, itemName);
    const osasto = selectedKokoonpanijaOsasto();
    const chainMaalattu = isTuotantoketjuView && stage === 'maalattu';
    const chainSahattu = isTuotantoketjuView && stage === 'sahattu';
    const chainStage = chainMaalattu || chainSahattu;
    const fixedStages = osasto === 'saha'
        ? ['sahattu']
        : (osasto === 'hitsaus'
            ? ['sahattu', 'hitsattu']
            : (osasto === 'maalaamo' ? ['sahattu', 'hitsattu', 'maalattu'] : null));
    if (!chainStage && fixedStages && !fixedStages.includes(stage)) return;
    const visibleEntry = koeVisibleStages(current).find((item) => item.id === stage);
    const entry = (fixedStages || chainStage) ? { id: stage, checked: !!current[stage] } : visibleEntry;
    if (!entry) return;
    if (!entry.checked && stage === 'hitsattu' && !current.sahattu) {
        showToast('Merkitse ensin sahattu ennen hitsattu-merkintää.', 'warning');
        return;
    }
    if (!entry.checked && stage === 'maalattu' && !current.hitsattu) {
        showToast('Merkitse ensin hitsattu ennen maalattu-merkintää.', 'warning');
        return;
    }
    const stageEl = sourceEl && sourceEl.closest ? sourceEl.closest('.koe-item-stage') : null;
    const matchedBefore = koeItemMatchesFilter(jobNumber, itemName);

    if (!entry.checked) {
        if (stage === 'tehty') {
            toggleMittatDone(checkKey, jobNumber, null, stageEl);
            return;
        }
        const map = readJsonMap(KOE_STAGE_STORES[stage]);
        map[checkKey] = true;
        localStorage.setItem(KOE_STAGE_STORES[stage], JSON.stringify(map));
        dualWriteMitatState(jobNumber);
        if (stage === 'hitsattu') refreshHitsausKarryAfterWeld(jobNumber);
        if (chainMaalattu && window.Tuotantoketju && typeof Tuotantoketju.holdMaalattuMove === 'function') {
            Tuotantoketju.holdMaalattuMove(checkKey);
        }
        finishKoeCheckpointUi(stageEl, jobNumber, itemName, matchedBefore);
        return;
    }

    if (stage === 'maalattu' && window.Tuotantoketju && typeof Tuotantoketju.releaseMaalattuHold === 'function') {
        Tuotantoketju.releaseMaalattuHold(checkKey);
    }
    if (stage === 'sahattu') {
        const karryt = readJsonMap('sahaKarryt');
        if (Object.prototype.hasOwnProperty.call(karryt, checkKey)) {
            delete karryt[checkKey];
            localStorage.setItem('sahaKarryt', JSON.stringify(karryt));
        }
    }
    const start = KOE_CHAIN_IDS.indexOf(stage);
    KOE_CHAIN_IDS.slice(start).forEach((id) => {
        if (id === 'tehty') return;
        clearDepartmentStoreKey(KOE_STAGE_STORES[id], checkKey);
    });
    if (KOE_CHAIN_IDS.slice(start).includes('tehty') && current.tehty) {
        toggleMittatDone(checkKey, jobNumber, null, stageEl);
        return;
    }
    dualWriteMitatState(jobNumber);
    finishKoeCheckpointUi(stageEl, jobNumber, itemName, matchedBefore);
}

// Toggle mitta checkbox (lasilistat)
function toggleMittatCheck(checkKey, checkboxElement) {
    const jobNumber = jobNumberFromCheckKey(checkKey);
    const itemName = jobNumber ? checkKey.slice(jobNumber.length + 1) : '';
    const matchedBefore = jobNumber && isKuormaKoeJob(jobNumber) ? koeItemMatchesFilter(jobNumber, itemName) : null;
    // Update localStorage
    const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
    const isChecked = !checkedMitat[checkKey];
    checkedMitat[checkKey] = isChecked;
    localStorage.setItem('checkedMitat', JSON.stringify(checkedMitat));
    applyLasilistaCheckpointToVarasto(checkKey, isChecked);
    dualWriteMitatState(jobNumberFromCheckKey(checkKey));
    
    // Update checkbox UI in-place so open panels don't collapse
    if (checkboxElement) {
        if (isChecked) {
            checkboxElement.classList.add('checked');
            checkboxElement.textContent = '✓';
        } else {
            checkboxElement.classList.remove('checked');
            checkboxElement.textContent = '';
        }
        checkboxElement.setAttribute('aria-checked', String(isChecked));
    }
    if (matchedBefore !== null && koeFilterWouldChange(jobNumber, itemName, matchedBefore)) loadMittatView();
    else if (selectedKokoonpanijaOsasto() === 'sahauslista') loadMittatView();
}

function toggleKulmalistatCheck(checkKey, checkboxElement) {
    const jobNumber = jobNumberFromCheckKey(checkKey);
    const itemName = jobNumber ? checkKey.slice(jobNumber.length + 1) : '';
    const matchedBefore = jobNumber && isKuormaKoeJob(jobNumber) ? koeItemMatchesFilter(jobNumber, itemName) : null;
    const checkedKulmalistat = JSON.parse(localStorage.getItem('checkedKulmalistat') || '{}');
    const isChecked = !checkedKulmalistat[checkKey];
    checkedKulmalistat[checkKey] = isChecked;
    localStorage.setItem('checkedKulmalistat', JSON.stringify(checkedKulmalistat));
    dualWriteMitatState(jobNumberFromCheckKey(checkKey));

    if (checkboxElement) {
        if (isChecked) {
            checkboxElement.classList.add('checked');
            checkboxElement.textContent = '✓';
        } else {
            checkboxElement.classList.remove('checked');
            checkboxElement.textContent = '';
        }
        checkboxElement.setAttribute('aria-checked', String(isChecked));
    }
    if (matchedBefore !== null && koeFilterWouldChange(jobNumber, itemName, matchedBefore)) loadMittatView();
}

function togglePaneelitCheck(checkKey, checkboxElement) {
    const jobNumber = jobNumberFromCheckKey(checkKey);
    const itemName = jobNumber ? checkKey.slice(jobNumber.length + 1) : '';
    const matchedBefore = jobNumber && isKuormaKoeJob(jobNumber) ? koeItemMatchesFilter(jobNumber, itemName) : null;
    const checkedPaneelit = JSON.parse(localStorage.getItem('checkedPaneelit') || '{}');
    const isChecked = !checkedPaneelit[checkKey];
    checkedPaneelit[checkKey] = isChecked;
    localStorage.setItem('checkedPaneelit', JSON.stringify(checkedPaneelit));
    dualWriteMitatState(jobNumberFromCheckKey(checkKey));

    if (checkboxElement) {
        if (isChecked) {
            checkboxElement.classList.add('checked');
            checkboxElement.textContent = '✓';
        } else {
            checkboxElement.classList.remove('checked');
            checkboxElement.textContent = '';
        }
        checkboxElement.setAttribute('aria-checked', String(isChecked));
    }
    if (matchedBefore !== null && koeFilterWouldChange(jobNumber, itemName, matchedBefore)) loadMittatView();
}

function updateJobDoneCounter(jobNumber) {
    const jobId = `job-${jobNumber.replace(/[^a-zA-Z0-9]/g, '_')}`;
    const wrapperElement = document.getElementById(`${jobId}-done-counter`);
    const fillElement = document.getElementById(`${jobId}-progress-fill`);
    const textElement = document.getElementById(`${jobId}-progress-text`);
    if (!wrapperElement || !fillElement || !textElement) return;

    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const itemNames = Object.keys(mittatData[jobNumber] || {});
    const progress = jobOsastoProgress(jobNumber, itemNames, selectedKokoonpanijaOsasto(), {
        sahattu: readJsonMap('checkedSahattu'),
        hitsattu: readJsonMap('checkedHitsattu'),
        maalattu: readJsonMap('checkedMaalattu'),
        tehty: JSON.parse(localStorage.getItem('doneMitat') || '{}')
    });
    const circumference = 2 * Math.PI * 15.5;
    const percent = progress.total > 0 ? progress.count / progress.total : 0;
    const offset = circumference * (1 - percent);

    fillElement.style.strokeDashoffset = offset.toFixed(2);
    textElement.textContent = `${progress.count}/${progress.total}`;
    wrapperElement.title = `${progress.count}/${progress.total} ${progress.label}`;
}

// Toggle mitta checkbox (tehty)
function toggleMittatDone(checkKey, jobNumber, checkboxElement, stageEl) {
    const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
    const checkedKulmalistat = JSON.parse(localStorage.getItem('checkedKulmalistat') || '{}');
    const checkedPaneelit = JSON.parse(localStorage.getItem('checkedPaneelit') || '{}');
    const doneMitat = JSON.parse(localStorage.getItem('doneMitat') || '{}');
    const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
    const packedPackageNumbers = JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}');
    const hiddenMitatItems = JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}');
    const isDone = !doneMitat[checkKey];
    const itemName = checkKey.startsWith(`${jobNumber}-`) ? checkKey.slice(jobNumber.length + 1) : '';
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    const item = mittatData[jobNumber]?.[itemName];
    if (isDone && isKuormaKoeJob(jobNumber) && !readJsonMap('checkedMaalattu')[checkKey]) {
        showToast('Merkitse ensin maalattu ennen tehty-merkintää.', 'warning');
        return;
    }
    if (isDone && itemHasLasilistat(item) && !checkedMitat[checkKey]) {
        showToast('Merkitse ensin lasilistat ennen tehty-merkintää.', 'warning');
        return;
    }
    if (isDone && itemHasKulmalistat(item) && !checkedKulmalistat[checkKey]) {
        showToast('Merkitse ensin kulmalistat ennen tehty-merkintää.', 'warning');
        return;
    }
    if (isDone && itemHasPaneelit(item) && !checkedPaneelit[checkKey]) {
        showToast('Merkitse ensin paneelit ennen tehty-merkintää.', 'warning');
        return;
    }
    const isKoe = isKuormaKoeJob(jobNumber);
    const matchedBefore = isKoe ? koeItemMatchesFilter(jobNumber, itemName) : null;
    const unpackedPacked = !isDone && !!packedMitat[checkKey];
    if (isDone) {
        doneMitat[checkKey] = true;
        if (!isKuormaKoeJob(jobNumber)) recordLapivientiEvent(checkKey, jobNumber, item);
    } else {
        delete doneMitat[checkKey];
        // If item is no longer "done", remove packed marker as well.
        delete packedMitat[checkKey];
        delete packedPackageNumbers[checkKey];
        delete hiddenMitatItems[checkKey];
        removeLapivientiEvent(checkKey);
    }
    localStorage.setItem('doneMitat', JSON.stringify(doneMitat));
    localStorage.setItem('packedMitat', JSON.stringify(packedMitat));
    localStorage.setItem('packedPackageNumbers', JSON.stringify(packedPackageNumbers));
    localStorage.setItem('hiddenMitatItems', JSON.stringify(hiddenMitatItems));
    if (isKoe && unpackedPacked) void syncKoePaketitIndexFromLocal(jobNumber);
    dualWriteMitatState(jobNumber);

    // Update checkbox UI in-place so open panels don't collapse
    if (checkboxElement) {
        if (isDone) {
            checkboxElement.classList.add('checked');
            checkboxElement.textContent = '✓';
        } else {
            checkboxElement.classList.remove('checked');
            checkboxElement.textContent = '';
        }
        checkboxElement.setAttribute('aria-checked', String(isDone));
    }

    updateJobDoneCounter(jobNumber);
    if (isKoe) {
        const rowStage = stageEl || (checkboxElement && checkboxElement.closest ? checkboxElement.closest('.koe-item-stage') : null);
        if (isKuormaKoeJob(jobNumber) || koeFilterWouldChange(jobNumber, itemName, matchedBefore)) {
            loadMittatView();
            return;
        }
        refreshKoeItemStage(rowStage, jobNumber, itemName);
        refreshKoeBlockDoneCount(rowStage, jobNumber, itemName);
        return;
    }
    loadMittatView();
}

// Toggle mitta details visibility
function toggleMitatDetails(detailsId) {
    const detailsElement = document.getElementById(detailsId);
    const iconElement = document.getElementById(`${detailsId}-icon`);
    // Header drives aria-expanded; locate it via aria-controls="<detailsId>".
    const headerElement = document.querySelector(`[aria-controls="${detailsId}"]`);

    const isOpening = detailsElement.style.display === 'none';
    detailsElement.style.display = isOpening ? 'block' : 'none';
    if (iconElement) {
        iconElement.textContent = isOpening ? '▲' : '▼';
        iconElement.classList.toggle('rotated', isOpening);
    }
    if (headerElement) {
        headerElement.setAttribute('aria-expanded', String(isOpening));
    }
}

// Delete all named mitat under a job number
function deleteJobMitat(jobNumber) {
    if (!isAdmin) {
        showToast('Vain admin voi poistaa mittoja.', 'warning');
        return;
    }

    if (!confirm(`Haluatko varmasti poistaa koko työn: ${jobNumber}?`)) {
        return;
    }
    
    const mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');

    // Remove checkbox states and item notes for all items in job
    const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
    const checkedKulmalistat = JSON.parse(localStorage.getItem('checkedKulmalistat') || '{}');
    const checkedPaneelit = JSON.parse(localStorage.getItem('checkedPaneelit') || '{}');
    const checkedSahattu = JSON.parse(localStorage.getItem('checkedSahattu') || '{}');
    const checkedHitsattu = JSON.parse(localStorage.getItem('checkedHitsattu') || '{}');
    const checkedMaalattu = JSON.parse(localStorage.getItem('checkedMaalattu') || '{}');
    const doneMitat = JSON.parse(localStorage.getItem('doneMitat') || '{}');
    const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
    const packedPackageNumbers = JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}');
    const sahaKarryt = JSON.parse(localStorage.getItem('sahaKarryt') || '{}');
    const hiddenMitatItems = JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}');
    const itemBlocks = JSON.parse(localStorage.getItem('itemBlocks') || '{}');
    const jobBlocks = JSON.parse(localStorage.getItem('jobBlocks') || '{}');
    const mittatNotes = JSON.parse(localStorage.getItem('mittatNotes') || '{}');
    const itemNames = Object.keys(mittatData[jobNumber] || {});
    
    itemNames.forEach(itemName => {
        const checkKey = `${jobNumber}-${itemName}`;
        delete checkedMitat[checkKey];
        delete checkedKulmalistat[checkKey];
        delete checkedPaneelit[checkKey];
        delete checkedSahattu[checkKey];
        delete checkedHitsattu[checkKey];
        delete checkedMaalattu[checkKey];
        delete doneMitat[checkKey];
        delete packedMitat[checkKey];
        delete packedPackageNumbers[checkKey];
        delete sahaKarryt[checkKey];
        delete hiddenMitatItems[checkKey];
        delete itemBlocks[checkKey];
        delete mittatNotes[`item-${jobNumber}-${itemName}`];
    });
    
    // Remove job note and job data
    delete mittatNotes[`job-${jobNumber}`];
    delete mittatData[jobNumber];
    delete jobBlocks[jobNumber];
    deleteJobShipDate(jobNumber);
    deleteJobTekijat(jobNumber);
    deleteLapivientiForJob(jobNumber);

    // Remove packedTimestamps for this job (keys: jobNumber-packageNumber)
    const packedTimestamps = JSON.parse(localStorage.getItem('packedTimestamps') || '{}');
    Object.keys(packedTimestamps).forEach(key => {
        if (key.startsWith(`${jobNumber}-`)) delete packedTimestamps[key];
    });
    localStorage.setItem('packedTimestamps', JSON.stringify(packedTimestamps));

    localStorage.setItem('mittatData', JSON.stringify(mittatData));
    localStorage.setItem('checkedMitat', JSON.stringify(checkedMitat));
    localStorage.setItem('checkedKulmalistat', JSON.stringify(checkedKulmalistat));
    localStorage.setItem('checkedPaneelit', JSON.stringify(checkedPaneelit));
    localStorage.setItem('checkedSahattu', JSON.stringify(checkedSahattu));
    localStorage.setItem('checkedHitsattu', JSON.stringify(checkedHitsattu));
    localStorage.setItem('checkedMaalattu', JSON.stringify(checkedMaalattu));
    localStorage.setItem('doneMitat', JSON.stringify(doneMitat));
    localStorage.setItem('packedMitat', JSON.stringify(packedMitat));
    localStorage.setItem('packedPackageNumbers', JSON.stringify(packedPackageNumbers));
    localStorage.setItem('sahaKarryt', JSON.stringify(sahaKarryt));
    localStorage.setItem('hiddenMitatItems', JSON.stringify(hiddenMitatItems));
    localStorage.setItem('itemBlocks', JSON.stringify(itemBlocks));
    localStorage.setItem('jobBlocks', JSON.stringify(jobBlocks));
    localStorage.setItem('mittatNotes', JSON.stringify(mittatNotes));
    if (isKuormaKoeJob(jobNumber)) {
        enqueueKoeJobSync(jobNumber, { forceDelete: true, payload: null });
        forgetKuormaKoeJob(jobNumber);
        removeYleistaulukkoJob(jobNumber);
        removeKoeAjoitusJob(jobNumber, itemNames);
        void writeKoePaketitIndexJob(jobNumber, null);
    } else {
        dualWriteMitatState(jobNumber, { forceDelete: true });
        syncMitatInputsToFirestore(jobNumber);
    }
    paketitJobCache.delete(String(jobNumber));

    if (selectedPackingJobNumber === jobNumber) {
        selectedPackingJobNumber = null;
        selectedPackingItems = {};
    } else {
        Object.keys(selectedPackingItems).forEach((key) => {
            if (key.startsWith(`${jobNumber}||`)) {
                delete selectedPackingItems[key];
            }
        });
    }
    if (selectedLasilistaPdfJobNumber === jobNumber) {
        selectedLasilistaPdfJobNumber = null;
        selectedLasilistaPdfItems = {};
    } else {
        Object.keys(selectedLasilistaPdfItems).forEach((key) => {
            if (key.startsWith(`${jobNumber}||`)) {
                delete selectedLasilistaPdfItems[key];
            }
        });
    }
    if (selectedKulmalistaPdfJobNumber === jobNumber) {
        selectedKulmalistaPdfJobNumber = null;
        selectedKulmalistaPdfItems = {};
    } else {
        Object.keys(selectedKulmalistaPdfItems).forEach((key) => {
            if (key.startsWith(`${jobNumber}||`)) {
                delete selectedKulmalistaPdfItems[key];
            }
        });
    }
    if (selectedPaneeliPdfJobNumber === jobNumber) {
        selectedPaneeliPdfJobNumber = null;
        selectedPaneeliPdfItems = {};
    } else {
        Object.keys(selectedPaneeliPdfItems).forEach((key) => {
            if (key.startsWith(`${jobNumber}||`)) {
                delete selectedPaneeliPdfItems[key];
            }
        });
    }
    if (selectedBlockJobNumber === jobNumber) {
        clearBlockAssignMode();
    } else {
        Object.keys(selectedBlockItems).forEach((key) => {
            if (key.startsWith(`${jobNumber}||`)) {
                delete selectedBlockItems[key];
            }
        });
    }
    
    loadMittatView();
    loadPaketitView();
    showToast(`Työ ${jobNumber} poistettu`, 'info');
}

// Delete a single mitta
function deleteMitta(jobNumber, itemName) {
    if (!isAdmin) {
        showToast('Vain admin voi poistaa mittoja.', 'warning');
        return;
    }

    if (!confirm(`Haluatko varmasti poistaa: ${jobNumber} - ${itemName}?`)) {
        return;
    }
    
    let mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    
    if (mittatData[jobNumber] && mittatData[jobNumber][itemName]) {
        delete mittatData[jobNumber][itemName];
        
        // If job has no items left, delete job
        if (Object.keys(mittatData[jobNumber]).length === 0) {
            delete mittatData[jobNumber];
            // Remove packedTimestamps for this job (keys: jobNumber-packageNumber)
            const packedTimestamps = JSON.parse(localStorage.getItem('packedTimestamps') || '{}');
            Object.keys(packedTimestamps).forEach(key => {
                if (key.startsWith(`${jobNumber}-`)) delete packedTimestamps[key];
            });
            localStorage.setItem('packedTimestamps', JSON.stringify(packedTimestamps));
        }
        
        localStorage.setItem('mittatData', JSON.stringify(mittatData));
        
        // Also remove checkbox state
        const checkKey = `${jobNumber}-${itemName}`;
        const checkedMitat = JSON.parse(localStorage.getItem('checkedMitat') || '{}');
        if (checkedMitat[checkKey]) {
            delete checkedMitat[checkKey];
            localStorage.setItem('checkedMitat', JSON.stringify(checkedMitat));
        }

        const checkedKulmalistat = JSON.parse(localStorage.getItem('checkedKulmalistat') || '{}');
        if (Object.prototype.hasOwnProperty.call(checkedKulmalistat, checkKey)) {
            delete checkedKulmalistat[checkKey];
            localStorage.setItem('checkedKulmalistat', JSON.stringify(checkedKulmalistat));
        }

        const checkedPaneelit = JSON.parse(localStorage.getItem('checkedPaneelit') || '{}');
        if (Object.prototype.hasOwnProperty.call(checkedPaneelit, checkKey)) {
            delete checkedPaneelit[checkKey];
            localStorage.setItem('checkedPaneelit', JSON.stringify(checkedPaneelit));
        }

        ['checkedSahattu', 'checkedHitsattu', 'checkedMaalattu'].forEach((storeKey) => {
            const departmentChecks = JSON.parse(localStorage.getItem(storeKey) || '{}');
            if (Object.prototype.hasOwnProperty.call(departmentChecks, checkKey)) {
                delete departmentChecks[checkKey];
                localStorage.setItem(storeKey, JSON.stringify(departmentChecks));
            }
        });

        const doneMitat = JSON.parse(localStorage.getItem('doneMitat') || '{}');
        if (Object.prototype.hasOwnProperty.call(doneMitat, checkKey)) {
            delete doneMitat[checkKey];
            localStorage.setItem('doneMitat', JSON.stringify(doneMitat));
        }
        removeLapivientiEvent(checkKey);

        const packedMitat = JSON.parse(localStorage.getItem('packedMitat') || '{}');
        if (Object.prototype.hasOwnProperty.call(packedMitat, checkKey)) {
            delete packedMitat[checkKey];
            localStorage.setItem('packedMitat', JSON.stringify(packedMitat));
        }

        const packedPackageNumbers = JSON.parse(localStorage.getItem('packedPackageNumbers') || '{}');
        if (Object.prototype.hasOwnProperty.call(packedPackageNumbers, checkKey)) {
            delete packedPackageNumbers[checkKey];
            localStorage.setItem('packedPackageNumbers', JSON.stringify(packedPackageNumbers));
        }

        const sahaKarryt = JSON.parse(localStorage.getItem('sahaKarryt') || '{}');
        if (Object.prototype.hasOwnProperty.call(sahaKarryt, checkKey)) {
            delete sahaKarryt[checkKey];
            localStorage.setItem('sahaKarryt', JSON.stringify(sahaKarryt));
        }

        const hiddenMitatItems = JSON.parse(localStorage.getItem('hiddenMitatItems') || '{}');
        if (Object.prototype.hasOwnProperty.call(hiddenMitatItems, checkKey)) {
            delete hiddenMitatItems[checkKey];
            localStorage.setItem('hiddenMitatItems', JSON.stringify(hiddenMitatItems));
        }

        const itemBlocks = JSON.parse(localStorage.getItem('itemBlocks') || '{}');
        if (Object.prototype.hasOwnProperty.call(itemBlocks, checkKey)) {
            delete itemBlocks[checkKey];
            localStorage.setItem('itemBlocks', JSON.stringify(itemBlocks));
        }

        const packingKey = `${jobNumber}||${itemName}`;
        if (selectedPackingItems[packingKey]) {
            delete selectedPackingItems[packingKey];
        }
        const lasilistaPdfKey = `${jobNumber}||${itemName}`;
        if (selectedLasilistaPdfItems[lasilistaPdfKey]) {
            delete selectedLasilistaPdfItems[lasilistaPdfKey];
        }
        if (selectedKulmalistaPdfItems[lasilistaPdfKey]) {
            delete selectedKulmalistaPdfItems[lasilistaPdfKey];
        }
        if (selectedPaneeliPdfItems[lasilistaPdfKey]) {
            delete selectedPaneeliPdfItems[lasilistaPdfKey];
        }
        if (selectedBlockItems[packingKey]) {
            delete selectedBlockItems[packingKey];
        }
        
        // Also remove notes
        const mittatNotes = JSON.parse(localStorage.getItem('mittatNotes') || '{}');
        const itemNoteKey = `item-${jobNumber}-${itemName}`;
        if (mittatNotes[itemNoteKey]) {
            delete mittatNotes[itemNoteKey];
            localStorage.setItem('mittatNotes', JSON.stringify(mittatNotes));
        }
        
        // If job is being deleted, remove job note too
        if (Object.keys(mittatData[jobNumber] || {}).length === 0) {
            const jobNoteKey = `job-${jobNumber}`;
            if (mittatNotes[jobNoteKey]) {
                delete mittatNotes[jobNoteKey];
                localStorage.setItem('mittatNotes', JSON.stringify(mittatNotes));
            }
            if (selectedPackingJobNumber === jobNumber) {
                selectedPackingJobNumber = null;
                selectedPackingItems = {};
            }
            if (selectedLasilistaPdfJobNumber === jobNumber) {
                selectedLasilistaPdfJobNumber = null;
                selectedLasilistaPdfItems = {};
            }
            if (selectedKulmalistaPdfJobNumber === jobNumber) {
                selectedKulmalistaPdfJobNumber = null;
                selectedKulmalistaPdfItems = {};
            }
            if (selectedPaneeliPdfJobNumber === jobNumber) {
                selectedPaneeliPdfJobNumber = null;
                selectedPaneeliPdfItems = {};
            }
            if (selectedBlockJobNumber === jobNumber) {
                clearBlockAssignMode();
            }
            const jobBlocks = JSON.parse(localStorage.getItem('jobBlocks') || '{}');
            if (jobBlocks[jobNumber]) {
                delete jobBlocks[jobNumber];
                localStorage.setItem('jobBlocks', JSON.stringify(jobBlocks));
            }
            deleteJobShipDate(jobNumber);
            if (isKuormaKoeJob(jobNumber)) forgetKuormaKoeJob(jobNumber);
        }

        dualWriteMitatState(jobNumber);
        syncMitatInputsToFirestore(jobNumber);
        
        loadMittatView();
        refreshArkNameSuggestionViews();
        showToast('Mitat poistettu', 'info');
    }
}

/* ===========================================================================
   PDF-SKANNERI
   Lukee oven/ikkunan piirustuksen PDF:stä laskin- ja tuotantokentät.
   - Renderöinti: pdf.js. Jos PDF:ssä on valittava tekstikerros, käytetään sitä;
     muuten ajetaan Tesseract.js-OCR (vaaka + 2 pystysuuntaa kierrettyä passia).
   - Tulkinta on sääntö-/avainsanapohjainen ja sietää pientä asettelun vaihtelua.
   - Tulokset näytetään aina muokattavassa esikatselussa ennen hyväksyntää.
   =========================================================================== */

let scannerEnabled = false;
let pystypaneliEnabled = false;
let verkkoEnabled = false;
let scanBatchFiles = [];
let scanBatchIndex = 0;
let scanBatchJobNumber = null;
let scanBatchActive = false;
let scanMergeFrozen = null;
let scanMergeLiveCommitted = false;
let scanMergeUnitSignature = '';
let scanTransferQueue = [];
let scanTransferQueueOpen = false;
let scanQueueIdSeq = 1;
let scanQueueBlocks = [];
let scanQueueBlockDraft = [];
let scanQueueBlocksJob = null;
let scanQueueActiveBlockId = null;

function disableVerkkoModeUi() {
    verkkoEnabled = false;
    localStorage.setItem('verkkoEnabled', 'false');
    const verkkoToggle = document.getElementById('verkkoToggle');
    if (verkkoToggle) verkkoToggle.checked = false;
    updateCalculatorButtonVisibility();
    if (isVerkkoCalculatorType()) {
        currentCalculator = 'janisol-pariovi';
        document.querySelectorAll('.btn-group .btn-outline-primary').forEach(btn => btn.classList.remove('active'));
        const btn = document.getElementById('btn-janisol-pariovi');
        if (btn) btn.classList.add('active');
    }
}

function toggleScanner(enabled) {
    scannerEnabled = !!enabled;
    localStorage.setItem('scannerEnabled', scannerEnabled);

    if (scannerEnabled && pystypaneliEnabled) {
        pystypaneliEnabled = false;
        localStorage.setItem('pystypaneliEnabled', 'false');
        const pystypaneliToggle = document.getElementById('pystypaneliToggle');
        if (pystypaneliToggle) pystypaneliToggle.checked = false;
    }

    if (scannerEnabled && verkkoEnabled) {
        disableVerkkoModeUi();
    }

    const panel = document.getElementById('scannerPanel');
    const inputsRow = document.getElementById('calculatorInputsRow');
    const toggle = document.getElementById('scannerToggle');
    if (panel) panel.style.display = scannerEnabled ? '' : 'none';
    if (inputsRow) inputsRow.style.display = scannerEnabled ? 'none' : '';
    if (toggle) toggle.checked = scannerEnabled;
    updateCalculatorButtonVisibility();

    if (scannerEnabled) {
        hideScannerSettings();
    } else {
        SCANNER_HIDDEN_SETTINGS.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = '';
        });
        updateCalculatorInputVisibility();
    }

    const resultsDiv = document.getElementById('results');
    if (enabled) {
        if (resultsDiv) {
            resultsDiv.innerHTML = '<p class="text-muted text-center">Lataa piirustus PDF-skannerilla nähdäksesi tulokset.</p>';
        }
        scanner_resetPanel();
    } else {
        calculate();
    }
    syncManualBulkUi();
}

let manualBulkEnabled = localStorage.getItem('manualBulkEnabled') === 'true';

function toggleManualBulk(enabled) {
    manualBulkEnabled = !!enabled;
    localStorage.setItem('manualBulkEnabled', manualBulkEnabled ? 'true' : 'false');
    syncManualBulkUi();
}

function syncManualBulkUi() {
    const active = manualBulkEnabled && !scannerEnabled;
    const toggle = document.getElementById('manualBulkToggle');
    if (toggle) toggle.checked = manualBulkEnabled;
    const panel = document.getElementById('manualBulkPanel');
    if (panel) panel.style.display = active ? '' : 'none';
    const transferBtn = document.getElementById('btnTransferResults');
    if (transferBtn) transferBtn.style.display = active ? 'none' : '';
    bindArkNameSuggestionInputs();
    syncManualBulkJobLock();
    bindManualBulkUnitCountEdit();
    if (active) refreshManualBulkUnitSuggestion();
}

let manualBulkUnitSignature = '';

function bindManualBulkUnitCountEdit() {
    const el = document.getElementById('manualBulkUnitCount');
    if (!el || el.dataset.unitEditBound === '1') return;
    el.dataset.unitEditBound = '1';
    el.addEventListener('input', () => { el.dataset.userEdited = '1'; });
}

function refreshManualBulkUnitSuggestion() {
    if (!manualBulkEnabled || scannerEnabled) return;
    const el = document.getElementById('manualBulkUnitCount');
    if (!el) return;
    const parts = collectTransferUnitParts();
    const sig = scanUnitPartsSignature(parts);
    const compositionChanged = sig !== manualBulkUnitSignature;
    if (el.dataset.userEdited === '1' && !compositionChanged) return;
    manualBulkUnitSignature = sig;
    if (compositionChanged) el.dataset.userEdited = '0';
    el.value = suggestUnitCountFromParts(parts);
}

function syncManualBulkJobLock() {
    const jobEl = document.getElementById('manualBulkJobNumber');
    if (!jobEl) return;
    const locked = !!scanBatchJobNumber && (scanTransferQueue.length > 0 || scanQueueBlocks.length > 0);
    if (locked) jobEl.value = scanBatchJobNumber;
    jobEl.readOnly = locked;
    refreshArkNameSuggestions('manualBulkJobNumber', 'manualBulkArkNames', 'manualBulkItemName');
}

function addManualToQueue() {
    if (!manualBulkEnabled || scannerEnabled) return;
    if (scanBatchActive) {
        showToast('Odota PDF-erän valmistumista ennen lisäystä.', 'warning');
        return;
    }
    const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    const jobNumber = scanBatchJobNumber || val('manualBulkJobNumber');
    const itemName = val('manualBulkItemName');
    const quantity = Math.max(1, Math.min(99, parseInt(val('manualBulkQuantity'), 10) || 1));
    const unitCount = Math.max(1, Math.min(99, parseInt(val('manualBulkUnitCount'), 10) || 1));
    const rawSize = val('manualBulkLasilistaSize');
    const color = normalizeLasilistaColor(val('manualBulkColor') || '');
    const isNoResultsTransferMode = isUmpioviNoResultsMode();

    if (!jobNumber) {
        showToast('Syötä työnumero ennen lisäystä.', 'warning');
        return;
    }
    if (!itemName) {
        showToast('Syötä oven / ikkunan nimi ennen lisäystä.', 'warning');
        return;
    }
    if (arkNameAlreadyOnProduction(jobNumber, itemName, readArkProductId('manualBulkItemName'))) {
        showToast('Tämä tuote on jo siirretty tuotantoon.', 'warning');
        return;
    }
    if (!isNoResultsTransferMode && !rawSize) {
        showToast('Valitse lasilistojen koko ennen lisäystä.', 'warning');
        return;
    }
    const sections = document.getElementById('results')?.querySelectorAll('.result-section') || [];
    if (sections.length === 0 && !isNoResultsTransferMode) {
        showToast('Ei tuloksia jonoon. Syötä ensin mitat.', 'warning');
        return;
    }
    if (isHashKoeJobNumber(jobNumber) && koeJobNumberTaken(jobNumber)) {
        showToast('Tämä työnumero on jo käytössä. Koetyö tarvitsee uuden numeron.', 'warning');
        return;
    }

    const lasilistaSize = rawSize === 'ei-lasilistaa' ? '' : rawSize;
    const results = buildMittatResultsFromDom(lasilistaSize, color);
    attachPystypaneliInputs(results.inputs);
    results.unitCount = unitCount;
    attachKuormaQuote(results);

    if (!scanBatchJobNumber) scanBatchJobNumber = jobNumber;
    const activeBlock = scanQueueBlocks.find(block => block.id === scanQueueActiveBlockId) || null;
    scanTransferQueue.push({
        id: scanQueueIdSeq++,
        fileName: '',
        jobNumber: scanBatchJobNumber,
        itemName,
        quantity,
        lasilistaSize,
        lasilistaColor: color,
        calculator: results.calculator || currentCalculator,
        results,
        blockId: activeBlock ? activeBlock.id : null,
        arkProductId: readArkProductId('manualBulkItemName')
    });

    const nameEl = document.getElementById('manualBulkItemName');
    if (nameEl) nameEl.value = '';
    clearArkProductId('manualBulkItemName');
    showArkNameList('manualBulkArkNames', 'manualBulkItemName');
    scanTransferQueueOpen = true;
    renderScanTransferQueue();
    const blockLabel = activeBlock ? ` (${activeBlock.name})` : '';
    showToast(`Lisätty siirtojonoon: ${itemName}${blockLabel}`, 'success');
}

function poikkeamaNumber(value, fallback) {
    if (value == null || value === '') return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

function applyKickHeightOuterWidthAdjust(width, kickHeight) {
    const p = getActiveFormulas()?.poikkeamat || {};
    const x = poikkeamaNumber(p.ulkopelti_x, 5);
    const y = poikkeamaNumber(p.ulkopelti_y, 310);
    return kickHeight > y ? width - x : width;
}

function calcPystypaneliStartEnd(X, Y, alotus = -5) {
    const Z = X % Y;
    const W = (Y + Z) / 2;
    return W + alotus;
}

function getPystypaneliOuterWidths(opts) {
    const calcType = opts?.calculator || currentCalculator;
    const mainWidth = opts?.mainWidth != null
        ? Number(opts.mainWidth) || 0
        : (parseFloat(document.getElementById('mainDoorWidth')?.value) || 0);
    const sideWidth = opts?.sideWidth != null
        ? Number(opts.sideWidth) || 0
        : (parseFloat(document.getElementById('sideDoorWidth')?.value) || 0);
    const kickHeight = opts?.kickHeight != null
        ? Number(opts.kickHeight) || 0
        : (parseFloat(document.getElementById('kickPlateHeight')?.value) || 0);
    const formulas = getPanelAwareFormulas();
    const isPariovi = calcType && calcType.includes('pariovi');
    const isUmpiovi = isDoorCalculatorType(calcType) && settings.umpioviEnabled === true;
    const isJanisol = calcType && calcType.startsWith('janisol');
    const items = [];

    if (isUmpiovi) {
        const fs = getUmpioviFormulaSet(calcType, formulas);
        const fallbackOuter = isJanisol ? 165 : 160;
        const mainAdj = fs?.umpiovi_potku_ulko_leveys ?? fallbackOuter;
        items.push({
            label: isPariovi ? 'Käyntiovi' : '',
            width: applyKickHeightOuterWidthAdjust(mainWidth + mainAdj, kickHeight)
        });
        if (isPariovi) {
            const sideAdj = fs?.umpiovi_potku_lisa_ulko_leveys ?? fs?.umpiovi_potku_ulko_leveys ?? fallbackOuter;
            items.push({
                label: 'Lisäovi',
                width: applyKickHeightOuterWidthAdjust(sideWidth + sideAdj, kickHeight)
            });
        }
        return items;
    }

    const fs = isJanisol ? formulas.janisol_pariovi : formulas.economy_pariovi;
    items.push({
        label: isPariovi ? 'Käyntiovi' : '',
        width: applyKickHeightOuterWidthAdjust(mainWidth + (fs?.potku_kaynti_ulko_leveys || 0), kickHeight)
    });
    if (isPariovi) {
        const sideAdj = settings.umpivasikkaEnabled
            ? (fs?.umpiovi_potku_lisa_ulko_leveys ?? fs?.umpiovi_potku_ulko_leveys ?? (isJanisol ? 165 : 160))
            : (fs?.potku_lisa_ulko_leveys || 0);
        items.push({
            label: 'Lisäovi',
            width: applyKickHeightOuterWidthAdjust(sideWidth + sideAdj, kickHeight)
        });
    }
    return items;
}

const PYSTYPANELI_LENGTH_OFFSET_MM = 78;

function getPystypaneliPaneHeightSum(opts) {
    const umpiovi = opts?.umpioviEnabled != null ? !!opts.umpioviEnabled : !!settings.umpioviEnabled;
    if (umpiovi) return 0;
    if (Array.isArray(opts?.paneHeights)) {
        return opts.paneHeights.reduce((sum, h) => sum + (parseInt(h, 10) || 0), 0);
    }
    const count = settings.paneCount || 1;
    let sum = 0;
    for (let i = 1; i <= count; i++) {
        sum += parseInt(document.getElementById(`paneHeight${i}`)?.value, 10) || 0;
    }
    return sum;
}

function buildPystypaneliDataItems(opts = {}) {
    const items = [];
    const calcType = opts.calculator || currentCalculator;
    const panelFormulas = getPystypaneliFormulaSet(calcType) || {};
    const pituusOffset = Number.isFinite(panelFormulas.pituus) ? panelFormulas.pituus : PYSTYPANELI_LENGTH_OFFSET_MM;
    const alotusOffset = Number.isFinite(panelFormulas.alotus) ? panelFormulas.alotus : -5;
    const umpiovi = opts.umpioviEnabled != null ? !!opts.umpioviEnabled : !!settings.umpioviEnabled;
    const kickEnabled = opts.kickPlateEnabled != null ? !!opts.kickPlateEnabled : settings.kickPlateEnabled !== false;
    const paneSum = getPystypaneliPaneHeightSum(opts);
    const Y = parseFloat(opts.pystypaneliY != null ? opts.pystypaneliY : document.getElementById('pystypaneliY')?.value);

    if (!umpiovi && paneSum > 0) {
        items.push({ label: 'Panelin pituus', value: `${paneSum + pituusOffset} mm` });
    }
    if (kickEnabled && Y > 0) {
        getPystypaneliOuterWidths(opts).forEach(item => {
            if (!(item.width > 0)) return;
            const result = calcPystypaneliStartEnd(item.width, Y, alotusOffset);
            const prefix = item.label ? `${item.label}: alotus-/lopetuspaneeli` : 'Alotus-/lopetuspaneeli';
            items.push({ label: prefix, value: `${result.toFixed(1)} mm` });
        });
    }
    if (items.length === 0) return null;
    return { title: 'Pystypaneli', items };
}

function buildPystypaneliResultsHtml() {
    let html = '<div class="col-md-6 col-lg-3 mb-4"><div class="result-section"><h5>Pystypaneli</h5>';
    const section = buildPystypaneliDataItems({
        pystypaneliY: document.getElementById('pystypaneliY')?.value
    });
    (section?.items || []).forEach(item => {
        html += `<div class="result-item">${item.label}: ${item.value}</div>`;
    });
    const hasPituus = (section?.items || []).some(item => item.label === 'Panelin pituus');
    const hasAlotus = (section?.items || []).some(item => String(item.label).includes('alotus-/lopetuspaneeli'));
    if (settings.umpioviEnabled && !hasPituus) {
        html += '<div class="result-item text-muted">Umpiovessa ei ruudun korkeutta — panelin pituutta ei lasketa.</div>';
    }
    if (!settings.kickPlateEnabled) {
        html += '<div class="result-item text-muted">Kytke potkupelti päälle alotus-/lopetuspaneelin laskemiseksi.</div>';
    } else if (!hasAlotus) {
        html += '<div class="result-item text-muted">Syötä panelin peittoväli (> 0).</div>';
    }
    html += '</div></div>';
    return html;
}

function togglePystypaneli(enabled) {
    pystypaneliEnabled = !!enabled;
    localStorage.setItem('pystypaneliEnabled', pystypaneliEnabled);

    if (pystypaneliEnabled && scannerEnabled) {
        scannerEnabled = false;
        localStorage.setItem('scannerEnabled', 'false');
        const scanToggle = document.getElementById('scannerToggle');
        if (scanToggle) scanToggle.checked = false;
        const scannerPanel = document.getElementById('scannerPanel');
        if (scannerPanel) scannerPanel.style.display = 'none';
        const scanReviewCard = document.getElementById('scanReviewCard');
        if (scanReviewCard) scanReviewCard.style.display = 'none';
        const scanPdfPreview = document.getElementById('scanPdfPreview');
        if (scanPdfPreview) scanPdfPreview.style.display = 'none';
        const inputsRow = document.getElementById('calculatorInputsRow');
        if (inputsRow) inputsRow.style.display = '';
    }

    if (pystypaneliEnabled && verkkoEnabled) {
        disableVerkkoModeUi();
    }

    const toggle = document.getElementById('pystypaneliToggle');
    if (toggle) toggle.checked = pystypaneliEnabled;

    updateCalculatorButtonVisibility();

    if (pystypaneliEnabled && isWindowCalculatorType()) {
        selectCalculator('janisol-pariovi');
        return;
    }

    updateCalculatorInputVisibility();
    calculate();
}

function toggleVerkko(enabled) {
    verkkoEnabled = !!enabled;
    localStorage.setItem('verkkoEnabled', verkkoEnabled);

    if (verkkoEnabled && scannerEnabled) {
        scannerEnabled = false;
        localStorage.setItem('scannerEnabled', 'false');
        const scanToggle = document.getElementById('scannerToggle');
        if (scanToggle) scanToggle.checked = false;
        const scannerPanel = document.getElementById('scannerPanel');
        if (scannerPanel) scannerPanel.style.display = 'none';
        const scanReviewCard = document.getElementById('scanReviewCard');
        if (scanReviewCard) scanReviewCard.style.display = 'none';
        const scanPdfPreview = document.getElementById('scanPdfPreview');
        if (scanPdfPreview) scanPdfPreview.style.display = 'none';
    }

    if (verkkoEnabled && pystypaneliEnabled) {
        pystypaneliEnabled = false;
        localStorage.setItem('pystypaneliEnabled', 'false');
        const pystypaneliToggle = document.getElementById('pystypaneliToggle');
        if (pystypaneliToggle) pystypaneliToggle.checked = false;
    }

    const inputsRow = document.getElementById('calculatorInputsRow');
    const toggle = document.getElementById('verkkoToggle');
    if (inputsRow) inputsRow.style.display = scannerEnabled ? 'none' : '';
    if (toggle) toggle.checked = verkkoEnabled;
    updateCalculatorButtonVisibility();

    if (verkkoEnabled) {
        hideVerkkoSettings();
        if (!isVerkkoCalculatorType()) {
            selectCalculator('verkko-ovi');
        } else {
            updateCalculatorInputVisibility();
            calculate();
        }
    } else {
        VERKKO_HIDDEN_SETTINGS.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = '';
        });
        if (isVerkkoCalculatorType()) {
            selectCalculator('janisol-pariovi');
        } else {
            updateCalculatorInputVisibility();
            calculate();
        }
    }
}

function initVerkko() {
    verkkoEnabled = localStorage.getItem('verkkoEnabled') === 'true';
    const toggle = document.getElementById('verkkoToggle');
    if (toggle) toggle.checked = verkkoEnabled;
    updateCalculatorButtonVisibility();
    if (verkkoEnabled) toggleVerkko(true);
}

function initPystypaneli() {
    pystypaneliEnabled = localStorage.getItem('pystypaneliEnabled') === 'true';
    const toggle = document.getElementById('pystypaneliToggle');
    if (toggle) toggle.checked = pystypaneliEnabled;
    if (pystypaneliEnabled) togglePystypaneli(true);
}

function initScanner() {
    scannerEnabled = localStorage.getItem('scannerEnabled') === 'true';
    const toggle = document.getElementById('scannerToggle');
    if (toggle) toggle.checked = scannerEnabled;
    if (scannerEnabled) toggleScanner(true);

    const dz = document.getElementById('scannerDropZone');
    if (dz && !dz.dataset.bound) {
        ['dragover', 'dragenter'].forEach(ev => dz.addEventListener(ev, e => {
            e.preventDefault();
            dz.classList.add('dragover');
        }));
        ['dragleave', 'dragend'].forEach(ev => dz.addEventListener(ev, e => {
            e.preventDefault();
            dz.classList.remove('dragover');
        }));
        dz.addEventListener('drop', e => {
            e.preventDefault();
            dz.classList.remove('dragover');
            const list = e.dataTransfer && e.dataTransfer.files;
            if (list && list.length) startScanBatch(Array.from(list));
        });
        dz.dataset.bound = '1';
    }

    const calcSel = document.getElementById('scanCalculator');
    if (calcSel && !calcSel.dataset.bound) {
        calcSel.addEventListener('change', updateScanReviewVisibility);
        calcSel.dataset.bound = '1';
    }
    const kickToggle = document.getElementById('scanKickEnabled');
    if (kickToggle && !kickToggle.dataset.bound) {
        kickToggle.addEventListener('change', updateScanReviewVisibility);
        kickToggle.dataset.bound = '1';
    }

    const umpioviCheck = document.getElementById('scanUmpiovi');
    if (umpioviCheck && !umpioviCheck.dataset.bound) {
        umpioviCheck.addEventListener('change', updateScanReviewVisibility);
        umpioviCheck.dataset.bound = '1';
    }

    const scanCalcFields = [
        'scanCalculator', 'scanGap', 'scanPaneCount',
        'scanMainWidth', 'scanSideWidth', 'scanKickEnabled',
        'scanKickHeight',
        'scanUmpiovi', 'scanUmpivasikka', 'scanSealThreshold'
    ];
    scanCalcFields.forEach(id => {
        const el = document.getElementById(id);
        if (el && !el.dataset.calcBound) {
            el.addEventListener('input', calculateFromScanReview);
            el.addEventListener('change', calculateFromScanReview);
            el.dataset.calcBound = '1';
        }
    });
}

function handleScanFileInput(event) {
    const list = event.target && event.target.files;
    if (list && list.length) startScanBatch(Array.from(list));
}

function isScanBatchMode() {
    return scanBatchActive && scanBatchFiles.length > 1;
}

function collectPdfFiles(files) {
    return (files || []).filter(f => f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || '')));
}

function startScanBatch(files) {
    const pdfs = collectPdfFiles(files);
    if (!pdfs.length) {
        scanner_showError('Valitse PDF-tiedosto.');
        return;
    }
    if (pdfs.length === 1) {
        scanBatchFiles = [];
        scanBatchIndex = 0;
        scanBatchActive = false;
        setScanBatchErrorActions(false);
        updateScanBatchActions();
        processScanFile(pdfs[0]);
        return;
    }
    scanBatchFiles = pdfs;
    scanBatchIndex = 0;
    if (!scanTransferQueue.length && !scanQueueBlocks.length) {
        scanBatchJobNumber = null;
    } else if (!scanBatchJobNumber) {
        scanBatchJobNumber = (scanTransferQueue[0] && scanTransferQueue[0].jobNumber) || scanQueueBlocksJob || null;
    }
    scanBatchActive = true;
    scanTransferQueueOpen = true;
    updateScanBatchActions();
    renderScanTransferQueue();
    processScanFile(scanBatchFiles[0]);
}

function clearScanBatchState(keepQueue) {
    scanBatchFiles = [];
    scanBatchIndex = 0;
    scanBatchJobNumber = null;
    scanBatchActive = false;
    if (!keepQueue) {
        // keepQueue=true: säilytä siirtojono (Peruuta kesken erän)
    }
    setScanBatchErrorActions(false);
    updateScanBatchActions();
    renderScanTransferQueue();
}

function setScanBatchErrorActions(show) {
    const el = document.getElementById('scannerBatchErrorActions');
    if (!el) return;
    el.style.display = show ? 'flex' : 'none';
}

function updateScanBatchActions() {
    const batch = isScanBatchMode();
    const prog = document.getElementById('scanBatchProgress');
    if (prog) {
        if (batch) {
            prog.style.display = '';
            prog.textContent = `PDF ${scanBatchIndex + 1} / ${scanBatchFiles.length}`;
        } else {
            prog.style.display = 'none';
        }
    }
    const skipBtn = document.getElementById('scanSkipBtn');
    const singleBtn = document.getElementById('scanAcceptSingleBtn');
    const queueBtn = document.getElementById('scanAcceptQueueBtn');
    if (skipBtn) skipBtn.style.display = batch ? '' : 'none';
    if (singleBtn) singleBtn.style.display = batch ? 'none' : '';
    if (queueBtn) queueBtn.style.display = batch ? '' : 'none';
}

function applyScanBatchJobLock(parsedJob) {
    const jobEl = document.getElementById('scanJobNumber');
    const warn = document.getElementById('scanJobMismatchWarn');
    if (!jobEl) return;

    if (!isScanBatchMode()) {
        jobEl.readOnly = false;
        if (warn) { warn.style.display = 'none'; warn.textContent = ''; }
        return;
    }

    if (scanBatchJobNumber) {
        jobEl.value = scanBatchJobNumber;
        jobEl.readOnly = true;
        const ocrJob = (parsedJob || '').trim();
        if (warn) {
            if (ocrJob && ocrJob !== scanBatchJobNumber) {
                warn.style.display = '';
                warn.textContent = `Piirustuksen työnumero (${ocrJob}) poikkeaa erän työnumerosta (${scanBatchJobNumber}). Käytetään erän työnumeroa.`;
            } else {
                warn.style.display = 'none';
                warn.textContent = '';
            }
        }
    } else {
        jobEl.readOnly = false;
        if (warn) { warn.style.display = 'none'; warn.textContent = ''; }
    }
}

async function advanceScanBatch() {
    if (!scanBatchActive) return;
    scanBatchIndex += 1;
    if (scanBatchIndex >= scanBatchFiles.length) {
        const card = document.getElementById('scanReviewCard');
        if (card) card.style.display = 'none';
        clearScanPdfPreview();
        scanner_resetPanel();
        scanBatchFiles = [];
        scanBatchActive = false;
        scanBatchIndex = 0;
        // scanBatchJobNumber säilyy kunnes jono tyhjennetään / siirretään
        updateScanBatchActions();
        renderScanTransferQueue();
        if (scanTransferQueue.length) {
            scanTransferQueueOpen = true;
            renderScanTransferQueue();
            const panel = document.getElementById('scanTransferQueuePanel');
            if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
            showToast(`Erä valmis. Siirtojonossa ${scanTransferQueue.length} tuotetta.`, 'success');
        } else {
            showToast('Erä valmis. Siirtojono on tyhjä.', 'info');
        }
        return;
    }
    updateScanBatchActions();
    await processScanFile(scanBatchFiles[scanBatchIndex]);
}

function retryCurrentScanBatchFile() {
    if (!scanBatchActive || !scanBatchFiles[scanBatchIndex]) return;
    setScanBatchErrorActions(false);
    processScanFile(scanBatchFiles[scanBatchIndex]);
}

function skipScanInBatch() {
    if (!isScanBatchMode()) return;
    setScanBatchErrorActions(false);
    const card = document.getElementById('scanReviewCard');
    if (card) card.style.display = 'none';
    clearScanPdfPreview();
    advanceScanBatch();
}

function toggleScanTransferQueuePanel() {
    scanTransferQueueOpen = !scanTransferQueueOpen;
    renderScanTransferQueue();
}

function removeFromScanTransferQueue(id) {
    scanTransferQueue = scanTransferQueue.filter(e => e.id !== id);
    renderScanTransferQueue();
}

function scanQueueBlockButtonLabel(block) {
    const date = normalizeShipDate(block && block.shipDate);
    if (!date) return block?.name || '';
    const [year, month, day] = date.split('-').map(Number);
    return `${block.name} · ${formatFinnishDate(new Date(year, month - 1, day))}`;
}

function scanQueueItemHtml(entry) {
    const calcLabel = (entry.calculator || '').replace(/-/g, ' ');
    const quantityLabel = entry.quantity > 1 ? ` · ${entry.quantity} kpl` : '';
    const fileLabel = entry.fileName ? ` · ${escapeHtml(entry.fileName)}` : '';
    const draggable = scanQueueBlocks.length ? ' draggable="true"' : '';
    return `<div class="scan-transfer-queue-item">
        <div class="scan-transfer-queue-item-main"${draggable} data-scan-queue-id="${entry.id}">
            <div class="scan-transfer-queue-item-name">${escapeHtml(entry.itemName || '(nimetön)')}</div>
            <div class="scan-transfer-queue-item-meta text-muted">${escapeHtml(calcLabel)}${quantityLabel}${fileLabel}</div>
        </div>
        <button type="button" class="btn btn-sm btn-outline-danger" onclick="removeFromScanTransferQueue(${entry.id})">Poista</button>
    </div>`;
}

function scanQueueGroupHtml(blockId, title, entries, blockName) {
    const dropId = blockId ? escapeHtml(blockId) : '';
    const items = entries.length
        ? entries.map(scanQueueItemHtml).join('')
        : '<p class="scan-transfer-queue-drop-hint">Raahaa tuote tähän</p>';
    const heading = blockId
        ? `<div class="mitat-block-header">
            <div class="mitat-block-heading"><span class="mitat-block-name">${escapeHtml(title)}</span></div>
            <button type="button" class="mitat-block-delete-btn" title="Poista lohko" aria-label="Poista lohko ${escapeHtml(blockName || title)}" onclick="event.stopPropagation(); removeScanQueueBlock('${escapeHtml(blockId)}')">×</button>
           </div>`
        : `<div class="scan-transfer-queue-group-title">${escapeHtml(title)}</div>`;
    return `<section class="scan-transfer-queue-group" data-scan-queue-drop="${dropId}">
        ${heading}
        ${items}
    </section>`;
}

function renderScanQueueBlockButtons() {
    const host = document.getElementById('scanTransferQueueBlockBtns');
    if (!host) return;
    host.innerHTML = scanQueueBlocks.map(block => {
        const pressed = block.id === scanQueueActiveBlockId;
        const buttonClass = pressed ? 'btn btn-sm btn-success' : 'btn btn-sm btn-outline-secondary';
        return `<button type="button" class="${buttonClass}" aria-pressed="${pressed}" onclick="toggleScanQueueActiveBlock('${escapeHtml(block.id)}')">${escapeHtml(scanQueueBlockButtonLabel(block))}</button>`;
    }).join('');
}

function toggleScanQueueActiveBlock(blockId) {
    scanQueueActiveBlockId = scanQueueActiveBlockId === blockId ? null : blockId;
    renderScanTransferQueue();
}

function removeScanQueueBlock(blockId) {
    const block = scanQueueBlocks.find(entry => entry.id === blockId);
    if (!block) {
        showToast('Lohkoa ei löytynyt.', 'warning');
        return;
    }
    if (!confirm(`Poistetaanko lohko ${block.name}? Tuotteet siirtyvät Ei lohkoa -listalle.`)) return;
    scanQueueBlocks = scanQueueBlocks.filter(entry => entry.id !== blockId);
    scanQueueBlockDraft = scanQueueBlockDraft.filter(entry => entry.id !== blockId);
    if (scanQueueActiveBlockId === blockId) scanQueueActiveBlockId = null;
    scanTransferQueue.forEach(entry => {
        if (entry.blockId === blockId) entry.blockId = null;
    });
    renderScanTransferQueue();
    showToast(`Lohko "${block.name}" poistettu.`, 'info');
}

function bindScanQueueDrag() {
    const list = document.getElementById('scanTransferQueueList');
    if (!list || !scanQueueBlocks.length) return;
    list.querySelectorAll('[data-scan-queue-id]').forEach(row => {
        row.addEventListener('dragstart', (event) => {
            event.dataTransfer.setData('text/plain', row.dataset.scanQueueId || '');
            event.dataTransfer.effectAllowed = 'move';
        });
    });
    list.querySelectorAll('[data-scan-queue-drop]').forEach(zone => {
        zone.addEventListener('dragover', (event) => {
            event.preventDefault();
            zone.classList.add('is-drop-target');
        });
        zone.addEventListener('dragleave', (event) => {
            if (zone.contains(event.relatedTarget)) return;
            zone.classList.remove('is-drop-target');
        });
        zone.addEventListener('drop', (event) => {
            event.preventDefault();
            const id = Number(event.dataTransfer.getData('text/plain'));
            const entry = scanTransferQueue.find(item => item.id === id);
            if (!entry) return;
            const dropId = zone.getAttribute('data-scan-queue-drop') || '';
            entry.blockId = dropId && scanQueueBlocks.some(block => block.id === dropId) ? dropId : null;
            renderScanTransferQueue();
        });
    });
}

function renderScanTransferQueue() {
    const panel = document.getElementById('scanTransferQueuePanel');
    const countEl = document.getElementById('scanTransferQueueCount');
    const body = document.getElementById('scanTransferQueueBody');
    const list = document.getElementById('scanTransferQueueList');
    const bulkBtn = document.getElementById('scanBulkTransferBtn');
    const chevron = document.getElementById('scanTransferQueueChevron');
    const n = scanTransferQueue.length;
    if (countEl) countEl.textContent = String(n);
    if (!panel) return;

    const showPanel = n > 0 || scanQueueBlocks.length > 0 || (scanBatchActive && scanBatchFiles.length > 1);
    panel.style.display = showPanel ? '' : 'none';
    if (body) body.style.display = scanTransferQueueOpen ? '' : 'none';
    if (chevron) chevron.textContent = scanTransferQueueOpen ? '▴' : '▾';
    renderScanQueueBlockButtons();

    if (list) {
        if (!scanQueueBlocks.length) {
            list.innerHTML = n
                ? scanTransferQueue.map(scanQueueItemHtml).join('')
                : '<p class="text-muted small mb-0 px-3 py-2">Jono on tyhjä.</p>';
        } else {
            const groups = scanQueueBlocks.map(block => scanQueueGroupHtml(
                block.id,
                scanQueueBlockButtonLabel(block),
                scanTransferQueue.filter(entry => entry.blockId === block.id),
                block.name
            ));
            groups.push(scanQueueGroupHtml(
                null,
                'Ei lohkoa',
                scanTransferQueue.filter(entry => !scanQueueBlocks.some(block => block.id === entry.blockId))
            ));
            list.innerHTML = groups.join('');
        }
        bindScanQueueDrag();
    }

    const canBulk = n > 0 && !scanBatchActive;
    if (bulkBtn) {
        bulkBtn.style.display = canBulk ? '' : 'none';
        bulkBtn.textContent = n === 1 ? 'Siirrä 1 tuote Tuotantoon' : `Siirrä ${n} tuotetta Tuotantoon`;
    }
    if (!n && !scanQueueBlocks.length && !scanBatchActive) scanBatchJobNumber = null;
    syncManualBulkJobLock();
}

function openScanQueueBlocksModal() {
    const field = document.getElementById('scanJobNumber');
    const typed = field ? field.value.trim() : '';
    const jobNumber = scanBatchJobNumber || typed;
    if (!jobNumber) {
        showToast('Syötä työnumero ennen lohkojen luontia.', 'warning');
        return;
    }
    if (!scanBatchJobNumber) scanBatchJobNumber = jobNumber;
    if (field) {
        field.value = scanBatchJobNumber;
        if (isScanBatchMode()) field.readOnly = true;
    }
    scanQueueBlocksJob = scanBatchJobNumber;
    scanQueueBlockDraft = scanQueueBlocks.length
        ? scanQueueBlocks.map(block => ({ ...block }))
        : getJobBlocks(jobNumber).map(block => ({
            id: block.id,
            name: block.name || '',
            shipDate: normalizeShipDate(block.shipDate)
        }));
    const countInput = document.getElementById('scanQueueBlockCount');
    const count = Math.max(1, scanQueueBlockDraft.length);
    if (countInput) {
        countInput.min = String(Math.max(1, scanQueueBlockDraft.length));
        countInput.max = '20';
        countInput.value = String(count);
    }
    const container = document.getElementById('scanQueueBlockFields');
    if (container) container.innerHTML = '';
    renderScanQueueBlockFields();
    const modalEl = document.getElementById('scanQueueBlocksModal');
    if (modalEl && window.bootstrap?.Modal) {
        bootstrap.Modal.getOrCreateInstance(modalEl).show();
    }
}

function renderScanQueueBlockFields() {
    const container = document.getElementById('scanQueueBlockFields');
    const countInput = document.getElementById('scanQueueBlockCount');
    if (!container || !countInput) return;

    const minCount = Math.max(1, scanQueueBlockDraft.length);
    countInput.min = String(minCount);
    const parsed = parseJobBlocksCount(countInput.value);
    if (parsed === null) return;
    const count = Math.max(minCount, Math.min(20, parsed));

    const previousNames = Array.from(container.querySelectorAll('.scan-queue-block-name'));
    const previousDates = Array.from(container.querySelectorAll('.scan-queue-block-date'));
    container.innerHTML = '';
    for (let i = 0; i < count; i++) {
        const existing = scanQueueBlockDraft[i] || {};
        const previousName = previousNames[i];
        const previousDate = previousDates[i];
        const wrapper = document.createElement('div');
        wrapper.className = 'scan-queue-block-field mb-3';

        const nameLabel = document.createElement('label');
        nameLabel.className = 'form-label';
        nameLabel.setAttribute('for', `scanQueueBlockName_${i}`);
        nameLabel.textContent = `Lohko ${i + 1}`;
        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.className = 'form-control scan-queue-block-name mb-2';
        nameInput.id = `scanQueueBlockName_${i}`;
        nameInput.value = (previousName?.value || '').trim() || (existing.name || '').trim() || `ERÄ ${i + 1}`;
        const blockId = previousName?.dataset.blockId || existing.id || '';
        if (blockId) nameInput.dataset.blockId = blockId;

        const dateLabel = document.createElement('label');
        dateLabel.className = 'form-label';
        dateLabel.setAttribute('for', `scanQueueBlockDate_${i}`);
        dateLabel.textContent = 'Lähtöpvm';
        const dateInput = document.createElement('input');
        dateInput.type = 'date';
        dateInput.className = 'form-control scan-queue-block-date';
        dateInput.id = `scanQueueBlockDate_${i}`;
        dateInput.value = previousDate ? previousDate.value : (normalizeShipDate(existing.shipDate) || '');

        wrapper.append(nameLabel, nameInput, dateLabel, dateInput);
        container.appendChild(wrapper);
    }
}

function commitScanQueueBlockCount() {
    const countInput = document.getElementById('scanQueueBlockCount');
    if (!countInput) return;
    const minCount = Math.max(1, scanQueueBlockDraft.length);
    const parsed = parseJobBlocksCount(countInput.value);
    const committed = parsed === null ? minCount : Math.max(minCount, Math.min(20, parsed));
    countInput.value = String(committed);
    renderScanQueueBlockFields();
}

function confirmScanQueueBlocks() {
    if (!scanBatchJobNumber) {
        showToast('Työnumero puuttuu.', 'warning');
        return;
    }
    const parsedCount = parseJobBlocksCount(document.getElementById('scanQueueBlockCount')?.value);
    if (parsedCount === null) {
        showToast('Anna lohkojen määrä.', 'warning');
        return;
    }
    commitScanQueueBlockCount();
    const nameInputs = Array.from(document.querySelectorAll('#scanQueueBlockFields .scan-queue-block-name'));
    const dateInputs = Array.from(document.querySelectorAll('#scanQueueBlockFields .scan-queue-block-date'));
    const entries = nameInputs.map((input, index) => ({
        name: input.value.trim(),
        id: input.dataset.blockId || '',
        shipDate: normalizeShipDate(dateInputs[index] && dateInputs[index].value)
    }));
    if (!entries.length || entries.some(entry => !entry.name)) {
        showToast('Anna kaikille lohkoille nimi.', 'warning');
        return;
    }
    const uniqueNames = new Set(entries.map(entry => entry.name.toLowerCase()));
    if (uniqueNames.size !== entries.length) {
        showToast('Lohkojen nimien pitää olla yksilöllisiä.', 'warning');
        return;
    }
    const knownIds = new Set(scanQueueBlockDraft.map(block => block.id).filter(Boolean));
    scanQueueBlocks = entries.map(entry => {
        const id = knownIds.has(entry.id) ? entry.id : createJobBlockId();
        const block = { id, name: entry.name };
        if (entry.shipDate) block.shipDate = entry.shipDate;
        return block;
    });
    scanQueueBlocksJob = scanBatchJobNumber;
    if (scanQueueActiveBlockId && !scanQueueBlocks.some(block => block.id === scanQueueActiveBlockId)) {
        scanQueueActiveBlockId = null;
    }
    const modalEl = document.getElementById('scanQueueBlocksModal');
    bootstrap.Modal.getInstance(modalEl)?.hide();
    renderScanTransferQueue();
    showToast('Lohkot päivitetty siirtojonoon.', 'success');
}

function escapeHtml(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function applyScanReviewToCalculator() {
    const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
    const calc = val('scanCalculator');
    const isPari = calc.includes('pariovi');

    selectCalculator(calc);

    const gapVal = val('scanGap');
    settings.gapOption = gapVal === 'saneeraus' ? 'saneeraus' : (parseInt(gapVal, 10) || 8);
    const gapSel = document.getElementById('gapOption');
    if (gapSel) gapSel.value = String(settings.gapOption);

    const kickEnabled = document.getElementById('scanKickEnabled').checked;
    settings.kickPlateEnabled = kickEnabled;
    const kickToggle = document.getElementById('kickPlateToggle');
    if (kickToggle) kickToggle.checked = kickEnabled;
    localStorage.setItem('kickPlateEnabled', kickEnabled);

    const umpioviEnabled = !!document.getElementById('scanUmpiovi')?.checked;
    settings.umpioviEnabled = umpioviEnabled;
    const umpioviToggle = document.getElementById('umpioviToggle');
    if (umpioviToggle) umpioviToggle.checked = umpioviEnabled;
    localStorage.setItem('umpioviEnabled', umpioviEnabled);

    const umpivasikkaEnabled = !!document.getElementById('scanUmpivasikka')?.checked;
    settings.umpivasikkaEnabled = umpivasikkaEnabled;
    const umpivasikkaToggle = document.getElementById('umpivasikkaToggle');
    if (umpivasikkaToggle) umpivasikkaToggle.checked = umpivasikkaEnabled;
    localStorage.setItem('umpivasikkaEnabled', umpivasikkaEnabled);

    const sealEnabled = !!document.getElementById('scanSealThreshold')?.checked;
    settings.sealThresholdEnabled = sealEnabled;
    const sealThresholdToggle = document.getElementById('sealThresholdToggle');
    if (sealThresholdToggle) sealThresholdToggle.checked = sealEnabled;
    localStorage.setItem('sealThresholdEnabled', sealEnabled);

    const paneCount = parseInt(val('scanPaneCount'), 10) || 1;
    settings.paneCount = paneCount;
    const paneCountSel = document.getElementById('paneCount');
    if (paneCountSel) paneCountSel.value = String(paneCount);
    updatePaneInputs();

    const setInput = (id, v) => { const el = document.getElementById(id); if (el && v !== '') el.value = v; };
    setInput('mainDoorWidth', val('scanMainWidth'));
    if (isPari) setInput('sideDoorWidth', val('scanSideWidth'));
    if (kickEnabled) setInput('kickPlateHeight', val('scanKickHeight'));
    for (let i = 1; i <= paneCount; i++) {
        const v = val('scanPaneHeight' + i) || val('scanPaneHeight');
        setInput('paneHeight' + i, v);
    }

    updateCalculatorInputVisibility();
    updateSettingsInfo();
    calculate();
}

function buildMittatResultsFromDom(lasilistaSize, lasilistaColor) {
    const isNoResultsTransferMode = isUmpioviNoResultsMode();
    const resultsDiv = document.getElementById('results');
    const sections = resultsDiv ? resultsDiv.querySelectorAll('.result-section') : [];
    const results = {
        calculator: currentCalculator,
        timestamp: new Date().toISOString(),
        lasilistaSize: lasilistaSize || '',
        lasilistaColor: lasilistaColor || '',
        metadataOnly: isNoResultsTransferMode,
        inputs: {
            calculator: currentCalculator,
            mainDoorWidth: document.getElementById('mainDoorWidth')?.value || '',
            sideDoorWidth: document.getElementById('sideDoorWidth')?.value || '',
            kickPlateHeight: document.getElementById('kickPlateHeight')?.value || '',
            gapOption: settings.gapOption,
            paneCount: settings.paneCount,
            kickPlateEnabled: settings.kickPlateEnabled,
            sealThresholdEnabled: settings.sealThresholdEnabled,
            umpioviEnabled: settings.umpioviEnabled,
            umpivasikkaEnabled: settings.umpivasikkaEnabled,
            formulaSet: localStorage.getItem('activeFormulaSet') || 'default',
            paneHeights: [],
            paneWidths: []
        },
        data: []
    };
    const isWindowCalc = (currentCalculator || '').includes('ikkuna');
    for (let i = 1; i <= settings.paneCount; i++) {
        results.inputs.paneHeights.push(document.getElementById(`paneHeight${i}`)?.value || '');
        const widthEl = document.getElementById(`paneWidth${i}`);
        const widthVal = widthEl?.value
            || (isWindowCalc && !widthEl ? (document.getElementById('mainDoorWidth')?.value || '') : '')
            || '';
        results.inputs.paneWidths.push(widthVal);
    }
    sections.forEach(section => {
        const titleEl = section.querySelector('h5');
        const title = titleEl ? titleEl.textContent : '';
        const items = [];
        section.querySelectorAll('.result-item').forEach(item => {
            const fullText = item.textContent.trim();
            const colonIndex = fullText.indexOf(':');
            if (colonIndex !== -1) {
                items.push({
                    label: fullText.substring(0, colonIndex).trim(),
                    value: fullText.substring(colonIndex + 1).trim()
                });
            } else {
                items.push({ label: fullText, value: '' });
            }
        });
        results.data.push({ title, items });
    });
    return results;
}

function writeMittatItems(jobNumber, itemName, itemCount, results, opts) {
    const silentMerge = !!(opts && opts.silentMerge);
    let mittatData = JSON.parse(localStorage.getItem('mittatData') || '{}');
    if (!mittatData[jobNumber]) mittatData[jobNumber] = {};

    const namesToSave = [];
    const count = Math.max(1, Math.min(99, parseInt(itemCount, 10) || 1));
    if (count === 1) namesToSave.push(itemName);
    else {
        for (let i = 1; i <= count; i++) namesToSave.push(`${itemName} (${i}.)`);
    }

    namesToSave.forEach(finalName => {
        const resultsCopy = JSON.parse(JSON.stringify(results));
        resultsCopy.timestamp = new Date().toISOString();
        if (mittatData[jobNumber][finalName]) {
            if (silentMerge) {
                mittatData[jobNumber][finalName] = mergeResults(mittatData[jobNumber][finalName], resultsCopy);
            } else {
                const action = confirm(
                    `"${finalName}" on jo tallennettu työnumerolle ${jobNumber}.\n\n` +
                    `OK = Yhdistä mitat\nPeruuta = Korvaa vanhat mitat`
                );
                if (action) {
                    mittatData[jobNumber][finalName] = mergeResults(mittatData[jobNumber][finalName], resultsCopy);
                } else {
                    mittatData[jobNumber][finalName] = resultsCopy;
                }
            }
        } else {
            mittatData[jobNumber][finalName] = resultsCopy;
        }
    });

    localStorage.setItem('mittatData', JSON.stringify(mittatData));
    return namesToSave.length;
}

function acceptScanToQueue() {
    if (!isScanBatchMode()) return;
    const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };

    let jobNumber = scanBatchJobNumber || val('scanJobNumber');
    const itemName = val('scanItemName');
    const quantity = Math.max(1, Math.min(99, parseInt(val('scanQuantity'), 10) || 1));
    const rawSize = val('scanLasilistaSize');
    const color = normalizeLasilistaColor(val('scanColor') || '');

    if (!jobNumber) {
        showToast('Syötä työnumero ennen hyväksyntää.', 'warning');
        return;
    }
    if (!itemName) {
        showToast('Syötä oven / ikkunan nimi ennen hyväksyntää.', 'warning');
        return;
    }
    if (arkNameAlreadyOnProduction(jobNumber, itemName, readArkProductId('scanItemName'))) {
        showToast('Tämä tuote on jo siirretty tuotantoon.', 'warning');
        return;
    }

    const isNoResultsTransferMode = !isScanDoorWindowMode() && isUmpioviNoResultsMode();
    if (!isNoResultsTransferMode && !rawSize) {
        showToast('Valitse lasilistojen koko ennen hyväksyntää.', 'warning');
        return;
    }
    const lasilistaSize = rawSize === 'ei-lasilistaa' ? '' : rawSize;
    let results;
    if (scanMergeFrozen) {
        results = buildScanMergedSaveBlob(lasilistaSize, color);
        if (!scanBlobHasResults(results)) {
            showToast('Ei kelvollisia tuloksia jonoon. Tarkista syötteet.', 'warning');
            return;
        }
    } else if (isScanDoorWindowMode()) {
        results = buildDoorWindowScanResults(lasilistaSize, color);
        if (!results || !(results.data || []).length) {
            showToast('Ei kelvollisia tuloksia siirrettäväksi. Tarkista syötteet.', 'warning');
            return;
        }
        applyScanReviewToCalculator();
    } else {
        applyScanReviewToCalculator();
        results = buildMittatResultsFromDom(lasilistaSize, color);
    }
    if (!scanMergeFrozen) {
        const sections = document.getElementById('results')?.querySelectorAll('.result-section') || [];
        if (sections.length === 0 && !isNoResultsTransferMode) {
            showToast('Ei kelvollisia tuloksia jonoon. Tarkista syötteet.', 'warning');
            return;
        }
    }
    results.unitCount = readScanUnitCount();
    attachKuormaQuote(results);

    if (!scanBatchJobNumber) scanBatchJobNumber = jobNumber;

    const activeBlock = scanQueueBlocks.find(block => block.id === scanQueueActiveBlockId) || null;
    const file = scanBatchFiles[scanBatchIndex];
    scanTransferQueue.push({
        id: scanQueueIdSeq++,
        fileName: file ? file.name : '',
        jobNumber: scanBatchJobNumber,
        itemName,
        quantity,
        lasilistaSize,
        lasilistaColor: color,
        calculator: (results && results.calculator) || currentCalculator,
        results,
        blockId: activeBlock ? activeBlock.id : null,
        arkProductId: readArkProductId('scanItemName')
    });
    resetScanMerge();

    const card = document.getElementById('scanReviewCard');
    if (card) card.style.display = 'none';
    clearScanPdfPreview();
    renderScanTransferQueue();
    const blockLabel = activeBlock ? ` (${activeBlock.name})` : '';
    showToast(`Lisätty siirtojonoon: ${itemName}${blockLabel}`, 'success');
    advanceScanBatch();
}

function scanQueueSavedNames(entry) {
    const count = Math.max(1, Math.min(99, parseInt(entry.quantity, 10) || 1));
    if (count === 1) return [entry.itemName];
    const names = [];
    for (let i = 1; i <= count; i++) names.push(`${entry.itemName} (${i}.)`);
    return names;
}

function persistScanQueueBlocks(jobNumber) {
    if (!jobNumber || !scanQueueBlocks.length) return;
    const jobBlocksAll = JSON.parse(localStorage.getItem('jobBlocks') || '{}');
    const existing = Array.isArray(jobBlocksAll[jobNumber]) ? jobBlocksAll[jobNumber] : [];
    const incomingById = new Map(scanQueueBlocks.map(block => [block.id, block]));
    const merged = existing.map(block => {
        const next = incomingById.get(block.id);
        if (!next) return block;
        incomingById.delete(block.id);
        const updated = { id: block.id, name: next.name };
        const date = normalizeShipDate(next.shipDate);
        if (date) updated.shipDate = date;
        return updated;
    });
    incomingById.forEach(block => {
        const created = { id: block.id, name: block.name };
        const date = normalizeShipDate(block.shipDate);
        if (date) created.shipDate = date;
        merged.push(created);
    });
    jobBlocksAll[jobNumber] = merged;
    localStorage.setItem('jobBlocks', JSON.stringify(jobBlocksAll));

    const itemBlocks = JSON.parse(localStorage.getItem('itemBlocks') || '{}');
    const blockIds = new Set(merged.map(block => block.id));
    scanTransferQueue.forEach(entry => {
        const entryJob = entry.jobNumber || scanBatchJobNumber;
        if (entryJob !== jobNumber) return;
        scanQueueSavedNames(entry).forEach(name => {
            const key = `${jobNumber}-${name}`;
            if (entry.blockId && blockIds.has(entry.blockId)) itemBlocks[key] = entry.blockId;
            else delete itemBlocks[key];
        });
    });
    localStorage.setItem('itemBlocks', JSON.stringify(itemBlocks));
}

function bulkTransferScanQueue() {
    if (!scanTransferQueue.length) {
        showToast('Siirtojono on tyhjä.', 'warning');
        return;
    }
    if (scanBatchActive) {
        showToast('Odota erän valmistumista ennen siirtoa.', 'warning');
        return;
    }

    const jobs = new Set();
    scanTransferQueue.forEach(entry => {
        const jobNumber = entry.jobNumber || scanBatchJobNumber;
        if (jobNumber) jobs.add(jobNumber);
    });
    for (const jobNumber of jobs) {
        if (isHashKoeJobNumber(jobNumber) && koeJobNumberTaken(jobNumber)) {
            showToast('Tämä työnumero on jo käytössä. Koetyö tarvitsee uuden numeron.', 'warning');
            return;
        }
    }
    const alreadyTransferred = scanTransferQueue.find((entry) => {
        const jobNumber = entry.jobNumber || scanBatchJobNumber;
        return arkNameAlreadyOnProduction(jobNumber, entry.itemName, entry.arkProductId);
    });
    if (alreadyTransferred) {
        showToast('Tämä tuote on jo siirretty tuotantoon.', 'warning');
        return;
    }

    let saved = 0;
    const arkLinks = [];
    scanTransferQueue.forEach(entry => {
        const jobNumber = entry.jobNumber || scanBatchJobNumber;
        if (!jobNumber) return;
        jobs.add(jobNumber);
        saved += writeMittatItems(
            jobNumber,
            entry.itemName,
            entry.quantity,
            entry.results,
            { silentMerge: true }
        );
        if (entry.arkProductId) {
            arkLinks.push({
                jobNumber,
                arkProductId: entry.arkProductId,
                itemName: entry.itemName,
                quantity: entry.quantity
            });
        }
    });

    if (!saved) {
        showToast('Työnumero puuttuu — siirto epäonnistui.', 'warning');
        return;
    }

    const blockJob = scanQueueBlocksJob || scanBatchJobNumber || [...jobs][0];
    persistScanQueueBlocks(blockJob);
    if (blockJob) jobs.add(blockJob);
    jobs.forEach(jobNumber => {
        if (isHashKoeJobNumber(jobNumber)) markKuormaKoeJob(jobNumber);
    });
    dualWriteMitatState([...jobs]);
    syncMitatInputsToFirestore([...jobs]);
    linkArkGradusNames(arkLinks);
    scanTransferQueue = [];
    scanQueueBlocks = [];
    scanQueueBlockDraft = [];
    scanQueueBlocksJob = null;
    scanQueueActiveBlockId = null;
    scanBatchJobNumber = null;
    scanTransferQueueOpen = false;
    renderScanTransferQueue();
    const jobLabel = [...jobs].join(', ');
    showToast(`Siirretty Tuotantoon: ${saved} tuotetta (työ ${jobLabel})`, 'success');
    refreshArkNameSuggestionViews();
    if (typeof loadMittatView === 'function') {
        try { loadMittatView(); } catch (e) { /* ohitetaan */ }
    }
}

function scanner_setStatus(active, text, pct) {
    const s = document.getElementById('scannerStatus');
    const dz = document.getElementById('scannerDropZone');
    if (!s) return;
    s.style.display = active ? '' : 'none';
    if (dz) dz.style.display = active ? 'none' : '';
    if (text) {
        const t = document.getElementById('scannerStatusText');
        if (t) t.textContent = text;
    }
    if (pct != null) {
        const bar = document.getElementById('scannerProgressBar');
        if (bar) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    }
}

function scanner_showError(msg) {
    const e = document.getElementById('scannerError');
    if (!e) return;
    if (msg) {
        e.textContent = msg;
        e.style.display = '';
    } else {
        e.style.display = 'none';
    }
}

function scanner_resetPanel() {
    scanner_setStatus(false);
    scanner_showError('');
    const fi = document.getElementById('scannerFileInput');
    if (fi) fi.value = '';
    clearScanPdfPreview();
}

function clearScanPdfPreview() {
    const preview = document.getElementById('scanPdfPreview');
    const host = document.getElementById('scanPdfPreviewHost');
    if (host) host.innerHTML = '';
    if (preview) preview.style.display = 'none';
}

function showScanPdfPreview(canvas) {
    const preview = document.getElementById('scanPdfPreview');
    const host = document.getElementById('scanPdfPreviewHost');
    if (!preview || !host || !canvas) return;
    host.innerHTML = '';
    canvas.className = 'scan-pdf-preview-canvas';
    host.appendChild(canvas);
    preview.style.display = '';
}

async function processScanFile(file) {
    const isPdf = file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || ''));
    if (!isPdf) {
        scanner_showError('Valitse PDF-tiedosto.');
        return;
    }
    if (!window.pdfjsLib) {
        scanner_showError('PDF-kirjasto ei latautunut. Tarkista verkkoyhteys ja päivitä sivu.');
        return;
    }
    scanner_showError('');
    setScanBatchErrorActions(false);
    const batchLabel = isScanBatchMode()
        ? `Avataan PDF ${scanBatchIndex + 1}/${scanBatchFiles.length}…`
        : 'Avataan PDF…';
    scanner_setStatus(true, batchLabel, 5);
    try {
        const { canvas, width, height, textTokens } = await scanner_loadPdf(file);
        let tokens = textTokens;
        if (!tokens || tokens.length < 6) {
            if (!window.Tesseract) throw new Error('OCR-kirjasto ei latautunut.');
            scanner_setStatus(true, 'Luetaan tekstiä (OCR)…', 20);
            tokens = await scanner_ocr(canvas, p =>
                scanner_setStatus(true, 'Luetaan tekstiä (OCR)…', 20 + Math.round((p || 0) * 70)));
        }
        scanner_setStatus(true, 'Tulkitaan tietoja…', 96);
        const parsed = scanner_parse(tokens, width, height);
        scanner_setStatus(false);
        showScanReview(parsed, canvas);
    } catch (err) {
        console.error('Skannausvirhe:', err);
        scanner_setStatus(false);
        scanner_showError('Skannaus epäonnistui: ' + ((err && err.message) || err));
        if (isScanBatchMode()) setScanBatchErrorActions(true);
    }
}

async function scanner_loadPdf(file) {
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(4, Math.max(1.5, 2200 / base.width));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;

    let textTokens = null;
    try {
        const tc = await page.getTextContent();
        const toks = [];
        tc.items.forEach(it => {
            const s = (it.str || '').trim();
            if (!s) return;
            const tx = pdfjsLib.Util.transform(viewport.transform, it.transform);
            const x = tx[4];
            const y = tx[5];
            const vertical = Math.abs(tx[0]) < Math.abs(tx[1]);
            const wpx = (it.width || 0) * scale;
            const hpx = (it.height || 0) * scale || Math.hypot(tx[2], tx[3]) || 10;
            const cx = vertical ? x : x + wpx / 2;
            const cy = vertical ? y + wpx / 2 : y - hpx / 2;
            toks.push({ text: s, cx, cy, vertical, conf: 99 });
        });
        const totalChars = toks.reduce((n, t) => n + t.text.length, 0);
        if (totalChars >= 25) textTokens = toks;
    } catch (e) {
        // Ei tekstikerrosta -> OCR hoitaa
    }
    return { canvas, width: canvas.width, height: canvas.height, textTokens };
}

function scanner_rotate(src, dir) {
    const W = src.width;
    const H = src.height;
    const out = document.createElement('canvas');
    const ctx = out.getContext('2d');
    out.width = H;
    out.height = W;
    if (dir === 'cw') {
        ctx.translate(H, 0);
        ctx.rotate(Math.PI / 2);
    } else {
        ctx.translate(0, W);
        ctx.rotate(-Math.PI / 2);
    }
    ctx.drawImage(src, 0, 0);
    const map = dir === 'cw'
        ? (rcx, rcy) => ({ cx: rcy, cy: H - rcx })
        : (rcx, rcy) => ({ cx: W - rcy, cy: rcx });
    return { canvas: out, map };
}

async function scanner_ocr(canvas, onProgress) {
    const worker = await Tesseract.createWorker('fin+eng', 1, {
        logger: m => {
            if (m && m.status === 'recognizing text' && onProgress) onProgress(m.progress);
        }
    });
    const tokens = [];
    const pushWords = (words, orient, map) => {
        (words || []).forEach(w => {
            const text = (w.text || '').trim();
            if (!text) return;
            if (w.confidence != null && w.confidence < 35) return;
            const bx = (w.bbox.x0 + w.bbox.x1) / 2;
            const by = (w.bbox.y0 + w.bbox.y1) / 2;
            const p = map ? map(bx, by) : { cx: bx, cy: by };
            tokens.push({ text, cx: p.cx, cy: p.cy, vertical: orient === 'v', conf: w.confidence == null ? 50 : w.confidence });
        });
    };
    try {
        let r = await worker.recognize(canvas);
        pushWords(r.data.words, 'h');
        const cw = scanner_rotate(canvas, 'cw');
        r = await worker.recognize(cw.canvas);
        pushWords(r.data.words, 'v', cw.map);
        const ccw = scanner_rotate(canvas, 'ccw');
        r = await worker.recognize(ccw.canvas);
        pushWords(r.data.words, 'v', ccw.map);
    } finally {
        await worker.terminate();
    }
    return tokens;
}

function scanner_parse(tokens, W, H) {
    const norm = tokens.map(t => ({ ...t, nx: t.cx / W, ny: t.cy / H }));
    const all = norm.map(t => t.text).join(' ');
    const low = all.toLowerCase();
    const conf = {};

    // --- Orientaatio: vaaka vs pysty ---
    // Luotettavin indikaattori on sivun itsensä dimensiosuhde W/H:
    //   Landscape-piirustus (Kontulan tyyli): PDF-sivu on vaakasuuntainen → W > H
    //   Portrait-piirustus (Kaakonojantie tyyli): PDF-sivu on pystysuuntainen → H > W
    const isLandscape = W > H;
    // Vaakakuvassa piirrustus alkaa vasta nx > 0.38 → suodatetaan vasemman tekstipalkin numerot pois
    const drawingMinNx = isLandscape ? 0.38 : 0.08;

    // --- Laskuri: ovi/ikkuna, pari/käynti, janisol/economy ---
    const hasIkkuna = /ikkuna/.test(low);
    const hasOvi = /ovi|ovet|luukku/.test(low);
    const isWindow = hasIkkuna && !hasOvi;

    // Etsi käyntioven R/L-kirjain ruudun sisältä.
    // Landscape: vain vaakateksti (Kontula). Portrait: myös pysty-R/L (moniruutu-pariovi).
    const rlTok = norm.find(t =>
        /^[RLrl]$/.test(t.text.trim()) &&
        (isLandscape ? !t.vertical : true) &&
        t.ny > 0.22 && t.ny < 0.82 &&
        t.nx > 0.15 && t.nx < 0.88
    );

    // Laske leveysvyöhykkeet heti R/L:n perusteella, jotta pariovi/käyntiovi voidaan erottaa.
    // Pariovi: molemmat puolet sivua tuottavat leveysmitta.
    // Käyntiovi: mitat löytyvät vain yhdeltä puolelta (lisäovi-puoli jää tyhjäksi).
    let _kayntiWidths = [], _lisaWidths = [];
    let splitNx = 0.5;
    let rlOnRight = false;
    if (rlTok) {
        // Vaakakuvassa leveysmitat ovat piirrustuksen yläosassa (kiinteä zona).
        // Pystykuvassa leveysmitat ovat lähellä R/L-kirjainta (ny-suhteinen).
        const _pw = isLandscape
            ? norm
                .filter(t => !t.vertical &&
                          t.nx > drawingMinNx && t.nx < 0.88 &&
                          t.ny > 0.25 && t.ny < 0.50 &&
                          /^\d{3,4}$/.test(t.text.trim()))
                .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
                .filter(o => o.v >= 150 && o.v <= 1800)
            : norm
                .filter(t => !t.vertical &&
                          t.ny > 0.50 && t.ny < 0.80 &&
                          /^\d{3,4}$/.test(t.text.trim()))
                .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
                .filter(o => o.v >= 150 && o.v <= 1800);
        if (_pw.length >= 2) {
            // Etsi leveyskandidaattien suurin nx-väli = paneelien välinen raja
            const sorted = [..._pw].sort((a, b) => a.nx - b.nx);
            let maxGap = 0;
            for (let i = 0; i < sorted.length - 1; i++) {
                const gap = sorted[i + 1].nx - sorted[i].nx;
                if (gap > maxGap) { maxGap = gap; splitNx = (sorted[i].nx + sorted[i + 1].nx) / 2; }
            }
            // rlTok kertoo kumpi puoli on käyntiovi
            rlOnRight = rlTok.nx >= splitNx;
            _kayntiWidths = _pw.filter(o => rlOnRight ? o.nx >= splitNx : o.nx < splitNx);
            _lisaWidths   = _pw.filter(o => rlOnRight ? o.nx < splitNx  : o.nx >= splitNx);
        }
        // Käyntioven ja lisäoven leveydet samalla rivillä (landscape + portrait).
        // Filtteröidään käyntiovi-kandidaatit lisäoven ny:n perusteella (Δny < 0.05),
        // jotta eri rivin kokonaisleveys (esim. alaosan 1390/990) ei päädy syötteeksi.
        if (_lisaWidths.length > 0 && _kayntiWidths.length > 0) {
            const refNy = _lisaWidths[0].ny;
            const sameRow = _kayntiWidths.filter(o => Math.abs(o.ny - refNy) < 0.05);
            _kayntiWidths = sameRow.length > 0 ? sameRow : [];
        }
    }
    // --- Moniruutu-tunnistus ENNEN pariovi/kayntiovi-valintaa ---
    // >=2 samaa pystykorkeutta alueella 200-900 -> lasiruudut (ei kokonaiskorkeus 1400+)
    const phMinNx = Math.max(drawingMinNx, 0.08);
    const phMaxNx = isLandscape ? 0.90 : 0.80;
    let paneCount = 1;
    conf.paneCount = 'low';
    let isMultiPane = false;
    let multiPaneHeight = null;
    {
        const multiCands = norm
            .filter(t => t.vertical && t.nx > phMinNx && t.nx < phMaxNx && /^\d{3,4}$/.test(t.text.trim()))
            .map(t => parseInt(t.text, 10))
            .filter(v => v >= 200 && v <= 900);
        const freq = {};
        multiCands.forEach(v => { freq[v] = (freq[v] || 0) + 1; });
        let bestV = null, bestN = 0;
        Object.keys(freq).forEach(k => {
            const n = freq[k];
            const v = parseInt(k, 10);
            if (n >= 2 && n > bestN) { bestN = n; bestV = v; }
        });
        if (bestV != null && bestN >= 2 && bestN <= 12) {
            isMultiPane = true;
            paneCount = bestN;
            multiPaneHeight = bestV;
            conf.paneCount = 'ok';
        }
    }

    // Eri korkuiset ruudut: pystymitat samassa pystylinjassa (Δnx < 0.02), ylhäältä alas.
    // Ei aseta isMultiPanea, jotta leveys- ja pariovihaarat pysyvät ennallaan.
    // Linja, jolla on ulkomitta >= 1400 mm (esim. 2090), hylätään kokonaan.
    let paneHeights = null;
    if (!isMultiPane) {
        const colCands = norm
            .filter(t => t.vertical && t.nx > phMinNx && t.nx < phMaxNx && /^\d{3,4}$/.test(t.text.trim()))
            .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
            .filter(o => o.v >= 200 && o.v <= 4000);
        colCands.sort((a, b) => a.nx - b.nx || a.ny - b.ny);
        const heightCols = [];
        colCands.forEach(o => {
            const col = heightCols.find(c => Math.abs(c.nx - o.nx) < 0.02);
            if (col) col.items.push(o);
            else heightCols.push({ nx: o.nx, items: [o] });
        });
        const paneCols = heightCols.filter(c =>
            c.items.length >= 2 && c.items.length <= 12 && c.items.every(o => o.v < 1400)
        );
        paneCols.sort((a, b) => {
            if (b.items.length !== a.items.length) return b.items.length - a.items.length;
            const span = items => Math.max(...items.map(o => o.ny)) - Math.min(...items.map(o => o.ny));
            return span(b.items) - span(a.items);
        });
        if (paneCols.length) {
            paneHeights = paneCols[0].items.slice().sort((a, b) => a.ny - b.ny).map(o => o.v);
            paneCount = paneHeights.length;
            conf.paneCount = 'ok';
        }
    }

    // Pariovi: isPariByRL TAI moniruutu-pariovi (vahvistettu kahdella leveydella).
    // Moniruutu-kayntiovi: katisyys-L + alaosan 990 ei saa tehda pariovea.
    const isPariByRL = rlTok != null && _kayntiWidths.length > 0 && _lisaWidths.length > 0;
    let isMultiPanePari = false;
    if (isMultiPane && isPariByRL) {
        const multiPwProbe = norm
            .filter(t => !t.vertical &&
                         t.nx > drawingMinNx && t.nx < 0.92 &&
                         t.ny > 0.40 && t.ny < 0.70 &&
                         /^\d{3,4}$/.test(t.text.trim()))
            .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
            .filter(o => o.v >= 150 && o.v <= 1800 && o.v !== multiPaneHeight);
        if (multiPwProbe.length >= 2) {
            const sorted = [...multiPwProbe].sort((a, b) => a.nx - b.nx);
            let localSplit = 0.5, maxGap = 0;
            for (let i = 0; i < sorted.length - 1; i++) {
                const gap = sorted[i + 1].nx - sorted[i].nx;
                if (gap > maxGap) { maxGap = gap; localSplit = (sorted[i].nx + sorted[i + 1].nx) / 2; }
            }
            if (maxGap > 0.06) {
                const kayntiOnRight = rlTok.nx >= localSplit;
                let kW = multiPwProbe.filter(o => kayntiOnRight ? o.nx >= localSplit : o.nx < localSplit);
                const lW = multiPwProbe.filter(o => kayntiOnRight ? o.nx < localSplit : o.nx >= localSplit);
                if (kW.length && lW.length) {
                    const refNy = lW[0].ny;
                    kW = kW.filter(o => Math.abs(o.ny - refNy) < 0.05);
                    isMultiPanePari = kW.length > 0;
                }
            }
        }
    }
    const isPari = isMultiPanePari || (!isMultiPane && (isPariByRL || /pariov|pari\s*-?\s*ov|2\s*-?\s*lehti|kaksilehti/.test(low)));

    const family = /economy|\beco\b/.test(low) ? 'economy' : 'janisol';
    let calculator;
    if (isWindow) calculator = family + '-ikkuna';
    else calculator = family + (isPari ? '-pariovi' : '-kayntiovi');
    conf.calculator = (hasIkkuna || hasOvi || isPariByRL || isMultiPane) ? 'ok' : 'low';

    // --- Rako (vain ovet) ---
    let gapOption = 8;
    conf.gapOption = 'low';
    const gm = low.match(/(8|10|15)\s*mm\s*rako/) || low.match(/rako\s*:?\s*(8|10|15)/);
    if (gm) {
        gapOption = parseInt(gm[1], 10);
        conf.gapOption = 'ok';
    }
    if (/saneeraus/.test(low)) {
        gapOption = 'saneeraus';
        conf.gapOption = 'ok';
    }

    // --- Lasilista / lyöntilista paksuus (esim 12x20) ---
    let lasilistaSize = '';
    conf.lasilistaSize = 'low';
    const sm = all.match(/\b(12|15|20|25|30|35|40)\s*[xX×*]\s*20\b/);
    if (sm) {
        lasilistaSize = sm[1] + 'x20';
        conf.lasilistaSize = 'ok';
    }

    // --- Potkupelti + korkeus ---
    const kickPlateEnabled = /potku/.test(low);
    let kickPlateHeight = '';
    conf.kickPlateHeight = 'low';
    if (kickPlateEnabled) {
        const kc = norm
            .filter(t => {
                const raw = t.text.trim();
                if (!(t.nx > drawingMinNx && t.nx > (isLandscape ? 0.75 : 0.5) && t.ny > 0.62)) return false;
                return /^[Ll]?\d{3}$/.test(raw);
            })
            .map(t => ({
                v: parseInt(t.text.trim().replace(/^[Ll]/, ''), 10),
                ny: t.ny,
                vertical: !!t.vertical
            }))
            .filter(o => o.v >= 100 && o.v <= 800);
        if (kc.length) {
            const vert = kc.filter(o => o.vertical);
            const pool = vert.length ? vert : kc;
            pool.sort((a, b) => b.ny - a.ny);
            kickPlateHeight = pool[0].v;
            conf.kickPlateHeight = 'ok';
        }
    }

    // --- Leveydet (vaaka, alaosa) ---
    const widthCands = norm
        .filter(t => !t.vertical && t.nx > drawingMinNx && t.ny > 0.6 && /^\d{3,4}$/.test(t.text.trim()))
        .map(t => parseInt(t.text, 10))
        .filter(v => v >= 400 && v <= 4000);
    const uniqW = [...new Set(widthCands)].sort((a, b) => b - a);
    let mainDoorWidth = '';
    let sideDoorWidth = '';
    conf.mainDoorWidth = 'low';
    conf.sideDoorWidth = 'low';
    if (isWindow) {
        if (uniqW.length) mainDoorWidth = uniqW[0];
    } else if (isMultiPanePari) {
        // Moniruutu-pariovi: leveydet ruudun sisalla (ny 0.40-0.70), sama rivi (Δny < 0.05).
        const multiPw = norm
            .filter(t => !t.vertical &&
                         t.nx > drawingMinNx && t.nx < 0.92 &&
                         t.ny > 0.40 && t.ny < 0.70 &&
                         /^\d{3,4}$/.test(t.text.trim()))
            .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
            .filter(o => o.v >= 150 && o.v <= 1800 && o.v !== multiPaneHeight);
        if (multiPw.length >= 2) {
            const sorted = [...multiPw].sort((a, b) => a.nx - b.nx);
            let localSplit = 0.5, maxGap = 0;
            for (let i = 0; i < sorted.length - 1; i++) {
                const gap = sorted[i + 1].nx - sorted[i].nx;
                if (gap > maxGap) { maxGap = gap; localSplit = (sorted[i].nx + sorted[i + 1].nx) / 2; }
            }
            const kayntiOnRight = rlTok.nx >= localSplit;
            let kW = multiPw.filter(o => kayntiOnRight ? o.nx >= localSplit : o.nx < localSplit);
            const lW = multiPw.filter(o => kayntiOnRight ? o.nx < localSplit : o.nx >= localSplit);
            if (kW.length && lW.length) {
                const refNy = lW[0].ny;
                kW = kW.filter(o => Math.abs(o.ny - refNy) < 0.05);
            }
            if (kW.length) { mainDoorWidth = Math.max(...kW.map(o => o.v)); conf.mainDoorWidth = 'ok'; }
            if (lW.length) { sideDoorWidth = Math.max(...lW.map(o => o.v)); conf.sideDoorWidth = 'ok'; }
        }
    } else if (isMultiPane) {
        // Moniruutu-kayntiovi: leveys ruudun sisalla (ny 0.40-0.70); ei lisaovea
        const topNxMin = isLandscape ? drawingMinNx : 0.42;
        const multiW = norm
            .filter(t => !t.vertical &&
                         t.nx > topNxMin && t.nx < 0.92 &&
                         t.ny > 0.40 && t.ny < 0.70 &&
                         /^\d{3,4}$/.test(t.text.trim()))
            .map(t => parseInt(t.text, 10))
            .filter(v => v >= 200 && v <= 1800 && v !== multiPaneHeight);
        if (multiW.length) {
            mainDoorWidth = Math.min(...multiW);
            conf.mainDoorWidth = 'ok';
        }
        if (!mainDoorWidth) {
            if (uniqW.length >= 2) mainDoorWidth = uniqW[1];
            else if (uniqW.length === 1) mainDoorWidth = uniqW[0];
        }
        sideDoorWidth = '';
        conf.sideDoorWidth = 'ok';
    } else if (isPariByRL) {
        // Kaytetaan jo laskettuja vyohyketaulukoita (_kayntiWidths / _lisaWidths)
        if (_kayntiWidths.length) { mainDoorWidth = Math.max(..._kayntiWidths.map(o => o.v)); conf.mainDoorWidth = 'ok'; }
        if (_lisaWidths.length)   { sideDoorWidth = Math.max(..._lisaWidths.map(o => o.v));   conf.sideDoorWidth = 'ok'; }
    } else if (isPari) {
        if (uniqW.length >= 3) { mainDoorWidth = uniqW[1]; sideDoorWidth = uniqW[2]; }
        else if (uniqW.length === 2) { mainDoorWidth = uniqW[0]; sideDoorWidth = uniqW[1]; }
        else if (uniqW.length === 1) { mainDoorWidth = uniqW[0]; }
    } else {
        // Käyntiovi (yksittäinen): etsi ruudun sisäinen leveys piirustuksen yläosasta.
        // Landscape-sivulla sisämitta on ny < 0.50, portrait-sivulla ny < 0.55.
        // Ulkokehysmitta on alaosassa (ny > 0.6) → widthCands-fallback jos ei löydy.
        const topNyMax = isLandscape ? 0.50 : 0.55;
        const topNxMin = isLandscape ? drawingMinNx : 0.42;
        const upperW = norm
            .filter(t => !t.vertical &&
                         t.nx > topNxMin && t.nx < 0.92 &&
                         t.ny > 0.10 && t.ny < topNyMax &&
                         /^\d{3,4}$/.test(t.text.trim()))
            .map(t => parseInt(t.text, 10))
            .filter(v => v >= 200 && v <= 1800);
        if (upperW.length) {
            mainDoorWidth = Math.min(...upperW);
            conf.mainDoorWidth = 'ok';
        }
        if (!mainDoorWidth) {
            if (uniqW.length >= 2) mainDoorWidth = uniqW[1];
            else if (uniqW.length === 1) mainDoorWidth = uniqW[0];
        }
    }

    // --- Ruudun korkeus (pysty, keskialue) ---
    // Moniruutu: toistuva lasiruudun korkeus (isMultiPane) - ei Math.max / kokonaiskorkeus.
    // Landscape + rlTok: paneelin korkeusmerkki on aina lahimpana rlTok:ia.
    // Portrait / ei rlTok: kaytetaan kiinteaa nx-aluetta ja Math.max:ia.
    let paneHeight = '';
    conf.paneHeight = 'low';
    if (isMultiPane && multiPaneHeight != null) {
        paneHeight = multiPaneHeight;
        conf.paneHeight = 'ok';
    } else if (paneHeights && paneHeights.length) {
        paneHeight = paneHeights[0];
        conf.paneHeight = 'ok';
    } else {
        let phCands = norm
            .filter(t => t.vertical && t.nx > phMinNx && t.nx < phMaxNx && /^\d{3,4}$/.test(t.text.trim()))
            .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
            .filter(o => o.v >= 200 && o.v <= 4000);
        if (!phCands.length && !isLandscape && isPariByRL) {
            phCands = norm
                .filter(t => t.vertical && Math.abs(t.nx - rlTok.nx) < 0.22 && /^\d{3,4}$/.test(t.text.trim()))
                .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
                .filter(o => o.v >= 200 && o.v <= 4000);
        }
        if (!phCands.length) {
            const fbMinNx = isLandscape ? phMinNx : 0.08;
            const fbMaxNx = isLandscape ? 0.90 : 0.82;
            phCands = norm
                .filter(t => t.vertical && t.nx > fbMinNx && t.nx < fbMaxNx && /^\d{3,4}$/.test(t.text.trim()))
                .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
                .filter(o => o.v >= 200 && o.v <= 4000);
        }
        if (phCands.length) {
            if (isLandscape && rlTok) {
                // Oven ruutu on R/L-lehden keskivyöhykkeellä — ei yläikkunan 345 (pdf.js: R vaakasuora)
                const midPh = phCands.filter(o => o.ny > 0.40 && o.ny < 0.78);
                const pool = midPh.length ? midPh : phCands;
                pool.sort((a, b) => Math.abs(a.nx - rlTok.nx) - Math.abs(b.nx - rlTok.nx));
                paneHeight = pool[0].v;
            } else {
                paneHeight = Math.max(...phCands.map(o => o.v));
            }
            conf.paneHeight = 'ok';
        }
    }

    // --- Työnumero ---
    // Labelin jälkeen: viivamuoto (123-26) TAI kompakti 4–6 numeroa (12326 / 15926).
    // Fallback ilman labelia: vain viivamuoto (ei pelkkää 4–6-numeroista → mitat kuten 1875).
    let jobNumber = '';
    conf.jobNumber = 'low';
    const jm = all.match(/ty[öo]\s*-?\s*numero\s*:?\s*([0-9]{1,4}\s*-\s*[0-9]{2,4}|[0-9]{4,6})/i);
    if (jm) {
        jobNumber = jm[1].replace(/\s+/g, '');
        conf.jobNumber = 'ok';
    } else {
        const j2 = all.match(/\b(\d{2,4}-\d{2,4})\b/);
        if (j2) jobNumber = j2[1];
    }

    // --- Määrä ---
    let quantity = 1;
    conf.quantity = 'low';
    const qm = all.match(/m[äa]{1,2}r[äa]\s*:?\s*(\d{1,3})/i);
    if (qm) {
        quantity = parseInt(qm[1], 10) || 1;
        conf.quantity = 'ok';
    }

    // --- Väri (kaksivärisessä lasilista = sisäväri) ---
    let color = '';
    conf.color = 'low';
    const sisaM = low.match(/sis[äa][^]{0,30}?ral\s*([0-9]{3,4})/i);
    const ralAll = [...all.matchAll(/ral\s*([0-9]{3,4})/ig)];
    if (sisaM) {
        color = 'RAL ' + sisaM[1].trim().toUpperCase();
        conf.color = 'ok';
    } else if (ralAll.length) {
        color = 'RAL ' + ralAll[0][1];
        conf.color = ralAll.length === 1 ? 'ok' : 'low';
    }
    // RR-värit (Ruukki), esim. "RR 23" — käytetään jos RAL ei löytynyt
    if (!color) {
        const rrM = all.match(/\bRR\s*(\d{2,3})\b/i);
        if (rrM) {
            color = 'RR ' + rrM[1];
            conf.color = 'ok';
        }
    }

    // --- Nimi (otsikkolohko, vasen ylä) ---
    // Otsikkolohkon rakenne on AINA: Rivi1=Pos./Määrä, Rivi2=Tuotekoodi, Rivi3=Työmaa, Rivi4=Työnumero, Rivi5=Ulkoa katsottuna
    let itemName = '';
    conf.itemName = 'low';
    const titleToks = norm
        .filter(t => !t.vertical && t.ny < 0.32 && t.nx < 0.62)
        .sort((a, b) => (a.ny - b.ny) || (a.nx - b.nx));
    const lines = [];
    titleToks.forEach(t => {
        let line = lines.find(L => Math.abs(L.ny - t.ny) < 0.02);
        if (!line) {
            line = { ny: t.ny, parts: [] };
            lines.push(line);
        }
        line.parts.push(t);
    });
    lines.sort((a, b) => a.ny - b.ny);
    const lineStrs = lines.map(L => L.parts.sort((a, b) => a.nx - b.nx).map(p => p.text).join(' ').trim());

    // Rakenteellinen poiminta: etsi "Pos."-rivi → seuraava rivi on tuotekoodi/nimi
    // Nimi saattaa jakautua kahdelle riville: Rivi2=koodi, Rivi3=tyyppi.
    // Rivi3 otetaan mukaan jos se ei ole "Työ:", "Työnumero:", "Ulkoa katsottuna" jne.
    const skipLine = /ty[öo]\s*:|työnumero|ulkoa\s*katsottuna|pos\./i;
    const posLineIdx = lines.findIndex(L =>
        L.parts.some(p => /^pos\./i.test(p.text.trim()))
    );
    if (posLineIdx >= 0 && posLineIdx + 1 < lines.length) {
        const nextLine = lines[posLineIdx + 1];
        const candidate = nextLine.parts.sort((a, b) => a.nx - b.nx).map(p => p.text).join(' ').trim();
        if (candidate.length >= 2) {
            itemName = candidate;
            conf.itemName = 'ok';
            // Tarkista myös Pos.+2 — nimi saattaa jakautua kahdelle riville
            if (posLineIdx + 2 < lines.length) {
                const nextLine2 = lines[posLineIdx + 2];
                const candidate2 = nextLine2.parts.sort((a, b) => a.nx - b.nx).map(p => p.text).join(' ').trim();
                if (candidate2.length >= 2 && !skipLine.test(candidate2)) {
                    itemName = itemName + ' ' + candidate2;
                }
            }
        }
    }

    // Fallback: avainsana- ja exclude-pohjainen haku
    // Exclude-regex: m[äa]{1,2}r\b ei osu "MÄRKÄET"-sanaan (K seuraa R:ää, ei sanarajaa)
    const exclude = /ty[öo]|numero|m[äa]{1,2}r\b|pos\.|\bral\b|janisol|economy|lasi|kynnys|profiili|matta|lyönti/i;
    if (!itemName) {
        for (const s of lineStrs) {
            if (/ovi|ikkuna|ovet|luukku/i.test(s) && !exclude.test(s)) {
                itemName = s.replace(/\s+/g, ' ').trim();
                conf.itemName = 'ok';
                break;
            }
        }
    }
    if (!itemName) {
        const cand = lineStrs.find(s => s.length >= 4 && !exclude.test(s) && /[a-zäöå]/i.test(s));
        if (cand) itemName = cand.replace(/\s+/g, ' ').trim();
    }

    // --- Ruutumaara (teksti) — moniruutu-haara asettaa paneCount jo aiemmin ---
    if (!isMultiPane && !(paneHeights && paneHeights.length)) {
        const pcm = all.match(/\b(\d{1,2})\s*ruut/i);
        if (pcm) {
            const v = parseInt(pcm[1], 10);
            if (v >= 1 && v <= 12) { paneCount = v; conf.paneCount = 'ok'; }
        }
    }

    // --- Umpiovi ---
    let umpioviEnabled = false;
    conf.umpioviEnabled = 'low';
    if (/umpiov|umpi.?ov/i.test(all)) { umpioviEnabled = true; conf.umpioviEnabled = 'ok'; }

    // --- Umpivasikka ---
    let umpivasikkaEnabled = false;
    conf.umpivasikkaEnabled = 'low';
    if (/umpivasikka|vasikka/i.test(all)) { umpivasikkaEnabled = true; conf.umpivasikkaEnabled = 'ok'; }

    // --- Tiivistekynnys ---
    let sealThresholdEnabled = false;
    conf.sealThresholdEnabled = 'low';
    if (/tiiviste\s*kynnys|tiivistekynnys/i.test(all)) { sealThresholdEnabled = true; conf.sealThresholdEnabled = 'ok'; }

    // --- Ovi + yläikkuna (erillinen haara; ei muuta _pw / isPariByRL) ---
    let isDoorWindow = false;
    let windowWidth = '';
    let windowHeight = '';
    let windowCalculator = '';
    conf.windowWidth = 'low';
    conf.windowHeight = 'low';
    if (!isWindow && !isMultiPane && !(paneHeights && paneHeights.length)) {
        const winNyMax = isLandscape ? 0.38 : 0.32;
        const winNyMin = isLandscape ? 0.12 : 0.08;
        const doorLeafSet = new Set(
            [mainDoorWidth, sideDoorWidth].filter(v => v !== '' && v != null).map(Number)
        );
        const wwCands = norm
            .filter(t => !t.vertical &&
                         t.nx > drawingMinNx && t.nx < 0.92 &&
                         t.ny > winNyMin && t.ny < winNyMax &&
                         /^\d{3,4}$/.test(t.text.trim()))
            .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
            .filter(o => o.v >= 400 && o.v <= 2500 && !doorLeafSet.has(o.v));
        // Älä sulje pois early paneHeightia (pdf.js voi asettaa sen 345:ksi ennen ovi+ikkuna-haaraa)
        const whCands = norm
            .filter(t => t.vertical &&
                         t.nx > drawingMinNx && t.nx < 0.88 &&
                         t.ny > winNyMin && t.ny < winNyMax &&
                         /^\d{3}$/.test(t.text.trim()))
            .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
            .filter(o => o.v >= 200 && o.v <= 700 &&
                         o.v !== Number(kickPlateHeight));
        if (wwCands.length && whCands.length) {
            wwCands.sort((a, b) => b.v - a.v);
            const ww = wwCands[0];
            windowWidth = ww.v;

            // R/L myös pystytokenina (TLO landscape) — ruutukorkeus luetaan tämän lehden SISÄLTÄ
            const rlFlex = rlTok || norm.find(t =>
                /^[RLrl]$/.test(t.text.trim()) &&
                t.ny > 0.22 && t.ny < 0.82 &&
                t.nx > drawingMinNx && t.nx < 0.88
            );

            // Landscape + pysty-R: palauta käynti/lisä oven vyöhykkeestä ikkunan alta
            if (!mainDoorWidth || !sideDoorWidth || !rlTok) {
                const doorPw = norm
                    .filter(t => !t.vertical &&
                                 t.nx > drawingMinNx && t.nx < 0.88 &&
                                 t.ny >= winNyMax && t.ny < (isLandscape ? 0.55 : 0.80) &&
                                 /^\d{3,4}$/.test(t.text.trim()))
                    .map(t => ({ v: parseInt(t.text, 10), nx: t.nx, ny: t.ny }))
                    .filter(o => o.v >= 150 && o.v <= 1800 && o.v !== windowWidth);
                if (doorPw.length >= 2) {
                    const sorted = [...doorPw].sort((a, b) => a.nx - b.nx);
                    let localSplit = 0.5, maxGap = 0;
                    for (let i = 0; i < sorted.length - 1; i++) {
                        const gap = sorted[i + 1].nx - sorted[i].nx;
                        if (gap > maxGap) { maxGap = gap; localSplit = (sorted[i].nx + sorted[i + 1].nx) / 2; }
                    }
                    const refNx = rlFlex ? rlFlex.nx : localSplit;
                    const kayntiOnRight = refNx >= localSplit;
                    let kW = doorPw.filter(o => kayntiOnRight ? o.nx >= localSplit : o.nx < localSplit);
                    let lW = doorPw.filter(o => kayntiOnRight ? o.nx < localSplit : o.nx >= localSplit);
                    if (kW.length && lW.length) {
                        const refNy = lW[0].ny;
                        kW = kW.filter(o => Math.abs(o.ny - refNy) < 0.05);
                        if (kW.length) {
                            mainDoorWidth = Math.max(...kW.map(o => o.v));
                            sideDoorWidth = Math.max(...lW.map(o => o.v));
                            conf.mainDoorWidth = 'ok';
                            conf.sideDoorWidth = 'ok';
                            if (!String(calculator).includes('pariovi') && !String(calculator).includes('ikkuna')) {
                                calculator = family + '-pariovi';
                            }
                        }
                    }
                }
            }

            // Oven ruutukorkeus: R/L-ruudun SISÄLTÄ (lähin rlFlex.nx) — ei ulkokehystä 2090/2530
            const doorPhAll = norm
                .filter(t => t.vertical &&
                             t.nx > drawingMinNx && t.nx < 0.88 &&
                             t.ny >= winNyMax && t.ny < 0.78 &&
                             /^\d{3,4}$/.test(t.text.trim()))
                .map(t => ({ v: parseInt(t.text, 10), nx: t.nx }))
                .filter(o => o.v >= 800 && o.v <= 2500);
            let doorPh = doorPhAll;
            if (rlFlex) {
                doorPh = doorPhAll.filter(o => Math.abs(o.nx - rlFlex.nx) < 0.22);
                if (!doorPh.length) doorPh = doorPhAll;
                doorPh = doorPh.slice().sort((a, b) => Math.abs(a.nx - rlFlex.nx) - Math.abs(b.nx - rlFlex.nx));
            } else {
                doorPh = doorPhAll.slice().sort((a, b) => Math.abs(a.nx - ww.nx) - Math.abs(b.nx - ww.nx));
            }

            if (doorPh.length) {
                const doorPick = doorPh[0];
                paneHeight = doorPick.v;
                conf.paneHeight = 'ok';
                // Ikkunan korkeus: sama pystylinja kuin oven ruutu (yläikkuna)
                const whAligned = whCands
                    .filter(o => o.v !== Number(paneHeight) && o.v !== Number(kickPlateHeight))
                    .slice()
                    .sort((a, b) => Math.abs(a.nx - doorPick.nx) - Math.abs(b.nx - doorPick.nx));
                const wh = whAligned[0];
                if (wh && Math.abs(wh.nx - doorPick.nx) < 0.12) {
                    isDoorWindow = true;
                    windowHeight = wh.v;
                    windowCalculator = family + '-ikkuna';
                    conf.windowWidth = 'ok';
                    conf.windowHeight = 'ok';
                } else {
                    windowWidth = '';
                }
            } else {
                windowWidth = '';
            }
        }
    }

    return {
        calculator, gapOption, lasilistaSize,
        kickPlateEnabled, kickPlateHeight,
        mainDoorWidth, sideDoorWidth, paneHeight, paneHeights,
        paneCount, umpioviEnabled, umpivasikkaEnabled, sealThresholdEnabled,
        jobNumber, itemName, quantity, color,
        isDoorWindow, windowWidth, windowHeight, windowCalculator,
        conf
    };
}


function updateScanPaneInputs(count, heights) {
    let container = document.getElementById('scanPaneHeightInputs');
    if (!container) {
        container = document.createElement('div');
        container.className = 'row';
        container.id = 'scanPaneHeightInputs';
        const kickWrap = document.getElementById('scanKickHeightWrap');
        const measureRow = kickWrap && kickWrap.parentElement;
        if (measureRow && measureRow.parentElement) {
            measureRow.insertAdjacentElement('afterend', container);
        } else {
            const body = document.querySelector('#scanReviewCard .card-body');
            const prod = body && body.querySelector('.border-top');
            if (!body) return;
            if (prod) body.insertBefore(container, prod);
            else body.appendChild(container);
        }
    }
    const n = Math.max(1, Math.min(12, parseInt(count, 10) || 1));
    const vals = Array.isArray(heights) ? heights : [];
    container.innerHTML = '';
    for (let i = 1; i <= n; i++) {
        const col = document.createElement('div');
        col.className = 'col-md-6 col-lg-3';
        const wrap = document.createElement('div');
        wrap.className = 'mb-3';
        const label = document.createElement('label');
        label.className = 'form-label';
        label.setAttribute('for', 'scanPaneHeight' + i);
        label.textContent = n === 1 ? 'Ruudun korkeus (mm)' : ('Ruutu ' + i + ' korkeus (mm)');
        const input = document.createElement('input');
        input.type = 'number';
        input.className = 'form-control';
        input.id = 'scanPaneHeight' + i;
        const hv = vals[i - 1];
        input.value = (hv == null || hv === '') ? '' : hv;
        input.addEventListener('input', () => calculateFromScanReview());
        wrap.appendChild(label);
        wrap.appendChild(input);
        col.appendChild(wrap);
        container.appendChild(col);
    }
}

function updateScanReviewVisibility() {
    const calc = document.getElementById('scanCalculator').value;
    const isPari = calc.includes('pariovi');
    const isWindow = calc.includes('ikkuna');
    const isDoor = !isWindow;
    const umpioviChecked = !!document.getElementById('scanUmpiovi')?.checked;
    const doorWindowOn = !!document.getElementById('scanDoorWindowMode')?.checked;

    const sideWrap = document.getElementById('scanSideWidthWrap');
    const gapWrap = document.getElementById('scanGapWrap');
    const mainLabel = document.getElementById('scanMainWidthLabel');
    const umpioviWrap = document.getElementById('scanUmpioviWrap');
    const umpivasikkaWrap = document.getElementById('scanUmpivasikkaWrap');
    const sealWrap = document.getElementById('scanSealThresholdWrap');
    const kickHeightWrap = document.getElementById('scanKickHeightWrap');
    const kickEnabled = !!document.getElementById('scanKickEnabled')?.checked;
    const doorSec = document.getElementById('scanDoorSectionLabel');
    const winSec = document.getElementById('scanWindowSection');
    const badge = document.getElementById('scanDoorWindowBadge');
    const winKickWrap = document.getElementById('scanWindowKickHeightWrap');
    const winKickOn = !!document.getElementById('scanWindowKickEnabled')?.checked;

    if (sideWrap) sideWrap.style.display = isPari ? '' : 'none';
    if (gapWrap) gapWrap.style.display = isWindow ? 'none' : '';
    if (mainLabel) mainLabel.textContent = isWindow ? 'Ruudun leveys' : 'Käyntioven leveys';
    if (umpioviWrap) umpioviWrap.style.display = isDoor ? '' : 'none';
    if (sealWrap) sealWrap.style.display = isDoor ? '' : 'none';
    if (umpivasikkaWrap) umpivasikkaWrap.style.display = (isPari && !umpioviChecked) ? '' : 'none';
    if (kickHeightWrap) kickHeightWrap.style.display = kickEnabled ? '' : 'none';
    if (doorSec) doorSec.style.display = doorWindowOn ? '' : 'none';
    if (winSec) winSec.style.display = doorWindowOn ? '' : 'none';
    if (badge) badge.style.display = doorWindowOn ? '' : 'none';
    if (winKickWrap) winKickWrap.style.display = (doorWindowOn && winKickOn) ? '' : 'none';
    syncScanWindowCalculatorFromDoor();
    applyScanMergeFieldVisibility();
}

function showScanReview(parsed, canvas) {
    resetScanMerge();
    const setV = (id, v) => { const el = document.getElementById(id); if (el) el.value = (v == null ? '' : v); };
    const mark = (id, ok) => { const el = document.getElementById(id); if (el) el.classList.toggle('scan-uncertain', ok !== 'ok'); };

    if (canvas) showScanPdfPreview(canvas);

    setV('scanCalculator', parsed.calculator);
    setV('scanGap', String(parsed.gapOption));
    setV('scanMainWidth', parsed.mainDoorWidth);
    setV('scanSideWidth', parsed.sideDoorWidth);
    setV('scanKickHeight', parsed.kickPlateHeight);
    const _pc = parsed.paneCount || 1;
    const _ph = parsed.paneHeight;
    const _heights = (parsed.paneHeights && parsed.paneHeights.length)
        ? parsed.paneHeights
        : Array.from({ length: _pc }, () => _ph);
    updateScanPaneInputs(_pc, _heights);
    setV('scanJobNumber', parsed.jobNumber);
    clearArkProductId('scanItemName');
    setV('scanItemName', parsed.itemName);
    setV('scanQuantity', parsed.quantity || 1);
    setV('scanLasilistaSize', parsed.lasilistaSize);
    setV('scanColor', parsed.color);

    applyScanBatchJobLock(parsed.jobNumber);
    refreshArkNameSuggestions('scanJobNumber', 'scanArkNames', 'scanItemName');
    updateScanBatchActions();
    renderScanTransferQueue();

    const kickToggle = document.getElementById('scanKickEnabled');
    if (kickToggle) kickToggle.checked = parsed.kickPlateEnabled;

    setV('scanPaneCount', parsed.paneCount || 1);
    const umpioviEl = document.getElementById('scanUmpiovi');
    if (umpioviEl) umpioviEl.checked = !!parsed.umpioviEnabled;
    const umpivasikkaEl = document.getElementById('scanUmpivasikka');
    if (umpivasikkaEl) umpivasikkaEl.checked = !!parsed.umpivasikkaEnabled;
    const sealEl = document.getElementById('scanSealThreshold');
    if (sealEl) sealEl.checked = !!parsed.sealThresholdEnabled;

    const dwMode = document.getElementById('scanDoorWindowMode');
    if (dwMode) dwMode.checked = !!parsed.isDoorWindow;
    setV('scanWindowWidth', parsed.windowWidth || '');
    setV('scanWindowHeight', parsed.windowHeight || '');
    setV('scanWindowCalculator', parsed.windowCalculator || '');
    const winCalcLabel = document.getElementById('scanWindowCalculatorLabel');
    if (winCalcLabel) {
        winCalcLabel.textContent = parsed.windowCalculator
            ? getCalculatorLabel(parsed.windowCalculator)
            : '—';
    }
    const winKick = document.getElementById('scanWindowKickEnabled');
    if (winKick) winKick.checked = false;
    setV('scanWindowKickHeight', '');

    updateScanReviewVisibility();

    const isWindow = parsed.calculator.includes('ikkuna');
    const isPari = parsed.calculator.includes('pariovi');
    mark('scanCalculator', parsed.conf.calculator);
    mark('scanWindowWidth', parsed.conf && parsed.conf.windowWidth);
    mark('scanWindowHeight', parsed.conf && parsed.conf.windowHeight);
    mark('scanGap', isWindow ? 'ok' : parsed.conf.gapOption);
    mark('scanMainWidth', parsed.conf.mainDoorWidth);
    mark('scanSideWidth', isPari ? parsed.conf.sideDoorWidth : 'ok');
    mark('scanKickHeight', parsed.kickPlateEnabled ? parsed.conf.kickPlateHeight : 'ok');
    mark('scanPaneHeight1', parsed.conf.paneHeight);
    mark('scanPaneCount', parsed.conf.paneCount);
    const umpioviLabel = document.getElementById('scanUmpiovi')?.closest('.form-check');
    if (umpioviLabel) umpioviLabel.classList.toggle('scan-uncertain', isWindow ? false : parsed.conf.umpioviEnabled !== 'ok');
    const umpivasikkaLabel = document.getElementById('scanUmpivasikka')?.closest('.form-check');
    if (umpivasikkaLabel) umpivasikkaLabel.classList.toggle('scan-uncertain', parsed.conf.umpivasikkaEnabled !== 'ok');
    const sealLabel = document.getElementById('scanSealThreshold')?.closest('.form-check');
    if (sealLabel) sealLabel.classList.toggle('scan-uncertain', isWindow ? false : parsed.conf.sealThresholdEnabled !== 'ok');
    mark('scanJobNumber', parsed.conf.jobNumber);
    mark('scanItemName', parsed.conf.itemName);
    mark('scanLasilistaSize', parsed.conf.lasilistaSize);
    mark('scanColor', parsed.conf.color);

    const card = document.getElementById('scanReviewCard');
    if (card) card.style.display = '';
    const unitEl = document.getElementById('scanUnitCount');
    if (unitEl) unitEl.dataset.userEdited = '0';
    bindScanUnitCountEdit();
    const scrollTarget = document.getElementById('scanPdfPreview') || card;
    if (scrollTarget) scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'start' });
    calculateFromScanReview();
}

function applyScanResult() {
    if (isScanBatchMode()) {
        acceptScanToQueue();
        return;
    }
    const val = id => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };

    const jobNumber = val('scanJobNumber');
    const itemName = val('scanItemName');
    const quantity = Math.max(1, Math.min(99, parseInt(val('scanQuantity'), 10) || 1));
    const rawSize = val('scanLasilistaSize');
    const color = normalizeLasilistaColor(val('scanColor') || '');

    if (!jobNumber) {
        showToast('Syötä työnumero ennen hyväksyntää.', 'warning');
        return;
    }
    if (!itemName) {
        showToast('Syötä oven / ikkunan nimi ennen hyväksyntää.', 'warning');
        return;
    }
    if (arkNameAlreadyOnProduction(jobNumber, itemName, readArkProductId('scanItemName'))) {
        showToast('Tämä tuote on jo siirretty tuotantoon.', 'warning');
        return;
    }

    const isNoResultsTransferMode = !isScanDoorWindowMode() && isUmpioviNoResultsMode();
    if (!isNoResultsTransferMode && !rawSize) {
        showToast('Valitse lasilistojen koko ennen hyväksyntää.', 'warning');
        return;
    }
    const lasilistaSize = rawSize === 'ei-lasilistaa' ? '' : rawSize;

    let results;
    if (scanMergeFrozen) {
        results = buildScanMergedSaveBlob(lasilistaSize, color);
        if (!scanBlobHasResults(results)) {
            showToast('Ei kelvollisia tuloksia siirrettäväksi. Tarkista syötteet.', 'warning');
            return;
        }
    } else if (isScanDoorWindowMode()) {
        results = buildDoorWindowScanResults(lasilistaSize, color);
        if (!results || !(results.data || []).length) {
            showToast('Ei kelvollisia tuloksia siirrettäväksi. Tarkista syötteet.', 'warning');
            return;
        }
        applyScanReviewToCalculator();
    } else {
        applyScanReviewToCalculator();
        results = buildMittatResultsFromDom(lasilistaSize, color);
        const sections = document.getElementById('results')?.querySelectorAll('.result-section') || [];
        if (sections.length === 0 && !isNoResultsTransferMode) {
            showToast('Ei kelvollisia tuloksia siirrettäväksi. Tarkista syötteet.', 'warning');
            return;
        }
    }
    results.unitCount = readScanUnitCount();
    attachKuormaQuote(results);

    const saved = writeMittatItems(jobNumber, itemName, quantity, results, { silentMerge: false });
    linkArkGradusNames([{
        jobNumber,
        arkProductId: readArkProductId('scanItemName'),
        itemName,
        quantity
    }]);
    dualWriteMitatState(jobNumber);
    syncMitatInputsToFirestore(jobNumber);
    closeScanReview();
    const countLabel = quantity > 1 ? ` (${quantity} kpl)` : '';
    showToast(`Mitat siirretty: ${jobNumber} - ${itemName}${countLabel}`, 'success');
    refreshArkNameSuggestionViews();
    if (typeof loadMittatView === 'function') {
        try { loadMittatView(); } catch (e) { /* ohitetaan */ }
    }
    console.log('✅ Skanneri: mitat tallennettu suoraan', { jobNumber, itemName, quantity, saved });
}

function closeScanReview() {
    resetScanMerge();
    const card = document.getElementById('scanReviewCard');
    if (card) card.style.display = 'none';
    restoreManualMergeButtonAfterScanReview();
    clearScanPdfPreview();
    // Keskeytä jäljellä olevat PDF:t, säilytä siirtojono
    if (scanBatchActive) {
        scanBatchFiles = [];
        scanBatchActive = false;
        scanBatchIndex = 0;
        setScanBatchErrorActions(false);
        updateScanBatchActions();
        renderScanTransferQueue();
    }
    const jobEl = document.getElementById('scanJobNumber');
    if (jobEl) jobEl.readOnly = false;
    const warn = document.getElementById('scanJobMismatchWarn');
    if (warn) { warn.style.display = 'none'; warn.textContent = ''; }
    scanner_resetPanel();
}


function isScanDoorWindowMode() {
    return !!document.getElementById('scanDoorWindowMode')?.checked;
}

function isScanReviewOpen() {
    const card = document.getElementById('scanReviewCard');
    return !!(card && card.style.display !== 'none');
}

function hideManualMergeButtonDuringScanReview() {
    if (!isScanReviewOpen()) return;
    const btn = document.getElementById('btnYhdistaMerge');
    if (btn) btn.style.display = 'none';
}

function restoreManualMergeButtonAfterScanReview() {
    if (mergeMode) return;
    const btn = document.getElementById('btnYhdistaMerge');
    const hasSections = !!document.getElementById('results')?.querySelector('.result-section');
    if (btn) btn.style.display = hasSections ? '' : 'none';
}

function applyScanMergeFieldVisibility() {
    if (!scanMergeFrozen) return;
    ['scanWindowSection', 'scanDoorSectionLabel', 'scanDoorWindowBadge'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = 'none';
    });
}

function updateScanMergeStatus() {
    const status = document.getElementById('scanMergeStatus');
    const cancelBtn = document.getElementById('scanPeruutaMergeBtn');
    const active = !!scanMergeFrozen;
    if (cancelBtn) cancelBtn.style.display = active ? '' : 'none';
    if (!status) return;
    if (!active) {
        status.style.display = 'none';
        status.textContent = '';
        return;
    }
    const n = (scanMergeFrozen.inputsHistory && scanMergeFrozen.inputsHistory.length) || 1;
    status.style.display = '';
    status.textContent = n > 1 ? `Yhdistetty (${n} kpl)` : buildMergeFirstSummary(scanMergeFrozen);
}

function resetScanMerge() {
    scanMergeFrozen = null;
    scanMergeLiveCommitted = false;
    scanMergeUnitSignature = '';
    updateScanMergeStatus();
}

function scanCurrentPart() {
    const calc = document.getElementById('scanCalculator')?.value || '';
    const paneCount = Math.max(1, Math.min(12, parseInt(document.getElementById('scanPaneCount')?.value, 10) || 1));
    return { calculator: calc, paneCount };
}

function collectScanUnitParts() {
    const current = scanCurrentPart();
    if (!scanMergeFrozen) {
        if (isScanDoorWindowMode()) {
            return [
                current,
                { calculator: windowCalculatorForDoor(current.calculator), paneCount: 1 }
            ];
        }
        return [current];
    }
    const history = scanMergeFrozen.inputsHistory
        ? scanMergeFrozen.inputsHistory
        : (scanMergeFrozen.inputs ? [scanMergeFrozen.inputs] : []);
    const parts = history.map(part => ({
        calculator: part.calculator,
        paneCount: part.paneCount,
        paneHeights: part.paneHeights
    }));
    if (!scanMergeLiveCommitted) parts.push(current);
    return parts.length ? parts : [current];
}

function scanUnitPartsSignature(parts) {
    return (parts || []).map(part => `${part.calculator || ''}:${part.paneCount || ''}`).join('|');
}

function suggestScanUnitCount() {
    return suggestUnitCountFromParts(collectScanUnitParts());
}

function bindScanUnitCountEdit() {
    const el = document.getElementById('scanUnitCount');
    if (!el || el.dataset.unitEditBound === '1') return;
    el.dataset.unitEditBound = '1';
    el.addEventListener('input', () => { el.dataset.userEdited = '1'; });
}

function refreshScanUnitSuggestion() {
    const el = document.getElementById('scanUnitCount');
    if (!el) return;
    const parts = collectScanUnitParts();
    const sig = scanUnitPartsSignature(parts);
    const compositionChanged = sig !== scanMergeUnitSignature;
    if (el.dataset.userEdited === '1' && !compositionChanged) return;
    scanMergeUnitSignature = sig;
    if (compositionChanged) el.dataset.userEdited = '0';
    el.value = suggestUnitCountFromParts(parts);
}

function readScanUnitCount() {
    return Math.max(1, Math.min(99, parseInt(document.getElementById('scanUnitCount')?.value, 10) || 1));
}

function windowCalculatorForDoor(doorCalc) {
    return String(doorCalc || '').startsWith('economy') ? 'economy-ikkuna' : 'janisol-ikkuna';
}

function syncScanWindowCalculatorFromDoor() {
    if (!isScanDoorWindowMode()) return;
    const doorCalc = document.getElementById('scanCalculator')?.value || '';
    const winCalc = windowCalculatorForDoor(doorCalc);
    const hidden = document.getElementById('scanWindowCalculator');
    if (hidden) hidden.value = winCalc;
    const label = document.getElementById('scanWindowCalculatorLabel');
    if (label) label.textContent = getCalculatorLabel(winCalc);
}

function readScanDoorSettings() {
    const gapVal = document.getElementById('scanGap')?.value;
    const gapOption = gapVal === 'saneeraus' ? 'saneeraus' : (parseInt(gapVal, 10) || 8);
    const kickEnabled = !!document.getElementById('scanKickEnabled')?.checked;
    const kickHeight = parseInt(document.getElementById('scanKickHeight')?.value, 10) || 0;
    const mainWidth = parseInt(document.getElementById('scanMainWidth')?.value, 10) || 0;
    const sideWidth = parseInt(document.getElementById('scanSideWidth')?.value, 10) || 0;
    const paneCount = Math.max(1, Math.min(12, parseInt(document.getElementById('scanPaneCount')?.value, 10) || 1));
    const umpioviEnabled = !!document.getElementById('scanUmpiovi')?.checked;
    const umpivasikkaEnabled = !!document.getElementById('scanUmpivasikka')?.checked;
    const sealEnabled = !!document.getElementById('scanSealThreshold')?.checked;
    const heightContainer = document.getElementById('scanPaneHeightInputs');
    const existingInputs = heightContainer
        ? Array.from(heightContainer.querySelectorAll('input[id^="scanPaneHeight"]'))
        : [];
    if (existingInputs.length !== paneCount) {
        const keepHeights = existingInputs.map(el => {
            const v = parseInt(el.value, 10);
            return Number.isFinite(v) ? v : '';
        });
        updateScanPaneInputs(paneCount, keepHeights);
    }
    const paneHeights = [];
    for (let i = 1; i <= paneCount; i++) {
        paneHeights.push(parseInt(document.getElementById('scanPaneHeight' + i)?.value, 10) || 0);
    }
    return {
        calc: document.getElementById('scanCalculator')?.value || '',
        gapOption, kickEnabled, kickHeight, mainWidth, sideWidth,
        paneCount, umpioviEnabled, umpivasikkaEnabled, sealEnabled, paneHeights
    };
}

function computeScanRawResults(calc, s) {
    const isWindow = calc.includes('ikkuna');
    const isUmpiovi = !isWindow && s.umpioviEnabled;
    const paneWidths = [s.mainWidth];
    if (isUmpiovi) return calculateUmpioviResults(s.mainWidth, calc.includes('pariovi') ? s.sideWidth : 0, s.kickHeight, calc);
    if (calc === 'janisol-pariovi') return calculateJanisolPariovi(s.mainWidth, s.sideWidth, s.kickHeight, s.paneHeights);
    if (calc === 'janisol-kayntiovi') return calculateJanisolKayntiovi(s.mainWidth, s.kickHeight, s.paneHeights);
    if (calc === 'janisol-ikkuna') return calculateJanisolIkkuna(paneWidths, s.paneHeights, s.kickEnabled ? s.kickHeight : 0, !!s.useYhdistettyLeveys);
    if (calc === 'economy-pariovi') return calculateEconomyPariovi(s.mainWidth, s.sideWidth, s.kickHeight, s.paneHeights);
    if (calc === 'economy-kayntiovi') return calculateEconomyKayntiovi(s.mainWidth, s.kickHeight, s.paneHeights);
    if (calc === 'economy-ikkuna') return calculateEconomyIkkuna(paneWidths, s.paneHeights, s.kickEnabled ? s.kickHeight : 0, !!s.useYhdistettyLeveys);
    return {};
}

function snapshotScanInputs(calc, s, opts) {
    const isWin = calc.includes('ikkuna');
    const paneHeights = (s.paneHeights || []).map(v => String(v || ''));
    const n = s.paneCount || paneHeights.length || 1;
    const paneWidths = [];
    for (let i = 0; i < n; i++) {
        paneWidths.push(isWin ? String(s.mainWidth || '') : '');
    }
    const out = {
        calculator: calc,
        mainDoorWidth: String(s.mainWidth || ''),
        sideDoorWidth: String(s.sideWidth || ''),
        kickPlateHeight: String(s.kickHeight || ''),
        gapOption: s.gapOption,
        paneCount: s.paneCount || 1,
        kickPlateEnabled: !!s.kickEnabled,
        sealThresholdEnabled: !!s.sealEnabled,
        umpioviEnabled: !!s.umpioviEnabled,
        umpivasikkaEnabled: !!s.umpivasikkaEnabled,
        formulaSet: localStorage.getItem('activeFormulaSet') || 'default',
        paneHeights,
        paneWidths
    };
    if (opts && opts.yhdistettyLeveys) out.yhdistettyLeveys = true;
    return out;
}

function buildDoorWindowScanResults(lasilistaSize, color) {
    const door = readScanDoorSettings();
    const winW = parseInt(document.getElementById('scanWindowWidth')?.value, 10) || 0;
    const winH = parseInt(document.getElementById('scanWindowHeight')?.value, 10) || 0;
    const winKickOn = !!document.getElementById('scanWindowKickEnabled')?.checked;
    const winKickH = parseInt(document.getElementById('scanWindowKickHeight')?.value, 10) || 0;
    const winCalc = windowCalculatorForDoor(door.calc);

    const prevCalc = currentCalculator;
    const prevSettings = { ...settings };
    try {
        currentCalculator = door.calc;
        settings = {
            ...prevSettings,
            gapOption: door.gapOption,
            paneCount: door.paneCount,
            kickPlateEnabled: door.kickEnabled,
            sealThresholdEnabled: door.sealEnabled,
            umpioviEnabled: door.umpioviEnabled,
            umpivasikkaEnabled: door.umpivasikkaEnabled
        };
        const doorRaw = computeScanRawResults(door.calc, door);
        const doorBlob = {
            calculator: door.calc,
            timestamp: new Date().toISOString(),
            lasilistaSize: lasilistaSize || '',
            lasilistaColor: color || '',
            metadataOnly: false,
            inputs: snapshotScanInputs(door.calc, door),
            data: formatResultToData(doorRaw, door.calc, { ...settings })
        };

        const winSettings = {
            mainWidth: winW,
            sideWidth: 0,
            kickEnabled: winKickOn,
            kickHeight: winKickH,
            paneCount: 1,
            paneHeights: [winH],
            gapOption: 8,
            umpioviEnabled: false,
            umpivasikkaEnabled: false,
            sealEnabled: false,
            useYhdistettyLeveys: winKickOn
        };
        currentCalculator = winCalc;
        settings = {
            ...prevSettings,
            gapOption: 8,
            paneCount: 1,
            kickPlateEnabled: winKickOn,
            sealThresholdEnabled: false,
            umpioviEnabled: false,
            umpivasikkaEnabled: false
        };
        const winRaw = computeScanRawResults(winCalc, winSettings);
        const winBlob = {
            calculator: winCalc,
            timestamp: new Date().toISOString(),
            lasilistaSize: lasilistaSize || '',
            lasilistaColor: color || '',
            metadataOnly: false,
            inputs: snapshotScanInputs(winCalc, winSettings, { yhdistettyLeveys: winKickOn }),
            data: formatResultToData(winRaw, winCalc, { ...settings })
        };
        return mergeResults(doorBlob, winBlob);
    } finally {
        currentCalculator = prevCalc;
        settings = prevSettings;
    }
}

function scanCurrentInputsValid() {
    const s = readScanDoorSettings();
    if (!s.calc) return false;
    const isWindow = s.calc.includes('ikkuna');
    if (!isWindow && s.mainWidth < 500) return false;
    if (isWindow && s.paneCount === 1 && s.mainWidth < 100) return false;
    if (s.kickEnabled && s.kickHeight < 100) return false;
    if (!scanMergeFrozen && isScanDoorWindowMode()) {
        const winW = parseInt(document.getElementById('scanWindowWidth')?.value, 10) || 0;
        const winH = parseInt(document.getElementById('scanWindowHeight')?.value, 10) || 0;
        if (winW < 100 || winH < 100) return false;
    }
    return true;
}

function withScanProductSettings(calc, s, fn) {
    const prevCalc = currentCalculator;
    const prevSettings = { ...settings };
    currentCalculator = calc;
    settings = {
        ...prevSettings,
        gapOption: s.gapOption,
        paneCount: s.paneCount || 1,
        kickPlateEnabled: !!s.kickEnabled,
        sealThresholdEnabled: !!s.sealEnabled,
        umpioviEnabled: !!s.umpioviEnabled,
        umpivasikkaEnabled: !!s.umpivasikkaEnabled
    };
    try {
        return fn();
    } finally {
        currentCalculator = prevCalc;
        settings = prevSettings;
    }
}

function scanBlobHasResults(blob) {
    if (!blob) return false;
    if (blob.metadataOnly) return true;
    return (blob.data || []).length > 0;
}

function buildSingleScanProductBlob(lasilistaSize, color) {
    const s = readScanDoorSettings();
    if (!s.calc) return null;
    return withScanProductSettings(s.calc, s, () => {
        const inputs = snapshotScanInputs(s.calc, s, {
            yhdistettyLeveys: s.calc.includes('ikkuna') && !!s.kickEnabled
        });
        if (isUmpioviNoResultsMode()) {
            return {
                calculator: s.calc,
                timestamp: new Date().toISOString(),
                lasilistaSize: lasilistaSize || '',
                lasilistaColor: color || '',
                metadataOnly: true,
                inputs,
                data: []
            };
        }
        const raw = computeScanRawResults(s.calc, {
            ...s,
            useYhdistettyLeveys: s.calc.includes('ikkuna') && !!s.kickEnabled
        });
        return {
            calculator: s.calc,
            timestamp: new Date().toISOString(),
            lasilistaSize: lasilistaSize || '',
            lasilistaColor: color || '',
            metadataOnly: false,
            inputs,
            data: formatResultToData(raw, s.calc, { ...settings }) || []
        };
    });
}

function buildFrozenScanBlob() {
    if (isScanDoorWindowMode()) return buildDoorWindowScanResults('', '');
    return buildSingleScanProductBlob('', '');
}

function showScanMergedData(data) {
    const resultsDiv = document.getElementById('results');
    if (data && data.length) displayMergedResults(data);
    else if (resultsDiv) resultsDiv.innerHTML = '<p class="text-muted">Umpiovi + Tiivistekynnys ilman potkupeltiä: ei laskettavia mittoja.</p>';
    hideManualMergeButtonDuringScanReview();
}

function activateScanMerge() {
    if (!isScanReviewOpen()) return;
    if (!scanCurrentInputsValid()) {
        showToast('Tarkista syötteet ennen yhdistämistä.', 'warning');
        return;
    }
    const blob = scanMergeFrozen ? buildSingleScanProductBlob('', '') : buildFrozenScanBlob();
    if (!scanBlobHasResults(blob)) {
        showToast('Ei yhdistettäviä tuloksia.', 'warning');
        return;
    }
    if (!scanMergeFrozen) scanMergeFrozen = blob;
    else scanMergeFrozen = mergeResults(scanMergeFrozen, blob);
    scanMergeLiveCommitted = true;
    updateScanMergeStatus();
    applyScanMergeFieldVisibility();
    showScanMergedData(scanMergeFrozen.data);
    refreshScanUnitSuggestion();
}

function cancelScanMerge() {
    if (!scanMergeFrozen) return;
    scanMergeFrozen = null;
    scanMergeLiveCommitted = false;
    scanMergeUnitSignature = '';
    const unitEl = document.getElementById('scanUnitCount');
    if (unitEl) unitEl.dataset.userEdited = '0';
    updateScanMergeStatus();
    updateScanReviewVisibility();
    calculateFromScanReview();
}

function buildScanMergedSaveBlob(lasilistaSize, color) {
    if (!scanMergeFrozen) return null;
    if (scanMergeLiveCommitted) {
        const saved = JSON.parse(JSON.stringify(scanMergeFrozen));
        saved.lasilistaSize = lasilistaSize || '';
        saved.lasilistaColor = color || '';
        saved.timestamp = new Date().toISOString();
        return saved;
    }
    if (!scanCurrentInputsValid()) return null;
    const incoming = buildSingleScanProductBlob(lasilistaSize, color);
    if (!scanBlobHasResults(incoming)) return null;
    const base = JSON.parse(JSON.stringify(scanMergeFrozen));
    base.lasilistaSize = lasilistaSize || '';
    base.lasilistaColor = color || '';
    const merged = mergeResults(base, incoming);
    merged.lasilistaSize = lasilistaSize || '';
    merged.lasilistaColor = color || '';
    return merged;
}

function calculateFromScanReview() {
    const card = document.getElementById('scanReviewCard');
    if (!card || card.style.display === 'none') return;

    if (scanMergeFrozen) {
        scanMergeLiveCommitted = false;
        refreshScanUnitSuggestion();
        const resultsDiv = document.getElementById('results');
        if (!scanCurrentInputsValid()) {
            if (resultsDiv) resultsDiv.innerHTML = '<p class="text-danger">Tarkista syötteet ennen yhdistämistä.</p>';
            hideManualMergeButtonDuringScanReview();
            return;
        }
        const incoming = buildSingleScanProductBlob('', '');
        if (!scanBlobHasResults(incoming)) {
            if (resultsDiv) resultsDiv.innerHTML = '<p class="text-danger">Ei yhdistettäviä tuloksia.</p>';
            hideManualMergeButtonDuringScanReview();
            return;
        }
        const merged = mergeResults(scanMergeFrozen, incoming);
        showScanMergedData(merged && merged.data);
        return;
    }

    refreshScanUnitSuggestion();

    if (isScanDoorWindowMode()) {
        const door = readScanDoorSettings();
        if (!door.calc) return;
        if (door.mainWidth < 500) {
            document.getElementById('results').innerHTML = '<p class="text-danger">Tarkista syötteet. Leveys ≥ 500 mm.</p>';
            hideManualMergeButtonDuringScanReview();
            return;
        }
        const winW = parseInt(document.getElementById('scanWindowWidth')?.value, 10) || 0;
        const winH = parseInt(document.getElementById('scanWindowHeight')?.value, 10) || 0;
        if (winW < 100 || winH < 100) {
            document.getElementById('results').innerHTML = '<p class="text-danger">Tarkista ikkunan syötteet (leveys ja korkeus).</p>';
            hideManualMergeButtonDuringScanReview();
            return;
        }
        const merged = buildDoorWindowScanResults('', '');
        if (merged && merged.data) displayMergedResults(merged.data);
        hideManualMergeButtonDuringScanReview();
        return;
    }

    const calc = document.getElementById('scanCalculator')?.value;
    if (!calc) return;

    const gapVal = document.getElementById('scanGap')?.value;
    const gapOption = gapVal === 'saneeraus' ? 'saneeraus' : (parseInt(gapVal, 10) || 8);
    const kickEnabled = !!document.getElementById('scanKickEnabled')?.checked;
    const kickHeight  = parseInt(document.getElementById('scanKickHeight')?.value, 10) || 0;
    const mainWidth   = parseInt(document.getElementById('scanMainWidth')?.value, 10)  || 0;
    const sideWidth   = parseInt(document.getElementById('scanSideWidth')?.value, 10)  || 0;
    const paneCount   = Math.max(1, Math.min(12, parseInt(document.getElementById('scanPaneCount')?.value, 10) || 1));
    const umpioviEnabled     = !!document.getElementById('scanUmpiovi')?.checked;
    const umpivasikkaEnabled = !!document.getElementById('scanUmpivasikka')?.checked;
    const sealEnabled        = !!document.getElementById('scanSealThreshold')?.checked;

    const heightContainer = document.getElementById('scanPaneHeightInputs');
    const existingInputs = heightContainer
        ? Array.from(heightContainer.querySelectorAll('input[id^="scanPaneHeight"]'))
        : [];
    if (existingInputs.length !== paneCount) {
        const keepHeights = existingInputs.map(el => {
            const v = parseInt(el.value, 10);
            return Number.isFinite(v) ? v : '';
        });
        updateScanPaneInputs(paneCount, keepHeights);
    }

    const paneHeights = [];
    for (let i = 1; i <= paneCount; i++) {
        paneHeights.push(parseInt(document.getElementById('scanPaneHeight' + i)?.value, 10) || 0);
    }

    const prevCalc     = currentCalculator;
    const prevSettings = { ...settings };

    currentCalculator = calc;
    settings = {
        ...prevSettings,
        gapOption,
        paneCount,
        kickPlateEnabled: kickEnabled,
        sealThresholdEnabled: sealEnabled,
        umpioviEnabled,
        umpivasikkaEnabled
    };

    const isWindow  = calc.includes('ikkuna');
    const isUmpiovi = !isWindow && umpioviEnabled;
    const paneWidths  = [mainWidth];

    const restore = () => {
        currentCalculator = prevCalc;
        settings = prevSettings;
    };

    if (isUmpioviNoResultsMode()) {
        document.getElementById('results').innerHTML = '<p class="text-muted">Umpiovi + Tiivistekynnys ilman potkupeltiä: ei laskettavia mittoja.</p>';
        restore();
        hideManualMergeButtonDuringScanReview();
        return;
    }
    if (!isWindow && mainWidth < 500) {
        document.getElementById('results').innerHTML = '<p class="text-danger">Tarkista syötteet. Leveys ≥ 500 mm.</p>';
        restore();
        hideManualMergeButtonDuringScanReview();
        return;
    }
    if (isWindow && paneCount === 1 && mainWidth < 100) {
        document.getElementById('results').innerHTML = '<p class="text-danger">Tarkista syötteet. Ruudun leveys ≥ 100 mm.</p>';
        restore();
        hideManualMergeButtonDuringScanReview();
        return;
    }
    if (kickEnabled && kickHeight < 100) {
        document.getElementById('results').innerHTML = '<p class="text-danger">Tarkista syötteet. Potkupellin korkeus ≥ 100 mm.</p>';
        restore();
        hideManualMergeButtonDuringScanReview();
        return;
    }

    let results = {};

    if      (calc === 'janisol-pariovi')   results = isUmpiovi ? calculateUmpioviResults(mainWidth, sideWidth, kickHeight, calc) : calculateJanisolPariovi(mainWidth, sideWidth, kickHeight, paneHeights);
    else if (calc === 'janisol-kayntiovi') results = isUmpiovi ? calculateUmpioviResults(mainWidth, 0, kickHeight, calc)         : calculateJanisolKayntiovi(mainWidth, kickHeight, paneHeights);
    else if (calc === 'janisol-ikkuna')    results = calculateJanisolIkkuna(paneWidths, paneHeights, kickEnabled ? kickHeight : 0);
    else if (calc === 'economy-pariovi')   results = isUmpiovi ? calculateUmpioviResults(mainWidth, sideWidth, kickHeight, calc) : calculateEconomyPariovi(mainWidth, sideWidth, kickHeight, paneHeights);
    else if (calc === 'economy-kayntiovi') results = isUmpiovi ? calculateUmpioviResults(mainWidth, 0, kickHeight, calc)         : calculateEconomyKayntiovi(mainWidth, kickHeight, paneHeights);
    else if (calc === 'economy-ikkuna')    results = calculateEconomyIkkuna(paneWidths, paneHeights, kickEnabled ? kickHeight : 0);

    displayResults(results);
    restore();
    hideManualMergeButtonDuringScanReview();
}
