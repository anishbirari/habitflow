/**
 * HabitFlow Scrollable Habit Timeline & Progress Infographic Exporter
 * Reconstructs journey from Day 1, logs Adaptive Coach moments,
 * and exports a stylized PNG infographic via HTML5 Canvas.
 */
(function () {
    if (!window.HabitFlow) return;

    const { State, HabitLogic, Statistics, UI, Utils } = window.HabitFlow;
    const TIMELINE_LOG_KEY = 'habitflow_timeline_events_v1';
    const TIMELINE_PREFS_KEY = 'habitflow_timeline_prefs_v1';

    const Timeline = {
        coachEvents: [],
        prefs: {
            filter: 'all',
            sort: 'desc', // 'desc' = Newest First, 'asc' = Day One First
            theme: 'dark',
            format: 'poster', // 'poster' (1080x1920) | 'feed' (1080x1350)
            handle: ''
        },

        // ========================================
        // Persistence
        // ========================================
        load() {
            try {
                const rawEvents = JSON.parse(localStorage.getItem(TIMELINE_LOG_KEY) || '[]');
                this.coachEvents = Array.isArray(rawEvents) ? rawEvents : [];
                const rawPrefs = JSON.parse(localStorage.getItem(TIMELINE_PREFS_KEY) || '{}');
                this.prefs = { ...this.prefs, ...rawPrefs };
            } catch (e) {
                console.error('Failed to load timeline data:', e);
            }
        },

        saveEvents() {
            try {
                localStorage.setItem(TIMELINE_LOG_KEY, JSON.stringify(this.coachEvents.slice(0, 120)));
            } catch (e) {
                console.error('Failed to save timeline events:', e);
            }
        },

        savePrefs() {
            try {
                localStorage.setItem(TIMELINE_PREFS_KEY, JSON.stringify(this.prefs));
            } catch (e) {
                console.error('Failed to save timeline prefs:', e);
            }
        },

        logCoachEvent(title, detail, meta = '') {
            const now = new Date();
            const dateStr = Utils.formatDate(now);
            this.coachEvents.unshift({
                id: 'ce_' + Utils.generateId(),
                type: 'coach',
                dateStr,
                timestamp: now.getTime(),
                title,
                detail,
                meta: meta || 'Adaptive Coach'
            });
            this.saveEvents();
        },

        // ========================================
        // Journey Reconstruction Engine (Day 1 -> Today)
        // ========================================
        todayMidnight() {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            return d;
        },

        getJourneyStartDate() {
            const today = this.todayMidnight();
            let earliest = null;

            State.habits.forEach(h => {
                if (h.createdAt) {
                    const d = new Date(h.createdAt);
                    d.setHours(0, 0, 0, 0);
                    if (!earliest || d < earliest) earliest = d;
                }
            });

            Object.entries(State.completions).forEach(([dateStr, map]) => {
                if (!map) return;
                if (Object.values(map).some(v => v === true)) {
                    const d = new Date(dateStr + 'T00:00:00');
                    if (!earliest || d < earliest) earliest = d;
                }
            });

            return earliest || today;
        },

        buildTimelineEvents() {
            const events = [];
            const today = this.todayMidnight();
            const startDate = this.getJourneyStartDate();
            const startStr = Utils.formatDate(startDate);
            const hasAnyData = State.habits.length > 0 || Object.keys(State.completions).length > 0;

            if (!hasAnyData) {
                return { events: [], startDate, journeyDays: 0, totalReps: 0 };
            }

            // 1. Day One Anchor
            const firstHabit = [...State.habits].sort((a, b) =>
                new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
            )[0];

            events.push({
                id: 'day_one',
                type: 'milestone',
                dateStr: startStr,
                order: 1,
                title: 'Day One — Journey Started',
                detail: firstHabit
                    ? `Began tracking with "${firstHabit.name}" and laid the foundation for daily consistency.`
                    : 'Your HabitFlow journey officially began.',
                badge: 'Day 1'
            });

            // 2. Habit Creations (for additional habits after Day 1)
            State.habits.forEach(h => {
                if (!h.createdAt) return;
                const d = new Date(h.createdAt);
                d.setHours(0, 0, 0, 0);
                const dStr = Utils.formatDate(d);
                if (firstHabit && h.id === firstHabit.id && dStr === startStr) return;

                events.push({
                    id: `created_${h.id}`,
                    type: 'milestone',
                    dateStr: dStr,
                    order: 2,
                    title: `Added "${h.name}"`, detail: `New ${h.frequency || 'daily'} habit added to your routine.`,
                    badge: 'New Habit'
                });
            });

            // 3. Chronological scan from Day 1 -> Today for reps, streaks, sweeps & comeback coaching moments
            let totalReps = 0;
            let firstRepLogged = false;
            let firstSweepLogged = false;
            let totalSweeps = 0;
            let globalBestStreak = 0;
            const repMilestonesHit = new Set();
            const habitStreaks = {};
            const habitMissRuns = {};
            const habitMilestonesHit = {};

            State.habits.forEach(h => {
                habitStreaks[h.id] = 0;
                habitMissRuns[h.id] = 0;
                habitMilestonesHit[h.id] = new Set();
            });

            let cursor = new Date(startDate);
            let safety = 0;
            while (cursor <= today && safety < 750) {
                safety++;
                const dateStr = Utils.formatDate(cursor);
                const dayCompletions = State.completions[dateStr] || {};
                const activeHabitsOnDay = State.habits.filter(h => {
                    if (!HabitLogic.isHabitActiveOnDate(h, cursor)) return false;
                    const created = h.createdAt ? new Date(h.createdAt) : startDate;
                    created.setHours(0, 0, 0, 0);
                    return cursor >= created || dayCompletions[h.id] === true;
                });

                let doneTodayCount = 0;

                activeHabitsOnDay.forEach(h => {
                    const done = dayCompletions[h.id] === true;
                    if (done) {
                        doneTodayCount++;
                        totalReps++;

                        // First check-in ever
                        if (!firstRepLogged) {
                            firstRepLogged = true;
                            events.push({
                                id: `first_rep_${dateStr}`,
                                type: 'milestone',
                                dateStr,
                                order: 3,
                                title: 'First Check-In Logged',
                                detail: `Checked off "${h.name}" — first brick laid in the chain.`,
                                badge: 'Milestone'
                            });
                        }

                        // Coaching comeback detection (bounced back after 2+ consecutive misses)
                        if (habitMissRuns[h.id] >= 2) {
                            events.push({
                                id: `comeback_${h.id}_${dateStr}`,
                                type: 'coach',
                                dateStr,
                                order: 6,
                                title: `Comeback Rep: ${h.name}`,
                                detail: `Bounced back after ${habitMissRuns[h.id]} missed days — Coach rule: never miss twice.`,
                                badge: 'Recovery'
                            });
                        }
                        habitMissRuns[h.id] = 0;
                        habitStreaks[h.id] = (habitStreaks[h.id] || 0) + 1;

                        const s = habitStreaks[h.id];
                        // Streak milestone hits (3, 7, 14, 30, 60, 100)
                        if ([3, 7, 14, 30, 60, 100].includes(s) && !habitMilestonesHit[h.id].has(s)) {
                            habitMilestonesHit[h.id].add(s);
                            events.push({
                                id: `streak_${h.id}_${s}`, type: 'streak', dateStr, order: 5, title: `${s}-Day Streak — ${h.name}`, detail: `Hit ${s} consecutive scheduled completions on "${h.name}".`, badge: `${s}d Streak`
                            });
                        }

                        // Personal best record (at least 2 days and beats previous all-time best)
                        if (s >= 2 && s > globalBestStreak) {
                            globalBestStreak = s;
                            if (![3, 7, 14, 30, 60, 100].includes(s) && s >= 5) {
                                events.push({
                                    id: `record_${dateStr}_${s}`,
                                    type: 'streak',
                                    dateStr,
                                    order: 5,
                                    title: `New Streak Record: ${s} Days`, detail: `"${h.name}" set your new personal best streak.`,
                                    badge: 'Record'
                                });
                            }
                        }

                        // Cumulative rep milestones
                        [10, 25, 50, 100, 250].forEach(target => {
                            if (totalReps === target && !repMilestonesHit.has(target)) {
                                repMilestonesHit.add(target);
                                events.push({
                                    id: `reps_${target}`, type: 'milestone', dateStr, order: 4, title: `${target} Total Check-Ins`,
                                    detail: `Crossed ${target} logged habit completions since Day One.`,
                                    badge: `${target} Reps` }); } }); } else if (cursor < today) { habitStreaks[h.id] = 0; habitMissRuns[h.id] = (habitMissRuns[h.id] || 0) + 1; } });  // Perfect Daily Sweep
                if (activeHabitsOnDay.length > 0 && doneTodayCount === activeHabitsOnDay.length) { totalSweeps++; if (!firstSweepLogged) { firstSweepLogged = true; events.push({ id: `first_sweep_${dateStr}`,
                            type: 'milestone',
                            dateStr,
                            order: 4,
                            title: 'First 100% Daily Sweep',
                            detail: `Completed all ${doneTodayCount}/${activeHabitsOnDay.length} scheduled habits in one day.`,
                            badge: '100% Day'
                        });
                    } else if ([5, 10, 25, 50].includes(totalSweeps)) {
                        events.push({
                            id: `sweeps_${totalSweeps}`, type: 'milestone', dateStr, order: 4, title: `${totalSweeps} Perfect Days`,
                            detail: `Reached ${totalSweeps} days with 100% habit completion.`,
                            badge: `${totalSweeps} Sweeps` }); } }  cursor = Utils.addDays(cursor, 1); }

            // 4. Challenges (Won & Active) from Challenges module
            const chApi = window.HabitFlow.Challenges; if (chApi && chApi.data) { (chApi.data.completed || []).forEach(win => { const dStr = win.completedAt ? Utils.formatDate(new Date(win.completedAt)) : Utils.formatDate(today); events.push({ id: `win_${win.id}`,
                        type: 'challenge',
                        dateStr: dStr,
                        order: 7,
                        title: `Challenge Won: ${win.title}`,
                        detail: `Finished ${win.finalScore || 'all targets'} (${win.tag || 'Challenge Mode'}).`,
                        badge: 'Victory'
                    });
                });

                (chApi.data.active || []).forEach(act => {
                    events.push({
                        id: `start_${act.id}`, type: 'challenge', dateStr: act.startDate || Utils.formatDate(today), order: 6, title: `Entered ${act.title}`,
                        detail: `Committed to ${act.target} ${act.unit} (${act.tag || 'Challenge'}).`,
                        badge: 'Active Sprint'
                    });
                });
            }

            // 5. Logged Adaptive Coach Moments
            this.coachEvents.forEach(ce => {
                events.push({
                    id: ce.id,
                    type: 'coach',
                    dateStr: ce.dateStr,
                    order: 8,
                    title: ce.title,
                    detail: ce.detail,
                    badge: ce.meta || 'Coach'
                });
            });

            // 6. Live Coach Snapshot (if no explicit coach actions logged yet, surface active coaching signal)
            if (this.coachEvents.length === 0 && window.HabitFlow.Coach) {
                const report = window.HabitFlow.Coach.buildCoachingReport();
                if (report && State.habits.length > 0) {
                    events.push({
                        id: 'coach_live_now',
                        type: 'coach',
                        dateStr: Utils.formatDate(today),
                        order: 9,
                        title: `Coach Focus: ${report.headline}`,
                        detail: report.subtext,
                        badge: 'Live Insight'
                    });
                }
            }

            // Sort
            events.sort((a, b) => {
                if (a.dateStr !== b.dateStr) {
                    return this.prefs.sort === 'asc'
                        ? a.dateStr.localeCompare(b.dateStr)
                        : b.dateStr.localeCompare(a.dateStr);
                }
                return this.prefs.sort === 'asc' ? (a.order - b.order) : (b.order - a.order);
            });

            const journeyDays = Math.max(1, Math.round((today - startDate) / (1000 * 60 * 60 * 24)) + 1);
            return { events, startDate, journeyDays, totalReps, globalBestStreak, totalSweeps };
        },

        // ========================================
        // DOM Injection (Sidebar, Page, Quick Actions, Infographic Modal)
        // ========================================
        injectShell() {
            // 1. Sidebar Nav Item
            const navLinks = document.querySelector('.sidebar .nav-links');
            if (navLinks && !navLinks.querySelector('[data-page="timeline"]')) {
                const li = document.createElement('li');
                li.setAttribute('role', 'none');
                li.innerHTML = `
                    <button class="nav-link" data-page="timeline" role="menuitem" aria-selected="false">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="9"/>
                            <polyline points="12 7 12 12 15 15"/>
                        </svg>
                        <span>Timeline</span>
                    </button>
                `;
                navLinks.appendChild(li);
            }

            // 2. Quick Actions Card on Home
            const quickActions = document.querySelector('#page-home .quick-actions');
            if (quickActions && !quickActions.querySelector('[data-page="timeline"]')) {
                const btn = document.createElement('button');
                btn.className = 'action-card';
                btn.dataset.page = 'timeline';
                btn.innerHTML = `
                    <div class="action-icon">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="9"/>
                            <polyline points="12 7 12 12 15 15"/>
                        </svg>
                    </div>
                    <span>Timeline</span>
                `;
                quickActions.appendChild(btn);
            }

            // 3. Dedicated Timeline Page Section
            const mainEl = document.querySelector('main.main');
            if (mainEl && !document.getElementById('page-timeline')) {
                const section = document.createElement('section');
                section.className = 'page';
                section.id = 'page-timeline';
                section.setAttribute('role', 'region');
                section.setAttribute('aria-label', 'Habit Journey Timeline');
                mainEl.appendChild(section);
            }

            // 4. Infographic Export Modal
            if (!document.getElementById('infographic-modal')) {
                const dialog = document.createElement('dialog');
                dialog.id = 'infographic-modal';
                dialog.className = 'modal share-modal';
                dialog.setAttribute('role', 'dialog');
                dialog.setAttribute('aria-modal', 'true');
                dialog.setAttribute('aria-labelledby', 'infographic-modal-title');
                dialog.innerHTML = `
                    <div class="modal-content">
                        <header class="modal-header">
                            <h2 id="infographic-modal-title">Export Progress Infographic</h2>
                            <button type="button" class="modal-close" id="infographic-modal-close" aria-label="Close">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <line x1="18" y1="6" x2="6" y2="18"/>
                                    <line x1="6" y1="6" x2="18" y2="18"/>
                                </svg>
                            </button>
                        </header>
                        <div class="modal-body share-modal-body">
                            <div class="share-preview-stage infographic-preview-stage">
                                <canvas id="infographic-canvas"></canvas>
                            </div>
                            <div class="share-controls">
                                <div class="share-control-grid">
                                    <div class="share-control-group">
                                        <label>Theme</label>
                                        <div class="share-pill-group" id="info-theme-pills">
                                            <button type="button" class="share-pill" data-info-theme="dark">Dark</button>
                                            <button type="button" class="share-pill" data-info-theme="light">Light</button>
                                        </div>
                                    </div>
                                    <div class="share-control-group">
                                        <label>Layout</label>
                                        <div class="share-pill-group" id="info-format-pills">
                                            <button type="button" class="share-pill" data-info-format="poster">Poster 9:16</button>
                                            <button type="button" class="share-pill" data-info-format="feed">Feed 4:5</button>
                                        </div>
                                    </div>
                                </div>
                                <div class="share-control-row">
                                    <label for="info-handle-input">Footer Signature (optional)</label>
                                    <input type="text" id="info-handle-input" maxlength="32" placeholder="@yourhandle">
                                </div>
                            </div>
                        </div>
                        <footer class="modal-footer share-modal-footer">
                            <button type="button" class="btn btn-secondary" id="info-copy-btn">Copy PNG</button>
                            <button type="button" class="btn btn-primary" id="info-download-btn">Download Infographic</button>
                        </footer>
                    </div>
                `;
                document.body.appendChild(dialog);
                this.bindInfographicModalEvents(dialog);
            }
        },

        // ========================================
        // Render: Scrollable Timeline Page
        // ========================================
        renderPage() {
            const page = document.getElementById('page-timeline');
            if (!page) return;

            const journey = this.buildTimelineEvents();
            const stats = Statistics.getOverallStats();
            const filtered = this.prefs.filter === 'all'
                ? journey.events
                : journey.events.filter(e => e.type === this.prefs.filter);

            const filters = [
                { id: 'all', label: `All (${journey.events.length})` },
                { id: 'milestone', label: 'Milestones' },
                { id: 'streak', label: 'Streaks' },
                { id: 'challenge', label: 'Challenges' },
                { id: 'coach', label: 'Coach' }
            ];

            const filterPillsHtml = filters.map(f => `
                <button type="button" class="tl-filter-pill ${this.prefs.filter === f.id ? 'active' : ''}" data-tl-filter="${f.id}">
                    ${f.label}
                </button>
            `).join('');

            const timelineItemsHtml = filtered.length > 0
                ? filtered.map(ev => {
                    const d = new Date(ev.dateStr + 'T00:00:00');
                    const dayNum = Math.max(1, Math.round((d - journey.startDate) / (1000 * 60 * 60 * 24)) + 1);
                    return `
                        <article class="tl-item tl-item--${ev.type}">
                            <div class="tl-node" aria-hidden="true"></div>
                            <div class="tl-card">
                                <div class="tl-card-top">
                                    <span class="tl-date">${Utils.formatShortDate(d)},${d.getFullYear()} \u2022 Day ${dayNum}</span>
                                    <span class="tl-badge tl-badge--${ev.type}">${Utils.escapeHtml(ev.badge)}</span>
                                </div>
                                <h3 class="tl-title">${Utils.escapeHtml(ev.title)}</h3>
                                <p class="tl-detail">${Utils.escapeHtml(ev.detail)}</p>
                            </div>
                        </article>
                    `;
                }).join('')
                : `
                    <div class="tl-empty">
                        <p>No ${this.prefs.filter === 'all' ? 'journey' : this.prefs.filter} moments recorded yet. Keep checking in daily and they will appear here automatically.</p>
                    </div>
                `;

            page.innerHTML = `
                <header class="page-header ch-page-header">
                    <div>
                        <h1>Habit Timeline</h1>
                        <p>Your consistency journey from Day One — milestones, streaks, challenges &amp; coaching moments</p>
                    </div>
                    <button type="button" class="btn btn-primary" id="tl-export-infographic-btn">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                            <polyline points="7 10 12 15 17 10"/>
                            <line x1="12" y1="15" x2="12" y2="3"/>
                        </svg>
                        <span>Export Infographic</span>
                    </button>
                </header>

                <div class="tl-stats-strip">
                    <div class="tl-stat">
                        <span class="tl-stat-val">${journey.journeyDays}</span>
                        <span class="tl-stat-lbl">Journey Days</span>
                    </div>
                    <div class="tl-stat">
                        <span class="tl-stat-val">${journey.totalReps}</span>
                        <span class="tl-stat-lbl">Total Reps</span>
                    </div>
                    <div class="tl-stat">
                        <span class="tl-stat-val">${Math.max(stats.currentStreak, stats.bestStreak)}d</span>
                        <span class="tl-stat-lbl">Best Streak</span>
                    </div>
                    <div class="tl-stat">
                        <span class="tl-stat-val">${journey.events.length}</span>
                        <span class="tl-stat-lbl">Moments</span>
                    </div>
                </div>

                <div class="tl-toolbar">
                    <div class="tl-filters">${filterPillsHtml}</div>
                    <button type="button" class="btn btn-secondary btn-sm" id="tl-sort-toggle">
                        ${this.prefs.sort === 'desc' ? 'Newest First \u2193' : 'Day One First \u2191'}
                    </button>
                </div>

                <div class="tl-scroll-shell">
                    <div class="tl-rail">
                        ${timelineItemsHtml}
                    </div>
                </div>
            `;

            // Bind Timeline Controls
            page.querySelector('#tl-export-infographic-btn')?.addEventListener('click', () => {
                this.openInfographicModal();
            });

            page.querySelectorAll('[data-tl-filter]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.prefs.filter = btn.dataset.tlFilter;
                    this.savePrefs();
                    this.renderPage();
                });
            });

            page.querySelector('#tl-sort-toggle')?.addEventListener('click', () => {
                this.prefs.sort = this.prefs.sort === 'desc' ? 'asc' : 'desc';
                this.savePrefs();
                this.renderPage();
            });
        },

        // Add subtle Timeline button in Insights header alongside Challenges & Share
        renderInsightsTimelineButton() {
            const bar = document.getElementById('insights-share-bar');
            if (!bar || bar.querySelector('#insights-go-timeline')) return;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.id = 'insights-go-timeline';
            btn.className = 'btn btn-secondary btn-sm';
            btn.textContent = 'Habit Timeline';
            btn.addEventListener('click', () => UI.navigateTo('timeline'));
            bar.insertBefore(btn, bar.firstChild);
        },

        // ========================================
        // Stylized Progress Infographic Exporter
        // ========================================
        bindInfographicModalEvents(dialog) {
            dialog.querySelector('#infographic-modal-close')?.addEventListener('click', () => dialog.close());
            dialog.addEventListener('click', (e) => {
                if (e.target === dialog) dialog.close();
            });

            dialog.querySelectorAll('[data-info-theme]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.prefs.theme = btn.dataset.infoTheme;
                    this.savePrefs();
                    this.syncInfographicControls(dialog);
                    this.drawInfographic();
                });
            });

            dialog.querySelectorAll('[data-info-format]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.prefs.format = btn.dataset.infoFormat;
                    this.savePrefs();
                    this.syncInfographicControls(dialog);
                    this.drawInfographic();
                });
            });

            const handleInput = dialog.querySelector('#info-handle-input');
            handleInput?.addEventListener('input', () => {
                this.prefs.handle = handleInput.value.trim();
                this.savePrefs();
                this.drawInfographic();
            });

            dialog.querySelector('#info-download-btn')?.addEventListener('click', () => this.downloadInfographic());
            dialog.querySelector('#info-copy-btn')?.addEventListener('click', () => this.copyInfographic());
        },

        syncInfographicControls(dialog) {
            dialog.querySelectorAll('[data-info-theme]').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.infoTheme === this.prefs.theme);
            });
            dialog.querySelectorAll('[data-info-format]').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.infoFormat === this.prefs.format);
            });
            const handleInput = dialog.querySelector('#info-handle-input');
            if (handleInput) handleInput.value = this.prefs.handle || '';
        },

        openInfographicModal() {
            const dialog = document.getElementById('infographic-modal');
            if (!dialog) return;
            this.syncInfographicControls(dialog);
            dialog.showModal();
            this.drawInfographic();
        },

        roundRect(ctx, x, y, w, h, r) {
            const radius = Math.min(r, w / 2, h / 2);
            ctx.beginPath();
            ctx.moveTo(x + radius, y);
            ctx.lineTo(x + w - radius, y);
            ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
            ctx.lineTo(x + w, y + h - radius);
            ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
            ctx.lineTo(x + radius, y + h);
            ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
            ctx.lineTo(x, y + radius);
            ctx.quadraticCurveTo(x, y, x + radius, y);
            ctx.closePath();
        },

        drawInfinity(ctx, x, y, size, color) {
            ctx.save();
            const scale = size / 24;
            ctx.translate(x, y);
            ctx.scale(scale, scale);
            ctx.beginPath();
            ctx.moveTo(17.5, 7.5);
            ctx.bezierCurveTo(22.5, 7.5, 22.5, 16.5, 17.5, 16.5);
            ctx.bezierCurveTo(13.5, 16.5, 10.5, 7.5, 6.5, 7.5);
            ctx.bezierCurveTo(1.5, 7.5, 1.5, 16.5, 6.5, 16.5);
            ctx.bezierCurveTo(10.5, 16.5, 13.5, 7.5, 17.5, 7.5);
            ctx.closePath();
            ctx.strokeStyle = color;
            ctx.lineWidth = 2.3;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.restore();
        },

        pickCuratedHighlights(allEvents, maxItems) {
            // Always prioritize chronological diversity: Day 1 + top streaks + challenges + coach moments
            const chrono = [...allEvents].sort((a, b) =>
                a.dateStr !== b.dateStr ? a.dateStr.localeCompare(b.dateStr) : a.order - b.order
            );
            if (chrono.length <= maxItems) return chrono;

            const chosen = [];
            const seen = new Set();
            const add = ev => {
                if (ev && !seen.has(ev.id) && chosen.length < maxItems) {
                    seen.add(ev.id);
                    chosen.push(ev);
                }
            };

            // 1. Day One
            add(chrono[0]);
            // 2. Most recent challenge win
            add([...chrono].reverse().find(e => e.type === 'challenge'));
            // 3. Highest streak event
            add([...chrono].reverse().find(e => e.type === 'streak'));
            // 4. Most recent coaching moment
            add([...chrono].reverse().find(e => e.type === 'coach'));
            // 5. Fill remaining slots with latest events
            [...chrono].reverse().forEach(e => add(e));

            return chosen.sort((a, b) =>
                a.dateStr !== b.dateStr ? a.dateStr.localeCompare(b.dateStr) : a.order - b.order
            );
        },

        drawInfographic() {
            const canvas = document.getElementById('infographic-canvas');
            if (!canvas) return;

            const isPoster = this.prefs.format !== 'feed';
            const isDark = this.prefs.theme !== 'light';
            const W = 1080;
            const H = isPoster ? 1920 : 1350;
            canvas.width = W;
            canvas.height = H;
            const ctx = canvas.getContext('2d');

            const pal = isDark
                ? {
                    bg: '#0C0E12',
                    panel: '#14171D',
                    panelAlt: '#1B1F27',
                    border: '#262C36',
                    text: '#F9FAFB',
                    muted: '#9CA3AF',
                    subtle: '#6B7280',
                    dot: 'rgba(255,255,255,0.045)',
                    badgeBg: '#FFFFFF',
                    badgeInk: '#0C0E12',
                    barEmpty: '#222730',
                    barFill: '#F9FAFB',
                    teal: '#14B8A6',
                    amber: '#EAB308'
                }
                : {
                    bg: '#F8F9FA',
                    panel: '#FFFFFF',
                    panelAlt: '#F3F4F6',
                    border: '#E5E7EB',
                    text: '#111827',
                    muted: '#6B7280',
                    subtle: '#9CA3AF',
                    dot: 'rgba(17,24,39,0.045)',
                    badgeBg: '#111111',
                    badgeInk: '#FFFFFF',
                    barEmpty: '#E5E7EB',
                    barFill: '#111111',
                    teal: '#14B8A6',
                    amber: '#D97706'
                };

            const journey = this.buildTimelineEvents();
            const stats = Statistics.getOverallStats();
            const consistency = Statistics.getConsistencyScore();
            const chApi = window.HabitFlow.Challenges;
            const challengeWins = chApi?.data?.completed?.length || 0;
            const unlockedBadges = chApi ? chApi.computeBadges().filter(b => b.unlocked).length : 0;

            // Background + minimal dot grid
            ctx.fillStyle = pal.bg;
            ctx.fillRect(0, 0, W, H);
            ctx.fillStyle = pal.dot;
            for (let gx = 36; gx < W; gx += 36) {
                for (let gy = 36; gy < H; gy += 36) {
                    ctx.beginPath();
                    ctx.arc(gx, gy, 1.4, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            const pad = 64;
            const innerW = W - pad * 2;
            const fontSans = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

            // Outer frame
            this.roundRect(ctx, pad, pad, innerW, H - pad * 2, 36);
            ctx.fillStyle = pal.panel;
            ctx.fill();
            ctx.strokeStyle = pal.border;
            ctx.lineWidth = 2;
            ctx.stroke();

            const x0 = pad + 56;
            const contentW = innerW - 112;
            let y = pad + 56;

            // 1. Header Brand Bar
            const logoSz = 56;
            this.roundRect(ctx, x0, y, logoSz, logoSz, 14);
            ctx.fillStyle = pal.badgeBg;
            ctx.fill();
            this.drawInfinity(ctx, x0 + logoSz * 0.16, y + logoSz * 0.16, logoSz * 0.68, pal.badgeInk);

            ctx.textBaseline = 'top';
            ctx.fillStyle = pal.text;
            ctx.font = `700 28px ${fontSans}`;
            ctx.fillText('HabitFlow', x0 + logoSz + 18, y + 4);

            ctx.fillStyle = pal.muted;
            ctx.font = `600 15px ${fontSans}`; ctx.fillText('PROGRESS INFOGRAPHIC', x0 + logoSz + 18, y + 36);  const rangeText = `${Utils.formatShortDate(journey.startDate)} \u2192 ${Utils.formatShortDate(new Date())}`; ctx.textAlign = 'right'; ctx.fillStyle = pal.muted; ctx.font = `600 18px ${fontSans}`;
            ctx.fillText(rangeText, x0 + contentW, y + 18);
            ctx.textAlign = 'left';

            y += 96;

            // 2. Hero Title
            ctx.fillStyle = pal.text;
            ctx.font = `700 ${isPoster ? 52 : 44}px ${fontSans}`;
            ctx.fillText('My Habit Journey', x0, y);
            y += isPoster ? 66 : 56;

            ctx.fillStyle = pal.muted;
            ctx.font = `400 22px ${fontSans}`; ctx.fillText( `${journey.journeyDays} days tracked \u2022 ${State.habits.length} active habit${State.habits.length === 1 ? '' : 's'} \u2022 ${challengeWins} challenge win${challengeWins === 1 ? '' : 's'}`, x0, y, contentW ); y += isPoster ? 56 : 44;  // 3. 4-Column KPI Row
            const kpiGap = 16; const kpiW = (contentW - kpiGap * 3) / 4; const kpiH = isPoster ? 132 : 114; const kpis = [ { val: `${journey.journeyDays}d`, lbl: 'JOURNEY' },
                { val: `${journey.totalReps}`, lbl: 'CHECK-INS' }, { val: `${Math.max(stats.currentStreak, stats.bestStreak)}d`, lbl: 'BEST STREAK' },
                { val: `${consistency.score}%`, lbl: 'CONSISTENCY' } ];  kpis.forEach((k, idx) => { const kx = x0 + idx * (kpiW + kpiGap); this.roundRect(ctx, kx, y, kpiW, kpiH, 18); ctx.fillStyle = pal.panelAlt; ctx.fill(); ctx.strokeStyle = pal.border; ctx.lineWidth = 1.5; ctx.stroke();  ctx.fillStyle = pal.text; ctx.font = `700 ${isPoster ? 40 : 34}px ${fontSans}`; ctx.fillText(k.val, kx + 20, y + (isPoster ? 24 : 20));  ctx.fillStyle = pal.muted; ctx.font = `600 13px ${fontSans}`;
                ctx.fillText(k.lbl, kx + 20, y + kpiH - 32);
            });

            y += kpiH + (isPoster ? 46 : 34);

            // 4. 30-Day Activity Pulse Bars
            ctx.fillStyle = pal.muted;
            ctx.font = `700 15px ${fontSans}`; ctx.fillText('LAST 30 DAYS MOMENTUM', x0, y); y += 28;  const pulseH = isPoster ? 116 : 92; this.roundRect(ctx, x0, y, contentW, pulseH, 20); ctx.fillStyle = pal.panelAlt; ctx.fill(); ctx.strokeStyle = pal.border; ctx.stroke();  const today = this.todayMidnight(); const barCount = 30; const barPadX = 24; const barPadY = 20; const availW = contentW - barPadX * 2; const availH = pulseH - barPadY * 2; const stepW = availW / barCount; const barW = Math.max(8, stepW - 8);  for (let i = 0; i < barCount; i++) { const d = Utils.addDays(today, -(barCount - 1 - i)); const scheduled = HabitLogic.getHabitsForDate(d); let done = 0; scheduled.forEach(h => { if (HabitLogic.getCompletion(h.id, d)) done++; }); const rate = scheduled.length > 0 ? done / scheduled.length : 0; const bh = Math.max(8, Math.round(rate * availH)); const bx = x0 + barPadX + i * stepW + (stepW - barW) / 2; const by = y + pulseH - barPadY - bh;  this.roundRect(ctx, bx, by, barW, bh, 4); ctx.fillStyle = rate >= 1 ? pal.teal : (rate > 0 ? pal.barFill : pal.barEmpty); ctx.fill(); }  y += pulseH + (isPoster ? 52 : 36);  // 5. Stylized Vertical Milestone Timeline Rail
            ctx.fillStyle = pal.muted; ctx.font = `700 15px ${fontSans}`;
            ctx.fillText('JOURNEY TIMELINE HIGHLIGHTS', x0, y);
            y += 34;

            const maxHighlights = isPoster ? 6 : 4;
            const highlights = this.pickCuratedHighlights(journey.events, maxHighlights);
            const rowH = isPoster ? 140 : 112;
            const railX = x0 + 18;

            if (highlights.length > 1) {
                ctx.strokeStyle = pal.border;
                ctx.lineWidth = 3;
                ctx.beginPath();
                ctx.moveTo(railX, y + 24);
                ctx.lineTo(railX, y + (highlights.length - 1) * rowH + 24);
                ctx.stroke();
            }

            const nodeColors = {
                milestone: pal.text,
                streak: pal.teal,
                challenge: pal.teal,
                coach: pal.amber
            };

            highlights.forEach((ev, idx) => {
                const ry = y + idx * rowH;
                const dotColor = nodeColors[ev.type] || pal.text;

                // Node ring
                ctx.beginPath();
                ctx.arc(railX, ry + 24, 10, 0, Math.PI * 2);
                ctx.fillStyle = pal.panel;
                ctx.fill();
                ctx.lineWidth = 3;
                ctx.strokeStyle = dotColor;
                ctx.stroke();

                ctx.beginPath();
                ctx.arc(railX, ry + 24, 4, 0, Math.PI * 2);
                ctx.fillStyle = dotColor;
                ctx.fill();

                // Event Card
                const cardX = railX + 32;
                const cardW = contentW - 50;
                const cardH = rowH - 18;
                this.roundRect(ctx, cardX, ry, cardW, cardH, 16);
                ctx.fillStyle = pal.panelAlt;
                ctx.fill();
                ctx.strokeStyle = pal.border;
                ctx.lineWidth = 1.5;
                ctx.stroke();

                const d = new Date(ev.dateStr + 'T00:00:00');
                ctx.fillStyle = pal.muted;
                ctx.font = `600 14px ${fontSans}`; ctx.fillText(`${Utils.formatShortDate(d)}, ${d.getFullYear()}`, cardX + 22, ry + 16);  // Badge label on top right
                ctx.textAlign = 'right'; ctx.fillStyle = dotColor; ctx.font = `700 13px ${fontSans}`;
                ctx.fillText((ev.badge || ev.type).toUpperCase(), cardX + cardW - 22, ry + 16);
                ctx.textAlign = 'left';

                // Title
                ctx.fillStyle = pal.text;
                ctx.font = `700 ${isPoster ? 23 : 20}px ${fontSans}`;
                ctx.fillText(ev.title, cardX + 22, ry + (isPoster ? 44 : 40), cardW - 44);

                // Detail
                ctx.fillStyle = pal.muted;
                ctx.font = `400 ${isPoster ? 17 : 15}px ${fontSans}`;
                ctx.fillText(ev.detail, cardX + 22, ry + (isPoster ? 78 : 68), cardW - 44);
            });

            // 6. Footer Bar
            const footerY = H - pad - 58;
            ctx.strokeStyle = pal.border;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(x0, footerY - 24);
            ctx.lineTo(x0 + contentW, footerY - 24);
            ctx.stroke();

            ctx.fillStyle = pal.muted;
            ctx.font = `500 18px ${fontSans}`; ctx.fillText( `${unlockedBadges} Badges Earned \u2022 ${challengeWins} Challenges Won`,
                x0,
                footerY
            );

            ctx.textAlign = 'right';
            ctx.fillStyle = pal.text;
            ctx.font = `600 20px ${fontSans}`; ctx.fillText(this.prefs.handle || 'Tracked with HabitFlow', x0 + contentW, footerY); ctx.textAlign = 'left'; },  downloadInfographic() { const canvas = document.getElementById('infographic-canvas'); if (!canvas) return; const link = document.createElement('a'); link.download = `habitflow-journey-${Utils.formatDate(new Date())}.png`;
            link.href = canvas.toDataURL('image/png');
            link.click();
            this.notify('Progress infographic downloaded!', 'success');
        },

        async copyInfographic() {
            const canvas = document.getElementById('infographic-canvas');
            if (!canvas) return;
            try {
                const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
                if (!blob || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
                    throw new Error('Clipboard unavailable');
                }
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                this.notify('Infographic copied to clipboard!', 'success');
            } catch {
                this.notify('Browser blocked clipboard copy — use Download Infographic instead.', 'neutral');
            }
        },

        notify(message, tone = 'success') {
            if (window.HabitFlow.Coach && typeof window.HabitFlow.Coach.showToast === 'function') {
                window.HabitFlow.Coach.showToast(message, tone);
            }
        }
    };

    // ========================================
    // Bootstrap & Lifecycle Hooks
    // ========================================
    Timeline.load();
    Timeline.injectShell();

    const origRenderCurrentPage = UI.renderCurrentPage.bind(UI);
    UI.renderCurrentPage = function () {
        if (State.currentPage === 'timeline') {
            Timeline.renderPage();
        } else {
            origRenderCurrentPage();
        }
    };

    const origRenderInsights = UI.renderInsights.bind(UI);
    UI.renderInsights = function () {
        origRenderInsights();
        Timeline.renderInsightsTimelineButton();
    };

    // Capture Adaptive Coach actions directly into the Timeline log
    if (window.HabitFlow.Coach && typeof window.HabitFlow.Coach.applyAction === 'function') {
        const origApply = window.HabitFlow.Coach.applyAction.bind(window.HabitFlow.Coach);
        window.HabitFlow.Coach.applyAction = function (actionType, habitId) {
            const habit = State.habits.find(h => h.id === habitId);
            origApply(actionType, habitId);
            if (!habit) return;

            const labels = {
                'reduce-frequency': [`Adjusted Cadence: ${habit.name}`, 'Coach eased schedule frequency to protect consistency.', 'Cadence'],
                'shift-reminder': [`Shifted Reminder: ${habit.name}`, `Moved cue time to ${habit.reminder || 'an earlier window'} for better completion.`, 'Reminder'],
                'apply-stack': [`Habit Stack Added: ${habit.name}`, 'Anchored habit to an existing daily trigger.', 'Habit Stack'],
                'upgrade-daily': [`Upgraded to Daily: ${habit.name}`, `Leveled up to a daily anchor (Level ${habit.level || 2}).`, 'Level Up'],
                'level-up-intensity': [`Unlocked Level ${habit.level || 2}:${habit.name}`, 'Increased stretch goal by +20% after strong consistency.', 'Level Up']
            };

            const entry = labels[actionType];
            if (entry) Timeline.logCoachEvent(entry[0], entry[1], entry[2]);
        };
    }

    window.HabitFlow.Timeline = Timeline;
})();