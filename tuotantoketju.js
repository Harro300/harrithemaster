(function () {
    const ZOOM_KEY = 'tuotantoketjuZoom';
    const MIN_ZOOM = 50;
    const MAX_ZOOM = 200;
    const ZOOM_STEP = 10;
    const SVG = 'http://www.w3.org/2000/svg';

    let hostEl = null;
    let dialogEl = null;
    let openJobNumber = null;
    let openOsasto = 'listotus';
    let openCart = '';
    let openFromLane = false;
    let openCheckpoint = '';
    let fullscreen = false;
    let heldOsasto = null;
    let holdingOsasto = false;
    let karryPickJob = '';
    const karryPickItems = new Set();
    let packingPickJob = '';
    const packingPickItems = new Set();
    let showUpcoming = false;
    const MAALATTU_HOLD_MS = 2000;
    const maalattuHold = new Map();

    function readMap(key) {
        try {
            const parsed = JSON.parse(localStorage.getItem(key) || '{}');
            return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        } catch (error) {
            return {};
        }
    }

    function readZoom() {
        const zoom = parseInt(localStorage.getItem(ZOOM_KEY) || '100', 10);
        if (!Number.isFinite(zoom)) return 100;
        return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
    }

    function writeZoom(zoom) {
        localStorage.setItem(ZOOM_KEY, String(zoom));
    }

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null && text !== '') node.textContent = String(text);
        return node;
    }

    function svgEl(name) {
        return document.createElementNS(SVG, name);
    }

    function weekNumber(week) {
        const text = String(week || '').trim();
        if (!text) return null;
        const number = parseInt(text, 10);
        return Number.isFinite(number) ? number : null;
    }

    function compareChips(a, b) {
        const aWeek = weekNumber(a.week);
        const bWeek = weekNumber(b.week);
        if (aWeek == null && bWeek != null) return 1;
        if (aWeek != null && bWeek == null) return -1;
        if (aWeek != null && bWeek != null && aWeek !== bWeek) return aWeek - bWeek;
        if (a.ship !== b.ship) {
            if (!a.ship) return 1;
            if (!b.ship) return -1;
            return a.ship < b.ship ? -1 : 1;
        }
        return a.jobNumber.localeCompare(b.jobNumber, 'fi', { numeric: true })
            || String(a.cart || '').localeCompare(String(b.cart || ''), 'fi', { numeric: true });
    }

    function queueChipKey(stage, item) {
        if (stage === 'hitsaus') return String(item.jobNumber) + '|' + String(item.cart || '');
        return String(item.jobNumber);
    }

    function readSavedKetjuJonot() {
        if (typeof getKetjuJonot === 'function') return getKetjuJonot();
        try {
            const parsed = JSON.parse(localStorage.getItem('ketjuJonot') || '{}');
            return {
                saha: Array.isArray(parsed && parsed.saha) ? parsed.saha.map(String) : [],
                hitsaus: Array.isArray(parsed && parsed.hitsaus) ? parsed.hitsaus.map(String) : [],
                maalaus: Array.isArray(parsed && parsed.maalaus) ? parsed.maalaus.map(String) : [],
                listotus: Array.isArray(parsed && parsed.listotus) ? parsed.listotus.map(String) : []
            };
        } catch (error) {
            return { saha: [], hitsaus: [], maalaus: [], listotus: [] };
        }
    }

    function persistKetjuJonot(order) {
        if (typeof saveKetjuJonot === 'function') {
            saveKetjuJonot(order);
            return;
        }
        localStorage.setItem('ketjuJonot', JSON.stringify({
            saha: Array.isArray(order && order.saha) ? order.saha : [],
            hitsaus: Array.isArray(order && order.hitsaus) ? order.hitsaus : [],
            maalaus: Array.isArray(order && order.maalaus) ? order.maalaus : [],
            listotus: Array.isArray(order && order.listotus) ? order.listotus : []
        }));
    }

    function applySavedQueueOrder(stage, items) {
        const saved = readSavedKetjuJonot()[stage] || [];
        if (!saved.length) return items;
        const byKey = new Map();
        items.forEach((item) => byKey.set(queueChipKey(stage, item), item));
        const ordered = [];
        saved.forEach((key) => {
            const item = byKey.get(key);
            if (!item) return;
            ordered.push(item);
            byKey.delete(key);
        });
        items.forEach((item) => {
            const key = queueChipKey(stage, item);
            if (!byKey.has(key)) return;
            ordered.push(item);
            byKey.delete(key);
        });
        return ordered;
    }

    function persistQueueKeys(stage, keys) {
        const order = readSavedKetjuJonot();
        order[stage] = keys.slice();
        persistKetjuJonot(order);
    }

    function currentQueueKeys(stage) {
        return (buildModel().queues[stage] || []).map((item) => queueChipKey(stage, item));
    }

    function moveQueueKey(stage, fromKey, toIndex) {
        const keys = currentQueueKeys(stage);
        const fromIndex = keys.indexOf(fromKey);
        if (fromIndex < 0) {
            const insertAt = Math.max(0, Math.min(toIndex, keys.length));
            keys.splice(insertAt, 0, fromKey);
            persistQueueKeys(stage, keys);
            return;
        }
        keys.splice(fromIndex, 1);
        let insertAt = Math.max(0, Math.min(toIndex, keys.length + 1));
        if (fromIndex < toIndex) insertAt -= 1;
        insertAt = Math.max(0, Math.min(insertAt, keys.length));
        keys.splice(insertAt, 0, fromKey);
        persistQueueKeys(stage, keys);
    }

    function insertHitsausCartAt(jobNumber, cart, toIndex) {
        const key = String(jobNumber) + '|' + String(cart);
        const keys = currentQueueKeys('hitsaus').filter((entry) => entry !== key);
        const insertAt = Math.max(0, Math.min(toIndex, keys.length));
        keys.splice(insertAt, 0, key);
        persistQueueKeys('hitsaus', keys);
    }

    function insertListotusJobAt(jobNumber, toIndex) {
        const key = String(jobNumber);
        const keys = currentQueueKeys('listotus').filter((entry) => entry !== key);
        const insertAt = Math.max(0, Math.min(toIndex, keys.length));
        keys.splice(insertAt, 0, key);
        persistQueueKeys('listotus', keys);
    }

    function byName(a, b) {
        return String(a.name || '').localeCompare(String(b.name || ''), 'fi');
    }

    function stageOf(flags) {
        if (flags.packed) return 'pakattu';
        if (flags.tehty) return 'tehty';
        if (flags.maalattu) return 'listotus';
        if (flags.hitsattu) return 'maalaus';
        if (flags.sahattu && flags.karry) return 'hitsaus';
        return 'saha';
    }

    function greenPeople(people, jobNumber) {
        if (typeof isTekijaGreenOnJob !== 'function') return [];
        return people.filter((person) => isTekijaGreenOnJob(person.id, jobNumber));
    }

    function chipRecord(base, names, cart) {
        const record = {
            jobNumber: base.jobNumber,
            week: base.week,
            ship: base.ship,
            count: names.length,
            names: names.slice()
        };
        if (cart) record.cart = String(cart);
        return record;
    }

    function placeHitsausCarts(jobNumber, names, karryt, base, queues, lanes) {
        if (!names.length) return;
        const byCart = new Map();
        names.forEach((name) => {
            const cart = String(karryt[jobNumber + '-' + name] || '').trim();
            if (!cart) return;
            if (!byCart.has(cart)) byCart.set(cart, []);
            byCart.get(cart).push(name);
        });
        const reserved = typeof getHitsausKarryVaraukset === 'function' ? getHitsausKarryVaraukset() : {};
        const holderByCart = new Map();
        Object.keys(reserved).forEach((userId) => {
            const row = reserved[userId];
            if (!row || String(row.jobNumber) !== String(jobNumber)) return;
            if (typeof isTekijaGreenOnJob !== 'function' || !isTekijaGreenOnJob(userId, jobNumber)) return;
            if (!byCart.has(row.cart) || holderByCart.has(row.cart)) return;
            holderByCart.set(row.cart, userId);
        });
        [...byCart.keys()]
            .sort((a, b) => a.localeCompare(b, 'fi', { numeric: true, sensitivity: 'base' }))
            .forEach((cart) => {
                const record = chipRecord(base, byCart.get(cart), cart);
                const holder = holderByCart.get(cart);
                if (holder && !lanes.has(holder)) lanes.set(holder, record);
                else queues.hitsaus.push(record);
            });
    }

    function buildModel() {
        const jobs = typeof loadKuormaKoeJobs === 'function' ? loadKuormaKoeJobs() : [];
        const mittatData = readMap('mittatData');
        const sahattu = readMap('checkedSahattu');
        const hitsattu = readMap('checkedHitsattu');
        const maalattu = readMap('checkedMaalattu');
        const done = readMap('doneMitat');
        const packed = readMap('packedMitat');
        const karryt = readMap('sahaKarryt');
        const sheet = readMap('yleistaulukko');
        const jobShipDates = readMap('jobShipDates');
        const jobBlocks = readMap('jobBlocks');
        const hitsausPeople = (typeof getHitsausWorkers === 'function' ? getHitsausWorkers() : [])
            .slice()
            .sort(byName);
        const listotusPeople = (typeof getKokoonpanijat === 'function' ? getKokoonpanijat() : [])
            .slice()
            .sort(byName);
        const queues = {
            saha: [],
            hitsaus: [],
            maalaus: [],
            listotus: [],
            tehty: [],
            pakattu: []
        };
        const hitsausLanes = new Map();
        const listotusLanes = new Map();
        let productCount = 0;

        jobs.forEach((jobNumber) => {
            const items = mittatData[jobNumber];
            if (!items || typeof items !== 'object') return;
            const names = Object.keys(items).sort((a, b) => a.localeCompare(b, 'fi', { numeric: true, sensitivity: 'base' }));
            if (!names.length) return;
            const grouped = {
                saha: [],
                hitsaus: [],
                maalaus: [],
                listotus: [],
                tehty: [],
                pakattu: []
            };
            names.forEach((name) => {
                const key = jobNumber + '-' + name;
                grouped[stageOf({
                    sahattu: !!sahattu[key],
                    karry: !!karryt[key],
                    hitsattu: !!hitsattu[key],
                    maalattu: !!maalattu[key] && !maalattuHold.has(key),
                    tehty: !!done[key],
                    packed: !!packed[key]
                })].push(String(name));
            });
            productCount += names.length;
            const meta = sheet[jobNumber] && typeof sheet[jobNumber] === 'object' ? sheet[jobNumber] : {};
            const base = {
                jobNumber: String(jobNumber),
                week: String(meta.week || ''),
                ship: typeof getJobEffectiveShipDate === 'function'
                    ? (getJobEffectiveShipDate(jobNumber, jobShipDates, jobBlocks) || '')
                    : ''
            };

            function place(stage, activePeople, lanes) {
                const stageNames = grouped[stage];
                if (!stageNames.length) return;
                const marked = activePeople.length ? greenPeople(activePeople, jobNumber) : [];
                const record = chipRecord(base, stageNames);
                if (marked.length) record.inProgress = true;
                queues[stage].push(record);
                marked.forEach((person) => lanes.set(person.id, record));
            }

            if (grouped.saha.length) queues.saha.push(chipRecord(base, grouped.saha));
            placeHitsausCarts(String(jobNumber), grouped.hitsaus, karryt, base, queues, hitsausLanes);
            if (grouped.maalaus.length) queues.maalaus.push(chipRecord(base, grouped.maalaus));
            place('listotus', listotusPeople, listotusLanes);
            if (grouped.tehty.length) queues.tehty.push(chipRecord(base, grouped.tehty));
            if (grouped.pakattu.length) queues.pakattu.push(chipRecord(base, grouped.pakattu));
        });

        Object.keys(queues).forEach((stage) => queues[stage].sort(compareChips));
        queues.saha = applySavedQueueOrder('saha', queues.saha);
        queues.hitsaus = applySavedQueueOrder('hitsaus', queues.hitsaus);
        queues.maalaus = applySavedQueueOrder('maalaus', queues.maalaus);
        queues.listotus = applySavedQueueOrder('listotus', queues.listotus);
        return {
            empty: productCount === 0,
            queues: queues,
            hitsausPeople: hitsausPeople,
            listotusPeople: listotusPeople,
            hitsausLanes: hitsausLanes,
            listotusLanes: listotusLanes
        };
    }

    let chainDrag = null;

    function jobNode(item, className, osasto, fromLane, dragKind, fromUserId, checkpointOsasto) {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = className;
        if (item.inProgress && dragKind === 'listotus' && !fromLane) node.classList.add('is-listotus-active');
        const cartLabel = dragKind === 'hitsaus' && !fromLane && item.cart ? ' (K' + String(item.cart) + ')' : '';
        const label = item.jobNumber + cartLabel + ', ' + item.count + (item.count === 1 ? ' tuote' : ' tuotetta') + '. Näytä tuotteet';
        node.title = item.names.join(', ');
        node.setAttribute('aria-label', label);
        node.setAttribute('aria-haspopup', 'dialog');
        node.appendChild(element('span', 'tk-job', item.jobNumber + cartLabel));
        node.appendChild(element('span', 'tk-count', String(item.count)));
        let suppressClick = false;
        const canDrag = dragKind === 'listotus' || dragKind === 'saha' || dragKind === 'maalaus' || (dragKind === 'hitsaus' && item.cart);
        if (canDrag) {
            node.draggable = true;
            node.addEventListener('dragstart', (event) => {
                chainDrag = {
                    kind: dragKind,
                    jobNumber: String(item.jobNumber),
                    cart: item.cart ? String(item.cart) : '',
                    fromUserId: fromUserId ? String(fromUserId) : ''
                };
                suppressClick = true;
                event.dataTransfer.setData('text/plain', String(item.jobNumber));
                event.dataTransfer.effectAllowed = 'move';
                chainDrag.gapHeight = Math.round(node.getBoundingClientRect().height);
                node.classList.add('is-dragging');
                if (className === 'tk-chip' && (dragKind === 'saha' || dragKind === 'hitsaus' || dragKind === 'maalaus' || dragKind === 'listotus') && !fromUserId) {
                    setTimeout(() => {
                        if (chainDrag) node.classList.add('is-drag-source');
                    }, 0);
                }
            });
            node.addEventListener('dragend', () => {
                chainDrag = null;
                node.classList.remove('is-dragging', 'is-drag-source');
                document.querySelectorAll('.tk-lane--drop, .tk-queue--drop').forEach((row) => {
                    row.classList.remove('tk-lane--drop', 'tk-queue--drop');
                });
                clearQueueDropMarks(document);
                setTimeout(() => { suppressClick = false; }, 80);
            });
        }
        node.addEventListener('click', (event) => {
            if (suppressClick) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            openJob(item.jobNumber, osasto, item.cart || '', !!fromLane, checkpointOsasto || '');
        });
        return node;
    }

    function noteButton(kind, jobNumber, itemName, active) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn-note ' + (active ? 'btn-note-active' : 'btn-note-empty');
        button.title = 'Muistiinpano';
        button.textContent = '📝';
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            if (typeof openMittatNote === 'function') openMittatNote(kind, jobNumber, itemName || '', button);
        });
        return button;
    }

    function progressRing(done, total) {
        const circumference = 2 * Math.PI * 15.5;
        const percent = total > 0 ? done / total : 0;
        const wrap = element('div', 'mitat-job-progress');
        wrap.title = done + '/' + total + ' tehty';
        const svg = svgEl('svg');
        svg.setAttribute('viewBox', '0 0 36 36');
        svg.setAttribute('class', 'mitat-job-progress-ring');
        svg.setAttribute('aria-hidden', 'true');
        [['mitat-job-progress-track', ''], ['mitat-job-progress-fill', (circumference * (1 - percent)).toFixed(2)]].forEach((spec) => {
            const circle = svgEl('circle');
            circle.setAttribute('class', spec[0]);
            circle.setAttribute('cx', '18');
            circle.setAttribute('cy', '18');
            circle.setAttribute('r', '15.5');
            if (spec[1]) {
                circle.setAttribute('stroke-dasharray', circumference.toFixed(2));
                circle.setAttribute('stroke-dashoffset', spec[1]);
            }
            svg.appendChild(circle);
        });
        wrap.append(svg, element('span', 'mitat-job-progress-text', done + '/' + total));
        return wrap;
    }

    function appendBars(parent, jobNumber, itemName) {
        if (typeof renderKoeStageBars !== 'function' || typeof itemDepartmentStage !== 'function') return;
        const holder = document.createElement('div');
        holder.innerHTML = renderKoeStageBars(itemDepartmentStage(jobNumber, itemName));
        while (holder.firstChild) parent.appendChild(holder.firstChild);
    }

    function itemRow(jobNumber, itemName, item, notes, done, packed, checkpointOsasto) {
        const key = jobNumber + '-' + itemName;
        const section = element('div', 'mitat-item-section');
        const header = element('div', 'mitat-item-header');
        const main = element('div', 'mitat-item-header-main');
        const line = element('div', 'd-flex align-items-center gap-2 mitat-checkpoints is-koe');
        const lead = element('div', 'koe-item-lead');
        const sizer = element('span', 'koe-name-sizer');
        sizer.setAttribute('aria-hidden', 'true');
        sizer.append(element('span', 'koe-name-sizer-prefix', '- '), element('span', 'koe-name-sizer-chars'));
        const leadRow = element('div', 'koe-item-lead-row');
        const title = element('h5', 'mitat-item-title', '- ' + itemName);
        title.title = itemName;
        const noteKey = 'item-' + jobNumber + '-' + itemName;
        const katselu = typeof isKatseluMode === 'function' && isKatseluMode();
        if (typeof buildMitatItemActionsMenuHtml === 'function') {
            const actions = document.createElement('div');
            actions.innerHTML = buildMitatItemActionsMenuHtml(jobNumber, itemName, katselu);
            if (actions.firstElementChild) leadRow.append(title, actions.firstElementChild);
            else leadRow.append(title);
        } else {
            leadRow.append(title);
        }
        leadRow.append(noteButton('item', jobNumber, itemName, !!(notes[noteKey] && String(notes[noteKey]).trim())));
        lead.append(sizer, leadRow);
        const stage = element('div', 'koe-item-stage');
        const showChecks = checkpointOsasto
            && checkpointOsasto !== 'tehty'
            && typeof isKuormaKoeJob === 'function'
            && isKuormaKoeJob(jobNumber)
            && typeof buildKoeCheckpointCtx === 'function'
            && typeof renderDepartmentItemCheckpoints === 'function';
        if (showChecks) {
            stage.innerHTML = renderDepartmentItemCheckpoints(buildKoeCheckpointCtx(jobNumber, itemName), checkpointOsasto);
        } else {
            appendBars(stage, jobNumber, itemName);
        }
        if (done[key] && packed[key]) stage.appendChild(element('span', 'mitat-packed-label', '(Pakattu!)'));
        line.append(lead, stage);
        if (checkpointOsasto === 'sahattu' && karryPickJob === String(jobNumber)) {
            line.appendChild(karryPickButton(jobNumber, itemName));
        }
        if (checkpointOsasto === 'tehty' && packingPickJob === String(jobNumber)) {
            line.appendChild(packingPickButton(jobNumber, itemName));
        }
        const icon = element('span', 'mitat-toggle-icon', '▼');
        main.append(line, icon);
        header.appendChild(main);
        const meta = [];
        const color = String(item && item.lasilistaColor || '').trim();
        const units = typeof formatItemUnitPhrase === 'function' ? formatItemUnitPhrase(item) : '';
        if (color) meta.push(color);
        if (units) meta.push(units);
        if (meta.length) header.appendChild(element('div', 'mitat-item-header-secondary', meta.join(' / ')));
        header.setAttribute('role', 'button');
        header.tabIndex = 0;
        header.setAttribute('aria-expanded', 'false');
        header.setAttribute('aria-label', 'Avaa tai sulje ' + itemName);
        const details = itemDetails(jobNumber, itemName, item);
        const toggleDetails = (event) => {
            if (event.target.closest('button, [role="checkbox"], a, input, textarea')) return;
            const open = details.style.display === 'none';
            details.style.display = open ? 'block' : 'none';
            icon.textContent = open ? '▲' : '▼';
            icon.classList.toggle('rotated', open);
            header.setAttribute('aria-expanded', open ? 'true' : 'false');
        };
        header.addEventListener('click', toggleDetails);
        header.addEventListener('keydown', (event) => {
            if (event.target !== header) return;
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            toggleDetails(event);
        });
        section.append(header, details);
        return section;
    }

    function itemDetails(jobNumber, itemName, item) {
        const details = element('div', 'mitat-details');
        details.style.display = 'none';
        const sections = item && Array.isArray(item.data) ? item.data : [];
        sections.forEach((part) => {
            const block = element('div', 'mitat-result-section');
            const title = typeof getLasilistaSectionTitle === 'function'
                ? getLasilistaSectionTitle(part && part.title, item)
                : String(part && part.title || '');
            block.appendChild(element('h6', '', title));
            const rows = element('div', 'mitat-result-items');
            const parts = part && Array.isArray(part.items) ? part.items : [];
            parts.forEach((resultItem) => {
                const row = element('div', 'mitat-result-item');
                row.append(
                    element('span', 'mitat-result-label', resultItem && resultItem.label),
                    element('span', 'mitat-result-value', resultItem && resultItem.value)
                );
                rows.appendChild(row);
            });
            block.appendChild(rows);
            details.appendChild(block);
        });
        const added = typeof formatProductionAddedLabel === 'function'
            ? formatProductionAddedLabel(item && item.timestamp)
            : '';
        if (added) details.appendChild(element('p', 'mitat-added-at', added));
        if (typeof isKatseluMode !== 'function' || !isKatseluMode()) {
            const actions = element('div', 'd-flex justify-content-end align-items-center gap-2 mt-2');
            const copy = document.createElement('button');
            copy.type = 'button';
            copy.className = 'btn btn-primary btn-sm';
            copy.textContent = '📋 Kopioi';
            copy.addEventListener('click', (event) => {
                event.stopPropagation();
                if (typeof copyMittaResults === 'function') copyMittaResults(jobNumber, itemName, event);
            });
            const pdf = document.createElement('button');
            pdf.type = 'button';
            pdf.className = 'btn btn-danger btn-sm';
            pdf.textContent = '📄 PDF';
            pdf.addEventListener('click', (event) => {
                event.stopPropagation();
                if (typeof exportMittaToPDF === 'function') exportMittaToPDF(jobNumber, itemName);
            });
            actions.append(copy, pdf);
            details.appendChild(actions);
        }
        return details;
    }

    function blockHeader(jobNumber, group, names, itemBlocks, done, blockList) {
        const header = element('div', 'mitat-block-header');
        const heading = element('div', 'mitat-block-heading');
        heading.appendChild(element('span', 'mitat-block-name', group.name));
        const counts = typeof countBlockDoneItems === 'function'
            ? countBlockDoneItems(jobNumber, group, names, itemBlocks, done, blockList)
            : { done: 0, total: group.items.length };
        heading.appendChild(element('span', 'mitat-block-done-count', counts.done + ' / ' + counts.total + ' tehty'));
        const ship = group.shipDate && typeof formatShipDateLabel === 'function' ? formatShipDateLabel(group.shipDate) : '';
        if (ship) heading.appendChild(element('span', 'mitat-block-ship-date', ship));
        header.appendChild(heading);
        return header;
    }

    function jobCard(jobNumber, cart, checkpointOsasto) {
        const items = readMap('mittatData')[jobNumber];
        const names = items && typeof items === 'object' ? Object.keys(items) : [];
        const hidden = readMap('hiddenMitatItems');
        const done = readMap('doneMitat');
        const packed = readMap('packedMitat');
        const checked = readMap('checkedMitat');
        const checkedKulmalistat = readMap('checkedKulmalistat');
        const checkedPaneelit = readMap('checkedPaneelit');
        const notes = readMap('mittatNotes');
        const itemBlocks = readMap('itemBlocks');
        const blockList = readMap('jobBlocks')[jobNumber];
        const blocks = Array.isArray(blockList) ? blockList : [];
        const cartKey = cart ? String(cart).trim() : '';
        const visible = names
            .filter((name) => !hidden[jobNumber + '-' + name])
            .sort((a, b) => a.localeCompare(b, 'fi', { numeric: true, sensitivity: 'base' }));
        let ordered = typeof sortMitatItemsByProductionState === 'function'
            ? sortMitatItemsByProductionState(jobNumber, visible, packed, done, checked)
            : visible;
        if (cartKey) {
            const karryt = readMap('sahaKarryt');
            ordered = ordered.filter((name) => String(karryt[jobNumber + '-' + name] || '').trim() === cartKey);
        }
        if (checkpointOsasto === 'maalattu') {
            const hitsattu = readMap('checkedHitsattu');
            const maalattu = readMap('checkedMaalattu');
            ordered = ordered.filter((name) => {
                const key = jobNumber + '-' + name;
                if (packed[key] || done[key] || (maalattu[key] && !maalattuHold.has(key))) return false;
                return !!hitsattu[key];
            });
        }
        if (checkpointOsasto === 'sahattu') {
            const sahattu = readMap('checkedSahattu');
            const hitsattu = readMap('checkedHitsattu');
            const maalattu = readMap('checkedMaalattu');
            const karryt = readMap('sahaKarryt');
            ordered = ordered.filter((name) => {
                const key = jobNumber + '-' + name;
                if (packed[key] || done[key] || maalattu[key] || hitsattu[key]) return false;
                if (sahattu[key] && String(karryt[key] || '').trim()) return false;
                return true;
            });
        }
        if (checkpointOsasto === 'tehty') {
            const sahattu = readMap('checkedSahattu');
            const hitsattu = readMap('checkedHitsattu');
            const maalattu = readMap('checkedMaalattu');
            const karryt = readMap('sahaKarryt');
            ordered = ordered.filter((name) => {
                const key = jobNumber + '-' + name;
                return stageOf({
                    sahattu: !!sahattu[key],
                    karry: !!String(karryt[key] || '').trim(),
                    hitsattu: !!hitsattu[key],
                    maalattu: !!maalattu[key] && !maalattuHold.has(key),
                    tehty: !!done[key],
                    packed: !!packed[key]
                }) === 'tehty';
            });
        }
        const listotusLane = openFromLane && openOsasto === 'listotus';
        let upcoming = [];
        if (listotusLane) {
            const sahattu = readMap('checkedSahattu');
            const hitsattu = readMap('checkedHitsattu');
            const maalattu = readMap('checkedMaalattu');
            const karryt = readMap('sahaKarryt');
            const onBelt = [];
            ordered.forEach((name) => {
                const key = jobNumber + '-' + name;
                const stage = stageOf({
                    sahattu: !!sahattu[key],
                    karry: !!String(karryt[key] || '').trim(),
                    hitsattu: !!hitsattu[key],
                    maalattu: !!maalattu[key] && !maalattuHold.has(key),
                    tehty: !!done[key],
                    packed: !!packed[key]
                });
                if (stage === 'listotus' || stage === 'tehty' || stage === 'pakattu') onBelt.push(name);
                else upcoming.push(name);
            });
            ordered = onBelt;
        }
        if (typeof itemMatchesJobViewFilter === 'function') {
            const matchesView = (name) => itemMatchesJobViewFilter(
                jobNumber,
                name,
                packed,
                done,
                checked,
                checkedKulmalistat,
                checkedPaneelit
            );
            ordered = ordered.filter(matchesView);
            upcoming = upcoming.filter(matchesView);
        }
        const useKarry = !!cartKey && typeof getMitatItemKarryGroups === 'function';
        const groups = useKarry
            ? getMitatItemKarryGroups(jobNumber, ordered, readMap('sahaKarryt'))
            : (typeof getMitatItemBlockGroups === 'function'
                ? getMitatItemBlockGroups(jobNumber, ordered, blocks, itemBlocks)
                : [{ id: null, name: null, shipDate: '', items: ordered }]);
        const progressNames = (cartKey || checkpointOsasto === 'maalattu' || checkpointOsasto === 'sahattu' || checkpointOsasto === 'tehty' || listotusLane) ? ordered : names;
        const doneCount = progressNames.filter((name) => done[jobNumber + '-' + name]).length;

        const card = element('div', 'mitat-job-section');
        card.setAttribute('data-job-number', encodeURIComponent(jobNumber));
        const header = element('div', 'mitat-job-header');
        const row = element('div', 'd-flex align-items-center gap-2 flex-wrap');
        const heading = element('div', 'mitat-job-heading');
        const title = element('h4', 'mitat-job-title');
        title.id = 'tkDialogTitle';
        title.append(element('span', '', 'Työ '));
        if (typeof buildMitatJobNumberMenuHtml === 'function') {
            const menu = document.createElement('span');
            menu.innerHTML = buildMitatJobNumberMenuHtml(jobNumber);
            while (menu.firstChild) title.appendChild(menu.firstChild);
        } else {
            title.append(element('span', '', jobNumber));
        }
        heading.appendChild(title);
        const ship = typeof formatShipDateLabel === 'function' ? formatShipDateLabel(readMap('jobShipDates')[jobNumber]) : '';
        if (ship) heading.appendChild(element('div', 'mitat-job-ship-date', ship));
        const jobNote = notes['job-' + jobNumber];
        row.append(
            heading,
            noteButton('job', jobNumber, '', !!(jobNote && String(jobNote).trim())),
            progressRing(doneCount, progressNames.length)
        );
        if (checkpointOsasto === 'sahattu') row.appendChild(karryPickActions(jobNumber));
        if (checkpointOsasto === 'tehty') row.appendChild(packingPickActions(jobNumber));
        header.appendChild(row);
        const list = element('div', 'mitat-job-items');
        if (!ordered.length) {
            const emptyText = listotusLane
                ? 'Ei listotuksen tuotteita.'
                : (checkpointOsasto === 'maalattu'
                    ? 'Ei maalattavia tuotteita.'
                    : (checkpointOsasto === 'sahattu'
                        ? 'Ei sahan jonon tuotteita.'
                        : (checkpointOsasto === 'tehty' ? 'Ei tehtyjä tuotteita.' : 'Työllä ei ole tuotteita.')));
            list.appendChild(element('p', 'tk-dialog-empty', emptyText));
        } else {
            groups.forEach((group) => {
                if (useKarry) {
                    const host = element('div', 'mitat-karry-group');
                    const karryHeader = element('div', 'mitat-karry-header');
                    const nameWrap = element('div', 'd-flex align-items-center gap-2');
                    nameWrap.appendChild(element('span', 'mitat-karry-name', group.name));
                    const countLabel = (group.items || []).length === 1 ? ' tuote' : ' tuotetta';
                    const canAssign = !openFromLane && cartKey && String(group.cart || '') === cartKey;
                    let menu = null;
                    if (canAssign) {
                        const pick = document.createElement('button');
                        pick.type = 'button';
                        pick.className = 'btn btn-sm btn-outline-primary';
                        pick.textContent = 'Valitse tekijä';
                        menu = element('div', 'd-grid gap-1 px-2 pb-2');
                        menu.hidden = true;
                        pick.addEventListener('click', () => {
                            if (!menu.hidden) {
                                menu.hidden = true;
                                return;
                            }
                            menu.replaceChildren();
                            const workers = typeof getHitsausWorkers === 'function' ? getHitsausWorkers() : [];
                            if (!workers.length) {
                                if (typeof showToast === 'function') showToast('Ei hitsareita.', 'warning');
                                return;
                            }
                            workers.forEach((person) => {
                                const nameBtn = document.createElement('button');
                                nameBtn.type = 'button';
                                nameBtn.className = 'btn btn-sm btn-outline-secondary';
                                nameBtn.textContent = person.name;
                                nameBtn.addEventListener('click', () => {
                                    if (typeof assignHitsausCartToWelder !== 'function') return;
                                    if (!assignHitsausCartToWelder(person.id, jobNumber, cartKey)) return;
                                    if (dialogEl) dialogEl.close();
                                    render();
                                });
                                menu.appendChild(nameBtn);
                            });
                            menu.hidden = false;
                        });
                        nameWrap.appendChild(pick);
                    }
                    karryHeader.append(
                        nameWrap,
                        element('span', 'mitat-karry-count', (group.items || []).length + countLabel)
                    );
                    host.appendChild(karryHeader);
                    if (menu) host.appendChild(menu);
                    (group.items || []).forEach((name) => host.appendChild(itemRow(jobNumber, name, items[name], notes, done, packed, checkpointOsasto)));
                    list.appendChild(host);
                    return;
                }
                const showHeader = !!group.name;
                const host = showHeader ? element('div', 'mitat-block-group') : list;
                if (showHeader) host.appendChild(blockHeader(jobNumber, group, names, itemBlocks, done, blocks));
                (group.items || []).forEach((name) => host.appendChild(itemRow(jobNumber, name, items[name], notes, done, packed, checkpointOsasto)));
                if (showHeader) list.appendChild(host);
            });
        }
        if (listotusLane && upcoming.length) {
            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'btn btn-sm btn-outline-primary mt-2';
            toggle.append(showUpcoming ? 'Piilota tulevat' : 'Näytä tulevat');
            const count = element('span', 'tk-upcoming-count', '(' + upcoming.length + ')');
            count.title = upcoming.length === 1 ? '1 tuleva tuote' : upcoming.length + ' tulevaa tuotetta';
            toggle.append(count);
            toggle.addEventListener('click', (event) => {
                event.stopPropagation();
                showUpcoming = !showUpcoming;
                paintDialog();
            });
            list.appendChild(toggle);
            if (showUpcoming) {
                upcoming.forEach((name) => list.appendChild(itemRow(jobNumber, name, items[name], notes, done, packed, '')));
            }
        }
        card.append(header, list);
        return card;
    }

    function clearKarryPick() {
        karryPickJob = '';
        karryPickItems.clear();
    }

    function sawnKarryKeys(jobNumber) {
        const items = readMap('mittatData')[jobNumber];
        if (!items || typeof items !== 'object') return [];
        const sahattu = readMap('checkedSahattu');
        const karryt = readMap('sahaKarryt');
        const hidden = readMap('hiddenMitatItems');
        return Object.keys(items).filter((name) => {
            const key = jobNumber + '-' + name;
            return !!sahattu[key] && !String(karryt[key] || '').trim() && !hidden[key];
        }).map((name) => jobNumber + '||' + name);
    }

    function toggleChainKarryMode(jobNumber) {
        const id = String(jobNumber);
        if (karryPickJob === id) {
            clearKarryPick();
        } else {
            karryPickJob = id;
            karryPickItems.clear();
            sawnKarryKeys(id).forEach((key) => karryPickItems.add(key));
        }
        paintDialog();
    }

    function toggleChainKarryItem(jobNumber, itemName) {
        const checkKey = jobNumber + '-' + itemName;
        if (!readMap('checkedSahattu')[checkKey]) {
            if (typeof showToast === 'function') showToast('Merkitse tuote ensin sahatuksi.', 'warning');
            return;
        }
        if (String(readMap('sahaKarryt')[checkKey] || '').trim()) {
            if (typeof showToast === 'function') showToast('Tuote on jo kärryssä.', 'warning');
            return;
        }
        const itemKey = jobNumber + '||' + itemName;
        if (karryPickItems.has(itemKey)) karryPickItems.delete(itemKey);
        else karryPickItems.add(itemKey);
        paintDialog();
    }

    function commitChainKarry(jobNumber) {
        const prefix = String(jobNumber) + '||';
        const selected = [...karryPickItems]
            .filter((key) => key.startsWith(prefix))
            .map((key) => key.slice(prefix.length));
        if (!selected.length) {
            if (typeof showToast === 'function') showToast('Valitse vähintään yksi tuote kärryyn.', 'warning');
            return;
        }
        const input = window.prompt('Anna kärryn numero:');
        if (input === null) {
            if (typeof showToast === 'function') showToast('Kärryyn vienti peruttu.', 'info');
            return;
        }
        const number = String(input).trim();
        if (!number) {
            if (typeof showToast === 'function') showToast('Anna kärryn numero.', 'warning');
            return;
        }
        const karryt = readMap('sahaKarryt');
        const sahattu = readMap('checkedSahattu');
        let saved = 0;
        selected.forEach((itemName) => {
            const checkKey = jobNumber + '-' + itemName;
            if (!sahattu[checkKey] || String(karryt[checkKey] || '').trim()) return;
            karryt[checkKey] = number;
            saved += 1;
        });
        if (!saved) {
            if (typeof showToast === 'function') showToast('Valitse sahattuja tuotteita, jotka eivät ole vielä kärryssä.', 'warning');
            return;
        }
        localStorage.setItem('sahaKarryt', JSON.stringify(karryt));
        if (typeof dualWriteMitatState === 'function') dualWriteMitatState(jobNumber);
        clearKarryPick();
        if (typeof showToast === 'function') showToast('Tuotteet viety kärryyn ' + number + '.', 'success');
        refresh();
    }

    function karryPickButton(jobNumber, itemName) {
        const checkKey = jobNumber + '-' + itemName;
        const sahattu = !!readMap('checkedSahattu')[checkKey];
        const inCart = !!String(readMap('sahaKarryt')[checkKey] || '').trim();
        const selected = karryPickItems.has(jobNumber + '||' + itemName);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = selected ? 'btn btn-sm btn-success' : 'btn btn-sm btn-outline-primary';
        button.textContent = selected ? 'Valittu' : 'Valitse';
        if (!sahattu || inCart) {
            button.disabled = true;
            button.title = !sahattu ? 'Merkitse ensin sahatuksi' : 'Tuote on jo kärryssä';
        }
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            toggleChainKarryItem(jobNumber, itemName);
        });
        return button;
    }

    function karryPickActions(jobNumber) {
        const active = karryPickJob === String(jobNumber);
        const wrap = element('div', 'd-flex align-items-center gap-2');
        const pick = document.createElement('button');
        pick.type = 'button';
        pick.className = active ? 'btn btn-sm btn-success' : 'btn btn-sm btn-primary';
        pick.textContent = active ? '✅ Kärry-tila päällä' : 'Valitse kärry';
        pick.addEventListener('click', (event) => {
            event.stopPropagation();
            toggleChainKarryMode(jobNumber);
        });
        wrap.appendChild(pick);
        if (active) {
            const commit = document.createElement('button');
            commit.type = 'button';
            commit.className = 'btn btn-sm btn-warning';
            commit.textContent = 'Vie kärryyn';
            commit.addEventListener('click', (event) => {
                event.stopPropagation();
                commitChainKarry(jobNumber);
            });
            wrap.appendChild(commit);
        }
        return wrap;
    }

    function clearPackingPick() {
        packingPickJob = '';
        packingPickItems.clear();
    }

    function toggleChainPackingMode(jobNumber) {
        const id = String(jobNumber);
        if (packingPickJob === id) {
            clearPackingPick();
        } else {
            packingPickJob = id;
            packingPickItems.clear();
        }
        paintDialog();
    }

    function toggleChainPackingItem(jobNumber, itemName) {
        const checkKey = jobNumber + '-' + itemName;
        if (!readMap('doneMitat')[checkKey] || readMap('packedMitat')[checkKey]) {
            if (typeof showToast === 'function') showToast('Merkitse tuote ensin tehdyksi ennen pakkausta.', 'warning');
            return;
        }
        const itemKey = jobNumber + '||' + itemName;
        if (packingPickItems.has(itemKey)) packingPickItems.delete(itemKey);
        else packingPickItems.add(itemKey);
        paintDialog();
    }

    async function commitChainPacking(jobNumber) {
        const prefix = String(jobNumber) + '||';
        const selected = [...packingPickItems]
            .filter((key) => key.startsWith(prefix))
            .map((key) => key.slice(prefix.length));
        if (!selected.length) {
            if (typeof showToast === 'function') showToast('Valitse vähintään yksi ovi pakkausluetteloon.', 'warning');
            return;
        }
        if (typeof downloadPackingListForItems !== 'function') return;
        const saved = await downloadPackingListForItems(jobNumber, selected);
        if (!saved) return;
        clearPackingPick();
        refresh();
    }

    function packingPickButton(jobNumber, itemName) {
        const selected = packingPickItems.has(jobNumber + '||' + itemName);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = selected ? 'btn btn-sm btn-success' : 'btn btn-sm btn-outline-primary';
        button.textContent = selected ? 'Valittu' : 'Valitse';
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            toggleChainPackingItem(jobNumber, itemName);
        });
        return button;
    }

    function packingPickActions(jobNumber) {
        const active = packingPickJob === String(jobNumber);
        const wrap = element('div', 'd-flex align-items-center gap-2');
        const pick = document.createElement('button');
        pick.type = 'button';
        pick.className = active ? 'btn btn-sm btn-success' : 'btn btn-sm btn-primary';
        pick.textContent = active ? '✅ Pakkausluettelo-tila päällä' : '📦 Tee pakkausluettelo';
        pick.addEventListener('click', (event) => {
            event.stopPropagation();
            toggleChainPackingMode(jobNumber);
        });
        wrap.appendChild(pick);
        if (active) {
            const commit = document.createElement('button');
            commit.type = 'button';
            commit.className = 'btn btn-sm btn-warning';
            commit.textContent = 'Lataa pakkausluettelo';
            commit.addEventListener('click', (event) => {
                event.stopPropagation();
                commitChainPacking(jobNumber);
            });
            wrap.appendChild(commit);
        }
        return wrap;
    }

    function holdOsasto(osasto) {
        if (!holdingOsasto) {
            heldOsasto = localStorage.getItem('kokoonpanijaOsasto');
            holdingOsasto = true;
        }
        localStorage.setItem('kokoonpanijaOsasto', osasto === 'hitsaus' ? 'hitsaus' : 'listotus');
    }

    function releaseOsasto() {
        if (!holdingOsasto) return;
        if (heldOsasto == null) localStorage.removeItem('kokoonpanijaOsasto');
        else localStorage.setItem('kokoonpanijaOsasto', heldOsasto);
        holdingOsasto = false;
        heldOsasto = null;
    }

    function releaseHold() {
        fullscreen = false;
        if (dialogEl) dialogEl.classList.remove('is-fullscreen');
        releaseOsasto();
    }

    function closeDialog() {
        if (dialogEl && dialogEl.open) dialogEl.close();
        else releaseHold();
    }

    function setFullscreen(on) {
        fullscreen = !!on;
        if (fullscreen || openFromLane) holdOsasto(openOsasto);
        else releaseOsasto();
        paintDialog();
    }

    function bindDialogDropdowns() {
        if (!dialogEl || !window.bootstrap || !bootstrap.Dropdown) return;
        dialogEl.querySelectorAll('[data-bs-toggle="dropdown"]').forEach((btn) => {
            bootstrap.Dropdown.getOrCreateInstance(btn, {
                popperConfig: function (defaultConfig) {
                    return Object.assign({}, defaultConfig, { strategy: 'fixed' });
                }
            });
        });
    }

    function paintDialog() {
        if (!dialogEl || !openJobNumber) return;
        const body = dialogEl.querySelector('.tk-dialog-body');
        const top = body.scrollTop;
        dialogEl.classList.toggle('is-fullscreen', fullscreen);
        const listotusLane = openFromLane && openOsasto === 'listotus';
        if (fullscreen && !openCheckpoint && !listotusLane && typeof buildTuotantoketjuJobCardHtml === 'function') {
            const html = buildTuotantoketjuJobCardHtml(openJobNumber, openOsasto, openCart);
            body.innerHTML = html || '<p class="tk-dialog-empty">Työllä ei ole tuotteita.</p>';
            const title = body.querySelector('.mitat-job-title');
            if (title) title.id = 'tkDialogTitle';
        } else {
            const checkpoint = openFromLane ? openOsasto : openCheckpoint;
            body.replaceChildren(jobCard(openJobNumber, openCart, checkpoint));
        }
        body.scrollTop = top;
        bindDialogDropdowns();
        const expand = dialogEl.querySelector('.tk-dialog-expand');
        if (expand) {
            expand.textContent = fullscreen ? 'Pienennä' : 'Koko näyttö';
            expand.setAttribute('aria-pressed', fullscreen ? 'true' : 'false');
        }
    }

    function ensureDialog() {
        if (dialogEl) return dialogEl;
        dialogEl = document.createElement('dialog');
        dialogEl.className = 'tk-dialog';
        dialogEl.setAttribute('aria-labelledby', 'tkDialogTitle');
        const tools = element('div', 'tk-dialog-tools');
        const expand = document.createElement('button');
        expand.type = 'button';
        expand.className = 'tk-dialog-expand';
        expand.textContent = 'Koko näyttö';
        expand.setAttribute('aria-pressed', 'false');
        expand.addEventListener('click', () => setFullscreen(!fullscreen));
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'tk-dialog-close';
        close.textContent = '×';
        close.setAttribute('aria-label', 'Sulje');
        close.addEventListener('click', () => dialogEl.close());
        tools.append(expand, close);
        dialogEl.append(tools, element('div', 'tk-dialog-body'));
        dialogEl.addEventListener('click', (event) => {
            if (event.target === dialogEl) dialogEl.close();
        });
        dialogEl.addEventListener('close', () => {
            openJobNumber = null;
            openCart = '';
            openFromLane = false;
            openCheckpoint = '';
            fullscreen = false;
            clearKarryPick();
            clearPackingPick();
            showUpcoming = false;
            dialogEl.classList.remove('is-fullscreen');
            releaseOsasto();
        });
        document.body.appendChild(dialogEl);
        return dialogEl;
    }

    function openJob(jobNumber, osasto, cart, fromLane, checkpointOsasto) {
        const keepUpcoming = openFromLane && openOsasto === 'listotus'
            && String(openJobNumber) === String(jobNumber)
            && !!fromLane
            && osasto !== 'hitsaus';
        if (!keepUpcoming) showUpcoming = false;
        const dialog = ensureDialog();
        openJobNumber = String(jobNumber);
        openOsasto = osasto === 'hitsaus' ? 'hitsaus' : 'listotus';
        openCart = openOsasto === 'hitsaus' && cart ? String(cart) : '';
        openFromLane = !!fromLane;
        openCheckpoint = fromLane ? '' : String(checkpointOsasto || '');
        if (openCheckpoint !== 'sahattu' || karryPickJob !== String(jobNumber)) clearKarryPick();
        if (openCheckpoint !== 'tehty' || packingPickJob !== String(jobNumber)) clearPackingPick();
        fullscreen = false;
        releaseOsasto();
        if (openFromLane) holdOsasto(openOsasto);
        paintDialog();
        if (!dialog.open) dialog.showModal();
    }

    function connector() {
        const node = element('div', 'tk-link');
        node.setAttribute('aria-hidden', 'true');
        return node;
    }

    function sahaTransferNames(jobNumber) {
        const items = readMap('mittatData')[jobNumber];
        if (!items || typeof items !== 'object') return [];
        const hidden = readMap('hiddenMitatItems');
        const sahattu = readMap('checkedSahattu');
        const hitsattu = readMap('checkedHitsattu');
        const maalattu = readMap('checkedMaalattu');
        const done = readMap('doneMitat');
        const packed = readMap('packedMitat');
        const karryt = readMap('sahaKarryt');
        return Object.keys(items).filter((name) => {
            const key = jobNumber + '-' + name;
            if (hidden[key]) return false;
            return stageOf({
                sahattu: !!sahattu[key],
                karry: !!String(karryt[key] || '').trim(),
                hitsattu: !!hitsattu[key],
                maalattu: !!maalattu[key] && !maalattuHold.has(key),
                tehty: !!done[key],
                packed: !!packed[key]
            }) === 'saha';
        });
    }

    function transferSahaJobToHitsaus(jobNumber, dropIndex) {
        const names = sahaTransferNames(jobNumber);
        if (!names.length) {
            if (typeof showToast === 'function') showToast('Työnumerolla ei ole siirrettäviä sahausjonon tuotteita.', 'warning');
            return false;
        }
        const input = window.prompt('Anna kärryn numero:');
        if (input === null) {
            if (typeof showToast === 'function') showToast('Kärryyn vienti peruttu.', 'info');
            return false;
        }
        const number = String(input).trim();
        if (!number) {
            if (typeof showToast === 'function') showToast('Anna kärryn numero.', 'warning');
            return false;
        }
        const sahattu = readMap('checkedSahattu');
        const karryt = readMap('sahaKarryt');
        names.forEach((itemName) => {
            const checkKey = jobNumber + '-' + itemName;
            sahattu[checkKey] = true;
            if (!String(karryt[checkKey] || '').trim()) karryt[checkKey] = number;
        });
        localStorage.setItem('checkedSahattu', JSON.stringify(sahattu));
        localStorage.setItem('sahaKarryt', JSON.stringify(karryt));
        if (typeof dualWriteMitatState === 'function') dualWriteMitatState(jobNumber);
        insertHitsausCartAt(jobNumber, number, dropIndex);
        if (typeof showToast === 'function') showToast('Tuotteet viety kärryyn ' + number + '.', 'success');
        return true;
    }

    function maalausTransferNames(jobNumber) {
        const items = readMap('mittatData')[jobNumber];
        if (!items || typeof items !== 'object') return [];
        const hidden = readMap('hiddenMitatItems');
        const sahattu = readMap('checkedSahattu');
        const hitsattu = readMap('checkedHitsattu');
        const maalattu = readMap('checkedMaalattu');
        const done = readMap('doneMitat');
        const packed = readMap('packedMitat');
        const karryt = readMap('sahaKarryt');
        return Object.keys(items).filter((name) => {
            const key = jobNumber + '-' + name;
            if (hidden[key]) return false;
            return stageOf({
                sahattu: !!sahattu[key],
                karry: !!String(karryt[key] || '').trim(),
                hitsattu: !!hitsattu[key],
                maalattu: !!maalattu[key] && !maalattuHold.has(key),
                tehty: !!done[key],
                packed: !!packed[key]
            }) === 'maalaus';
        });
    }

    function transferMaalausJobToListotus(jobNumber, dropIndex) {
        const names = maalausTransferNames(jobNumber);
        if (!names.length) {
            if (typeof showToast === 'function') showToast('Työnumerolla ei ole siirrettäviä maalausjonon tuotteita.', 'warning');
            return false;
        }
        const maalattu = readMap('checkedMaalattu');
        names.forEach((itemName) => {
            maalattu[jobNumber + '-' + itemName] = true;
        });
        localStorage.setItem('checkedMaalattu', JSON.stringify(maalattu));
        if (typeof dualWriteMitatState === 'function') dualWriteMitatState(jobNumber);
        insertListotusJobAt(jobNumber, dropIndex);
        if (typeof showToast === 'function') showToast('Tuotteet merkitty maalatuiksi.', 'success');
        return true;
    }

    function clearQueueDropMarks(root) {
        const scope = root || document;
        scope.querySelectorAll('.tk-queue--drop').forEach((node) => {
            node.classList.remove('tk-queue--drop');
        });
        scope.querySelectorAll('.tk-chip-gap').forEach((node) => node.remove());
        scope.querySelectorAll('.tk-chip.is-drag-source').forEach((node) => {
            node.classList.remove('is-drag-source');
        });
        scope.querySelectorAll('.tk-queue-empty').forEach((node) => {
            node.hidden = false;
        });
        scope.querySelectorAll('.tk-queue-list').forEach((node) => {
            delete node.dataset.gapIndex;
        });
    }

    function queueGapInsertIndex(list, event) {
        const chips = Array.from(list.querySelectorAll('.tk-chip:not(.is-drag-source)'));
        for (let index = 0; index < chips.length; index += 1) {
            const rect = chips[index].getBoundingClientRect();
            if (event.clientY < rect.top + rect.height / 2) return index;
        }
        return chips.length;
    }

    function placeQueueGap(list, index, height) {
        let gap = list.querySelector('.tk-chip-gap');
        if (!gap) {
            gap = element('div', 'tk-chip-gap');
            gap.setAttribute('aria-hidden', 'true');
        }
        if (height) gap.style.height = height + 'px';
        const empty = list.querySelector('.tk-queue-empty');
        if (empty) empty.hidden = true;
        const chips = Array.from(list.querySelectorAll('.tk-chip:not(.is-drag-source)'));
        const before = chips[index] || null;
        if (before) list.insertBefore(gap, before);
        else list.appendChild(gap);
        list.dataset.gapIndex = String(index);
    }

    function reorderDropIndex(list, visualIndex) {
        const source = list.querySelector('.tk-chip.is-drag-source');
        if (!source) return visualIndex;
        const fromIndex = Array.from(list.querySelectorAll('.tk-chip')).indexOf(source);
        if (fromIndex < 0) return visualIndex;
        return visualIndex <= fromIndex ? visualIndex : visualIndex + 1;
    }

    function queueAcceptsDrag(stage, payload) {
        if (!payload) return false;
        if (stage === 'saha') return payload.kind === 'saha';
        if (stage === 'hitsaus') return payload.kind === 'hitsaus' || payload.kind === 'saha';
        if (stage === 'maalaus') return payload.kind === 'maalaus';
        if (stage === 'listotus') return payload.kind === 'listotus' || payload.kind === 'maalaus';
        return false;
    }

    function dropIndexFromChip(chip, event, index) {
        const rect = chip.getBoundingClientRect();
        return event.clientY < rect.top + rect.height / 2 ? index : index + 1;
    }

    function handleQueueDrop(stage, payload, dropIndex) {
        if (!payload) return;
        if (stage === 'listotus') {
            if (payload.kind === 'maalaus') {
                if (transferMaalausJobToListotus(payload.jobNumber, dropIndex)) render();
                return;
            }
            if (payload.kind !== 'listotus') return;
            if (payload.fromUserId && typeof clearTekijaGreenJob === 'function') {
                clearTekijaGreenJob(payload.fromUserId);
            }
            moveQueueKey('listotus', payload.jobNumber, dropIndex);
            render();
            return;
        }
        if (stage === 'saha') {
            if (payload.kind !== 'saha') return;
            moveQueueKey('saha', payload.jobNumber, dropIndex);
            render();
            return;
        }
        if (stage === 'maalaus') {
            if (payload.kind !== 'maalaus') return;
            moveQueueKey('maalaus', payload.jobNumber, dropIndex);
            render();
            return;
        }
        if (stage !== 'hitsaus') return;
        if (payload.kind === 'saha') {
            if (transferSahaJobToHitsaus(payload.jobNumber, dropIndex)) render();
            return;
        }
        if (payload.kind !== 'hitsaus' || !payload.cart) return;
        if (payload.fromUserId) {
            if (typeof clearTekijaGreenJob === 'function') clearTekijaGreenJob(payload.fromUserId);
            insertHitsausCartAt(payload.jobNumber, payload.cart, dropIndex);
        } else {
            moveQueueKey('hitsaus', payload.jobNumber + '|' + payload.cart, dropIndex);
        }
        render();
    }

    function bindQueueDropTarget(section, list, stage, items) {
        const useGap = stage === 'saha' || stage === 'hitsaus' || stage === 'maalaus' || stage === 'listotus';
        const updateGap = (event) => {
            if (!queueAcceptsDrag(stage, chainDrag)) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            section.classList.add('tk-queue--drop');
            if (!useGap) return;
            const index = queueGapInsertIndex(list, event);
            if (list.dataset.gapIndex === String(index) && list.querySelector('.tk-chip-gap')) return;
            placeQueueGap(list, index, chainDrag && chainDrag.gapHeight);
        };
        section.addEventListener('dragover', updateGap);
        if (useGap) {
            list.addEventListener('dragover', (event) => {
                updateGap(event);
                event.stopPropagation();
            });
        }
        section.addEventListener('dragleave', (event) => {
            if (event.relatedTarget && section.contains(event.relatedTarget)) return;
            section.classList.remove('tk-queue--drop');
            if (!useGap) return;
            list.querySelectorAll('.tk-chip-gap').forEach((node) => node.remove());
            delete list.dataset.gapIndex;
            const empty = list.querySelector('.tk-queue-empty');
            if (empty) empty.hidden = false;
        });
        section.addEventListener('drop', (event) => {
            const payload = chainDrag;
            if (!queueAcceptsDrag(stage, payload)) return;
            event.preventDefault();
            let dropIndex = items.length;
            if (useGap) {
                const visual = list.dataset.gapIndex != null
                    ? Number(list.dataset.gapIndex)
                    : queueGapInsertIndex(list, event);
                dropIndex = reorderDropIndex(list, visual);
            } else {
                const chip = event.target.closest('.tk-chip');
                if (chip && list.contains(chip)) {
                    const chips = Array.from(list.querySelectorAll('.tk-chip'));
                    const index = chips.indexOf(chip);
                    if (index >= 0) dropIndex = dropIndexFromChip(chip, event, index);
                }
            }
            clearQueueDropMarks(section);
            chainDrag = null;
            handleQueueDrop(stage, payload, dropIndex);
        });
        if (!useGap) {
            Array.from(list.querySelectorAll('.tk-chip')).forEach((chip, index) => {
                chip.addEventListener('dragover', (event) => {
                    if (!queueAcceptsDrag(stage, chainDrag)) return;
                    event.preventDefault();
                    event.stopPropagation();
                    event.dataTransfer.dropEffect = 'move';
                    section.classList.add('tk-queue--drop');
                });
            });
        }
    }

    function queueColumn(title, items, kicker, osasto, listOsasto, openPaketit, onlyDone, stage) {
        const total = items.reduce((sum, item) => sum + item.count, 0);
        const section = element('section', 'tk-queue');
        section.setAttribute('aria-label', kicker ? title + ', ' + kicker.toLowerCase() : title);
        const head = element('div', 'tk-head');
        if (kicker) head.appendChild(element('p', 'tk-kicker', kicker));
        const row = element('div', 'tk-head-row');
        row.appendChild(element('h3', 'tk-title', title));
        row.appendChild(element('span', 'tk-total', String(total)));
        head.appendChild(row);
        const list = element('div', 'tk-queue-list');
        const dragKind = stage === 'hitsaus' ? 'hitsaus' : (stage === 'listotus' ? 'listotus' : (stage === 'saha' ? 'saha' : (stage === 'maalaus' ? 'maalaus' : '')));
        const checkpoint = stage === 'maalaus' ? 'maalattu' : (stage === 'saha' ? 'sahattu' : (stage === 'tehty' ? 'tehty' : ''));
        items.forEach((item) => list.appendChild(jobNode(item, 'tk-chip', osasto, false, dragKind, '', checkpoint)));
        if (!items.length) list.appendChild(element('p', 'tk-queue-empty', 'Tyhjä'));
        if (listOsasto || openPaketit) {
            section.classList.add('is-openable');
            const openList = () => {
                if (openPaketit) {
                    if (typeof openKetjuPaketit === 'function') openKetjuPaketit();
                    return;
                }
                if (typeof openKetjuQueueList !== 'function') return;
                openKetjuQueueList(items.map((item) => item.jobNumber), listOsasto, title, {
                    onlyDone: !!onlyDone,
                    stage: stage || ''
                });
            };
            section.addEventListener('click', (event) => {
                if (event.target.closest('.tk-chip')) return;
                openList();
            });
            head.tabIndex = 0;
            head.setAttribute('role', 'button');
            head.setAttribute('aria-label', openPaketit
                ? 'Avaa paketit-sivu'
                : (onlyDone ? 'Avaa tehtyjen tuotteiden työlista' : ('Avaa ' + title.toLowerCase() + 'jonon työlista')));
            head.addEventListener('keydown', (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                openList();
            });
        }
        section.append(head, list);
        if (stage === 'saha' || stage === 'hitsaus' || stage === 'maalaus' || stage === 'listotus') {
            bindQueueDropTarget(section, list, stage, items);
        }
        return section;
    }

    function forkGraphic(upper, lower, out) {
        const wrap = element('div', 'tk-fork');
        const svg = svgEl('svg');
        svg.setAttribute('viewBox', '0 0 200 160');
        svg.setAttribute('class', 'tk-fork-svg');
        svg.setAttribute('aria-hidden', 'true');
        const path = svgEl('path');
        path.setAttribute('d', 'M0 40 H92 L124 80 M0 120 H92 L124 80 M124 80 H200');
        svg.appendChild(path);
        const joint = svgEl('circle');
        joint.setAttribute('cx', '124');
        joint.setAttribute('cy', '80');
        joint.setAttribute('r', '4');
        svg.appendChild(joint);
        [[6, 30, upper], [6, 110, lower], [134, 70, out]].forEach((spec) => {
            const node = svgEl('text');
            node.setAttribute('x', spec[0]);
            node.setAttribute('y', spec[1]);
            node.textContent = spec[2];
            svg.appendChild(node);
        });
        wrap.appendChild(svg);
        return wrap;
    }

    function laneColumn(title, people, lanes, emptyText, osasto) {
        const section = element('section', 'tk-lanes');
        section.setAttribute('aria-label', title + ', liukuhihna');
        const head = element('div', 'tk-head');
        head.appendChild(element('p', 'tk-kicker', 'Liukuhihna'));
        head.appendChild(element('h3', 'tk-title', title));
        const list = element('div', 'tk-lane-list');
        if (!people.length) {
            list.appendChild(element('p', 'tk-lane-empty', emptyText));
        } else {
            people.forEach((person) => {
                const job = lanes.get(person.id);
                const row = element('div', 'tk-lane' + (job ? ' is-active' : ''));
                const name = element('div', 'tk-name', person.name);
                name.title = person.name;
                const rail = element('div', 'tk-rail');
                rail.setAttribute('aria-hidden', 'true');
                if (job) {
                    rail.removeAttribute('aria-hidden');
                    rail.appendChild(jobNode(job, 'tk-pill', osasto, true, osasto === 'hitsaus' || osasto === 'listotus' ? osasto : '', person.id));
                }
                row.append(name, rail);
                if (osasto === 'hitsaus' || osasto === 'listotus') {
                    row.addEventListener('dragover', (event) => {
                        if (!chainDrag || chainDrag.kind !== osasto) return;
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        row.classList.add('tk-lane--drop');
                    });
                    row.addEventListener('dragleave', (event) => {
                        if (event.relatedTarget && row.contains(event.relatedTarget)) return;
                        row.classList.remove('tk-lane--drop');
                    });
                    row.addEventListener('drop', (event) => {
                        const payload = chainDrag;
                        row.classList.remove('tk-lane--drop');
                        if (!payload || payload.kind !== osasto) return;
                        event.preventDefault();
                        if (payload.fromUserId && String(payload.fromUserId) === String(person.id)) return;
                        chainDrag = null;
                        if (payload.fromUserId && typeof clearTekijaGreenJob === 'function') clearTekijaGreenJob(payload.fromUserId);
                        if (payload.kind === 'hitsaus' && typeof assignHitsausCartToWelder === 'function') {
                            assignHitsausCartToWelder(person.id, payload.jobNumber, payload.cart);
                        } else if (payload.kind === 'listotus' && typeof assignListotusJobToPerson === 'function') {
                            assignListotusJobToPerson(person.id, payload.jobNumber);
                        }
                        render();
                    });
                }
                list.appendChild(row);
            });
        }
        section.append(head, list);
        return section;
    }

    function renderZoom(zoom) {
        const bar = element('div', 'tk-zoom');
        const down = document.createElement('button');
        down.type = 'button';
        down.className = 'tk-zoom-btn';
        down.textContent = '−';
        down.setAttribute('aria-label', 'Pienennä tuotantoketjua');
        down.disabled = zoom <= MIN_ZOOM;
        down.addEventListener('click', () => {
            writeZoom(Math.max(MIN_ZOOM, zoom - ZOOM_STEP));
            render();
        });
        const label = element('span', 'tk-zoom-label', zoom + '%');
        label.setAttribute('aria-live', 'polite');
        const up = document.createElement('button');
        up.type = 'button';
        up.className = 'tk-zoom-btn';
        up.textContent = '+';
        up.setAttribute('aria-label', 'Suurenna tuotantoketjua');
        up.disabled = zoom >= MAX_ZOOM;
        up.addEventListener('click', () => {
            writeZoom(Math.min(MAX_ZOOM, zoom + ZOOM_STEP));
            render();
        });
        bar.append(down, label, up);
        return bar;
    }

    function renderChain(model) {
        const chain = element('div', 'tk-chain');
        chain.append(
            queueColumn('Saha', model.queues.saha, 'Jono', 'hitsaus', 'saha', false, false, 'saha'),
            forkGraphic('Saha', 'Saha', 'Työstö'),
            queueColumn('Hitsaus', model.queues.hitsaus, 'Jono', 'hitsaus', 'hitsaus', false, false, 'hitsaus'),
            laneColumn('Hitsaus', model.hitsausPeople, model.hitsausLanes, 'Ei hitsaajia', 'hitsaus'),
            queueColumn('Maalaus', model.queues.maalaus, 'Jono', 'hitsaus', 'maalaamo', false, false, 'maalaus'),
            forkGraphic('Ripustus', 'Ripustus', 'Maalari'),
            queueColumn('Listotus', model.queues.listotus, 'Jono', 'listotus', 'listotus', false, false, 'listotus'),
            laneColumn('Listotus', model.listotusPeople, model.listotusLanes, 'Ei listottajia', 'listotus'),
            queueColumn('Tehty', model.queues.tehty, 'Valmis', 'listotus', 'listotus', false, true, 'tehty'),
            connector(),
            queueColumn('Pakattu', model.queues.pakattu, 'Valmis', 'listotus', null, true)
        );
        return chain;
    }

    function render() {
        if (!hostEl) return;
        if (typeof reconcileKokoonpanoRoster === 'function') reconcileKokoonpanoRoster('people');
        const previous = hostEl.querySelector('.tk-scroll');
        const left = previous ? previous.scrollLeft : 0;
        const top = previous ? previous.scrollTop : 0;
        const zoom = readZoom();
        const model = buildModel();
        const page = element('div', 'tk-page');
        const heading = element('h2', 'tk-sr', 'Tuotantoketju');
        page.appendChild(heading);
        if (model.empty) {
            page.appendChild(element('p', 'tk-empty', 'Ei koetöitä.'));
        } else {
            const scroll = element('div', 'tk-scroll');
            const sheet = element('div', 'tk-sheet');
            sheet.style.zoom = String(zoom / 100);
            sheet.appendChild(renderChain(model));
            scroll.appendChild(sheet);
            page.append(scroll, renderZoom(zoom));
            hostEl.replaceChildren(page);
            scroll.scrollLeft = left;
            scroll.scrollTop = top;
            paintDialog();
            return;
        }
        hostEl.replaceChildren(page);
        paintDialog();
    }

    function mount(host) {
        if (!host) return;
        hostEl = host;
        host.hidden = false;
        render();
    }

    function unmount(host) {
        if (host) {
            host.replaceChildren();
            host.hidden = true;
        }
        if (hostEl === host) hostEl = null;
        if (dialogEl && dialogEl.open) dialogEl.close();
    }

    function refresh() {
        if (hostEl) render();
        paintDialog();
    }

    function holdMaalattuMove(key) {
        const id = String(key || '');
        if (!id) return;
        const previous = maalattuHold.get(id);
        if (previous) clearTimeout(previous);
        maalattuHold.set(id, setTimeout(() => {
            maalattuHold.delete(id);
            refresh();
        }, MAALATTU_HOLD_MS));
    }

    function releaseMaalattuHold(key) {
        const timer = maalattuHold.get(String(key || ''));
        if (!timer) return;
        clearTimeout(timer);
        maalattuHold.delete(String(key || ''));
    }

    function queueJobOrder(stage) {
        const model = buildModel();
        const ids = [];
        const seen = new Set();
        const add = (jobNumber) => {
            const id = String(jobNumber || '');
            if (!id || seen.has(id)) return;
            seen.add(id);
            ids.push(id);
        };
        if (String(stage || '') === 'hitsaus') {
            model.hitsausPeople.forEach((person) => {
                const lane = model.hitsausLanes.get(person.id);
                if (lane) add(lane.jobNumber);
            });
        }
        (model.queues[String(stage || '')] || []).forEach((row) => add(row.jobNumber));
        return ids;
    }

    function queueCartOrder() {
        const model = buildModel();
        const rows = [];
        const seen = new Set();
        const add = (jobNumber, cart, onLane) => {
            const job = String(jobNumber || '');
            const cartKey = String(cart || '').trim();
            if (!job || !cartKey) return;
            const key = job + '|' + cartKey;
            if (seen.has(key)) return;
            seen.add(key);
            rows.push({ jobNumber: job, cart: cartKey, onLane: !!onLane });
        };
        model.hitsausPeople.forEach((person) => {
            const lane = model.hitsausLanes.get(person.id);
            if (lane) add(lane.jobNumber, lane.cart, true);
        });
        (model.queues.hitsaus || []).forEach((row) => add(row.jobNumber, row.cart, false));
        return rows;
    }

    function queueJobIds(stage) {
        return new Set(queueJobOrder(stage));
    }

    function jobOnHitsausLane(jobNumber) {
        const id = String(jobNumber || '');
        if (!id) return false;
        const lanes = buildModel().hitsausLanes;
        for (const record of lanes.values()) {
            if (String(record.jobNumber) === id) return true;
        }
        return false;
    }

    function cartOnHitsausLane(jobNumber, cart) {
        const job = String(jobNumber || '');
        const cartKey = String(cart || '').trim();
        if (!job || !cartKey) return false;
        const lanes = buildModel().hitsausLanes;
        for (const record of lanes.values()) {
            if (String(record.jobNumber) === job && String(record.cart || '') === cartKey) return true;
        }
        return false;
    }

    window.Tuotantoketju = {
        mount: mount,
        unmount: unmount,
        refresh: refresh,
        close: closeDialog,
        releaseHold: releaseHold,
        isHoldingOsasto: function () { return holdingOsasto; },
        queueJobIds: queueJobIds,
        queueJobOrder: queueJobOrder,
        queueCartOrder: queueCartOrder,
        jobOnHitsausLane: jobOnHitsausLane,
        cartOnHitsausLane: cartOnHitsausLane,
        holdMaalattuMove: holdMaalattuMove,
        releaseMaalattuHold: releaseMaalattuHold
    };
})();
