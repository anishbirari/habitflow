/**
 * HabitFlow Challenge Mode, Animated Badges & Shareable PNG Card Generator
 * Vanilla JS + HTML5 Canvas (100% offline-capable)
 */
(function () {
    if (!window.HabitFlow) return;

    const { State, HabitLogic, Statistics, UI, Utils } = window.HabitFlow;
    const CHALLENGE_STORAGE_KEY = 'habitflow_challenges_v1';

    const CATEGORIES = [
        { id: 'study', label: 'Study' },
        { id: 'code', label: 'Code' },
        { id: 'create', label: 'Create' },
        { id: 'skill', label: 'Skill' },
        { id: 'habit', label: 'Habit' }
    ];

    const CATEGORY_NORMALIZE = {
        study: 'study',
        learning: 'study',
        code: 'code',
        create: 'create',
        creative: 'create',
        skill: 'skill',
        productivity: 'skill',
        habit: 'habit',
        health: 'habit',
        mindfulness: 'habit',
        other: 'habit'
    };

    const BADGE_DEFS = [
        {
            id: 'first-rep',
            title: 'First Rep',
            desc: 'Complete your first habit check-in',
            target: 1,
            unit: 'rep',
            icon: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'
        },
        {
            id: 'streak-3',
            title: '3-Day Spark',
            desc: 'Reach a 3-day streak on any habit',
            target: 3,
            unit: 'days',
            icon: '<path d="M12 2c1.5 3.5 5 5.5 5 10a5 5 0 1 1-10 0c0-2.2 1-4 2.5-5.5C9.5 8.5 11 9.5 12 9.5c0-2.5-.5-5 0-7.5z"/>'
        },
        {
            id: 'streak-7',
            title: '7-Day Iron',
            desc: 'Maintain a 7-day consecutive streak',
            target: 7,
            unit: 'days',
            icon: '<path d="M12 2L4 5v6c0 5.5 3.5 10.5 8 11 4.5-.5 8-5.5 8-11V5l-8-3z"/><polyline points="9 12 11 14 15 10"/>'
        },
        {
            id: 'streak-14',
            title: '14-Day Forge',
            desc: 'Lock in a 14-day consecutive streak',
            target: 14,
            unit: 'days',
            icon: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>'
        },
        {
            id: 'streak-30',
            title: '30-Day Legend',
            desc: 'Build an unstoppable 30-day streak',
            target: 30,
            unit: 'days',
            icon: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>'
        },
        {
            id: 'perfect-day',
            title: 'Daily Sweep',
            desc: 'Complete 100% of scheduled habits in a day',
            target: 1,
            unit: 'sweep',
            icon: '<circle cx="12" cy="12" r="9"/><polyline points="8.5 12.5 11 15 16 9.5"/>'
        },
        {
            id: 'weekend-lock',
            title: 'Weekend Lock',
            desc: 'Finish both Saturday & Sunday at 100%',
            target: 2,
            unit: 'days',
            icon: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/><polyline points="9 16 11 18 15 14"/>'
        },
        {
            id: 'challenge-win',
            title: 'Challenge Champ',
            desc: 'Win any Challenge Mode sprint',
            target: 1,
            unit: 'win',
            icon: '<circle cx="12" cy="8" r="6"/><path d="M15.477 12.89L17 22l-5-3-5 3 1.523-9.11"/>'
        }
    ];

    const Challenges = {
        data: {
            active: [],
            completed: [],
            unlockedBadges: {},
            selectedCategory: 'study',
            sharePrefs: {
                theme: 'dark',
                ratio: 'post',
                handle: ''
            }
        },
        newlyUnlockedBadges: new Set(),
        shareContext: null,

        // ========================================
        // Persistence
        // ========================================
        load() {
            try {
                const raw = JSON.parse(localStorage.getItem(CHALLENGE_STORAGE_KEY) || '{}');
                this.data.active = Array.isArray(raw.active) ? raw.active : [];
                this.data.completed = Array.isArray(raw.completed) ? raw.completed : [];
                this.data.unlockedBadges = raw.unlockedBadges && typeof raw.unlockedBadges === 'object' ? raw.unlockedBadges : {};
                this.data.selectedCategory = raw.selectedCategory || 'study';
                this.data.sharePrefs = {
                    theme: raw.sharePrefs?.theme || 'dark',
                    ratio: raw.sharePrefs?.ratio || 'post',
                    handle: raw.sharePrefs?.handle || ''
                };
            } catch (e) {
                console.error('Failed to load challenge state:', e);
            }
        },

        save() {
            try {
                localStorage.setItem(CHALLENGE_STORAGE_KEY, JSON.stringify(this.data));
            } catch (e) {
                console.error('Failed to save challenge state:', e);
            }
        },

        // ========================================
        // Date & Metric Helpers
        // ========================================
        todayMidnight() {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            return d;
        },

        normalizeCategory(cat) {
            return CATEGORY_NORMALIZE[cat] || 'habit';
        },

        getCategoryLabel(catId) {
            const found = CATEGORIES.find(c => c.id === catId);
            return found ? found.label : 'Habit';
        },

        getWeekendWindow(baseDate) {
            const d = new Date(baseDate);
            d.setHours(0, 0, 0, 0);
            const dow = d.getDay();
            let sat, sun;
            if (dow === 0) {
                sat = Utils.addDays(d, -1);
                sun = d;
            } else if (dow === 6) {
                sat = d;
                sun = Utils.addDays(d, 1);
            } else {
                sat = Utils.addDays(d, 6 - dow);
                sun = Utils.addDays(d, 7 - dow);
            }
            return { sat, sun };
        },

        getTotalCompletionsCount() {
            let count = 0;
            Object.values(State.completions).forEach(dayMap => {
                if (!dayMap) return;
                Object.values(dayMap).forEach(val => {
                    if (val === true) count++;
                });
            });
            return count;
        },

        hasPerfectDayInHistory() {
            let sweeps = 0;
            const today = this.todayMidnight();
            for (let i = 0; i < 60; i++) {
                const d = Utils.addDays(today, -i);
                const scheduled = HabitLogic.getHabitsForDate(d);
                if (scheduled.length === 0) continue;
                const allDone = scheduled.every(h => HabitLogic.getCompletion(h.id, d));
                if (allDone) sweeps++;
            }
            return sweeps;
        },

        getBestWeekendLockProgress() {
            const today = this.todayMidnight();
            const { sat, sun } = this.getWeekendWindow(today);
            let best = 0;

            // Check current/most recent 4 weekends
            for (let w = 0; w < 4; w++) {
                const checkSat = Utils.addDays(sat, -w * 7);
                const checkSun = Utils.addDays(sun, -w * 7);
                let hits = 0;
                [checkSat, checkSun].forEach(day => {
                    if (day > today) return;
                    const scheduled = HabitLogic.getHabitsForDate(day);
                    if (scheduled.length > 0 && scheduled.every(h => HabitLogic.getCompletion(h.id, day))) {
                        hits++;
                    }
                });
                if (hits > best) best = hits;
            }
            return best;
        },

        // ========================================
        // Challenge Definitions & Progress Engine
        // ========================================
        getChallengeTemplates() {
            const catId = this.data.selectedCategory;
            const catLabel = this.getCategoryLabel(catId);
            const catHabits = State.habits.filter(h => h.active && this.normalizeCategory(h.category) === catId);

            return [
                {
                    type: 'streak-7',
                    title: '7-Day Streak Challenge',
                    tag: 'Streak',
                    target: 7,
                    unit: 'days',
                    desc: 'Build a 7-day consecutive streak on any active habit without breaking the chain.'
                },
                {
                    type: 'weekend-intensive',
                    title: 'Weekend Intensive',
                    tag: 'Weekend',
                    target: 2,
                    unit: 'days',
                    desc: 'Conquer weekend drop-offs by hitting 100% of scheduled habits on both Saturday and Sunday.'
                },
                {
                    type: 'category-sprint',
                    title: `${catLabel} 5-Day Sprint`,
                    tag: `Category \u2022 ${catLabel}`,
                    category: catId,
                    target: 5,
                    unit: 'days',
                    habitCount: catHabits.length,
                    desc: `Complete your ${catLabel} habits on 5 days within a 7-day window to deepen focus.`
                },
                {
                    type: 'consistency-14',
                    title: '14-Day Consistency Sprint',
                    tag: 'Endurance',
                    target: 10,
                    unit: 'days',
                    desc: 'Hit at least 80% daily completion on 10 out of 14 days to cement lasting discipline.'
                }
            ];
        },

        startChallenge(type, category = null) {
            const existing = this.data.active.find(c =>
                c.type === type && (type !== 'category-sprint' || c.category === category)
            );
            if (existing) {
                this.notify('This challenge is already active!', 'neutral');
                return;
            }

            const today = this.todayMidnight();
            const startStr = Utils.formatDate(today);
            let challenge;

            if (type === 'streak-7') {
                challenge = {
                    id: 'ch_' + Utils.generateId(),
                    type: 'streak-7',
                    title: '7-Day Streak Challenge',
                    tag: 'Streak',
                    target: 7,
                    unit: 'days',
                    startDate: startStr,
                    endDate: Utils.formatDate(Utils.addDays(today, 13))
                };
            } else if (type === 'weekend-intensive') {
                const { sat, sun } = this.getWeekendWindow(today);
                challenge = {
                    id: 'ch_' + Utils.generateId(),
                    type: 'weekend-intensive',
                    title: 'Weekend Intensive',
                    tag: 'Weekend',
                    target: 2,
                    unit: 'days',
                    startDate: Utils.formatDate(sat),
                    endDate: Utils.formatDate(sun)
                };
            } else if (type === 'category-sprint') {
                const catId = category || this.data.selectedCategory || 'study';
                const catLabel = this.getCategoryLabel(catId);
                challenge = {
                    id: 'ch_' + Utils.generateId(),
                    type: 'category-sprint',
                    category: catId,
                    title: `${catLabel} 5-Day Sprint`,
                    tag: `Category \u2022 ${catLabel}`,
                    target: 5,
                    unit: 'days',
                    startDate: startStr,
                    endDate: Utils.formatDate(Utils.addDays(today, 6))
                };
            } else if (type === 'consistency-14') {
                challenge = {
                    id: 'ch_' + Utils.generateId(),
                    type: 'consistency-14',
                    title: '14-Day Consistency Sprint',
                    tag: 'Endurance',
                    target: 10,
                    unit: 'days',
                    startDate: startStr,
                    endDate: Utils.formatDate(Utils.addDays(today, 13))
                };
            }

            if (!challenge) return;
            this.data.active.unshift(challenge);
            this.save();
            this.evaluateProgressAndBadges(true);
            UI.renderCurrentPage();
            this.notify(`Started "${challenge.title}"! Lock it in.`, 'success');
        },

        abandonChallenge(challengeId) {
            this.data.active = this.data.active.filter(c => c.id !== challengeId);
            this.save();
            UI.renderCurrentPage();
            this.notify('Challenge removed.', 'neutral');
        },

        computeChallengeProgress(ch) {
            const today = this.todayMidnight();
            const start = new Date(ch.startDate + 'T00:00:00');
            const end = new Date(ch.endDate + 'T00:00:00');

            if (ch.type === 'streak-7') {
                let bestCurrent = 0;
                State.habits.forEach(h => {
                    if (!h.active) return;
                    const s = HabitLogic.calculateStreak(h.id);
                    if (s > bestCurrent) bestCurrent = s;
                });
                const current = Math.min(ch.target, bestCurrent);
                return {
                    current,
                    target: ch.target,
                    percent: Math.round((current / ch.target) * 100),
                    subtitle: current >= ch.target
                        ? '7-day streak locked in!'
                        : `${ch.target - current} more consecutive day${ch.target - current === 1 ? '' : 's'} to win`
                };
            }

            if (ch.type === 'weekend-intensive') {
                const days = [start, end];
                let completed = 0;
                days.forEach(d => {
                    if (d > today) return;
                    const scheduled = HabitLogic.getHabitsForDate(d);
                    if (scheduled.length > 0 && scheduled.every(h => HabitLogic.getCompletion(h.id, d))) {
                        completed++;
                    }
                });
                return {
                    current: completed,
                    target: 2,
                    percent: Math.round((completed / 2) * 100),
                    subtitle: `${Utils.formatShortDate(start)} & ${Utils.formatShortDate(end)} \u2022 ${completed}/2 days at 100%`
                };
            }

            if (ch.type === 'category-sprint') {
                const catHabits = State.habits.filter(h =>
                    h.active && this.normalizeCategory(h.category) === ch.category
                );
                let hits = 0;
                // Count rolling last 7 days or challenge window (whichever is wider up to 7d)
                const windowStart = start < Utils.addDays(today, -6) ? start : Utils.addDays(today, -6);
                let cursor = new Date(windowStart);
                while (cursor <= today && cursor <= end) {
                    const scheduled = catHabits.filter(h => HabitLogic.isHabitActiveOnDate(h, cursor));
                    if (scheduled.length > 0 && scheduled.every(h => HabitLogic.getCompletion(h.id, cursor))) {
                        hits++;
                    }
                    cursor = Utils.addDays(cursor, 1);
                }
                const current = Math.min(ch.target, hits);
                return {
                    current,
                    target: ch.target,
                    percent: Math.round((current / ch.target) * 100),
                    subtitle: catHabits.length === 0
                        ? `Add a ${this.getCategoryLabel(ch.category)} habit to track progress`
                        : `${current}/${ch.target} full ${this.getCategoryLabel(ch.category)} days completed`
                };
            }

            if (ch.type === 'consistency-14') {
                let hits = 0;
                const windowStart = Utils.addDays(today, -13);
                let cursor = new Date(windowStart);
                while (cursor <= today) {
                    const scheduled = HabitLogic.getHabitsForDate(cursor);
                    if (scheduled.length > 0) {
                        const done = scheduled.filter(h => HabitLogic.getCompletion(h.id, cursor)).length;
                        if (done / scheduled.length >= 0.8) hits++;
                    }
                    cursor = Utils.addDays(cursor, 1);
                }
                const current = Math.min(ch.target, hits);
                return {
                    current,
                    target: ch.target,
                    percent: Math.round((current / ch.target) * 100),
                    subtitle: `${current}/${ch.target} high-consistency days (\u226580%)`
                };
            }

            return { current: 0, target: ch.target || 1, percent: 0, subtitle: '' };
        },

        // ========================================
        // Badges Evaluation Engine
        // ========================================
        computeBadges() {
            const stats = Statistics.getOverallStats();
            const bestOverallStreak = Math.max(stats.currentStreak, stats.bestStreak);
            const totalReps = this.getTotalCompletionsCount();
            const perfectDays = this.hasPerfectDayInHistory();
            const weekendProgress = this.getBestWeekendLockProgress();
            const challengeWins = this.data.completed.length;

            const progressMap = {
                'first-rep': Math.min(1, totalReps),
                'streak-3': Math.min(3, bestOverallStreak),
                'streak-7': Math.min(7, bestOverallStreak),
                'streak-14': Math.min(14, bestOverallStreak),
                'streak-30': Math.min(30, bestOverallStreak),
                'perfect-day': Math.min(1, perfectDays),
                'weekend-lock': Math.min(2, Math.max(weekendProgress, this.data.completed.some(c => c.type === 'weekend-intensive') ? 2 : 0)),
                'challenge-win': Math.min(1, challengeWins)
            };

            return BADGE_DEFS.map(def => {
                const current = progressMap[def.id] || 0;
                const earnedNow = current >= def.target;
                const unlockedAt = this.data.unlockedBadges[def.id] || null;
                return {
                    ...def,
                    current,
                    unlocked: earnedNow || Boolean(unlockedAt),
                    unlockedAt,
                    percent: Math.min(100, Math.round((current / def.target) * 100))
                };
            });
        },

        evaluateProgressAndBadges(announce = false) {
            let changed = false;
            const remainingActive = [];

            // 1. Check active challenge wins
            this.data.active.forEach(ch => {
                const prog = this.computeChallengeProgress(ch);
                if (prog.current >= prog.target) {
                    const won = {
                        ...ch,
                        completedAt: new Date().toISOString(),
                        finalScore: `${prog.current}/${prog.target} ${ch.unit}`
                    };
                    this.data.completed.unshift(won);
                    changed = true;
                    if (announce) {
                        this.notify(`Challenge Won: "${ch.title}"! Share your victory card.`, 'success');
                    }
                } else {
                    remainingActive.push(ch);
                }
            });

            if (remainingActive.length !== this.data.active.length) {
                this.data.active = remainingActive;
            }

            // 2. Check badge unlocks
            const badges = this.computeBadges();
            badges.forEach(b => {
                if (b.unlocked && !this.data.unlockedBadges[b.id]) {
                    this.data.unlockedBadges[b.id] = new Date().toISOString();
                    this.newlyUnlockedBadges.add(b.id);
                    changed = true;
                    if (announce) {
                        this.notify(`Badge Unlocked: "${b.title}"!`, 'success');
                    }
                }
            });

            if (changed) this.save();
            return badges;
        },

        notify(message, tone = 'success') {
            if (window.HabitFlow.Coach && typeof window.HabitFlow.Coach.showToast === 'function') {
                window.HabitFlow.Coach.showToast(message, tone);
                return;
            }
            let toast = document.getElementById('coach-toast');
            if (!toast) {
                toast = document.createElement('div');
                toast.id = 'coach-toast';
                toast.className = 'coach-toast';
                document.body.appendChild(toast);
            }
            toast.className = `coach-toast coach-toast--${tone} visible`;
            toast.innerHTML = `<span class="coach-toast-dot"></span><span class="coach-toast-text">${Utils.escapeHtml(message)}</span>`;
            clearTimeout(this._toastTimer);
            this._toastTimer = setTimeout(() => toast.classList.remove('visible'), 4200);
        },

        // ========================================
        // DOM Injection (Sidebar, Page, Quick Actions, Share Modal)
        // ========================================
        injectShell() {
            // 1. Sidebar Nav Item
            const navLinks = document.querySelector('.sidebar .nav-links');
            if (navLinks && !navLinks.querySelector('[data-page="challenges"]')) {
                const li = document.createElement('li');
                li.setAttribute('role', 'none');
                li.innerHTML = `
                    <button class="nav-link" data-page="challenges" role="menuitem" aria-selected="false">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/>
                            <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/>
                            <path d="M4 22h16"/>
                            <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>
                        </svg>
                        <span>Challenges</span>
                    </button>
                `;
                navLinks.appendChild(li);
            }

            // 2. Quick Actions Card on Home
            const quickActions = document.querySelector('#page-home .quick-actions');
            if (quickActions && !quickActions.querySelector('[data-page="challenges"]')) {
                const btn = document.createElement('button');
                btn.className = 'action-card';
                btn.dataset.page = 'challenges';
                btn.innerHTML = `
                    <div class="action-icon">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/>
                            <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/>
                            <path d="M4 22h16"/>
                            <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>
                        </svg>
                    </div>
                    <span>Challenges</span>
                `;
                quickActions.appendChild(btn);
            }

            // 3. Dedicated Challenges & Badges Page Section
            const mainEl = document.querySelector('main.main');
            if (mainEl && !document.getElementById('page-challenges')) {
                const section = document.createElement('section');
                section.className = 'page';
                section.id = 'page-challenges';
                section.setAttribute('role', 'region');
                section.setAttribute('aria-label', 'Challenges and Achievements');
                mainEl.appendChild(section);
            }

            // 4. Shareable PNG Card Modal
            if (!document.getElementById('share-card-modal')) {
                const dialog = document.createElement('dialog');
                dialog.id = 'share-card-modal';
                dialog.className = 'modal share-modal';
                dialog.setAttribute('role', 'dialog');
                dialog.setAttribute('aria-modal', 'true');
                dialog.setAttribute('aria-labelledby', 'share-modal-title');
                dialog.innerHTML = `
                    <div class="modal-content">
                        <header class="modal-header">
                            <h2 id="share-modal-title">Share Achievement Card</h2>
                            <button type="button" class="modal-close" id="share-modal-close" aria-label="Close">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                    <line x1="18" y1="6" x2="6" y2="18"/>
                                    <line x1="6" y1="6" x2="18" y2="18"/>
                                </svg>
                            </button>
                        </header>
                        <div class="modal-body share-modal-body">
                            <div class="share-preview-stage">
                                <canvas id="share-card-canvas"></canvas>
                            </div>
                            <div class="share-controls">
                                <div class="share-control-row">
                                    <label for="share-focus-select">Card Highlight</label>
                                    <select id="share-focus-select"></select>
                                </div>
                                <div class="share-control-grid">
                                    <div class="share-control-group">
                                        <label>Theme</label>
                                        <div class="share-pill-group" id="share-theme-pills">
                                            <button type="button" class="share-pill" data-theme="dark">Dark</button>
                                            <button type="button" class="share-pill" data-theme="light">Light</button>
                                        </div>
                                    </div>
                                    <div class="share-control-group">
                                        <label>Format</label>
                                        <div class="share-pill-group" id="share-ratio-pills">
                                            <button type="button" class="share-pill" data-ratio="post">16:9</button>
                                            <button type="button" class="share-pill" data-ratio="square">1:1</button>
                                            <button type="button" class="share-pill" data-ratio="story">9:16</button>
                                        </div>
                                    </div>
                                </div>
                                <div class="share-control-row">
                                    <label for="share-handle-input">Footer Tag (optional)</label>
                                    <input type="text" id="share-handle-input" maxlength="28" placeholder="@yourhandle">
                                </div>
                            </div>
                        </div>
                        <footer class="modal-footer share-modal-footer">
                            <button type="button" class="btn btn-secondary" id="share-copy-btn">Copy PNG</button>
                            <button type="button" class="btn btn-primary" id="share-download-btn">Download PNG</button>
                        </footer>
                    </div>
                `;
                document.body.appendChild(dialog);
                this.bindShareModalEvents(dialog);
            }
        },

        // ========================================
        // Render: Home Compact Strip
        // ========================================
        renderHomeWidget() {
            const pageHome = document.getElementById('page-home');
            const quickSection = pageHome?.querySelector('section[aria-labelledby="quick-actions-heading"]');
            if (!quickSection) return;

            const badges = this.evaluateProgressAndBadges(false);
            const unlockedCount = badges.filter(b => b.unlocked).length;

            let slot = document.getElementById('home-challenges-slot');
            if (!slot) {
                slot = document.createElement('section');
                slot.id = 'home-challenges-slot';
                slot.className = 'section';
                quickSection.parentNode.insertBefore(slot, quickSection);
            }

            const activeHtml = this.data.active.length > 0
                ? this.data.active.slice(0, 2).map(ch => {
                    const p = this.computeChallengeProgress(ch);
                    return `
                        <div class="home-ch-row">
                            <div class="home-ch-top">
                                <span class="home-ch-title">${Utils.escapeHtml(ch.title)}</span>
                                <span class="home-ch-metric">${p.current}/${p.target} ${ch.unit}</span>
                            </div>
                            <div class="ch-progress-track">
                                <div class="ch-progress-fill" style="width: ${p.percent}%;"></div>
                            </div>
                            <span class="home-ch-sub">${Utils.escapeHtml(p.subtitle)}</span>
                        </div>
                    `;
                }).join('')
                : `<p class="home-ch-empty">No active challenge yet. Start a 7-day streak, weekend intensive, or category sprint to push your momentum.</p>`;

            slot.innerHTML = `
                <div class="section-header">
                    <h2>Challenges &amp; Badges</h2>
                    <div class="home-ch-header-actions">
                        <button type="button" class="btn btn-secondary btn-sm" id="home-share-card-btn">Share Card</button>
                        <button type="button" class="btn btn-primary btn-sm" id="home-open-challenges-btn">Explore</button>
                    </div>
                </div>
                <article class="home-ch-card">
                    <div class="home-ch-meta-bar">
                        <span><strong>${this.data.active.length}</strong> Active</span>
                        <span><strong>${this.data.completed.length}</strong> Won</span>
                        <span><strong>${unlockedCount}/${badges.length}</strong> Badges</span>
                    </div>
                    <div class="home-ch-list">${activeHtml}</div>
                </article>
            `;

            slot.querySelector('#home-open-challenges-btn')?.addEventListener('click', () => {
                UI.navigateTo('challenges');
            });
            slot.querySelector('#home-share-card-btn')?.addEventListener('click', () => {
                this.openShareModal();
            });
        },

        // ========================================
        // Render: Insights Quick Action Banner
        // ========================================
        renderInsightsShareAction() {
            const header = document.querySelector('#page-insights .page-header');
            if (!header) return;

            let bar = document.getElementById('insights-share-bar');
            if (!bar) {
                bar = document.createElement('div');
                bar.id = 'insights-share-bar';
                bar.className = 'insights-header-actions';
                header.appendChild(bar);
            }

            const badges = this.computeBadges();
            const unlocked = badges.filter(b => b.unlocked).length;

            bar.innerHTML = `
                <button type="button" class="btn btn-secondary btn-sm" id="insights-go-challenges">Challenges &amp; Badges (${unlocked}/${badges.length})</button>
                <button type="button" class="btn btn-primary btn-sm" id="insights-open-share">Share PNG Card</button>
            `;

            bar.querySelector('#insights-go-challenges')?.addEventListener('click', () => UI.navigateTo('challenges'));
            bar.querySelector('#insights-open-share')?.addEventListener('click', () => this.openShareModal());
        },

        // ========================================
        // Render: Dedicated Challenges & Badges Page
        // ========================================
        renderPage() {
            const page = document.getElementById('page-challenges');
            if (!page) return;

            const badges = this.evaluateProgressAndBadges(false);
            const templates = this.getChallengeTemplates();
            const unlockedCount = badges.filter(b => b.unlocked).length;

            const activeCardsHtml = this.data.active.length > 0
                ? this.data.active.map(ch => {
                    const p = this.computeChallengeProgress(ch);
                    return `
                        <article class="ch-card ch-card--active">
                            <div class="ch-card-top">
                                <span class="ch-tag">${Utils.escapeHtml(ch.tag)}</span>
                                <span class="ch-count">${p.current} / ${p.target} ${ch.unit}</span>
                            </div>
                            <h3 class="ch-title">${Utils.escapeHtml(ch.title)}</h3>
                            <p class="ch-desc">${Utils.escapeHtml(p.subtitle)}</p>
                            <div class="ch-progress-track">
                                <div class="ch-progress-fill" style="width: ${p.percent}%;"></div>
                            </div>
                            <div class="ch-card-footer">
                                <span class="ch-dates">${Utils.formatShortDate(new Date(ch.startDate + 'T00:00:00'))} \u2013 ${Utils.formatShortDate(new Date(ch.endDate + 'T00:00:00'))}</span>
                                <button type="button" class="btn btn-ghost btn-sm" data-ch-abandon="${ch.id}">Leave</button>
                            </div>
                        </article>
                    `;
                }).join('')
                : `
                    <div class="ch-empty-box">
                        <p>No active challenges right now. Pick a sprint below to start tracking automatically.</p>
                    </div>
                `;

            const categoryPillsHtml = CATEGORIES.map(c => `
                <button type="button" class="ch-cat-pill ${this.data.selectedCategory === c.id ? 'active' : ''}" data-select-cat="${c.id}">
                    ${c.label}
                </button>
            `).join('');

            const templatesHtml = templates.map(tpl => {
                const alreadyActive = this.data.active.some(a =>
                    a.type === tpl.type && (tpl.type !== 'category-sprint' || a.category === tpl.category)
                );
                return `
                    <article class="ch-card">
                        <div class="ch-card-top">
                            <span class="ch-tag">${Utils.escapeHtml(tpl.tag)}</span>
                            <span class="ch-target-pill">${tpl.target} ${tpl.unit}</span>
                        </div>
                        <h3 class="ch-title">${Utils.escapeHtml(tpl.title)}</h3>
                        <p class="ch-desc">${Utils.escapeHtml(tpl.desc)}</p>
                        ${tpl.type === 'category-sprint' ? `<div class="ch-cat-pills">${categoryPillsHtml}</div>` : ''}
                        <div class="ch-card-footer">
                            ${tpl.type === 'category-sprint' && tpl.habitCount === 0
                                ? `<span class="ch-dates">0 ${this.getCategoryLabel(tpl.category)} habits yet</span>`
                                : `<span class="ch-dates">Auto-tracks daily logs</span>`
                            }
                            <button type="button" class="btn ${alreadyActive ? 'btn-secondary' : 'btn-primary'} btn-sm"
                                    data-ch-start="${tpl.type}" data-ch-cat="${tpl.category || ''}"
                                    ${alreadyActive ? 'disabled' : ''}>
                                ${alreadyActive ? 'Active' : 'Start Challenge'}
                            </button>
                        </div>
                    </article>
                `;
            }).join('');

            const completedHtml = this.data.completed.length > 0
                ? `
                    <section class="section">
                        <div class="section-header">
                            <h2>Completed Wins</h2>
                        </div>
                        <div class="ch-grid">
                            ${this.data.completed.map(win => `
                                <article class="ch-card ch-card--won">
                                    <div class="ch-card-top">
                                        <span class="ch-tag ch-tag--won">\u2713 Won \u2022 ${Utils.escapeHtml(win.tag)}</span>
                                        <span class="ch-dates">${Utils.formatShortDate(new Date(win.completedAt))}</span>
                                    </div>
                                    <h3 class="ch-title">${Utils.escapeHtml(win.title)}</h3>
                                    <p class="ch-desc">Finished ${Utils.escapeHtml(win.finalScore || '')}</p>
                                    <div class="ch-card-footer">
                                        <span class="ch-dates">Verified log streak</span>
                                        <button type="button" class="btn btn-primary btn-sm" data-share-win="${win.id}">Share Win PNG</button>
                                    </div>
                                </article>
                            `).join('')}
                        </div>
                    </section>
                `
                : '';

            const badgesHtml = badges.map(b => {
                const isNew = this.newlyUnlockedBadges.has(b.id);
                return `
                    <article class="badge-card ${b.unlocked ? 'unlocked' : 'locked'} ${isNew ? 'just-unlocked' : ''}"
                             data-badge-id="${b.id}" tabindex="0" role="button"
                             aria-label="${Utils.escapeHtml(b.title)} badge (${b.unlocked ? 'Unlocked' : 'Locked'})">
                        <div class="badge-medallion">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
                                ${b.icon}
                            </svg>
                            ${b.unlocked ? '<span class="badge-sheen" aria-hidden="true"></span>' : ''}
                        </div>
                        <div class="badge-body">
                            <div class="badge-title-row">
                                <h3 class="badge-title">${Utils.escapeHtml(b.title)}</h3>
                                <span class="badge-state">${b.unlocked ? 'Earned' : `${b.current}/${b.target}`}</span>
                            </div>
                            <p class="badge-desc">${Utils.escapeHtml(b.desc)}</p>
                            ${b.unlocked
                                ? '<span class="badge-share-hint">Click to share PNG \u2192</span>'
                                : `<div class="badge-progress-track"><div class="badge-progress-fill" style="width: ${b.percent}%;"></div></div>`
                            }
                        </div>
                    </article>
                `;
            }).join('');

            page.innerHTML = `
                <header class="page-header ch-page-header">
                    <div>
                        <h1>Challenges &amp; Badges</h1>
                        <p>Push your streaks with timed sprints, earn milestone badges, and export shareable cards</p>
                    </div>
                    <button type="button" class="btn btn-primary" id="ch-open-share-btn">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
                            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/>
                            <polyline points="16 6 12 2 8 6"/>
                            <line x1="12" y1="2" x2="12" y2="15"/>
                        </svg>
                        <span>Share PNG Card</span>
                    </button>
                </header>

                <section class="section">
                    <div class="section-header">
                        <h2>Active Challenges</h2>
                    </div>
                    <div class="ch-grid">${activeCardsHtml}</div>
                </section>

                <section class="section">
                    <div class="section-header">
                        <h2>Start a Challenge</h2>
                    </div>
                    <div class="ch-grid">${templatesHtml}</div>
                </section>

                ${completedHtml}

                <section class="section">
                    <div class="section-header">
                        <h2>Achievement Badges</h2>
                        <span class="ch-badge-counter">${unlockedCount} of ${badges.length} unlocked</span>
                    </div>
                    <div class="badges-grid">${badgesHtml}</div>
                </section>
            `;

            this.newlyUnlockedBadges.clear();

            // Bind Page Interactions
            page.querySelector('#ch-open-share-btn')?.addEventListener('click', () => this.openShareModal());

            page.querySelectorAll('[data-ch-start]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.startChallenge(btn.dataset.chStart, btn.dataset.chCat || null);
                });
            });

            page.querySelectorAll('[data-ch-abandon]').forEach(btn => {
                btn.addEventListener('click', () => this.abandonChallenge(btn.dataset.chAbandon));
            });

            page.querySelectorAll('[data-select-cat]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.data.selectedCategory = btn.dataset.selectCat;
                    this.save();
                    this.renderPage();
                });
            });

            page.querySelectorAll('[data-share-win]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.openShareModal(`win:${btn.dataset.shareWin}`);
                });
            });

            page.querySelectorAll('.badge-card.unlocked').forEach(card => {
                card.addEventListener('click', () => {
                    this.openShareModal(`badge:${card.dataset.badgeId}`);
                });
            });
        },

        // ========================================
        // Shareable PNG Card Generator (Canvas)
        // ========================================
        bindShareModalEvents(dialog) {
            dialog.querySelector('#share-modal-close')?.addEventListener('click', () => dialog.close());
            dialog.addEventListener('click', (e) => {
                if (e.target === dialog) dialog.close();
            });

            const focusSelect = dialog.querySelector('#share-focus-select');
            focusSelect?.addEventListener('change', () => {
                this.shareContext = focusSelect.value;
                this.drawShareCard();
            });

            dialog.querySelectorAll('#share-theme-pills .share-pill').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.data.sharePrefs.theme = btn.dataset.theme;
                    this.save();
                    this.syncShareControls(dialog);
                    this.drawShareCard();
                });
            });

            dialog.querySelectorAll('#share-ratio-pills .share-pill').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.data.sharePrefs.ratio = btn.dataset.ratio;
                    this.save();
                    this.syncShareControls(dialog);
                    this.drawShareCard();
                });
            });

            const handleInput = dialog.querySelector('#share-handle-input');
            handleInput?.addEventListener('input', () => {
                this.data.sharePrefs.handle = handleInput.value.trim();
                this.save();
                this.drawShareCard();
            });

            dialog.querySelector('#share-download-btn')?.addEventListener('click', () => this.downloadShareCard());
            dialog.querySelector('#share-copy-btn')?.addEventListener('click', () => this.copyShareCard());
        },

        syncShareControls(dialog) {
            dialog.querySelectorAll('#share-theme-pills .share-pill').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.theme === this.data.sharePrefs.theme);
            });
            dialog.querySelectorAll('#share-ratio-pills .share-pill').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.ratio === this.data.sharePrefs.ratio);
            });
            const handleInput = dialog.querySelector('#share-handle-input');
            if (handleInput) handleInput.value = this.data.sharePrefs.handle || '';
        },

        openShareModal(initialFocus = null) {
            const dialog = document.getElementById('share-card-modal');
            if (!dialog) return;

            const badges = this.evaluateProgressAndBadges(false);
            const focusSelect = dialog.querySelector('#share-focus-select');
            const options = [{ value: 'streak', label: 'Streak Milestone Overview' }];

            this.data.completed.forEach(win => {
                options.push({ value: `win:${win.id}`, label: `Challenge Win: ${win.title}` });
            });

            badges.filter(b => b.unlocked).forEach(b => {
                options.push({ value: `badge:${b.id}`, label: `Badge: ${b.title}` });
            });

            focusSelect.innerHTML = options.map(o =>
                `<option value="${Utils.escapeHtml(o.value)}">${Utils.escapeHtml(o.label)}</option>`
            ).join('');

            if (initialFocus && options.some(o => o.value === initialFocus)) {
                this.shareContext = initialFocus;
            } else if (this.data.completed.length > 0 && !initialFocus) {
                this.shareContext = `win:${this.data.completed[0].id}`;
            } else {
                this.shareContext = 'streak';
            }

            focusSelect.value = this.shareContext;
            this.syncShareControls(dialog);
            dialog.showModal();
            this.drawShareCard();
        },

        roundRectPath(ctx, x, y, w, h, r) {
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

        drawInfinityMark(ctx, x, y, size, color) {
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

        getSharePayload() {
            const stats = Statistics.getOverallStats();
            const consistency = Statistics.getConsistencyScore();
            const badges = this.computeBadges();
            const unlockedBadges = badges.filter(b => b.unlocked);
            const focus = this.shareContext || 'streak';

            let eyebrow = 'STREAK ACHIEVEMENT';
            let heroValue = `${Math.max(stats.currentStreak, stats.bestStreak)} DAYS`;
            let heroTitle = stats.currentStreak > 0
                ? 'Active Consistency Streak'
                : 'Building Daily Momentum';
            let heroSub = `${stats.completedToday}/${stats.totalToday} completed today \u2022 ${consistency.score}% 30-day consistency`;
            let accentColor = '#14B8A6';

            if (focus.startsWith('win:')) {
                const winId = focus.slice(4);
                const win = this.data.completed.find(w => w.id === winId);
                if (win) {
                    eyebrow = 'CHALLENGE COMPLETED';
                    heroValue = win.finalScore ? win.finalScore.toUpperCase() : 'VICTORY';
                    heroTitle = win.title;
                    heroSub = `Completed ${Utils.formatShortDate(new Date(win.completedAt))} \u2022 ${this.data.completed.length} challenge win${this.data.completed.length === 1 ? '' : 's'} total`;
                    accentColor = '#14B8A6';
                }
            } else if (focus.startsWith('badge:')) {
                const badgeId = focus.slice(6);
                const badge = badges.find(b => b.id === badgeId);
                if (badge) {
                    eyebrow = 'ACHIEVEMENT UNLOCKED';
                    heroValue = badge.title.toUpperCase();
                    heroTitle = badge.desc;
                    heroSub = `${unlockedBadges.length} of ${badges.length} badges earned \u2022 Best streak ${stats.bestStreak}d`;
                    accentColor = '#EAB308';
                }
            }

            const week = Statistics.getWeeklyData();
            return { stats, consistency, unlockedBadges, totalBadges: badges.length, eyebrow, heroValue, heroTitle, heroSub, accentColor, week };
        },

        drawShareCard() {
            const canvas = document.getElementById('share-card-canvas');
            if (!canvas) return;

            const ratio = this.data.sharePrefs.ratio || 'post';
            const isDark = (this.data.sharePrefs.theme || 'dark') === 'dark';

            const dims = {
                post: { w: 1200, h: 675 },
                square: { w: 1080, h: 1080 },
                story: { w: 1080, h: 1920 }
            }[ratio] || { w: 1200, h: 675 };

            canvas.width = dims.w;
            canvas.height = dims.h;
            const ctx = canvas.getContext('2d');

            const palette = isDark
                ? {
                    bg: '#0E1013',
                    card: '#16191F',
                    border: '#262B34',
                    text: '#F9FAFB',
                    muted: '#9CA3AF',
                    subtle: '#6B7280',
                    dotGrid: 'rgba(255,255,255,0.05)',
                    badgeBg: '#FFFFFF',
                    badgeInk: '#0E1013',
                    chipBg: '#1F242D'
                }
                : {
                    bg: '#F8F9FA',
                    card: '#FFFFFF',
                    border: '#E5E7EB',
                    text: '#111827',
                    muted: '#6B7280',
                    subtle: '#9CA3AF',
                    dotGrid: 'rgba(17,24,39,0.05)',
                    badgeBg: '#111111',
                    badgeInk: '#FFFFFF',
                    chipBg: '#F3F4F6'
                };

            const data = this.getSharePayload();
            const W = dims.w;
            const H = dims.h;
            const pad = ratio === 'post' ? 56 : 72;

            // Background
            ctx.fillStyle = palette.bg;
            ctx.fillRect(0, 0, W, H);

            // Subtle minimal dot grid
            ctx.fillStyle = palette.dotGrid;
            const step = 36;
            for (let gx = step; gx < W; gx += step) {
                for (let gy = step; gy < H; gy += step) {
                    ctx.beginPath();
                    ctx.arc(gx, gy, 1.4, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            // Outer frame card
            this.roundRectPath(ctx, pad, pad, W - pad * 2, H - pad * 2, 32);
            ctx.fillStyle = palette.card;
            ctx.fill();
            ctx.strokeStyle = palette.border;
            ctx.lineWidth = 2;
            ctx.stroke();

            const innerX = pad + (ratio === 'post' ? 52 : 64);
            const innerW = W - innerX * 2;
            const topY = pad + (ratio === 'post' ? 48 : 68);

            // Brand Header (Infinity Badge + Title + Date)
            const logoSize = ratio === 'post' ? 48 : 58;
            this.roundRectPath(ctx, innerX, topY, logoSize, logoSize, 14);
            ctx.fillStyle = palette.badgeBg;
            ctx.fill();
            this.drawInfinityMark(ctx, innerX + logoSize * 0.16, topY + logoSize * 0.16, logoSize * 0.68, palette.badgeInk);

            ctx.fillStyle = palette.text;
            ctx.font = `700 ${ratio === 'post' ? 24 : 28}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.textBaseline = 'middle';
            ctx.fillText('HabitFlow', innerX + logoSize + 16, topY + logoSize / 2);

            const dateText = Utils.formatShortDate(new Date()) + ', ' + new Date().getFullYear();
            ctx.fillStyle = palette.muted;
            ctx.font = `500 ${ratio === 'post' ? 18 : 22}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.textAlign = 'right';
            ctx.fillText(dateText, innerX + innerW, topY + logoSize / 2);
            ctx.textAlign = 'left';

            // Hero Block
            const heroY = ratio === 'story' ? topY + 220 : (ratio === 'square' ? topY + 145 : topY + 102);

            // Accent dot + eyebrow
            ctx.beginPath();
            ctx.arc(innerX + 7, heroY, 6, 0, Math.PI * 2);
            ctx.fillStyle = data.accentColor;
            ctx.fill();

            ctx.fillStyle = palette.muted;
            ctx.font = `700 ${ratio === 'post' ? 16 : 20}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.fillText(data.eyebrow, innerX + 24, heroY + 1);

            // Hero Value
            const heroFontSize = ratio === 'story' ? 92 : (ratio === 'square' ? 84 : 74);
            ctx.fillStyle = palette.text;
            ctx.font = `700 ${heroFontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.textBaseline = 'top';
            ctx.fillText(data.heroValue, innerX, heroY + 26, innerW);

            // Hero Title & Subtitle
            ctx.fillStyle = palette.text;
            ctx.font = `600 ${ratio === 'post' ? 28 : 34}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.fillText(data.heroTitle, innerX, heroY + heroFontSize + 36, innerW);

            ctx.fillStyle = palette.muted;
            ctx.font = `400 ${ratio === 'post' ? 20 : 24}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.fillText(data.heroSub, innerX, heroY + heroFontSize + (ratio === 'post' ? 76 : 86), innerW);

            // 3 Metric Tiles
            const statsY = ratio === 'story' ? heroY + 340 : (ratio === 'square' ? heroY + 275 : heroY + 220);
            const statGap = 20;
            const statW = (innerW - statGap * 2) / 3;
            const statH = ratio === 'post' ? 112 : 148;

            const tiles = [
                { val: `${data.stats.currentStreak}d`, lbl: 'CURRENT STREAK' },
                { val: `${data.consistency.score}%`, lbl: 'CONSISTENCY' },
                { val: `${data.unlockedBadges.length}/${data.totalBadges}`, lbl: 'BADGES EARNED' }
            ];

            tiles.forEach((t, i) => {
                const tx = innerX + i * (statW + statGap);
                this.roundRectPath(ctx, tx, statsY, statW, statH, 18);
                ctx.fillStyle = palette.chipBg;
                ctx.fill();
                ctx.strokeStyle = palette.border;
                ctx.lineWidth = 1.5;
                ctx.stroke();

                ctx.fillStyle = palette.text;
                ctx.font = `700 ${ratio === 'post' ? 38 : 46}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
                ctx.fillText(t.val, tx + 24, statsY + (ratio === 'post' ? 22 : 34));

                ctx.fillStyle = palette.muted;
                ctx.font = `600 ${ratio === 'post' ? 13 : 16}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
                ctx.fillText(t.lbl, tx + 24, statsY + statH - (ratio === 'post' ? 32 : 42));
            });

            // Weekly Strip (Square & Story get spacious block; Post gets sleek inline footer bar)
            if (ratio !== 'post') {
                const weekY = statsY + statH + (ratio === 'story' ? 96 : 56);
                ctx.fillStyle = palette.muted;
                ctx.font = `600 18px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
                ctx.fillText('THIS WEEK', innerX, weekY);

                const cellGap = 16;
                const cellW = (innerW - cellGap * 6) / 7;
                const cellH = ratio === 'story' ? 120 : 96;
                const rowY = weekY + 38;

                data.week.forEach((d, idx) => {
                    const cx = innerX + idx * (cellW + cellGap);
                    const hit = d.total > 0 && d.completed === d.total;
                    const partial = d.total > 0 && d.completed > 0 && d.completed < d.total;

                    this.roundRectPath(ctx, cx, rowY, cellW, cellH, 16);
                    ctx.fillStyle = hit ? data.accentColor : (partial ? '#EAB308' : palette.chipBg);
                    ctx.fill();

                    ctx.textAlign = 'center';
                    ctx.fillStyle = (hit || partial) ? '#FFFFFF' : palette.muted;
                    ctx.font = `700 20px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
                    ctx.fillText(d.day.toUpperCase(), cx + cellW / 2, rowY + 24);

                    ctx.font = `600 22px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
                    ctx.fillText(hit ? '\u2713' : `${d.completed}/${d.total}`, cx + cellW / 2, rowY + cellH - 42);
                });
                ctx.textAlign = 'left';

                // Story extra: Earned Badges Chips
                if (ratio === 'story' && data.unlockedBadges.length > 0) {
                    const bY = rowY + cellH + 88;
                    ctx.fillStyle = palette.muted;
                    ctx.font = `600 18px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
                    ctx.fillText('UNLOCKED MILESTONES', innerX, bY);

                    let chipX = innerX;
                    let chipY = bY + 42;
                    data.unlockedBadges.slice(0, 6).forEach(b => {
                        ctx.font = `600 22px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
                        const tw = ctx.measureText(b.title).width + 44;
                        if (chipX + tw > innerX + innerW) {
                            chipX = innerX;
                            chipY += 64;
                        }
                        this.roundRectPath(ctx, chipX, chipY, tw, 48, 24);
                        ctx.fillStyle = palette.chipBg;
                        ctx.fill();
                        ctx.strokeStyle = palette.border;
                        ctx.stroke();

                        ctx.fillStyle = palette.text;
                        ctx.fillText(b.title, chipX + 22, chipY + 12);
                        chipX += tw + 14;
                    });
                }
            }

            // Footer line
            const footerY = H - pad - (ratio === 'post' ? 42 : 58);
            ctx.strokeStyle = palette.border;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(innerX, footerY - 22);
            ctx.lineTo(innerX + innerW, footerY - 22);
            ctx.stroke();

            // Left footer: 7-day dots on Post OR summary text
            if (ratio === 'post') {
                data.week.forEach((d, idx) => {
                    const dx = innerX + idx * 30 + 8;
                    const hit = d.total > 0 && d.completed === d.total;
                    const partial = d.total > 0 && d.completed > 0 && d.completed < d.total;
                    ctx.beginPath();
                    ctx.arc(dx, footerY + 6, 7, 0, Math.PI * 2);
                    ctx.fillStyle = hit ? data.accentColor : (partial ? '#EAB308' : palette.border);
                    ctx.fill();
                });
                ctx.fillStyle = palette.muted;
                ctx.font = `500 15px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
                ctx.fillText('7-Day Pulse', innerX + 224, footerY - 2);
            } else {
                ctx.fillStyle = palette.muted;
                ctx.font = `500 20px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
                ctx.fillText(`${this.data.completed.length} Challenge Win${this.data.completed.length === 1 ? '' : 's'} \u2022 Tracked with HabitFlow`, innerX, footerY - 4);
            }

            // Right footer: Custom handle or brand tagline
            const rightLabel = this.data.sharePrefs.handle || 'Built for daily consistency';
            ctx.textAlign = 'right';
            ctx.fillStyle = palette.text;
            ctx.font = `600 ${ratio === 'post' ? 17 : 22}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
            ctx.fillText(rightLabel, innerX + innerW, footerY - 3);
            ctx.textAlign = 'left';
        },

        downloadShareCard() {
            const canvas = document.getElementById('share-card-canvas');
            if (!canvas) return;
            const link = document.createElement('a');
            const stamp = Utils.formatDate(new Date());
            link.download = `habitflow-card-${stamp}.png`;
            link.href = canvas.toDataURL('image/png');
            link.click();
            this.notify('PNG card downloaded!', 'success');
        },

        async copyShareCard() {
            const canvas = document.getElementById('share-card-canvas');
            if (!canvas) return;
            try {
                const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
                if (!blob || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
                    throw new Error('Clipboard API unavailable');
                }
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
                this.notify('PNG copied to clipboard! Ready to paste.', 'success');
            } catch {
                this.notify('Direct copy blocked by browser — click Download PNG instead.', 'neutral');
            }
        }
    };

    // ========================================
    // Bootstrap & Lifecycle Hooks
    // ========================================
    Challenges.load();
    Challenges.injectShell();

    const origRenderCurrentPage = UI.renderCurrentPage.bind(UI);
    UI.renderCurrentPage = function () {
        if (State.currentPage === 'challenges') {
            Challenges.renderPage();
        } else {
            origRenderCurrentPage();
        }
    };

    const origRenderHome = UI.renderHome.bind(UI);
    UI.renderHome = function () {
        origRenderHome();
        Challenges.renderHomeWidget();
    };

    const origRenderInsights = UI.renderInsights.bind(UI);
    UI.renderInsights = function () {
        origRenderInsights();
        Challenges.renderInsightsShareAction();
    };

    const origToggle = HabitLogic.toggleCompletion.bind(HabitLogic);
    HabitLogic.toggleCompletion = function (habitId, date) {
        const result = origToggle(habitId, date);
        Challenges.evaluateProgressAndBadges(true);
        return result;
    };

    window.HabitFlow.Challenges = Challenges;
})();