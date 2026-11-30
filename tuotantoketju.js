(function () {
    const ZOOM_KEY = 'tuotantoketjuZoom';
    const MIN_ZOOM = 50;
    const MAX_ZOOM = 200;
    const ZOOM_STEP = 10;
    const SVG = 'http://www.w3.org/2000/svg';

    let hostEl = null;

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
        return a.jobNumber.localeCompare(b.jobNumber, 'fi', { numeric: true });
    }

    function byName(a, b) {
        return String(a.name || '').localeCompare(String(b.name || ''), 'fi');
    }

    function stageOf(flags) {
        if (flags.packed) return 'pakattu';
        if (flags.tehty) return 'tehty';
        if (flags.maalattu) return 'listotus';
        if (flags.hitsattu) return 'maalaus';
        if (flags.sahattu) return 'hitsaus';
        return 'saha';
    }

    function greenPeople(people, jobNumber) {
        if (typeof isTekijaGreenOnJob !== 'function') return [];
        return people.filter((person) => isTekijaGreenOnJob(person.id, jobNumber));
    }

    function chipRecord(base, names) {
        return {
            jobNumber: base.jobNumber,
            week: base.week,
            ship: base.ship,
            count: names.length,
            names: names.slice()
        };
    }

    function buildModel() {
        const jobs = typeof loadKuormaKoeJobs === 'function' ? loadKuormaKoeJobs() : [];
        const mittatData = readMap('mittatData');
        const sahattu = readMap('checkedSahattu');
        const hitsattu = readMap('checkedHitsattu');
        const maalattu = readMap('checkedMaalattu');
        const done = readMap('doneMitat');
        const packed = readMap('packedMitat');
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
                    hitsattu: !!hitsattu[key],
                    maalattu: !!maalattu[key],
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
                if (!marked.length) {
                    queues[stage].push(chipRecord(base, stageNames));
                    return;
                }
                const record = chipRecord(base, stageNames);
                marked.forEach((person) => lanes.set(person.id, record));
            }

            if (grouped.saha.length) queues.saha.push(chipRecord(base, grouped.saha));
            place('hitsaus', hitsausPeople, hitsausLanes);
            if (grouped.maalaus.length) queues.maalaus.push(chipRecord(base, grouped.maalaus));
            place('listotus', listotusPeople, listotusLanes);
            if (grouped.tehty.length) queues.tehty.push(chipRecord(base, grouped.tehty));
            if (grouped.pakattu.length) queues.pakattu.push(chipRecord(base, grouped.pakattu));
        });

        Object.keys(queues).forEach((stage) => queues[stage].sort(compareChips));
        return {
            empty: productCount === 0,
            queues: queues,
            hitsausPeople: hitsausPeople,
            listotusPeople: listotusPeople,
            hitsausLanes: hitsausLanes,
            listotusLanes: listotusLanes
        };
    }

    function jobNode(item, className) {
        const node = element('div', className);
        const label = item.jobNumber + ', ' + item.count + (item.count === 1 ? ' tuote' : ' tuotetta');
        node.title = item.names.join(', ');
        node.setAttribute('aria-label', label);
        node.appendChild(element('span', 'tk-job', item.jobNumber));
        node.appendChild(element('span', 'tk-count', String(item.count)));
        return node;
    }

    function connector() {
        const node = element('div', 'tk-link');
        node.setAttribute('aria-hidden', 'true');
        return node;
    }

    function queueColumn(title, items, kicker) {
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
        items.forEach((item) => list.appendChild(jobNode(item, 'tk-chip')));
        if (!items.length) list.appendChild(element('p', 'tk-queue-empty', 'Tyhjä'));
        section.append(head, list);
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

    function laneColumn(title, people, lanes, emptyText) {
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
                    rail.appendChild(jobNode(job, 'tk-pill'));
                }
                row.append(name, rail);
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
            queueColumn('Saha', model.queues.saha, 'Jono'),
            forkGraphic('Saha', 'Saha', 'Työstö'),
            queueColumn('Hitsaus', model.queues.hitsaus, 'Jono'),
            connector(),
            laneColumn('Hitsaus', model.hitsausPeople, model.hitsausLanes, 'Ei hitsaajia'),
            connector(),
            queueColumn('Maalaus', model.queues.maalaus, 'Jono'),
            forkGraphic('Ripustus', 'Ripustus', 'Maalari'),
            queueColumn('Listotus', model.queues.listotus, 'Jono'),
            connector(),
            laneColumn('Listotus', model.listotusPeople, model.listotusLanes, 'Ei listottajia'),
            connector(),
            queueColumn('Tehty', model.queues.tehty, 'Valmis'),
            connector(),
            queueColumn('Pakattu', model.queues.pakattu, 'Valmis')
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
            return;
        }
        hostEl.replaceChildren(page);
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
    }

    function refresh() {
        if (hostEl) render();
    }

    window.Tuotantoketju = { mount: mount, unmount: unmount, refresh: refresh };
})();
