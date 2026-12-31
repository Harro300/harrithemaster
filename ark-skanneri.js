(function () {
    'use strict';

    var HANDLE_CURSORS = {
        nw: 'nwse-resize',
        n: 'ns-resize',
        ne: 'nesw-resize',
        e: 'ew-resize',
        se: 'nwse-resize',
        s: 'ns-resize',
        sw: 'nesw-resize',
        w: 'ew-resize',
        move: 'move'
    };

    var selectedFiles = [];
    var lastItems = [];
    var candidates = [];
    var queue = [];
    var lastMissing = [];
    var lastFileCount = 0;
    var lastPreview = null;
    var visiblePreviewFile = null;
    var activeIndex = null;
    var pdfCache = {};
    var focusSeq = 0;
    var cropDrag = null;
    var transferBusy = false;
    var rememberedJob = '';
    var restoreToken = 0;
    var restoredFileNames = {};
    var batches = [];
    var batchDraft = [];
    var activeBatchId = null;
    var scanTargetNames = {};
    var activeQueueIndex = null;
    var queueIdSeq = 1;

    function $(id) {
        return document.getElementById(id);
    }

    function copyBBox(box) {
        if (!box) return null;
        if (window.FloorplanScanner && FloorplanScanner.copyBBox) {
            return FloorplanScanner.copyBBox(box);
        }
        return { x: box.x, y: box.y, w: box.w, h: box.h };
    }

    function setStatus(on, text, pct) {
        var el = $('arkScanStatus');
        if (!el) return;
        el.style.display = on ? '' : 'none';
        if (text) $('arkScanStatusText').textContent = text;
        var bar = $('arkScanProgress');
        if (bar && pct != null) bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
    }

    function showError(msg) {
        var el = $('arkScanError');
        if (!el) return;
        if (!msg) {
            el.style.display = 'none';
            el.textContent = '';
            return;
        }
        el.style.display = '';
        el.textContent = msg;
    }

    function renderFileList() {
        var host = $('arkScanFileList');
        if (!host) return;
        if (!selectedFiles.length) {
            host.style.display = 'none';
            host.innerHTML = '';
            return;
        }
        host.style.display = '';
        host.innerHTML = selectedFiles.map(function (f, i) {
            var selected = !!scanTargetNames[f.name];
            return '<span class="arkScan-scanner-file-chip' + (selected ? ' is-selected' : '') +
                '" data-scan-file="' + escapeHtml(f.name) + '" role="button" tabindex="0" aria-pressed="' +
                (selected ? 'true' : 'false') + '">' +
                '<span class="arkScan-scanner-file-chip-name">' + escapeHtml(f.name) + '</span>' +
                '<button type="button" class="arkScan-scanner-file-chip-remove" data-index="' + i +
                '" aria-label="Poista ' + escapeHtml(f.name) + '">×</button>' +
                '</span>';
        }).join('');
    }

    function retainScanTargets(addedNames) {
        var next = {};
        selectedFiles.forEach(function (file) {
            if (addedNames && addedNames[file.name]) next[file.name] = true;
            else if (Object.prototype.hasOwnProperty.call(scanTargetNames, file.name)) next[file.name] = !!scanTargetNames[file.name];
            else next[file.name] = true;
        });
        scanTargetNames = next;
    }

    function selectedScanFiles() {
        return selectedFiles.filter(function (file) { return !!scanTargetNames[file.name]; });
    }

    function toggleScanTarget(fileName) {
        var name = String(fileName || '');
        if (!name) return;
        scanTargetNames[name] = !scanTargetNames[name];
        renderFileList();
    }

    function acceptedPlaceKey(item) {
        function round(value) { return Math.round(Number(value) * 100) / 100; }
        var box = (item && (item.bbox || item.crop)) || {};
        return [
            String((item && item.file) || ''),
            Number(item && item.page) || 1,
            round(box.x),
            round(box.y),
            round(box.w),
            round(box.h),
            String((item && (item.full || item.name)) || '').trim()
        ].join('|');
    }

    function previewFilesForSession(scanFiles) {
        var names = {};
        var list = [];
        function add(file) {
            if (!file || names[file.name]) return;
            names[file.name] = true;
            list.push(file);
        }
        (scanFiles || []).forEach(add);
        queue.forEach(function (item) {
            add(selectedFiles.filter(function (file) { return file.name === item.file; })[0]);
        });
        return list;
    }

    function persistArkDraft() {
        var lines = queue.map(function (q) { return q.full; }).filter(Boolean);
        var text = lines.join('\n');
        if (typeof saveArkTiedostoDraft === 'function') saveArkTiedostoDraft(text);
        else localStorage.setItem('arkTiedostoDraft', text);
    }

    function setArkCropping(on) {
        var root = document.getElementById('arkTiedostoModal');
        if (!root) return;
        root.classList.toggle('arkScan-is-cropping', !!on);
    }

    function resetScanUi() {
        lastItems = [];
        candidates = [];
        queue = [];
        lastMissing = [];
        lastFileCount = 0;
        activeIndex = null;
        activeQueueIndex = null;
        scanTargetNames = {};
        resetBatches();
        var review = $('arkScanReview');
        if (review) review.style.display = 'none';
        clearPreview();
        showError('');
        setStatus(false);
        updateCropButtons();
        persistArkDraft();
    }

    function removeFile(index) {
        if (index < 0 || index >= selectedFiles.length) return;
        var removed = selectedFiles[index];
        selectedFiles.splice(index, 1);
        var fi = $('arkScanFileInput');
        if (fi) fi.value = '';
        if (!selectedFiles.length) {
            renderFileList();
            resetScanUi();
            return;
        }
        if (removed && removed.name) {
            delete scanTargetNames[removed.name];
            queue = queue.filter(function (item) { return item.file !== removed.name; });
            candidates = candidates.filter(function (cand) { return cand.file !== removed.name; });
            if (activeIndex != null && !candidates[activeIndex]) activeIndex = null;
            activeQueueIndex = null;
        }
        retainScanTargets();
        renderFileList();
        if (lastPreview && removed && lastPreview.some(function (item) { return item.fileName === removed.name; })) {
            clearPreview();
        }
        if (queue.length || candidates.length) renderReview();
        else {
            var review = $('arkScanReview');
            if (review) review.style.display = 'none';
        }
        persistArkDraft();
    }

    function escapeHtml(s) {
        return String(s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function createArkBatchId() {
        return 'blk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    }

    function resetBatches() {
        batches = [];
        batchDraft = [];
        activeBatchId = null;
        closeBatchPanel();
        renderBatchButtons();
    }

    function batchById(batchId) {
        var id = String(batchId || '');
        if (!id) return null;
        for (var i = 0; i < batches.length; i++) {
            if (batches[i] && batches[i].id === id) return batches[i];
        }
        return null;
    }

    function closeBatchPanel() {
        var panel = $('arkScanBatchPanel');
        var btn = $('arkScanSplitBtn');
        if (panel) panel.hidden = true;
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }

    function parseBatchCount(raw) {
        var count = parseInt(String(raw == null ? '' : raw).trim(), 10);
        return isFinite(count) ? count : null;
    }

    function batchCountMin() {
        return batches.length > 0 ? Math.max(2, batches.length) : 2;
    }

    function renderBatchFields() {
        var container = $('arkScanBatchFields');
        var countInput = $('arkScanBatchCount');
        if (!container || !countInput) return;
        var minCount = batchCountMin();
        countInput.min = String(minCount);
        countInput.max = '20';
        var parsed = parseBatchCount(countInput.value);
        if (parsed === null) return;
        var count = Math.max(minCount, Math.min(20, parsed));
        var previous = Array.prototype.slice.call(container.querySelectorAll('.arkScan-era-nimi-kentta'));
        container.innerHTML = '';
        for (var i = 0; i < count; i++) {
            var existing = batchDraft[i] || {};
            var wrap = document.createElement('div');
            wrap.className = 'arkScan-era-kentta';
            var label = document.createElement('label');
            label.setAttribute('for', 'arkScanBatchName_' + i);
            label.textContent = 'Erä ' + (i + 1);
            var input = document.createElement('input');
            input.type = 'text';
            input.className = 'arkScan-era-nimi-kentta';
            input.id = 'arkScanBatchName_' + i;
            input.value = ((previous[i] && previous[i].value) || '').trim() || String(existing.name || '').trim() || ('Erä ' + (i + 1));
            var blockId = (previous[i] && previous[i].dataset.blockId) || existing.id || '';
            if (blockId) input.dataset.blockId = blockId;
            wrap.appendChild(label);
            wrap.appendChild(input);
            container.appendChild(wrap);
        }
    }

    function openBatchPanel() {
        if (isViewMode()) return;
        batchDraft = batches.map(function (batch) {
            return { id: batch.id, name: batch.name || '' };
        });
        var countInput = $('arkScanBatchCount');
        var minCount = batchCountMin();
        if (countInput) {
            countInput.min = String(minCount);
            countInput.max = '20';
            countInput.value = String(Math.max(minCount, batchDraft.length || 2));
        }
        var container = $('arkScanBatchFields');
        if (container) container.innerHTML = '';
        renderBatchFields();
        var panel = $('arkScanBatchPanel');
        var btn = $('arkScanSplitBtn');
        if (panel) panel.hidden = false;
        if (btn) btn.setAttribute('aria-expanded', 'true');
    }

    function commitBatchCount() {
        var countInput = $('arkScanBatchCount');
        if (!countInput) return;
        var minCount = batchCountMin();
        var parsed = parseBatchCount(countInput.value);
        countInput.value = String(parsed === null ? minCount : Math.max(minCount, Math.min(20, parsed)));
        renderBatchFields();
    }

    function confirmBatches() {
        var parsedCount = parseBatchCount($('arkScanBatchCount') && $('arkScanBatchCount').value);
        if (parsedCount === null) {
            showError('Anna erien määrä.');
            return;
        }
        commitBatchCount();
        var inputs = Array.prototype.slice.call(document.querySelectorAll('#arkScanBatchFields .arkScan-era-nimi-kentta'));
        var entries = inputs.map(function (input) {
            return { name: String(input.value || '').trim(), id: input.dataset.blockId || '' };
        });
        if (entries.length < 2 || entries.some(function (entry) { return !entry.name; })) {
            showError('Anna kaikille erille nimi.');
            return;
        }
        var unique = {};
        for (var i = 0; i < entries.length; i++) {
            var key = entries[i].name.toLowerCase();
            if (unique[key]) {
                showError('Erien nimien pitää olla yksilöllisiä.');
                return;
            }
            unique[key] = true;
        }
        var known = {};
        batchDraft.forEach(function (batch) {
            if (batch && batch.id) known[batch.id] = true;
        });
        batches = entries.map(function (entry) {
            return {
                id: known[entry.id] ? entry.id : createArkBatchId(),
                name: entry.name
            };
        });
        if (activeBatchId && !batchById(activeBatchId)) activeBatchId = null;
        queue.forEach(function (item) {
            if (item.blockId && !batchById(item.blockId)) item.blockId = null;
        });
        showError('');
        closeBatchPanel();
        renderReview();
    }

    function removeBatch(batchId) {
        var batch = batchById(batchId);
        if (!batch) return;
        if (!window.confirm('Poistetaanko erä ' + batch.name + '? Tuotteet siirtyvät Ei erää -listalle.')) return;
        batches = batches.filter(function (entry) { return entry.id !== batchId; });
        batchDraft = batchDraft.filter(function (entry) { return entry.id !== batchId; });
        if (activeBatchId === batchId) activeBatchId = null;
        queue.forEach(function (item) {
            if (item.blockId === batchId) item.blockId = null;
        });
        if (!batches.length) resetBatches();
        renderReview();
    }

    function renderBatchButtons() {
        var host = $('arkScanQueueBatches');
        if (!host) return;
        if (!batches.length || isViewMode()) {
            host.hidden = true;
            host.innerHTML = '';
            return;
        }
        host.hidden = false;
        host.innerHTML = batches.map(function (batch) {
            var pressed = batch.id === activeBatchId;
            return '<button type="button" class="arkScan-era-nappi' + (pressed ? ' is-active' : '') +
                '" data-batch-id="' + escapeHtml(batch.id) + '" aria-pressed="' + (pressed ? 'true' : 'false') + '">' +
                escapeHtml(batch.name) + '</button>';
        }).join('');
    }

    function queueRowHtml(item, queueIndex) {
        var meta = (item.file || '') + ' · s. ' + (item.page || 1);
        return resultRowHtml(item.full, meta, null, activeQueueIndex === queueIndex, {
            draggable: batches.length > 0 && !isViewMode(),
            queueIndex: queueIndex
        });
    }

    function renderAcceptedQueue() {
        var queueHost = $('arkScanQueueList');
        if (!queueHost) return;
        renderBatchButtons();
        if (!queue.length) {
            queueHost.innerHTML = '<div class="arkScan-result-empty">Ei hyväksyttyjä rajauksia.</div>';
            return;
        }
        if (!batches.length) {
            queueHost.innerHTML = queue.map(function (item, index) {
                return queueRowHtml(item, index);
            }).join('');
            return;
        }
        var html = batches.map(function (batch) {
            var rows = [];
            queue.forEach(function (item, index) {
                if (item.blockId === batch.id) rows.push(queueRowHtml(item, index));
            });
            var items = rows.length ? rows.join('') : '<div class="arkScan-era-tyhja">Raahaa tuote tähän</div>';
            var removeBtn = isViewMode() ? '' :
                '<button type="button" class="arkScan-era-poista" data-remove-batch="' + escapeHtml(batch.id) +
                '" title="Poista erä" aria-label="Poista erä ' + escapeHtml(batch.name) + '">×</button>';
            return '<section class="arkScan-era-ryhma" data-ark-drop="' + escapeHtml(batch.id) + '">' +
                '<div class="arkScan-era-otsake"><span class="arkScan-era-nimi">' + escapeHtml(batch.name) + '</span>' +
                removeBtn + '</div>' + items + '</section>';
        }).join('');
        var loose = [];
        queue.forEach(function (item, index) {
            if (!batchById(item.blockId)) loose.push(queueRowHtml(item, index));
        });
        html += '<section class="arkScan-era-ryhma" data-ark-drop="">' +
            '<div class="arkScan-era-otsake"><span class="arkScan-era-nimi">Ei erää</span></div>' +
            (loose.length ? loose.join('') : '<div class="arkScan-era-tyhja">Raahaa tuote tähän</div>') +
            '</section>';
        queueHost.innerHTML = html;
        bindQueueDrag();
    }

    function bindQueueDrag() {
        var list = $('arkScanQueueList');
        if (!list || !batches.length || isViewMode()) return;
        list.querySelectorAll('[data-ark-queue-index]').forEach(function (row) {
            row.addEventListener('dragstart', function (event) {
                event.dataTransfer.setData('text/plain', row.getAttribute('data-ark-queue-index') || '');
                event.dataTransfer.effectAllowed = 'move';
            });
        });
        list.querySelectorAll('[data-ark-drop]').forEach(function (zone) {
            zone.addEventListener('dragover', function (event) {
                event.preventDefault();
                zone.classList.add('is-drop-target');
            });
            zone.addEventListener('dragleave', function (event) {
                if (zone.contains(event.relatedTarget)) return;
                zone.classList.remove('is-drop-target');
            });
            zone.addEventListener('drop', function (event) {
                event.preventDefault();
                zone.classList.remove('is-drop-target');
                var index = Number(event.dataTransfer.getData('text/plain'));
                var item = queue[index];
                if (!item) return;
                var dropId = zone.getAttribute('data-ark-drop') || '';
                item.blockId = dropId && batchById(dropId) ? dropId : null;
                renderReview();
            });
        });
    }

    function normalizeStoredBatches(raw) {
        return (Array.isArray(raw) ? raw : []).map(function (batch) {
            return {
                id: String((batch && batch.id) || '').trim(),
                name: String((batch && batch.name) || '').trim()
            };
        }).filter(function (batch) { return batch.id && batch.name; });
    }

    function mergeArkBatches(existing, incoming) {
        var merged = normalizeStoredBatches(existing);
        var remap = {};
        normalizeStoredBatches(incoming).forEach(function (batch) {
            var byId = null;
            var byName = null;
            for (var i = 0; i < merged.length; i++) {
                if (merged[i].id === batch.id) byId = merged[i];
                if (merged[i].name.toLowerCase() === batch.name.toLowerCase()) byName = merged[i];
            }
            if (byId) {
                byId.name = batch.name;
                remap[batch.id] = byId.id;
                return;
            }
            if (byName) {
                remap[batch.id] = byName.id;
                return;
            }
            merged.push({ id: batch.id, name: batch.name });
            remap[batch.id] = batch.id;
        });
        return { batches: merged, remap: remap };
    }

    function fileKey(f) {
        return (f.name || '') + '|' + (f.size || 0) + '|' + (f.lastModified || 0);
    }

    function takePdfs(fileList) {
        var pdfs = Array.from(fileList || []).filter(function (f) {
            return f && (f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''));
        });
        if (!pdfs.length) return pdfs;

        var seen = {};
        selectedFiles.forEach(function (f) {
            seen[fileKey(f)] = true;
        });
        var added = {};
        pdfs.forEach(function (f) {
            var key = fileKey(f);
            if (seen[key]) return;
            seen[key] = true;
            selectedFiles.push(f);
            added[f.name] = true;
        });

        var input = $('arkScanFileInput');
        if (input) input.value = '';

        retainScanTargets(added);
        renderFileList();
        return pdfs;
    }

    function clearPdfCache() {
        Object.keys(pdfCache).forEach(function (key) {
            var doc = pdfCache[key];
            if (doc && typeof doc.destroy === 'function') {
                try { doc.destroy(); } catch (e) { /* ignore */ }
            }
        });
        pdfCache = {};
    }

    async function getPdf(file) {
        var key = fileKey(file);
        if (!pdfCache[key]) {
            pdfCache[key] = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
        }
        return pdfCache[key];
    }

    function hideOverlays() {
        if (!lastPreview) return;
        lastPreview.forEach(function (item) {
            if (item.overlayEl) item.overlayEl.style.display = 'none';
        });
    }

    function clearPreview() {
        focusSeq++;
        endCropDrag();
        if (lastPreview) lastPreview.forEach(clearWheelZoom);
        var preview = $('arkScanPreview');
        var host = $('arkScanPreviewHost');
        if (host) host.innerHTML = '';
        if (preview) preview.style.display = 'none';
        lastPreview = null;
        visiblePreviewFile = null;
        activeIndex = null;
        closeDrawingPicker();
        updateDrawingPicker();
        clearPdfCache();
    }

    function pendingOnPage(fileName, pageNum) {
        return candidates.filter(function (h, i) {
            if (i === activeIndex) return false;
            if (h.status !== 'pending') return false;
            return h.file === fileName && (h.page || 1) === pageNum;
        });
    }

    function findPreviewItem(fileName) {
        if (!lastPreview) return null;
        for (var i = 0; i < lastPreview.length; i++) {
            if (lastPreview[i].fileName === fileName) return lastPreview[i];
        }
        return lastPreview[0] || null;
    }

    function findPreviewItemExact(fileName) {
        if (!lastPreview) return null;
        for (var i = 0; i < lastPreview.length; i++) {
            if (lastPreview[i].fileName === fileName) return lastPreview[i];
        }
        return null;
    }

    function closeDrawingPicker() {
        var btn = $('arkScanPickDrawingBtn');
        var menu = $('arkScanPickDrawingMenu');
        if (menu) menu.hidden = true;
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }

    function updateDrawingPicker() {
        var wrap = $('arkScanPickDrawingWrap');
        var btn = $('arkScanPickDrawingBtn');
        var menu = $('arkScanPickDrawingMenu');
        var count = lastPreview ? lastPreview.length : 0;
        if (wrap) wrap.hidden = count <= 1;
        if (btn) btn.disabled = count <= 1;
        if (!menu) return;
        if (count <= 1) {
            menu.innerHTML = '';
            closeDrawingPicker();
            return;
        }
        menu.innerHTML = lastPreview.map(function (item) {
            var current = item.fileName === visiblePreviewFile;
            return '<button type="button" class="arkScan-drawing-pick-option' +
                (current ? ' is-current' : '') +
                '" role="option" data-file="' + escapeHtml(item.fileName) +
                '" aria-selected="' + (current ? 'true' : 'false') + '">' +
                escapeHtml(item.fileName) + '</button>';
        }).join('');
    }

    function showOnlyPreviewFile(fileName) {
        if (!lastPreview || !lastPreview.length) {
            visiblePreviewFile = null;
            updateDrawingPicker();
            return null;
        }
        var item = findPreviewItemExact(fileName) || lastPreview[0];
        visiblePreviewFile = item.fileName;
        lastPreview.forEach(function (other) {
            other.wrap.hidden = other !== item;
        });
        updateDrawingPicker();
        return item;
    }

    function drawHighlights(canvas, hits, scale, origin) {
        if (!canvas || !hits || !hits.length) return;
        var ctx = canvas.getContext('2d');
        var ox = (origin && origin.x) || 0;
        var oy = (origin && origin.y) || 0;
        var lw = (origin && origin.lineWidth) || 1;
        ctx.save();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(255, 193, 7, 0.28)';
        ctx.strokeStyle = 'rgba(200, 150, 0, 0.7)';
        ctx.lineWidth = 1.25 * lw;
        hits.forEach(function (hit) {
            var b = hit.bbox;
            if (!b) return;
            var x = (b.x - ox) * scale;
            var y = (b.y - oy) * scale;
            var w = Math.max(8, b.w * scale);
            var h = Math.max(8, b.h * scale);
            ctx.fillRect(x, y, w, h);
            ctx.strokeRect(x, y, w, h);
        });
        ctx.restore();
    }

    function redrawHighlights(item) {
        if (!item || !item.canvas || !item.pageImage || item.cropped) return;
        var scale = item.previewScale / (item.extractScale || 1);
        item.canvas.getContext('2d').putImageData(item.pageImage, 0, 0);
        drawHighlights(item.canvas, pendingOnPage(item.fileName, item.page), scale);
    }

    function resetZoom(item) {
        if (!item) return;
        item.zoomed = false;
        if (item.zoomEl) item.zoomEl.style.transform = '';
        if (item.viewportEl) {
            item.viewportEl.classList.remove('arkScan-is-zoomed', 'arkScan-is-cropped');
            item.viewportEl.style.height = '';
        }
    }

    function copyView(view) {
        if (!view) return null;
        return { left: view.left, top: view.top, worldW: view.worldW, worldH: view.worldH };
    }

    function clearWheelZoom(item) {
        if (!item) return;
        if (item.wheelTimer) {
            clearTimeout(item.wheelTimer);
            item.wheelTimer = null;
        }
        item.pendingView = null;
        if (item.zoomRenderTask) {
            item.zoomRenderTask.cancel();
            item.zoomRenderTask = null;
        }
    }

    function restoreOverview(item) {
        if (!item) return;
        clearWheelZoom(item);
        if (item.cropped && item.overviewCanvas) {
            item.canvas = item.overviewCanvas;
            if (item.zoomEl) {
                item.zoomEl.innerHTML = '';
                item.zoomEl.appendChild(item.overviewCanvas);
            }
            item.cropped = false;
            item.focusView = null;
        }
        resetZoom(item);
    }

    function computeFocusView(item, bbox, vw, vh) {
        var aspect = vw / vh;
        var worldH = Math.max(24, Math.min(bbox.h, bbox.w) / 0.1,
            bbox.h / 0.4, bbox.w / (aspect * 0.4));
        var worldW = worldH * aspect;

        var cx = bbox.x + bbox.w / 2;
        var cy = bbox.y + bbox.h / 2;
        return {
            left: cx - worldW / 2,
            top: cy - worldH / 2,
            worldW: worldW,
            worldH: worldH
        };
    }

    function measureZoomViewport(item) {
        var vp = item && item.viewportEl;
        var vw = vp ? vp.clientWidth : 0;
        var host = $('arkScanPreviewHost');
        var vh = 0;
        if (host && vp && host.clientHeight) {
            var styles = getComputedStyle(host);
            var pad = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
            var gap = parseFloat(styles.rowGap || styles.gap) || 0;
            var items = host.querySelectorAll('.arkScan-scan-pdf-preview-item');
            var count = 0;
            for (var vi = 0; vi < items.length; vi++) {
                if (!items[vi].hidden) count++;
            }
            count = count || 1;
            var name = vp.parentElement.querySelector('.arkScan-scan-pdf-preview-name');
            vh = Math.floor((host.clientHeight - pad - gap * Math.max(0, count - 1)) / count
                - (name ? name.offsetHeight + gap : 0));
        }
        if (vh < 180) vh = Math.max(240, Math.round(window.innerHeight * 0.55));
        return { vw: vw, vh: vh };
    }

    function pageFitView(item) {
        var size = measureZoomViewport(item);
        var vw = Math.max(size.vw, 1);
        var vh = Math.max(size.vh, 1);
        var pw = item.pageWidth || 1;
        var ph = item.pageHeight || 1;
        var aspect = vw / vh;
        var worldW = pw;
        var worldH = worldW / aspect;
        if (worldH < ph) {
            worldH = ph;
            worldW = worldH * aspect;
        }
        return {
            left: (pw - worldW) / 2,
            top: (ph - worldH) / 2,
            worldW: worldW,
            worldH: worldH
        };
    }

    function clientToPdf(item, clientX, clientY) {
        var canvas = item && item.canvas;
        if (!canvas) return null;
        var rect = (item.cropped ? item.viewportEl : canvas).getBoundingClientRect();
        if (!rect.width || !rect.height) return null;
        if (item.cropped && item.focusView) {
            return {
                x: item.focusView.left + (clientX - rect.left) / rect.width * item.focusView.worldW,
                y: item.focusView.top + (clientY - rect.top) / rect.height * item.focusView.worldH
            };
        }
        var s = item.previewScale / (item.extractScale || 1);
        return {
            x: (clientX - rect.left) / rect.width * canvas.width / s,
            y: (clientY - rect.top) / rect.height * canvas.height / s
        };
    }

    function wheelFactor(e) {
        var notches;
        if (e.deltaMode === 1) notches = e.deltaY / 3;
        else if (e.deltaMode === 2) notches = e.deltaY * 3;
        else notches = e.deltaY / 100;
        var factor = Math.pow(1.15, -notches);
        return Math.min(2, Math.max(0.5, factor));
    }

    function applyWheelZoom(item, e) {
        if (!item || !item.canvas) return;
        var factor = wheelFactor(e);
        if (!item.cropped && !item.pendingView && factor <= 1) return;

        var size = measureZoomViewport(item);
        if (!size.vw || !e.deltaY) return;
        var rect = item.viewportEl.getBoundingClientRect();
        var fx = (e.clientX - rect.left) / rect.width;
        var fy = (e.clientY - rect.top) / size.vh;
        var current = item.pendingView || item.focusView;
        var anchor = current ? {
            x: current.left + fx * current.worldW,
            y: current.top + fy * current.worldH
        } : clientToPdf(item, e.clientX, e.clientY);
        if (!anchor) return;
        var aspect = size.vw / size.vh;
        var fit = pageFitView(item);
        var newH = (current || fit).worldH / factor;
        if (newH >= fit.worldH - 0.01 && factor < 1) {
            restoreOverview(item);
            redrawHighlights(item);
            requestAnimationFrame(syncActiveOverlay);
            return;
        }
        newH = Math.max(24, newH);

        scheduleZoomRender(item, {
            left: anchor.x - fx * newH * aspect,
            top: anchor.y - fy * newH,
            worldW: newH * aspect,
            worldH: newH
        });
    }

    function scheduleZoomRender(item, view) {
        clearWheelZoom(item);
        var token = focusSeq;
        item.pendingView = view;
        // Reproject the last sharp bitmap immediately. The frame uses the same camera.
        if (item.cropped) {
            var base = item.renderedView;
            var vp = item.viewportEl;
            var x = (base.left - view.left) * vp.clientWidth / view.worldW;
            var y = (base.top - view.top) * vp.clientHeight / view.worldH;
            item.zoomEl.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' +
                base.worldW / view.worldW + ',' + base.worldH / view.worldH + ')';
            item.focusView = view;
            syncOverlay(item);
        }
        item.wheelTimer = setTimeout(async function () {
            item.wheelTimer = null;
            if (token !== focusSeq || item.pendingView !== view) return;
            await paintZoomedView(item, view, token, true);
            if (item.pendingView === view) item.pendingView = null;
            syncOverlay(item);
        }, 120);
    }

    function bindWheelZoom(item) {
        if (!item || !item.viewportEl || item.wheelBound) return;
        item.wheelBound = true;
        item.viewportEl.addEventListener('wheel', function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (cropDrag || item.pan || item.loading) return;
            applyWheelZoom(item, e);
        }, { passive: false });
        var vp = item.viewportEl;
        vp.addEventListener('pointerdown', function (e) {
            if (!item.cropped || item.loading || cropDrag || e.button !== 0 || !e.isPrimary) return;
            e.preventDefault();
            vp.setPointerCapture(e.pointerId);
            item.pan = { id: e.pointerId, x: e.clientX, y: e.clientY, view: item.focusView };
            vp.classList.add('arkScan-is-panning');
        });
        vp.addEventListener('pointermove', function (e) {
            var pan = item.pan;
            if (!pan || pan.id !== e.pointerId || !item.cropped) return;
            var view = copyView(pan.view);
            view.left -= (e.clientX - pan.x) * view.worldW / vp.clientWidth;
            view.top -= (e.clientY - pan.y) * view.worldH / vp.clientHeight;
            view.left = Math.max(-view.worldW * .8, Math.min(item.pageWidth - view.worldW * .2, view.left));
            view.top = Math.max(-view.worldH * .8, Math.min(item.pageHeight - view.worldH * .2, view.top));
            scheduleZoomRender(item, view);
        });
        vp.addEventListener('lostpointercapture', function () {
            item.pan = null;
            vp.classList.remove('arkScan-is-panning');
        });
    }

    async function paintZoomedView(item, view, token, manual) {
        function stale() {
            return token !== focusSeq || (manual && item.pendingView !== view);
        }
        if (!item || !view || !item.viewportEl) return false;
        var vp = item.viewportEl;
        var size = measureZoomViewport(item);
        var vw = size.vw;
        var vh = size.vh;
        if (!vw || !vh) return false;

        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var canvasW = Math.max(1, Math.round(vw * dpr));
        var canvasH = Math.max(1, Math.round(vh * dpr));
        var scale = canvasW / view.worldW;
        if (!isFinite(scale) || scale <= 0) return false;

        try {
            var pdf = await getPdf(item.file);
            if (stale()) return false;
            var page = await pdf.getPage(item.page);
            if (stale()) return false;

            if (item.zoomRenderTask && typeof item.zoomRenderTask.cancel === 'function') {
                try { item.zoomRenderTask.cancel(); } catch (e) { /* ignore */ }
                item.zoomRenderTask = null;
            }

            var viewport = page.getViewport({ scale: 1 });
            var canvas = document.createElement('canvas');
            canvas.width = canvasW;
            canvas.height = canvasH;
            canvas.className = 'arkScan-scan-pdf-preview-canvas';
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvasW, canvasH);

            var task = page.render({
                canvasContext: ctx,
                viewport: viewport,
                transform: [scale, 0, 0, scale, -view.left * scale, -view.top * scale],
                background: '#ffffff'
            });
            item.zoomRenderTask = task;
            await task.promise;
            if (item.zoomRenderTask === task) item.zoomRenderTask = null;
            if (stale()) return false;

            drawHighlights(canvas, pendingOnPage(item.fileName, item.page), scale, {
                x: view.left,
                y: view.top,
                lineWidth: dpr
            });

            if (!item.overviewCanvas && item.canvas) item.overviewCanvas = item.canvas;
            item.canvas = canvas;
            item.cropped = true;
            item.renderedView = view;
            item.focusView = copyView(view);
            if (item.zoomEl) {
                item.zoomEl.style.transform = '';
                item.zoomEl.innerHTML = '';
                item.zoomEl.appendChild(canvas);
            }
            vp.style.height = Math.round(vh) + 'px';
            vp.classList.add('arkScan-is-zoomed', 'arkScan-is-cropped');
            item.zoomed = true;
            return true;
        } catch (err) {
            if (item.zoomRenderTask === task) item.zoomRenderTask = null;
            if (stale()) return false;
            if (err && (err.name === 'RenderingCancelledException' || /cancel/i.test(err.message || ''))) {
                return false;
            }
            console.error(err);
            restoreOverview(item);
            return false;
        }
    }

    async function paintZoomedCrop(item, bbox, token) {
        if (!item || !bbox || !item.viewportEl) return false;
        var size = measureZoomViewport(item);
        if (!size.vw || !size.vh) return false;
        return paintZoomedView(item, computeFocusView(item, bbox, size.vw, size.vh), token);
    }

    function pdfToViewport(item, box) {
        var canvas = item.canvas;
        var vp = item.viewportEl;
        var cRect = canvas.getBoundingClientRect();
        var vRect = vp.getBoundingClientRect();
        if (item.cropped && item.focusView) {
            var view = item.focusView;
            return {
                left: ((box.x - view.left) / view.worldW) * vRect.width,
                top: ((box.y - view.top) / view.worldH) * vRect.height,
                w: (box.w / view.worldW) * vRect.width,
                h: (box.h / view.worldH) * vRect.height
            };
        }
        var s = item.previewScale / (item.extractScale || 1);
        return {
            left: (cRect.left - vRect.left) + (box.x * s / canvas.width) * cRect.width,
            top: (cRect.top - vRect.top) + (box.y * s / canvas.height) * cRect.height,
            w: (box.w * s / canvas.width) * cRect.width,
            h: (box.h * s / canvas.height) * cRect.height
        };
    }

    function clientDeltaToPdf(item, dxClient, dyClient) {
        var canvas = item.canvas;
        var rect = (item.cropped ? item.viewportEl : canvas).getBoundingClientRect();
        if (!rect.width || !rect.height) return { x: 0, y: 0 };
        if (item.cropped && item.focusView) {
            return {
                x: dxClient / rect.width * item.focusView.worldW,
                y: dyClient / rect.height * item.focusView.worldH
            };
        }
        if (!canvas.width) return { x: 0, y: 0 };
        var s = item.previewScale / (item.extractScale || 1);
        return {
            x: dxClient / rect.width * canvas.width / s,
            y: dyClient / rect.height * canvas.height / s
        };
    }

    function clampCrop(box, item) {
        var min = 0.1;
        var pw = (item && item.pageWidth) || 10000;
        var ph = (item && item.pageHeight) || 10000;
        var x = box.x;
        var y = box.y;
        var w = Math.max(min, box.w);
        var h = Math.max(min, box.h);
        if (w > pw) w = pw;
        if (h > ph) h = ph;
        if (x < 0) x = 0;
        if (y < 0) y = 0;
        if (x + w > pw) x = Math.max(0, pw - w);
        if (y + h > ph) y = Math.max(0, ph - h);
        return { x: x, y: y, w: w, h: h };
    }

    function applyHandle(start, handle, dx, dy, item) {
        var x1 = start.x;
        var y1 = start.y;
        var x2 = start.x + start.w;
        var y2 = start.y + start.h;
        if (handle === 'move') {
            return { x: start.x + dx, y: start.y + dy, w: start.w, h: start.h };
        }
        var min = clientDeltaToPdf(item, 26, 26);
        if (handle.indexOf('w') >= 0) x1 = Math.max(0, Math.min(x2 - Math.min(start.w, min.x), x1 + dx));
        if (handle.indexOf('e') >= 0) x2 = Math.min(item.pageWidth, Math.max(x1 + Math.min(start.w, min.x), x2 + dx));
        if (handle.indexOf('n') >= 0) y1 = Math.max(0, Math.min(y2 - Math.min(start.h, min.y), y1 + dy));
        if (handle.indexOf('s') >= 0) y2 = Math.min(item.pageHeight, Math.max(y1 + Math.min(start.h, min.y), y2 + dy));
        return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }

    function syncOverlay(item) {
        if (!item || !item.overlayEl || !item.cropBoxEl || !item.canvas) return;
        if (activeIndex == null || !candidates[activeIndex]) {
            item.overlayEl.style.display = 'none';
            return;
        }
        var cand = candidates[activeIndex];
        if (item.loading || cand.file !== item.fileName || (cand.page || 1) !== item.page || !cand.crop) {
            item.overlayEl.style.display = 'none';
            return;
        }
        var pos = pdfToViewport(item, cand.crop);
        item.overlayEl.style.display = '';
        item.cropBoxEl.style.left = pos.left + 'px';
        item.cropBoxEl.style.top = pos.top + 'px';
        item.cropBoxEl.style.width = pos.w + 'px';
        item.cropBoxEl.style.height = pos.h + 'px';
        item.cropBoxEl.classList.toggle('arkScan-is-small', Math.min(pos.w, pos.h) < 24);
    }

    function syncActiveOverlay() {
        if (!lastPreview || activeIndex == null) {
            hideOverlays();
            return;
        }
        var cand = candidates[activeIndex];
        lastPreview.forEach(function (item) {
            if (cand && item.fileName === cand.file) syncOverlay(item);
            else if (item.overlayEl) item.overlayEl.style.display = 'none';
        });
    }

    function onCropMove(e) {
        if (!cropDrag || activeIndex == null) return;
        var cand = candidates[activeIndex];
        var item = cropDrag.item;
        if (!cand || !item) return;
        var d = clientDeltaToPdf(item, e.clientX - cropDrag.startX, e.clientY - cropDrag.startY);
        cand.crop = clampCrop(applyHandle(cropDrag.startBox, cropDrag.handle, d.x, d.y, item), item);
        delete cand.editedFull;
        syncOverlay(item);
        if (!cropDrag.frame) cropDrag.frame = requestAnimationFrame(function () {
            if (cropDrag) cropDrag.frame = null;
            updateCropButtons();
        });
    }

    function endCropDrag(e) {
        if (!cropDrag) return;
        if (e && e.pointerId !== cropDrag.id) return;
        if (cropDrag.frame) cancelAnimationFrame(cropDrag.frame);
        if (e && cropDrag.item && cropDrag.item.cropBoxEl && e.pointerId != null) {
            try { cropDrag.item.cropBoxEl.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        }
        cropDrag = null;
        setArkCropping(false);
        updateCropButtons();
    }

    function isViewMode() {
        var modal = $('arkTiedostoModal');
        return !!(modal && modal.classList.contains('arkScan-is-view'));
    }

    function setViewMode(on) {
        var modal = $('arkTiedostoModal');
        if (modal) modal.classList.toggle('arkScan-is-view', !!on);
        var hint = document.querySelector('#arkTiedostoModal .arkScan-preview-hint');
        if (hint) {
            hint.textContent = on
                ? 'Rulla zoomaa · vedä piirustusta siirtääksesi'
                : 'Rulla zoomaa · vedä piirustusta siirtääksesi · siirrä punaista kehystä tai muuta kokoa kahvoista';
        }
        var field = $('arkScanCropText');
        if (field && on) field.readOnly = true;
    }

    function bindCropPointer(item) {
        var box = item.cropBoxEl;
        box.addEventListener('pointerdown', function (e) {
            if (isViewMode() || activeIndex == null || cropDrag || item.loading || !e.isPrimary || e.button !== 0) return;
            var cand = candidates[activeIndex];
            if (!cand || !cand.crop) return;
            e.preventDefault();
            e.stopPropagation();
            if (!item.cropped) clearWheelZoom(item);
            var handle = e.target.getAttribute('data-handle') || 'move';
            box.setPointerCapture(e.pointerId);
            setArkCropping(true);
            cropDrag = {
                id: e.pointerId,
                item: item,
                handle: handle,
                startX: e.clientX,
                startY: e.clientY,
                startBox: copyBBox(cand.crop)
            };
        });
        box.addEventListener('pointermove', function (e) {
            if (!cropDrag || cropDrag.item !== item || cropDrag.id !== e.pointerId) return;
            onCropMove(e);
        });
        box.addEventListener('pointerup', endCropDrag);
        box.addEventListener('pointercancel', endCropDrag);
        box.addEventListener('lostpointercapture', endCropDrag);
    }

    function createOverlay(item) {
        var overlay = document.createElement('div');
        overlay.className = 'arkScan-crop-overlay';
        overlay.style.display = 'none';
        var box = document.createElement('div');
        box.className = 'arkScan-crop-box';
        ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach(function (h) {
            var el = document.createElement('div');
            el.className = 'arkScan-crop-handle arkScan-crop-handle-' + h;
            el.setAttribute('data-handle', h);
            el.style.cursor = HANDLE_CURSORS[h];
            box.appendChild(el);
        });
        overlay.appendChild(box);
        item.viewportEl.appendChild(overlay);
        item.overlayEl = overlay;
        item.cropBoxEl = box;
        bindCropPointer(item);
    }

    async function paintPreviewPage(item, pageNum, token) {
        var pdf = await getPdf(item.file);
        var page = await pdf.getPage(pageNum);
        var base = page.getViewport({ scale: 1 });
        var previewScale = Math.min(2.2, 1800 / Math.max(base.width, base.height));
        var viewport = page.getViewport({ scale: previewScale });
        var canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        canvas.className = 'arkScan-scan-pdf-preview-canvas';
        var ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: viewport }).promise;
        if (token != null && token !== focusSeq) return;

        var pageImage = null;
        try {
            pageImage = ctx.getImageData(0, 0, canvas.width, canvas.height);
        } catch (e) {
            pageImage = null;
        }

        item.previewScale = previewScale;
        item.page = pageNum;
        item.pageWidth = base.width;
        item.pageHeight = base.height;
        item.canvas = canvas;
        item.overviewCanvas = canvas;
        item.cropped = false;
        item.focusView = null;
        item.pageImage = pageImage;
        item.label.textContent = item.fileName + ' · s. ' + pageNum;

        if (!item.zoomEl) {
            item.zoomEl = document.createElement('div');
            item.zoomEl.className = 'arkScan-scan-pdf-preview-zoom';
            item.viewportEl.appendChild(item.zoomEl);
        }
        item.zoomEl.innerHTML = '';
        item.zoomEl.appendChild(canvas);
        resetZoom(item);
        if (!item.overlayEl) createOverlay(item);

        var scale = previewScale / (item.extractScale || 1);
        drawHighlights(canvas, pendingOnPage(item.fileName, pageNum), scale);
    }

    async function createPreviewItem(file, extractScale, pageNum) {
        var wrap = document.createElement('div');
        wrap.className = 'arkScan-scan-pdf-preview-item';
        var label = document.createElement('div');
        label.className = 'arkScan-scan-pdf-preview-name';
        var viewportEl = document.createElement('div');
        viewportEl.className = 'arkScan-scan-pdf-preview-viewport';
        wrap.appendChild(label);
        wrap.appendChild(viewportEl);

        var item = {
            fileName: file.name,
            file: file,
            wrap: wrap,
            canvas: null,
            viewportEl: viewportEl,
            zoomEl: null,
            overlayEl: null,
            cropBoxEl: null,
            label: label,
            page: pageNum,
            previewScale: 1,
            extractScale: extractScale,
            pageImage: null,
            overviewCanvas: null,
            cropped: false,
            focusView: null,
            zoomRenderTask: null,
            pageWidth: 0,
            pageHeight: 0,
            zoomed: false,
            wheelTimer: null,
            pendingView: null,
            wheelBound: false
        };
        bindWheelZoom(item);
        await paintPreviewPage(item, pageNum);
        return item;
    }

    function nextFrame() {
        return new Promise(function (resolve) {
            requestAnimationFrame(function () { resolve(); });
        });
    }

    function updateSelectedRow() {
        var foundHost = $('arkScanFoundList');
        if (foundHost) {
            var foundRows = foundHost.querySelectorAll('[data-hit-index]');
            for (var i = 0; i < foundRows.length; i++) {
                var foundRow = foundRows[i];
                var foundOn = activeQueueIndex == null && Number(foundRow.getAttribute('data-hit-index')) === activeIndex;
                foundRow.classList.toggle('arkScan-is-selected', foundOn);
                foundRow.setAttribute('aria-pressed', foundOn ? 'true' : 'false');
            }
        }
        var queueHost = $('arkScanQueueList');
        if (queueHost) {
            var queueRows = queueHost.querySelectorAll('[data-ark-queue-index]');
            for (var q = 0; q < queueRows.length; q++) {
                var queueRow = queueRows[q];
                var queueOn = Number(queueRow.getAttribute('data-ark-queue-index')) === activeQueueIndex;
                queueRow.classList.toggle('arkScan-is-selected', queueOn);
                queueRow.setAttribute('aria-pressed', queueOn ? 'true' : 'false');
            }
        }
    }

    function selectionText(cand) {
        return FloorplanScanner.textsInCrop(lastItems, cand.crop, cand.file, cand.page || 1);
    }

    function updateCropButtons() {
        var has = activeIndex != null && !!candidates[activeIndex];
        var cand = has && candidates[activeIndex];
        var item = has && findPreviewItem(cand.file);
        var loading = item && item.loading;
        var cropText = has && !loading ? selectionText(cand) : '';
        var edited = cand && cand.editedFull != null;
        var text = edited ? String(cand.editedFull).trim() : (cropText || (cand && cand.status === 'accepted' ? cand.full : ''));
        var field = $('arkScanCropText');
        $('arkScanPreviewTarget').textContent = has ? 'Osuma ' + (activeIndex + 1) + ' / ' + candidates.length + ' · ' + cand.query : 'Esikatselu';
        if (field) {
            var status = loading ? 'Kohdistetaan…' : (!has ? '–' : (!text && !edited ? 'Ei tekstiä' : ''));
            field.readOnly = isViewMode() || !!status || !!loading;
            if (status) field.value = status;
            else if (document.activeElement !== field) field.value = text;
        }
        $('arkScanFocusBtn').disabled = !has || !!loading;
        $('arkScanResetBtn').disabled = !!loading;
        updateDrawingPicker();
        $('arkScanRestoreBtn').disabled = !has || !!loading;
        var restoreText = $('arkScanRestoreTextBtn');
        if (restoreText) restoreText.disabled = !has || !!loading || !cropText;
        var accept = $('arkScanAcceptBtn');
        var skip = $('arkScanSkipBtn');
        var prev = $('arkScanPrevBtn');
        if (accept) accept.disabled = !text || !!loading;
        if (skip) skip.disabled = !has || !!loading;
        if (prev) prev.disabled = !has || activeIndex <= 0;
    }

    function showOverview() {
        if (!lastPreview) return;
        focusSeq++;
        endCropDrag();
        closeDrawingPicker();
        var visible = showOnlyPreviewFile(visiblePreviewFile);
        lastPreview.forEach(function (item) {
            item.loading = false;
            restoreOverview(item);
            redrawHighlights(item);
        });
        if (visible) restoreOverview(visible);
        updateCropButtons();
        requestAnimationFrame(syncActiveOverlay);
    }

    async function choosePreviewDrawing(fileName) {
        closeDrawingPicker();
        if (!lastPreview) return;
        var item = findPreviewItemExact(fileName);
        if (!item) return;
        showOnlyPreviewFile(item.fileName);
        var cand = activeIndex != null ? candidates[activeIndex] : null;
        if (cand && cand.file === item.fileName) {
            await focusHit(activeIndex);
            return;
        }
        focusSeq++;
        endCropDrag();
        item.loading = false;
        await nextFrame();
        restoreOverview(item);
        redrawHighlights(item);
        hideOverlays();
        updateCropButtons();
        requestAnimationFrame(syncActiveOverlay);
    }

    function findCandidateForQueueItem(item) {
        var key = acceptedPlaceKey(item);
        for (var i = 0; i < candidates.length; i++) {
            if (acceptedPlaceKey(candidates[i]) === key) return i;
        }
        return -1;
    }

    async function ensurePreviewFile(fileName) {
        if (findPreviewItemExact(fileName)) return true;
        var file = selectedFiles.filter(function (entry) { return entry.name === fileName; })[0];
        var host = $('arkScanPreviewHost');
        var preview = $('arkScanPreview');
        if (!file || !host || !preview) return false;
        var item = await createPreviewItem(file, 1, 1);
        item.wrap.hidden = true;
        host.appendChild(item.wrap);
        if (!lastPreview) lastPreview = [];
        lastPreview.push(item);
        preview.style.display = '';
        updateDrawingPicker();
        return true;
    }

    async function focusAccepted(queueIndex) {
        var item = queue[queueIndex];
        if (!item) return;
        var ready = await ensurePreviewFile(item.file);
        if (!ready) return;
        var match = findCandidateForQueueItem(item);
        if (match < 0) {
            match = candidates.length;
            candidates.push({
                query: item.query || item.full,
                full: item.full,
                page: item.page || 1,
                file: item.file,
                bbox: copyBBox(item.bbox),
                crop: copyBBox(item.bbox),
                status: 'accepted'
            });
        }
        await focusHit(match);
        activeQueueIndex = queueIndex;
        updateSelectedRow();
    }

    async function focusHit(index, options) {
        if (index < 0 || index >= candidates.length) return;

        endCropDrag();
        hideOverlays();
        activeIndex = index;
        if (!options || !options.keepQueueSelection) activeQueueIndex = null;
        updateSelectedRow();

        var hit = candidates[index];
        showOnlyPreviewFile(hit.file);
        var item = findPreviewItem(hit.file);
        if (!item) return;
        item.loading = true;
        updateCropButtons();

        var token = ++focusSeq;
        var pageNum = hit.page || 1;

        if (lastPreview) {
            lastPreview.forEach(function (other) {
                if (other !== item) {
                    other.loading = false;
                    restoreOverview(other);
                }
            });
        }

        clearWheelZoom(item);

        if (item.page !== pageNum || !item.pageImage) {
            try {
                await paintPreviewPage(item, pageNum, token);
            } catch (err) {
                if (token !== focusSeq) return;
                item.loading = false;
                updateCropButtons();
                $('arkScanAcceptBtn').disabled = true;
                showError('Esikatselua ei voitu avata: ' + err.message);
                return;
            }
            if (token !== focusSeq) return;
        } else {
            redrawHighlights(item);
        }

        await nextFrame();
        if (token !== focusSeq) return;
        var size = measureZoomViewport(item);
        if (!size.vw) {
            await nextFrame();
            if (token !== focusSeq) return;
        }
        var box = hit.crop || hit.bbox;
        if (box) {
            var sharp = await paintZoomedCrop(item, box, token);
            if (token !== focusSeq) return;
            if (!sharp) {
                await nextFrame();
                if (token !== focusSeq) return;
                sharp = await paintZoomedCrop(item, box, token);
                if (token !== focusSeq) return;
            }
            if (!sharp) restoreOverview(item);
        }
        item.loading = false;
        syncActiveOverlay();
        updateCropButtons();
        if (!options || !options.quiet) {
            item.wrap.scrollIntoView({ block: 'nearest' });
            $('arkScanPreview').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }

    function nextPending(from) {
        var i;
        for (i = from + 1; i < candidates.length; i++) {
            if (candidates[i].status === 'pending') return i;
        }
        for (i = 0; i < candidates.length; i++) {
            if (candidates[i].status === 'pending') return i;
        }
        return -1;
    }

    function acceptCrop() {
        if (activeIndex == null || !candidates[activeIndex]) return;
        var cand = candidates[activeIndex];
        var crop = cand.crop || cand.bbox;
        var text = cand.editedFull != null ? String(cand.editedFull).trim() : selectionText(cand);
        if (!text) return;
        cand.status = 'accepted';
        cand.full = text;
        cand.crop = copyBBox(crop);
        var accepted = {
            id: queueIdSeq++,
            full: text,
            file: cand.file,
            page: cand.page || 1,
            bbox: copyBBox(crop),
            query: cand.query,
            blockId: batchById(activeBatchId) ? activeBatchId : null
        };
        var acceptedKey = acceptedPlaceKey(accepted);
        var previous = queue.filter(function (q) { return acceptedPlaceKey(q) === acceptedKey; })[0];
        if (previous && previous.blockId && !accepted.blockId) accepted.blockId = previous.blockId;
        queue = queue.filter(function (q) { return acceptedPlaceKey(q) !== acceptedKey; });
        queue.push(accepted);
        renderReview();
        var next = nextPending(activeIndex);
        if (next >= 0) focusHit(next);
        else {
            showOverview();
            updateCropButtons();
        }
    }

    function skipCrop() {
        if (activeIndex == null || !candidates[activeIndex]) return;
        var cand = candidates[activeIndex];
        if (cand.status !== 'pending') return;
        cand.status = 'skipped';
        renderReview();
        var next = nextPending(activeIndex);
        if (next >= 0) focusHit(next);
        else {
            showOverview();
            updateCropButtons();
        }
    }

    function prevCrop() {
        if (activeIndex == null || activeIndex <= 0) return;
        focusHit(activeIndex - 1);
    }

    async function extractFile(file, extractScale) {
        var pdf = await getPdf(file);
        var items = [];
        for (var p = 1; p <= pdf.numPages; p++) {
            var page = await pdf.getPage(p);
            var viewport = page.getViewport({ scale: extractScale });
            var tc = await page.getTextContent();
            var pageItems = FloorplanScanner.extractPageItems(tc, viewport, p, file.name);
            items = items.concat(pageItems);
        }
        return items;
    }

    async function runScan() {
        var FS = window.FloorplanScanner;
        if (!FS) {
            showError('Hakumoottori ei latautunut. Päivitä sivu.');
            return;
        }
        if (!window.pdfjsLib) {
            showError('PDF-kirjasto ei latautunut. Tarkista verkkoyhteys ja päivitä sivu.');
            return;
        }

        var queries = FS.parseQueries($('arkScanNameList').value);
        if (!queries.length) {
            showError('Syötä vähintään yksi tuotekoodi nimilistaan.');
            return;
        }
        if (!selectedFiles.length) {
            showError('Lataa vähintään yksi vektori-PDF.');
            return;
        }
        var scanFiles = selectedScanFiles();
        if (!scanFiles.length) {
            showError('Valitse vähintään yksi pohjapiirustus.');
            return;
        }

        showError('');
        if (!queue.length) $('arkScanReview').style.display = 'none';
        clearPreview();
        lastItems = [];
        candidates = [];
        lastMissing = [];
        activeIndex = null;
        activeQueueIndex = null;
        setStatus(true, 'Avataan PDF…', 5);

        var extractScale = 1;
        var allItems = [];
        var warnings = [];

        try {
            for (var i = 0; i < scanFiles.length; i++) {
                var file = scanFiles[i];
                var pct = 8 + Math.round((i / scanFiles.length) * 70);
                setStatus(true, 'Luetaan ' + file.name + ' (' + (i + 1) + '/' + scanFiles.length + ')…', pct);
                var items = await extractFile(file, extractScale);
                if (FS.totalChars(items) < FS.MIN_TEXT_CHARS) {
                    warnings.push(file.name + ': ei tekstikerrosta');
                } else {
                    allItems = allItems.concat(items);
                }
            }

            if (FS.totalChars(allItems) < FS.MIN_TEXT_CHARS) {
                setStatus(false);
                showError('Ei tekstikerrosta — tämä skanneri tukee vain vektori-PDF:iä.');
                if (queue.length) renderReview();
                return;
            }

            setStatus(true, 'Etsitään koodeja…', 88);
            var found = FS.findMatches(queries, allItems);
            lastItems = allItems;
            lastMissing = found.missing || [];
            lastFileCount = scanFiles.length;

            var acceptedKeys = {};
            queue.forEach(function (item) {
                acceptedKeys[acceptedPlaceKey(item)] = true;
            });
            candidates = [];
            found.results.forEach(function (r) {
                r.hits.forEach(function (h) {
                    var cand = {
                        query: h.query,
                        full: h.full || h.query,
                        page: h.page || 1,
                        file: h.file,
                        bbox: copyBBox(h.bbox),
                        crop: copyBBox(h.bbox),
                        status: 'pending'
                    };
                    if (acceptedKeys[acceptedPlaceKey(cand)]) return;
                    candidates.push(cand);
                });
            });
            candidates.sort(function (a, b) {
                var fa = String(a.file || '');
                var fb = String(b.file || '');
                if (fa !== fb) return fa < fb ? -1 : 1;
                var pa = a.page || 1;
                var pb = b.page || 1;
                if (pa !== pb) return pa - pb;
                var ay = a.bbox ? a.bbox.y : 0;
                var by = b.bbox ? b.bbox.y : 0;
                if (Math.abs(ay - by) > 4) return ay - by;
                var ax = a.bbox ? a.bbox.x : 0;
                var bx = b.bbox ? b.bbox.x : 0;
                return ax - bx;
            });

            setStatus(true, 'Piirretään esikatselu…', 94);
            var host = $('arkScanPreviewHost');
            var preview = $('arkScanPreview');
            if (host && preview) {
                host.innerHTML = '';
                var rendered = [];
                var previewFiles = previewFilesForSession(scanFiles);
                for (var p = 0; p < previewFiles.length; p++) {
                    var item = await createPreviewItem(previewFiles[p], extractScale, 1);
                    item.wrap.hidden = rendered.length > 0;
                    host.appendChild(item.wrap);
                    rendered.push(item);
                }
                preview.style.display = '';
                lastPreview = rendered;
                showOnlyPreviewFile(candidates[0] ? candidates[0].file : (rendered[0] && rendered[0].fileName));
            }

            renderReview();
            setStatus(false);
            if (warnings.length) {
                showError(warnings.join(' · '));
            }
            if (candidates.length) {
                await focusHit(0);
            } else {
                updateCropButtons();
            }
        } catch (err) {
            console.error(err);
            setStatus(false);
            showError('Skannaus epäonnistui: ' + ((err && err.message) || err));
            if (queue.length) renderReview();
        }
    }

    function resultRowHtml(text, meta, index, selected, opts) {
        var options = opts || {};
        var queueAttr = options.queueIndex != null
            ? ' role="button" tabindex="0" data-ark-queue-index="' + options.queueIndex +
              '" aria-pressed="' + (selected ? 'true' : 'false') + '"'
            : '';
        var hitAttr = index == null ? queueAttr :
            ' role="button" tabindex="0" data-hit-index="' + index +
            '" aria-pressed="' + (selected ? 'true' : 'false') + '"';
        var dragAttr = options.draggable ? ' draggable="true"' : '';
        var cls = 'arkScan-result-row' + ((index != null || options.queueIndex != null) ? ' arkScan-result-row-hit' : '') + (selected ? ' arkScan-is-selected' : '');
        return '<div class="' + cls + '"' + hitAttr + dragAttr + '>' +
            '<span class="arkScan-result-text">' + escapeHtml(text) + '</span>' +
            '<span class="arkScan-result-meta">' + escapeHtml(meta) + '</span></div>';
    }

    function renderReview() {
        var pending = [];
        candidates.forEach(function (h, i) {
            if (h.status === 'pending') pending.push(i);
        });

        $('arkScanSummary').textContent =
            pending.length + ' käsittelemättä · ' + queue.length + ' hyväksytty · ' +
            lastMissing.length + ' puuttuu · ' +
            lastFileCount + (lastFileCount === 1 ? ' PDF' : ' PDF:ää');

        var foundHost = $('arkScanFoundList');
        var pendingWrap = $('arkScanPending');
        if (!pending.length) {
            foundHost.innerHTML = candidates.length
                ? '<div class="arkScan-result-empty">Kaikki osumat käsitelty.</div>'
                : '<div class="arkScan-result-empty">Ei osumia.</div>';
        } else {
            foundHost.innerHTML = pending.map(function (i) {
                var h = candidates[i];
                var meta = (h.file || '') + ' · s. ' + (h.page || 1);
                return resultRowHtml(h.query || h.full, meta, i, i === activeIndex);
            }).join('');
        }
        if (pendingWrap) pendingWrap.style.display = '';

        var queueWrap = $('arkScanQueue');
        renderAcceptedQueue();
        if (queueWrap) queueWrap.style.display = '';
        var transferBtn = $('arkScanTransferBtn');
        if (transferBtn) transferBtn.hidden = !queue.length;

        var missingWrap = $('arkScanMissing');
        var missingHost = $('arkScanMissingList');
        if (!lastMissing.length) {
            missingWrap.style.display = 'none';
            missingHost.innerHTML = '';
        } else {
            missingWrap.style.display = '';
            missingHost.innerHTML = lastMissing.map(function (q) {
                return '<div class="arkScan-result-row"><span class="arkScan-result-text">' + escapeHtml(q) + '</span></div>';
            }).join('');
        }

        $('arkScanReview').style.display = '';
        updateCropButtons();
        persistArkDraft();
    }

    async function copyText(text, btn) {
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            if (btn) {
                var prev = btn.textContent;
                btn.textContent = 'Kopioitu';
                setTimeout(function () { btn.textContent = prev; }, 1200);
            }
        } catch (e) {
            showError('Kopiointi epäonnistui.');
        }
    }

    function bindDropzone() {
        var dz = $('arkScanDropZone');
        var input = $('arkScanFileInput');
        if (!dz || !input) return;

        dz.addEventListener('click', function () { input.click(); });
        dz.addEventListener('keydown', function (e) {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                input.click();
            }
        });
        input.addEventListener('change', function (e) {
            var incoming = Array.from(e.target.files || []);
            var pdfs = takePdfs(incoming);
            if (incoming.length && !pdfs.length) showError('Valitse PDF-tiedosto.');
        });
        ['arkScan-dragover', 'dragenter'].forEach(function (ev) {
            dz.addEventListener(ev, function (e) {
                e.preventDefault();
                dz.classList.add('arkScan-dragover');
            });
        });
        ['dragleave', 'dragend'].forEach(function (ev) {
            dz.addEventListener(ev, function (e) {
                e.preventDefault();
                dz.classList.remove('arkScan-dragover');
            });
        });
        function onDrop(e) {
            e.preventDefault();
            dz.classList.remove('arkScan-dragover');
            var incoming = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
            var pdfs = takePdfs(incoming);
            if (incoming.length && !pdfs.length) showError('Valitse PDF-tiedosto.');
        }
        dz.addEventListener('drop', onDrop);
        var fileList = $('arkScanFileList');
        if (fileList) {
            ['arkScan-dragover', 'dragenter'].forEach(function (ev) {
                fileList.addEventListener(ev, function (e) {
                    e.preventDefault();
                    dz.classList.add('arkScan-dragover');
                });
            });
            fileList.addEventListener('drop', onDrop);
        }
    }

    function bindResultLists() {
        function onActivate(e) {
            if (e.target.closest('[data-remove-batch]')) return;
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            var queueRow = e.target.closest('[data-ark-queue-index]');
            if (queueRow) {
                if (e.type === 'keydown') e.preventDefault();
                focusAccepted(Number(queueRow.getAttribute('data-ark-queue-index')));
                return;
            }
            var row = e.target.closest('[data-hit-index]');
            if (!row) return;
            if (e.type === 'keydown') e.preventDefault();
            focusHit(Number(row.getAttribute('data-hit-index')));
        }
        ['arkScanFoundList', 'arkScanQueueList'].forEach(function (id) {
            var host = $(id);
            if (!host || host.dataset.bound) return;
            host.addEventListener('click', onActivate);
            host.addEventListener('keydown', onActivate);
            host.dataset.bound = '1';
        });
    }

    function arkJobDocId(jobNumber) {
        if (typeof getTuotantoJobDocId === 'function') return getTuotantoJobDocId(jobNumber);
        return 'job_' + encodeURIComponent(String(jobNumber));
    }

    function arkPlaceKey(product) {
        function round(value) { return Math.round(Number(value) * 10000) / 10000; }
        return [
            String((product && product.name) || '').trim(),
            String((product && product.file) || ''),
            Number(product && product.page) || 1,
            round(product && product.x),
            round(product && product.y),
            round(product && product.w),
            round(product && product.h)
        ].join('|');
    }

    function arkCopyBaseName(name) {
        var match = String(name || '').match(/^(.*) \((\d+)\)\.pdf$/i);
        return match ? (match[1] + '.pdf') : '';
    }

    function findArkFileByName(files, name) {
        var want = String(name || '').toLowerCase();
        if (!want) return null;
        for (var i = 0; i < files.length; i++) {
            if (files[i] && String(files[i].name || '').toLowerCase() === want) return files[i];
        }
        return null;
    }

    function collapseArkCopyFiles(files, products) {
        var list = Array.isArray(files) ? files.filter(function (file) { return file && file.name; }) : [];
        var remap = {};
        var dropped = [];
        var keptFiles = [];
        list.forEach(function (file) {
            var baseName = arkCopyBaseName(file.name);
            var baseFile = baseName ? findArkFileByName(list, baseName) : null;
            if (baseFile && String(baseFile.name) !== String(file.name)) {
                remap[file.name] = baseFile.name;
                dropped.push(file);
                return;
            }
            keptFiles.push(file);
        });
        var seen = {};
        var keptProducts = [];
        (Array.isArray(products) ? products : []).forEach(function (product) {
            if (!product) return;
            var next = {};
            Object.keys(product).forEach(function (key) { next[key] = product[key]; });
            if (remap[next.file]) next.file = remap[next.file];
            var key = arkPlaceKey(next);
            var existing = seen[key];
            if (existing) {
                if (!existing.id && next.id) existing.id = next.id;
                if (!existing.gradusName && next.gradusName) existing.gradusName = next.gradusName;
                if ((!Array.isArray(existing.gradusNames) || !existing.gradusNames.length) && Array.isArray(next.gradusNames)) {
                    existing.gradusNames = next.gradusNames.slice();
                }
                return;
            }
            seen[key] = next;
            keptProducts.push(next);
        });
        return {
            files: keptFiles,
            products: keptProducts,
            dropped: dropped,
            changed: dropped.length > 0
        };
    }

    async function deleteArkStoredFiles(fb, files) {
        if (!fb || !fb.storage || typeof fb.deleteObject !== 'function' || typeof fb.storageRef !== 'function') return;
        var list = Array.isArray(files) ? files : [];
        for (var i = 0; i < list.length; i++) {
            if (!list[i] || !list[i].path) continue;
            try {
                await fb.deleteObject(fb.storageRef(fb.storage, list[i].path));
            } catch (error) {
                console.warn('ARK-kopion poisto epäonnistui:', list[i].path, error);
            }
        }
    }

    function clampUnit(value) {
        var n = Number(value);
        if (!isFinite(n)) return 0;
        return Math.min(1, Math.max(0, n));
    }

    async function pageSizeOf(fileName, pageNum) {
        var list = lastPreview || [];
        var i;
        for (i = 0; i < list.length; i++) {
            if (list[i].fileName === fileName && (list[i].page || 1) === pageNum && list[i].pageWidth && list[i].pageHeight) {
                return { w: list[i].pageWidth, h: list[i].pageHeight };
            }
        }
        var file = selectedFiles.filter(function (item) { return item.name === fileName; })[0];
        if (!file) return null;
        var pdf = await getPdf(file);
        var page = await pdf.getPage(pageNum);
        var base = page.getViewport({ scale: 1 });
        return { w: base.width, h: base.height };
    }

    async function transferArkToGradus() {
        if (!queue.length || transferBusy) return;
        var typed = window.prompt('Anna työnumero:', rememberedJob || '');
        if (typed === null) return;
        var jobNumber = String(typed).trim();
        if (!jobNumber) {
            if (typeof showToast === 'function') showToast('Anna työnumero.', 'warning');
            return;
        }
        var fb = window.firebase;
        var user = fb && fb.auth && fb.auth.currentUser;
        if (!fb || !fb.db || !fb.storage || !fb.doc || !fb.setDoc || !fb.getDoc || !user) {
            if (typeof showToast === 'function') showToast('Kirjaudu sisään ennen siirtoa.', 'warning');
            return;
        }
        var btn = $('arkScanTransferBtn');
        transferBusy = true;
        if (btn) {
            btn.disabled = true;
            btn.textContent = 'Siirretään…';
        }
        try {
            var docId = arkJobDocId(jobNumber);
            var docRef = fb.doc(fb.db, 'arkTiedostot', docId);
            var existing = await fb.getDoc(docRef);
            var existingData = existing.exists() ? (existing.data() || {}) : {};
            var collapsed = collapseArkCopyFiles(existingData.files, existingData.products);
            var existingFiles = collapsed.files;
            var previous = collapsed.products;
            var mergedBatches = mergeArkBatches(existingData.batches, batches);
            var batchRemap = mergedBatches.remap;
            var wanted = {};
            queue.forEach(function (hit) {
                if (hit.file) wanted[hit.file] = true;
            });
            var files = selectedFiles.filter(function (file) { return wanted[file.name]; });
            var taken = {};
            existingFiles.forEach(function (file) {
                if (file && file.name) taken[file.name] = true;
            });
            function uniqueStoredName(name) {
                if (!taken[name]) return name;
                var base = String(name || 'piirustus').replace(/\.pdf$/i, '');
                var n = 2;
                var next = base + ' (' + n + ').pdf';
                while (taken[next]) {
                    n += 1;
                    next = base + ' (' + n + ').pdf';
                }
                return next;
            }
            var reusedFiles = {};
            var storedName = {};
            var uploaded = [];
            var usedStored = {};
            for (var i = 0; i < files.length; i++) {
                var original = files[i].name;
                var existingFile = findArkFileByName(existingFiles, original);
                var reuseSameFile = !!(existingFile && !usedStored[existingFile.name]);
                var stored = reuseSameFile ? existingFile.name : uniqueStoredName(original);
                taken[stored] = true;
                storedName[original] = stored;
                usedStored[stored] = true;
                if (reuseSameFile) reusedFiles[stored] = true;
                var path = (reuseSameFile && existingFile.path)
                    ? existingFile.path
                    : ('arkTiedostot/' + docId + '/' + encodeURIComponent(stored));
                await fb.uploadBytes(fb.storageRef(fb.storage, path), files[i], { contentType: 'application/pdf' });
                uploaded.push({ name: stored, path: path });
            }
            var keptFiles = existingFiles.filter(function (file) {
                return file && file.name && !reusedFiles[file.name];
            });
            var keptProducts = previous.filter(function (product) {
                return !!product;
            });
            var usedPrevious = {};
            var products = [];
            for (var q = 0; q < queue.length; q++) {
                var hit = queue[q];
                var page = hit.page || 1;
                var size = await pageSizeOf(hit.file, page);
                var box = hit.bbox || {};
                var width = size && size.w ? size.w : 0;
                var height = size && size.h ? size.h : 0;
                var mappedBlockId = hit.blockId && batchRemap[hit.blockId] ? batchRemap[hit.blockId] : (hit.blockId || '');
                var draft = {
                    name: String(hit.full || hit.query || ''),
                    query: String(hit.query || ''),
                    file: String(storedName[hit.file] || hit.file || ''),
                    page: page,
                    x: width ? clampUnit((box.x || 0) / width) : 0,
                    y: height ? clampUnit((box.y || 0) / height) : 0,
                    w: width ? clampUnit((box.w || 0) / width) : 0,
                    h: height ? clampUnit((box.h || 0) / height) : 0
                };
                if (mappedBlockId) draft.blockId = mappedBlockId;
                var place = arkPlaceKey(draft);
                var alreadySaved = false;
                for (var prev = 0; prev < previous.length; prev++) {
                    if (usedPrevious[prev]) continue;
                    if (arkPlaceKey(previous[prev] || {}) === place) {
                        usedPrevious[prev] = true;
                        alreadySaved = true;
                        if (batches.length) {
                            if (mappedBlockId) previous[prev].blockId = mappedBlockId;
                            else delete previous[prev].blockId;
                        }
                        break;
                    }
                }
                if (alreadySaved) continue;
                draft.id = 'ark_' + q + '_' + Math.random().toString(36).slice(2, 8);
                products.push(draft);
            }
            var saved = {
                jobNumber: jobNumber,
                updatedBy: user.email || '',
                updatedAt: fb.serverTimestamp(),
                files: keptFiles.concat(uploaded),
                products: keptProducts.concat(products)
            };
            if (mergedBatches.batches.length) saved.batches = mergedBatches.batches;
            else if (Array.isArray(existingData.batches) && existingData.batches.length) saved.batches = existingData.batches;
            if (existingData.packages) saved.packages = existingData.packages;
            await fb.setDoc(docRef, saved);
            await deleteArkStoredFiles(fb, collapsed.dropped);
            rememberedJob = jobNumber;
            uploaded.forEach(function (file) {
                restoredFileNames[file.name] = true;
            });
            if (typeof clearArkNameSuggestCache === 'function') clearArkNameSuggestCache(jobNumber);
            if (typeof refreshArkNameSuggestionViews === 'function') refreshArkNameSuggestionViews();
            if (typeof showToast === 'function') showToast('ARK-tiedosto siirretty Gradukseen.', 'success');
        } catch (error) {
            console.error('ARK-tiedoston siirto epäonnistui:', error);
            if (typeof showToast === 'function') showToast('ARK-tiedoston siirto epäonnistui.', 'error');
        } finally {
            transferBusy = false;
            if (btn) {
                btn.disabled = false;
                btn.textContent = 'Siirrä Gradukseen';
            }
        }
    }

    function prepareRestore(jobNumber) {
        restoreToken++;
        rememberedJob = String(jobNumber || '').trim();
        var modal = $('arkTiedostoModal');
        if (modal) modal.classList.add('arkScan-is-restoring');
        var label = $('arkScanRestoreText');
        if (label) label.textContent = rememberedJob ? ('Avataan työtä ' + rememberedJob + '…') : 'Avataan pohjapiirustusta…';
        clearPreview();
        showError('');
        setStatus(false);
        return restoreToken;
    }

    function finishRestore() {
        var modal = $('arkTiedostoModal');
        if (modal) modal.classList.remove('arkScan-is-restoring');
    }

    function whenScannerShown() {
        var modal = $('arkTiedostoModal');
        if (!modal || modal.classList.contains('show')) return Promise.resolve();
        return new Promise(function (resolve) {
            modal.addEventListener('shown.bs.modal', function onShown() {
                modal.removeEventListener('shown.bs.modal', onShown);
                resolve();
            });
        });
    }

    async function restoreSavedJob(payload) {
        var token = restoreToken;
        var files = (payload && payload.files) || [];
        var products = (payload && payload.products) || [];
        rememberedJob = String((payload && payload.jobNumber) || rememberedJob || '').trim();
        restoredFileNames = {};
        files.forEach(function (file) {
            if (file && file.name) restoredFileNames[file.name] = true;
        });
        selectedFiles = files.slice();
        scanTargetNames = {};
        retainScanTargets();
        renderFileList();
        clearPreview();
        lastItems = [];
        candidates = [];
        queue = [];
        lastMissing = [];
        lastFileCount = files.length;
        activeIndex = null;
        batches = normalizeStoredBatches(payload && payload.batches);
        batchDraft = batches.map(function (batch) { return { id: batch.id, name: batch.name }; });
        activeBatchId = null;
        closeBatchPanel();
        var names = [];
        var i;
        for (i = 0; i < products.length; i++) {
            if (token !== restoreToken) return false;
            var product = products[i] || {};
            var fileName = String(product.file || '');
            var page = Number(product.page) || 1;
            var size = await pageSizeOf(fileName, page);
            if (token !== restoreToken) return false;
            if (!size || !size.w || !size.h) continue;
            var box = {
                x: (Number(product.x) || 0) * size.w,
                y: (Number(product.y) || 0) * size.h,
                w: (Number(product.w) || 0) * size.w,
                h: (Number(product.h) || 0) * size.h
            };
            var full = String(product.name || product.query || '').trim();
            var query = String(product.query || full).trim();
            if (!full) continue;
            if (names.indexOf(full) < 0) names.push(full);
            var index = candidates.length;
            candidates.push({
                query: query,
                full: full,
                gradusName: String(product.gradusName || '').trim(),
                gradusNames: Array.isArray(product.gradusNames) ? product.gradusNames.map(function (name) {
                    return String(name || '').trim();
                }).filter(Boolean) : [],
                page: page,
                file: fileName,
                bbox: copyBBox(box),
                crop: copyBBox(box),
                status: 'accepted'
            });
            queue.push({
                id: queueIdSeq++,
                full: full,
                file: fileName,
                page: page,
                bbox: copyBBox(box),
                query: query,
                blockId: batchById(product.blockId) ? String(product.blockId) : null
            });
        }
        var nameList = $('arkScanNameList');
        if (nameList) nameList.value = names.join('\n');
        await whenScannerShown();
        if (token !== restoreToken) return false;
        var host = $('arkScanPreviewHost');
        var preview = $('arkScanPreview');
        var focusName = String((payload && payload.focusName) || '').trim();
        var focusIndex = 0;
        var focusFound = !focusName;
        if (focusName) {
            for (i = 0; i < candidates.length; i++) {
                if (candidateMatchesFocusName(candidates[i], focusName)) {
                    focusIndex = i;
                    focusFound = true;
                    break;
                }
            }
        }
        var first = candidates[focusIndex] || candidates[0];
        if (host && preview) {
            host.innerHTML = '';
            var rendered = [];
            for (i = 0; i < selectedFiles.length; i++) {
                if (token !== restoreToken) return false;
                var file = selectedFiles[i];
                var startPage = first && first.file === file.name ? (first.page || 1) : 1;
                var item = await createPreviewItem(file, 1, startPage);
                if (token !== restoreToken) return false;
                item.wrap.hidden = rendered.length > 0;
                host.appendChild(item.wrap);
                rendered.push(item);
            }
            preview.style.display = selectedFiles.length ? '' : 'none';
            lastPreview = rendered;
            showOnlyPreviewFile(first ? first.file : (rendered[0] && rendered[0].fileName));
        }
        renderReview();
        if (candidates.length) await focusHit(focusFound ? focusIndex : 0, { quiet: true });
        if (token !== restoreToken) return false;
        await nextFrame();
        finishRestore();
        return { ok: true, focusFound: focusFound };
    }

    function candidateMatchesFocusName(cand, name) {
        var want = String(name || '').trim();
        if (!cand || !want) return false;
        if (cand.full === want || cand.query === want || cand.gradusName === want) return true;
        var extra = Array.isArray(cand.gradusNames) ? cand.gradusNames : [];
        for (var i = 0; i < extra.length; i++) {
            if (extra[i] === want) return true;
        }
        return false;
    }

    function clearAll() {
        restoredFileNames = {};
        selectedFiles = [];
        $('arkScanNameList').value = '';
        $('arkScanFileInput').value = '';
        renderFileList();
        resetScanUi();
    }

    function init() {
        if (!$('arkScanScanBtn')) return;
        bindDropzone();
        bindResultLists();
        $('arkScanScanBtn').addEventListener('click', runScan);
        var transferBtn = $('arkScanTransferBtn');
        if (transferBtn) transferBtn.addEventListener('click', transferArkToGradus);
        $('arkScanClearBtn').addEventListener('click', clearAll);
        $('arkScanCopyBtn').addEventListener('click', function () {
            var lines = queue.map(function (q) { return q.full; }).filter(Boolean);
            copyText(lines.join('\n'), $('arkScanCopyBtn'));
        });
        var splitBtn = $('arkScanSplitBtn');
        if (splitBtn) {
            splitBtn.addEventListener('click', function () {
                var panel = $('arkScanBatchPanel');
                if (panel && !panel.hidden) closeBatchPanel();
                else openBatchPanel();
            });
        }
        var batchCount = $('arkScanBatchCount');
        if (batchCount) {
            batchCount.addEventListener('input', renderBatchFields);
            batchCount.addEventListener('blur', commitBatchCount);
        }
        var batchCancel = $('arkScanBatchCancelBtn');
        if (batchCancel) batchCancel.addEventListener('click', closeBatchPanel);
        var batchConfirm = $('arkScanBatchConfirmBtn');
        if (batchConfirm) batchConfirm.addEventListener('click', confirmBatches);
        var batchBtns = $('arkScanQueueBatches');
        if (batchBtns) {
            batchBtns.addEventListener('click', function (e) {
                var btn = e.target.closest('[data-batch-id]');
                if (!btn) return;
                var batchId = btn.getAttribute('data-batch-id') || '';
                activeBatchId = activeBatchId === batchId ? null : batchId;
                renderReview();
            });
        }
        var queueList = $('arkScanQueueList');
        if (queueList) {
            queueList.addEventListener('click', function (e) {
                var removeBtn = e.target.closest('[data-remove-batch]');
                if (!removeBtn) return;
                e.preventDefault();
                e.stopPropagation();
                removeBatch(removeBtn.getAttribute('data-remove-batch') || '');
            });
        }
        var resetBtn = $('arkScanResetBtn');
        if (resetBtn) resetBtn.addEventListener('click', showOverview);
        $('arkScanFocusBtn').addEventListener('click', function () {
            if (activeIndex != null) focusHit(activeIndex);
        });
        var pickBtn = $('arkScanPickDrawingBtn');
        var pickMenu = $('arkScanPickDrawingMenu');
        var pickWrap = $('arkScanPickDrawingWrap');
        if (pickBtn && pickMenu && pickWrap && !pickWrap.dataset.bound) {
            pickWrap.dataset.bound = '1';
            pickBtn.addEventListener('click', function (e) {
                e.stopPropagation();
                if (pickBtn.disabled) return;
                var open = pickMenu.hidden;
                if (open) {
                    updateDrawingPicker();
                    pickMenu.hidden = false;
                    pickBtn.setAttribute('aria-expanded', 'true');
                } else {
                    closeDrawingPicker();
                }
            });
            pickMenu.addEventListener('click', function (e) {
                var option = e.target.closest('[data-file]');
                if (!option) return;
                choosePreviewDrawing(option.getAttribute('data-file'));
            });
            document.addEventListener('click', function (e) {
                if (!pickWrap.contains(e.target)) closeDrawingPicker();
            });
            document.addEventListener('keydown', function (e) {
                if (e.key === 'Escape') closeDrawingPicker();
            });
        }
        $('arkScanRestoreBtn').addEventListener('click', function () {
            var cand = candidates[activeIndex];
            if (!cand) return;
            cand.crop = copyBBox(cand.bbox);
            delete cand.editedFull;
            focusHit(activeIndex);
        });
        var restoreTextBtn = $('arkScanRestoreTextBtn');
        if (restoreTextBtn) restoreTextBtn.addEventListener('click', function () {
            var cand = activeIndex != null ? candidates[activeIndex] : null;
            if (!cand) return;
            var cropText = selectionText(cand);
            if (!cropText) return;
            delete cand.editedFull;
            var field = $('arkScanCropText');
            if (field) {
                field.readOnly = false;
                field.value = cropText;
            }
            updateCropButtons();
        });
        var cropName = $('arkScanCropText');
        if (cropName && !cropName.dataset.bound) {
            cropName.dataset.bound = '1';
            cropName.addEventListener('input', function () {
                var cand = activeIndex != null ? candidates[activeIndex] : null;
                if (!cand || cropName.readOnly) return;
                cand.editedFull = cropName.value;
                var accept = $('arkScanAcceptBtn');
                if (accept) accept.disabled = !String(cropName.value || '').trim();
            });
        }
        var acceptBtn = $('arkScanAcceptBtn');
        if (acceptBtn) acceptBtn.addEventListener('click', acceptCrop);
        var skipBtn = $('arkScanSkipBtn');
        if (skipBtn) skipBtn.addEventListener('click', skipCrop);
        var prevBtn = $('arkScanPrevBtn');
        if (prevBtn) prevBtn.addEventListener('click', prevCrop);
        window.addEventListener('resize', function () {
            if (!lastPreview) return;
            lastPreview.forEach(function (item) {
                if (item.loading || item.wrap.hidden) return;
                if (!item.cropped) {
                    clearWheelZoom(item);
                    syncOverlay(item);
                    return;
                }
                var size = measureZoomViewport(item);
                if (!size.vw) return;
                var view = copyView(item.focusView);
                var width = view.worldH * size.vw / size.vh;
                view.left += (view.worldW - width) / 2;
                view.worldW = width;
                item.viewportEl.style.height = size.vh + 'px';
                scheduleZoomRender(item, view);
            });
        });
        var fileList = $('arkScanFileList');
        if (fileList && !fileList.dataset.bound) {
            fileList.addEventListener('click', function (e) {
                var btn = e.target.closest('.arkScan-scanner-file-chip-remove');
                if (btn) {
                    e.preventDefault();
                    e.stopPropagation();
                    removeFile(Number(btn.getAttribute('data-index')));
                    return;
                }
                var chip = e.target.closest('[data-scan-file]');
                if (!chip) return;
                toggleScanTarget(chip.getAttribute('data-scan-file'));
            });
            fileList.addEventListener('keydown', function (e) {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                if (e.target.closest('.arkScan-scanner-file-chip-remove')) return;
                var chip = e.target.closest('[data-scan-file]');
                if (!chip) return;
                e.preventDefault();
                toggleScanTarget(chip.getAttribute('data-scan-file'));
            });
            fileList.dataset.bound = '1';
        }
        updateCropButtons();
        var modal = $('arkTiedostoModal');
        if (modal && !modal.dataset.restoreBound) {
            modal.dataset.restoreBound = '1';
            modal.addEventListener('hidden.bs.modal', function () {
                restoreToken++;
                modal.classList.remove('arkScan-is-restoring');
            });
        }
    }

    window.arkScanApp = {
        setFiles: function (files) {
            selectedFiles = Array.from(files || []);
            renderFileList();
        },
        getFiles: function () {
            return selectedFiles.slice();
        },
        runScan: runScan,
        prepareRestore: prepareRestore,
        finishRestore: finishRestore,
        restoreJob: restoreSavedJob,
        setViewMode: setViewMode,
        collapseArkCopyFiles: collapseArkCopyFiles,
        deleteArkStoredFiles: deleteArkStoredFiles
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
