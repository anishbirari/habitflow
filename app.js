/**
 * Artha Habits - Minimalist Habit Tracker
 * Vanilla JavaScript with LocalStorage persistence & PWA support
 */

// ========================================
// State Management
// ========================================
const State = {
    habits: [],
    completions: {}, // { 'YYYY-MM-DD': { habitId: true/false } }
    currentPage: 'home',
    currentCalendarDate: new Date(),
    selectedCalendarDate: null,
    selectedHabitId: null,
    habitToDelete: null
};

// ========================================
// Utility Functions
// ========================================
const Utils = {
    // Local YYYY-MM-DD formatting (prevents UTC/IST midnight date shift)
    formatDate(date) {
        const d = new Date(date);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    },

    formatDisplayDate(date) {
        const d = new Date(date);
        return d.toLocaleDateString('en-US', {
            weekday: 'long',
            month: 'long',
            day: 'numeric',
            year: 'numeric'
        });
    },

    formatShortDate(date) {
        const d = new Date(date);
        return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    },

    formatMonthYear(date) {
        const d = new Date(date);
        return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    },

    getDayName(date) {
        const d = new Date(date);
        return d.toLocaleDateString('en-US', { weekday: 'short' });
    },

    getGreeting() {
        const hour = new Date().getHours();
        if (hour >= 5 && hour < 12) return 'Good morning! 👋';
        if (hour >= 12 && hour < 17) return 'Good afternoon! ☀️';
        if (hour >= 17 && hour < 22) return 'Good evening! 🌙';
        return 'Late night focus 🌙';
    },

    isToday(date) {
        const today = new Date();
        const d = new Date(date);
        return d.getDate() === today.getDate() &&
               d.getMonth() === today.getMonth() &&
               d.getFullYear() === today.getFullYear();
    },

    addDays(date, days) {
        const d = new Date(date);
        d.setDate(d.getDate() + days);
        return d;
    },

    startOfWeek(date) {
        const d = new Date(date);
        d.setDate(d.getDate() - d.getDay());
        return d;
    },

    startOfMonth(date) {
        const d = new Date(date);
        d.setDate(1);
        return d;
    },

    endOfMonth(date) {
        const d = new Date(date);
        d.setMonth(d.getMonth() + 1);
        d.setDate(0);
        return d;
    },

    daysInMonth(date) {
        return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    },

    generateId() {
        return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    },

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
};

// ========================================
// Storage
// ========================================
const Storage = {
    KEYS: {
        HABITS: 'habitflow_habits',
        COMPLETIONS: 'habitflow_completions'
    },

    load() {
        try {
            State.habits = JSON.parse(localStorage.getItem(this.KEYS.HABITS) || '[]');
            State.completions = JSON.parse(localStorage.getItem(this.KEYS.COMPLETIONS) || '{}');
        } catch (e) {
            console.error('Failed to load from localStorage:', e);
            State.habits = [];
            State.completions = {};
        }
    },

    save() {
        try {
            localStorage.setItem(this.KEYS.HABITS, JSON.stringify(State.habits));
            localStorage.setItem(this.KEYS.COMPLETIONS, JSON.stringify(State.completions));
        } catch (e) {
            console.error('Failed to save to localStorage:', e);
        }
    },

    clear() {
        localStorage.removeItem(this.KEYS.HABITS);
        localStorage.removeItem(this.KEYS.COMPLETIONS);
        State.habits = [];
        State.completions = {};
    }
};

// ========================================
// Habit Logic
// ========================================
const HabitLogic = {
    isHabitActiveOnDate(habit, date) {
        if (!habit.active) return false;
        const d = new Date(date);
        const day = d.getDay();

        switch (habit.frequency) {
            case 'daily':
                return true;
            case 'weekdays':
                return day >= 1 && day <= 5;
            case 'weekends':
                return day === 0 || day === 6;
            case 'custom':
                return Array.isArray(habit.customDays) && habit.customDays.includes(day);
            default:
                return true;
        }
    },

    getCompletion(habitId, date) {
        const dateStr = Utils.formatDate(date);
        return State.completions[dateStr]?.[habitId] === true;
    },

    setCompletion(habitId, date, completed) {
        const dateStr = Utils.formatDate(date);
        if (!State.completions[dateStr]) {
            State.completions[dateStr] = {};
        }
        State.completions[dateStr][habitId] = completed;
        Storage.save();
    },

    toggleCompletion(habitId, date) {
        const current = this.getCompletion(habitId, date);
        this.setCompletion(habitId, date, !current);
        return !current;
    },

    getTodaysHabits() {
        return this.getHabitsForDate(new Date());
    },

    getHabitsForDate(date) {
        return State.habits.filter(h => this.isHabitActiveOnDate(h, date));
    },

    calculateStreak(habitId) {
        const habit = State.habits.find(h => h.id === habitId);
        if (!habit) return 0;

        let streak = 0;
        const today = new Date();
        let checkDate = new Date(today);

        // If scheduled today and not yet done, start checking from yesterday
        if (this.isHabitActiveOnDate(habit, today) && !this.getCompletion(habitId, today)) {
            checkDate = Utils.addDays(today, -1);
        }

        for (let i = 0; i < 366; i++) {
            if (this.isHabitActiveOnDate(habit, checkDate)) {
                if (this.getCompletion(habitId, checkDate)) {
                    streak++;
                } else {
                    break;
                }
            }
            checkDate = Utils.addDays(checkDate, -1);
        }

        return streak;
    },

    calculateBestStreak(habitId) {
        let bestStreak = 0;
        let currentStreak = 0;
        const habit = State.habits.find(h => h.id === habitId);
        if (!habit) return 0;

        const startDate = new Date();
        startDate.setFullYear(startDate.getFullYear() - 1);

        let checkDate = new Date(startDate);
        const endDate = new Date();

        while (checkDate <= endDate) {
            if (this.isHabitActiveOnDate(habit, checkDate)) {
                if (this.getCompletion(habitId, checkDate)) {
                    currentStreak++;
                    bestStreak = Math.max(bestStreak, currentStreak);
                } else {
                    currentStreak = 0;
                }
            }
            checkDate = Utils.addDays(checkDate, 1);
        }

        return bestStreak;
    },

    getCompletionRate(habitId, startDate, endDate) {
        const habit = State.habits.find(h => h.id === habitId);
        if (!habit) return { completed: 0, expected: 0, rate: 0 };

        let expected = 0;
        let completed = 0;
        let checkDate = new Date(startDate);

        while (checkDate <= endDate) {
            if (this.isHabitActiveOnDate(habit, checkDate)) {
                expected++;
                if (this.getCompletion(habitId, checkDate)) {
                    completed++;
                }
            }
            checkDate = Utils.addDays(checkDate, 1);
        }

        return {
            completed,
            expected,
            rate: expected > 0 ? (completed / expected) * 100 : 0
        };
    },

    getCompletionsForDate(date) {
        const dateStr = Utils.formatDate(date);
        return State.completions[dateStr] || {};
    }
};

// ========================================
// Statistics
// ========================================
const Statistics = {
    getOverallStats() {
        const today = new Date();
        const todaysHabits = HabitLogic.getTodaysHabits();
        const completedToday = todaysHabits.filter(h => HabitLogic.getCompletion(h.id, today)).length;

        let currentStreak = 0;
        let bestStreak = 0;

        State.habits.forEach(h => {
            currentStreak = Math.max(currentStreak, HabitLogic.calculateStreak(h.id));
            bestStreak = Math.max(bestStreak, HabitLogic.calculateBestStreak(h.id));
        });

        return {
            totalHabits: State.habits.length,
            completedToday,
            totalToday: todaysHabits.length,
            currentStreak,
            bestStreak
        };
    },

    getWeeklyData() {
        const today = new Date();
        const startOfWeek = Utils.startOfWeek(today);
        const data = [];

        for (let i = 0; i < 7; i++) {
            const date = Utils.addDays(startOfWeek, i);
            const habits = HabitLogic.getHabitsForDate(date);
            let completed = 0;

            habits.forEach(h => {
                if (HabitLogic.getCompletion(h.id, date)) completed++;
            });

            data.push({
                date,
                day: Utils.getDayName(date),
                completed,
                total: habits.length,
                rate: habits.length > 0 ? (completed / habits.length) * 100 : 0,
                isToday: Utils.isToday(date)
            });
        }

        return data;
    },

    getMonthlyCompletionRate() {
        const today = new Date();
        const startOfMonth = Utils.startOfMonth(today);

        let totalExpected = 0;
        let totalCompleted = 0;

        State.habits.forEach(habit => {
            const rate = HabitLogic.getCompletionRate(habit.id, startOfMonth, today);
            totalExpected += rate.expected;
            totalCompleted += rate.completed;
        });

        return {
            completed: totalCompleted,
            expected: totalExpected,
            rate: totalExpected > 0 ? (totalCompleted / totalExpected) * 100 : 0
        };
    },

    getTopStreaks(limit = 5) {
        return State.habits
            .map(h => ({
                id: h.id,
                name: h.name,
                color: h.color || '#111111',
                currentStreak: HabitLogic.calculateStreak(h.id),
                bestStreak: HabitLogic.calculateBestStreak(h.id)
            }))
            .filter(h => h.bestStreak > 0)
            .sort((a, b) => b.bestStreak - a.bestStreak)
            .slice(0, limit);
    },

    getCategoryBreakdown() {
        const categories = {};
        const today = new Date();
        const startOfMonth = Utils.startOfMonth(today);

        State.habits.forEach(habit => {
            const cat = habit.category || 'habit';
            if (!categories[cat]) {
                categories[cat] = { completed: 0, expected: 0, color: habit.color || '#111111' };
            }
            const rate = HabitLogic.getCompletionRate(habit.id, startOfMonth, today);
            categories[cat].completed += rate.completed;
            categories[cat].expected += rate.expected;
        });

        return Object.entries(categories)
            .map(([category, data]) => ({
                category,
                completed: data.completed,
                expected: data.expected,
                rate: data.expected > 0 ? (data.completed / data.expected) * 100 : 0,
                color: data.color
            }))
            .filter(c => c.expected > 0);
    },

    getHeatmapData() {
        const today = new Date();
        const oneYearAgo = new Date(today);
        oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1);
        oneYearAgo.setDate(oneYearAgo.getDate() + 1);

        const data = {};
        let checkDate = new Date(oneYearAgo);

        while (checkDate <= today) {
            const habits = HabitLogic.getHabitsForDate(checkDate);
            let completed = 0;

            habits.forEach(h => {
                if (HabitLogic.getCompletion(h.id, checkDate)) completed++;
            });

            data[Utils.formatDate(checkDate)] = {
                completed,
                total: habits.length,
                level: habits.length > 0 ? Math.min(4, Math.ceil((completed / habits.length) * 4)) : 0
            };

            checkDate = Utils.addDays(checkDate, 1);
        }

        return data;
    },

    getConsistencyScore() {
        if (State.habits.length === 0) {
            return { score: 0, description: 'Add habits to start tracking!' };
        }

        const today = new Date();
        const thirtyDaysAgo = Utils.addDays(today, -30);

        let totalScore = 0;
        let habitCount = 0;

        State.habits.forEach(habit => {
            const rate = HabitLogic.getCompletionRate(habit.id, thirtyDaysAgo, today);
            if (rate.expected > 0) {
                totalScore += rate.rate;
                habitCount++;
            }
        });

        const avgScore = habitCount > 0 ? Math.round(totalScore / habitCount) : 0;

        let description = 'Add some habits and start tracking!';
        if (avgScore >= 90) description = 'Incredible consistency! 🏆';
        else if (avgScore >= 75) description = 'Great job staying consistent! 💪';
        else if (avgScore >= 50) description = 'Solid progress—keep building momentum!';
        else if (avgScore >= 25) description = 'Getting started—every single day counts!';

        return { score: avgScore, description };
    },

    getDayAnalysis() {
        const today = new Date();
        const ninetyDaysAgo = Utils.addDays(today, -90);

        const dayStats = {};
        for (let i = 0; i < 7; i++) {
            dayStats[i] = { completed: 0, expected: 0 };
        }

        State.habits.forEach(habit => {
            let checkDate = new Date(ninetyDaysAgo);
            while (checkDate <= today) {
                if (HabitLogic.isHabitActiveOnDate(habit, checkDate)) {
                    const day = checkDate.getDay();
                    dayStats[day].expected++;
                    if (HabitLogic.getCompletion(habit.id, checkDate)) {
                        dayStats[day].completed++;
                    }
                }
                checkDate = Utils.addDays(checkDate, 1);
            }
        });

        const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
        const results = days
            .map((name, i) => ({
                name,
                completed: dayStats[i].completed,
                expected: dayStats[i].expected,
                rate: dayStats[i].expected > 0 ? (dayStats[i].completed / dayStats[i].expected) * 100 : 0
            }))
            .filter(d => d.expected > 0);

        if (results.length === 0) return { best: null, worst: null, all: [] };

        results.sort((a, b) => b.rate - a.rate);
        return {
            best: results[0],
            worst: results[results.length - 1],
            all: results
        };
    }
};

// ========================================
// UI Rendering
// ========================================
const UI = {
    elements: {},

    init() {
        this.cacheElements();
        this.bindEvents();
        this.updateGreetingAndDate();
        this.renderCurrentPage();
    },

    cacheElements() {
        this.elements.pages = document.querySelectorAll('.page');
        this.elements.navLinks = document.querySelectorAll('.nav-link');
        this.elements.mobileNavItems = document.querySelectorAll('.mobile-nav-item');
        this.elements.sidebar = document.querySelector('.sidebar');
        this.elements.sidebarOverlay = document.querySelector('.sidebar-overlay');

        // Home
        this.elements.greetingHeading = document.querySelector('#page-home .page-header h1');
        this.elements.totalHabits = document.getElementById('total-habits');
        this.elements.completedToday = document.getElementById('completed-today');
        this.elements.currentStreak = document.getElementById('current-streak');
        this.elements.bestStreak = document.getElementById('best-streak');
        this.elements.todayHabitsList = document.getElementById('today-habits-list');
        this.elements.emptyTodayHabits = document.getElementById('empty-today-habits');
        this.elements.addFirstHabit = document.getElementById('add-first-habit');
        this.elements.weeklyChart = document.getElementById('weekly-chart');
        this.elements.currentDate = document.getElementById('current-date');

        // Habits
        this.elements.habitsGrid = document.getElementById('habits-grid');
        this.elements.emptyHabits = document.getElementById('empty-habits');

        // Add habit form
        this.elements.habitForm = document.getElementById('habit-form');
        this.elements.habitName = document.getElementById('habit-name');
        this.elements.nameError = document.getElementById('name-error');
        this.elements.habitFrequency = document.getElementById('habit-frequency');
        this.elements.customDaysGroup = document.getElementById('custom-days-group');
        this.elements.daysSelector = document.getElementById('days-selector');
        this.elements.colorPicker = document.getElementById('color-picker');

        // Calendar
        this.elements.calendarMonthYear = document.getElementById('calendar-month-year');
        this.elements.calendar = document.getElementById('calendar');
        this.elements.calendarDetail = document.getElementById('calendar-detail');
        this.elements.detailDate = document.getElementById('detail-date');
        this.elements.detailHabits = document.getElementById('detail-habits');
        this.elements.prevMonth = document.getElementById('prev-month');
        this.elements.nextMonth = document.getElementById('next-month');

        // Insights
        this.elements.completionRing = document.getElementById('ring-progress');
        this.elements.completionPercent = document.getElementById('completion-percent');
        this.elements.totalCompletions = document.getElementById('total-completions');
        this.elements.totalExpected = document.getElementById('total-expected');
        this.elements.topStreaks = document.getElementById('top-streaks');
        this.elements.categoryChart = document.getElementById('category-chart');
        this.elements.heatmap = document.getElementById('heatmap');
        this.elements.scoreFill = document.getElementById('score-fill');
        this.elements.scoreValue = document.querySelector('.score-value');
        this.elements.scoreDesc = document.getElementById('score-desc');
        this.elements.dayAnalysis = document.getElementById('day-analysis');

        // Modals
        this.elements.habitModal = document.getElementById('habit-modal');
        this.elements.confirmModal = document.getElementById('confirm-modal');
        this.elements.modalBody = document.getElementById('modal-body');
        this.elements.deleteHabitBtn = document.getElementById('delete-habit-btn');
        this.elements.confirmDelete = document.getElementById('confirm-delete');
        this.elements.confirmCancel = document.getElementById('confirm-cancel');
    },

    bindEvents() {
        this.elements.navLinks.forEach(link => {
            link.addEventListener('click', () => this.navigateTo(link.dataset.page));
        });

        this.elements.mobileNavItems.forEach(item => {
            item.addEventListener('click', () => this.navigateTo(item.dataset.page));
        });

        const sidebarToggle = document.querySelector('.sidebar-toggle');
        if (sidebarToggle) {
            sidebarToggle.addEventListener('click', () => {
                const isOpen = !this.elements.sidebar.classList.contains('open');
                this.elements.sidebar.classList.toggle('open', isOpen);
                this.elements.sidebarOverlay?.classList.toggle('visible', isOpen);
            });
        }
        if (this.elements.sidebarOverlay) {
            this.elements.sidebarOverlay.addEventListener('click', () => this.closeMobileSidebar());
        }

        document.querySelectorAll('[data-page]').forEach(btn => {
            if (!btn.classList.contains('nav-link') && !btn.classList.contains('mobile-nav-item')) {
                btn.addEventListener('click', () => this.navigateTo(btn.dataset.page));
            }
        });

        if (this.elements.addFirstHabit) {
            this.elements.addFirstHabit.addEventListener('click', () => this.navigateTo('add-habit'));
        }

        // Form events
        this.elements.habitForm.addEventListener('submit', (e) => this.handleHabitSubmit(e));
        this.elements.habitName.addEventListener('input', () => {
            if (this.elements.nameError) this.elements.nameError.textContent = '';
        });
        this.elements.habitFrequency.addEventListener('change', () => this.toggleCustomDays());
        this.elements.daysSelector.querySelectorAll('input').forEach(cb => {
            cb.addEventListener('change', () => this.updateDaysSelector());
        });
        this.elements.colorPicker.querySelectorAll('input').forEach(radio => {
            radio.addEventListener('change', () => this.updateColorPicker());
        });

        // Calendar navigation
        this.elements.prevMonth.addEventListener('click', () => this.changeMonth(-1));
        this.elements.nextMonth.addEventListener('click', () => this.changeMonth(1));

        // Modals
        this.elements.deleteHabitBtn.addEventListener('click', (e) => {
            e.preventDefault();
            this.openConfirmDelete(State.selectedHabitId);
        });
        this.elements.confirmDelete.addEventListener('click', () => this.confirmDelete());
        this.elements.confirmCancel.addEventListener('click', () => this.closeConfirmModal());
        this.elements.habitModal.addEventListener('close', () => { State.selectedHabitId = null; });
        this.elements.confirmModal.addEventListener('close', () => { State.habitToDelete = null; });

        [this.elements.habitModal, this.elements.confirmModal].forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) modal.close();
            });
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (this.elements.confirmModal.open) this.elements.confirmModal.close();
                else if (this.elements.habitModal.open) this.elements.habitModal.close();
            }
        });
    },

    closeMobileSidebar() {
        this.elements.sidebar?.classList.remove('open');
        this.elements.sidebarOverlay?.classList.remove('visible');
    },

    navigateTo(page) {
        this.closeMobileSidebar();

        this.elements.pages.forEach(p => p.classList.remove('active'));
        document.getElementById(`page-${page}`)?.classList.add('active');

        this.elements.navLinks.forEach(link => {
            const active = link.dataset.page === page;
            link.classList.toggle('active', active);
            link.setAttribute('aria-selected', active);
        });

        this.elements.mobileNavItems.forEach(item => {
            const active = item.dataset.page === page;
            item.classList.toggle('active', active);
            item.setAttribute('aria-selected', active);
        });

        State.currentPage = page;
        this.renderCurrentPage();
        window.scrollTo(0, 0);
    },

    renderCurrentPage() {
        switch (State.currentPage) {
            case 'home':
                this.renderHome();
                break;
            case 'habits':
                this.renderHabits();
                break;
            case 'add-habit':
                this.renderAddHabitForm();
                break;
            case 'calendar':
                this.renderCalendar();
                break;
            case 'insights':
                this.renderInsights();
                break;
        }
    },

    updateGreetingAndDate() {
        if (this.elements.greetingHeading) {
            this.elements.greetingHeading.textContent = Utils.getGreeting();
        }
        if (this.elements.currentDate) {
            this.elements.currentDate.textContent = Utils.formatDisplayDate(new Date());
        }
    },

    // ========================================
    // Home Page
    // ========================================
    renderHome() {
        this.updateGreetingAndDate();
        this.renderStats();
        this.renderTodaysHabits();
        this.renderWeeklyChart();
    },

    renderStats() {
        const stats = Statistics.getOverallStats();
        this.elements.totalHabits.textContent = stats.totalHabits;
        this.elements.completedToday.textContent = `${stats.completedToday}/${stats.totalToday}`;
        this.elements.currentStreak.textContent = stats.currentStreak;
        this.elements.bestStreak.textContent = stats.bestStreak;
    },

    renderTodaysHabits() {
        const todaysHabits = HabitLogic.getTodaysHabits();
        const today = new Date();

        if (todaysHabits.length === 0) {
            this.elements.todayHabitsList.style.display = 'none';
            this.elements.emptyTodayHabits.style.display = 'block';
            this.elements.addFirstHabit.style.display = 'none';
            return;
        }

        this.elements.todayHabitsList.style.display = 'flex';
        this.elements.emptyTodayHabits.style.display = 'none';
        this.elements.addFirstHabit.style.display = 'inline-flex';

        this.elements.todayHabitsList.innerHTML = todaysHabits.map(habit => {
            const completed = HabitLogic.getCompletion(habit.id, today);
            const streak = HabitLogic.calculateStreak(habit.id);

            return `
                <article class="habit-item ${completed ? 'completed' : ''}" data-habit-id="${habit.id}">
                    <button class="habit-checkbox" aria-label="${completed ? 'Mark incomplete' : 'Mark complete'}" aria-pressed="${completed}" data-habit-id="${habit.id}">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
                            <polyline points="20 6 9 17 4 12"/>
                        </svg>
                    </button>
                    <div class="habit-info">
                        <div class="habit-name">${Utils.escapeHtml(habit.name)}</div>
                        <div class="habit-meta">
                            <span class="habit-category">
                                ${this.getCategoryLabel(habit.category)}
                            </span>
                            ${streak > 0 ? `
                                <span class="habit-streak">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                                        <polyline points="22 4 12 14.01 9 11.01"/>
                                    </svg>
                                    ${streak} day${streak !== 1 ? 's' : ''}
                                </span>
                            ` : ''}
                        </div>
                    </div>
                    <div class="habit-actions">
                        <button class="habit-action-btn edit" aria-label="Edit habit" data-habit-id="${habit.id}">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                            </svg>
                        </button>
                        <button class="habit-action-btn delete" aria-label="Delete habit" data-habit-id="${habit.id}">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polyline points="3 6 5 6 21 6"/>
                                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                            </svg>
                        </button>
                    </div>
                </article>
            `;
        }).join('');

        this.elements.todayHabitsList.querySelectorAll('.habit-checkbox').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                HabitLogic.toggleCompletion(btn.dataset.habitId, new Date());
                this.renderHome();
            });
        });

        this.elements.todayHabitsList.querySelectorAll('.habit-item').forEach(item => {
            item.addEventListener('click', (e) => {
                if (!e.target.closest('.habit-checkbox') && !e.target.closest('.habit-action-btn')) {
                    this.openHabitModal(item.dataset.habitId);
                }
            });
        });

        this.elements.todayHabitsList.querySelectorAll('.habit-action-btn.edit').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openEditHabit(btn.dataset.habitId);
            });
        });

        this.elements.todayHabitsList.querySelectorAll('.habit-action-btn.delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openConfirmDelete(btn.dataset.habitId);
            });
        });
    },

    renderWeeklyChart() {
        const weeklyData = Statistics.getWeeklyData();

        this.elements.weeklyChart.innerHTML = weeklyData.map(day => `
            <div class="week-day">
                <div class="week-bar-container">
                    <div class="week-bar ${day.isToday ? 'today' : ''} ${day.rate > 0 ? 'filled' : ''}"
                         style="height: ${day.total > 0 ? Math.max(4, Math.round((day.rate / 100) * 68)) : 4}px;"
                         title="${day.day}: ${day.completed}/${day.total} (${Math.round(day.rate)}%)"></div>
                </div>
                <span class="week-label">${day.day}</span>
                <span class="week-value">${day.completed}/${day.total}</span>
            </div>
        `).join('');
    },

    // ========================================
    // Habits Page
    // ========================================
    renderHabits() {
        if (State.habits.length === 0) {
            this.elements.habitsGrid.style.display = 'none';
            this.elements.emptyHabits.style.display = 'block';
            return;
        }

        this.elements.habitsGrid.style.display = 'grid';
        this.elements.emptyHabits.style.display = 'none';

        this.elements.habitsGrid.innerHTML = State.habits.map(habit => {
            const streak = HabitLogic.calculateStreak(habit.id);
            const bestStreak = HabitLogic.calculateBestStreak(habit.id);
            const iconBg = habit.color || '#111111';

            return `
                <article class="habit-card" data-habit-id="${habit.id}">
                    <div class="habit-card-header">
                        <div class="habit-card-icon" style="background: ${iconBg}; color: #FFFFFF;">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: #FFFFFF;">
                                ${this.getCategoryIcon(habit.category)}
                            </svg>
                        </div>
                        <button class="habit-card-menu-btn" aria-label="More options" data-habit-id="${habit.id}">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <circle cx="12" cy="12" r="1"/>
                                <circle cx="19" cy="12" r="1"/>
                                <circle cx="5" cy="12" r="1"/>
                            </svg>
                        </button>
                    </div>
                    <div class="habit-card-info">
                        <h3 class="habit-card-name">${Utils.escapeHtml(habit.name)}</h3>
                        <p class="habit-card-frequency">${this.getCategoryLabel(habit.category)} • ${this.getFrequencyLabel(habit)}</p>
                    </div>
                    <div class="habit-card-stats">
                        <div class="habit-stat">
                            <span class="habit-stat-value">${streak}</span>
                            <span class="habit-stat-label">Current</span>
                        </div>
                        <div class="habit-stat">
                            <span class="habit-stat-value">${bestStreak}</span>
                            <span class="habit-stat-label">Best</span>
                        </div>
                        <div class="habit-stat">
                            <span class="habit-stat-value">${this.getMonthlyCompletions(habit.id)}</span>
                            <span class="habit-stat-label">This Month</span>
                        </div>
                    </div>
                </article>
            `;
        }).join('');

        this.elements.habitsGrid.querySelectorAll('.habit-card').forEach(card => {
            card.addEventListener('click', () => this.openHabitModal(card.dataset.habitId));
        });
    },

    getMonthlyCompletions(habitId) {
        const today = new Date();
        const startOfMonth = Utils.startOfMonth(today);
        return HabitLogic.getCompletionRate(habitId, startOfMonth, today).completed;
    },

    // ========================================
    // Add/Edit Habit Form
    // ========================================
    renderAddHabitForm(habit = null) {
        this.elements.habitForm.reset();
        if (this.elements.nameError) this.elements.nameError.textContent = '';
        this.elements.customDaysGroup.style.display = 'none';

        const radios = this.elements.colorPicker.querySelectorAll('input');
        radios.forEach(r => { r.checked = false; });
        const defaultColor = this.elements.colorPicker.querySelector('input[value="#111111"]') || radios[0];
        if (defaultColor) defaultColor.checked = true;
        this.updateColorPicker();

        if (habit) {
            this.elements.habitName.value = habit.name;
            document.getElementById('habit-description').value = habit.description || '';
            this.elements.habitFrequency.value = habit.frequency;
            const catSelect = document.getElementById('habit-category');
            if (Array.from(catSelect.options).some(o => o.value === habit.category)) {
                catSelect.value = habit.category;
            }
            document.getElementById('habit-reminder').value = habit.reminder || '';
            document.getElementById('habit-active').checked = habit.active !== false;

            if (habit.frequency === 'custom') {
                this.elements.customDaysGroup.style.display = 'block';
                this.elements.daysSelector.querySelectorAll('input').forEach(cb => {
                    cb.checked = habit.customDays?.includes(parseInt(cb.value, 10)) || false;
                });
                this.updateDaysSelector();
            }

            const matchingColor = this.elements.colorPicker.querySelector(`input[value="${habit.color}"]`);
            if (matchingColor) matchingColor.checked = true;
            this.updateColorPicker();

            this.elements.habitForm.dataset.editId = habit.id;
            this.elements.habitForm.querySelector('button[type="submit"]').textContent = 'Save Changes';
        } else {
            delete this.elements.habitForm.dataset.editId;
            this.elements.habitForm.querySelector('button[type="submit"]').textContent = 'Create Habit';
        }
    },

    toggleCustomDays() {
        const show = this.elements.habitFrequency.value === 'custom';
        this.elements.customDaysGroup.style.display = show ? 'block' : 'none';
    },

    updateDaysSelector() {
        this.elements.daysSelector.querySelectorAll('.day-btn').forEach(btn => {
            btn.classList.toggle('selected', btn.querySelector('input').checked);
        });
    },

    updateColorPicker() {
        this.elements.colorPicker.querySelectorAll('.color-option').forEach(opt => {
            opt.classList.toggle('selected', opt.querySelector('input').checked);
        });
    },

    handleHabitSubmit(e) {
        e.preventDefault();

        const formData = new FormData(this.elements.habitForm);
        const customDays = Array.from(this.elements.daysSelector.querySelectorAll('input:checked'))
            .map(cb => parseInt(cb.value, 10));
        const checkedColor = this.elements.colorPicker.querySelector('input:checked');
        const color = checkedColor ? checkedColor.value : '#111111';

        const habitData = {
            name: (formData.get('name') || '').trim(),
            description: (formData.get('description') || '').trim(),
            frequency: formData.get('frequency'),
            category: formData.get('category'),
            color,
            reminder: formData.get('reminder'),
            active: formData.get('active') === 'on',
            customDays: formData.get('frequency') === 'custom' ? customDays : undefined
        };

        if (!habitData.name) {
            if (this.elements.nameError) {
                this.elements.nameError.textContent = 'Please enter a habit name';
            }
            this.elements.habitName.focus();
            return;
        }

        if (habitData.frequency === 'custom' && customDays.length === 0) {
            alert('Please select at least one day for custom frequency');
            return;
        }

        const editId = this.elements.habitForm.dataset.editId;

        if (editId) {
            const index = State.habits.findIndex(h => h.id === editId);
            if (index !== -1) {
                State.habits[index] = { ...State.habits[index], ...habitData };
            }
        } else {
            State.habits.unshift({
                id: Utils.generateId(),
                ...habitData,
                createdAt: new Date().toISOString()
            });
        }

        Storage.save();
        this.navigateTo('home');
    },

    openEditHabit(habitId) {
        const habit = State.habits.find(h => h.id === habitId);
        if (habit) {
            this.navigateTo('add-habit');
            this.renderAddHabitForm(habit);
        }
    },

    // ========================================
    // Calendar
    // ========================================
    renderCalendar() {
        if (!State.selectedCalendarDate) {
            State.selectedCalendarDate = Utils.formatDate(new Date());
        }
        this.renderCalendarHeader();
        this.renderCalendarGrid();
        this.showCalendarDetail(State.selectedCalendarDate);
    },

    renderCalendarHeader() {
        this.elements.calendarMonthYear.textContent = Utils.formatMonthYear(State.currentCalendarDate);
    },

    renderCalendarGrid() {
        const startOfMonth = Utils.startOfMonth(State.currentCalendarDate);
        const startDay = startOfMonth.getDay();
        const daysInMonth = Utils.daysInMonth(State.currentCalendarDate);
        const prevMonthEnd = Utils.startOfMonth(State.currentCalendarDate);
        prevMonthEnd.setDate(0);
        const prevMonthDays = prevMonthEnd.getDate();

        let html = '';

        ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].forEach(day => {
            html += `<div class="calendar-weekday">${day}</div>`;
        });

        for (let i = startDay - 1; i >= 0; i--) {
            const day = prevMonthDays - i;
            const date = new Date(State.currentCalendarDate.getFullYear(), State.currentCalendarDate.getMonth() - 1, day);
            html += this.renderCalendarDay(date, day, true);
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const date = new Date(State.currentCalendarDate.getFullYear(), State.currentCalendarDate.getMonth(), day);
            html += this.renderCalendarDay(date, day, false);
        }

        const totalCells = startDay + daysInMonth;
        const nextMonthDays = (7 - (totalCells % 7)) % 7;
        for (let day = 1; day <= nextMonthDays; day++) {
            const date = new Date(State.currentCalendarDate.getFullYear(), State.currentCalendarDate.getMonth() + 1, day);
            html += this.renderCalendarDay(date, day, true);
        }

        this.elements.calendar.innerHTML = html;

        this.elements.calendar.querySelectorAll('.calendar-day:not(.other-month)').forEach(dayEl => {
            dayEl.addEventListener('click', () => {
                State.selectedCalendarDate = dayEl.dataset.date;
                this.renderCalendarGrid();
                this.showCalendarDetail(State.selectedCalendarDate);
            });
        });
    },

    renderCalendarDay(date, dayNumber, otherMonth) {
        const dateStr = Utils.formatDate(date);
        const isToday = Utils.isToday(date);
        const isSelected = !otherMonth && State.selectedCalendarDate === dateStr;
        const habits = HabitLogic.getHabitsForDate(date);
        const completions = HabitLogic.getCompletionsForDate(date);

        let completedCount = 0;
        habits.forEach(h => {
            if (completions[h.id] === true) completedCount++;
        });

        let classes = 'calendar-day';
        if (otherMonth) classes += ' other-month';
        if (isToday) classes += ' today';
        if (isSelected) classes += ' selected';
        if (!otherMonth && habits.length > 0) {
            if (completedCount === habits.length) classes += ' completed';
            else if (completedCount > 0) classes += ' partial';
        }

        return `
            <button type="button" class="${classes}" data-date="${dateStr}">
                <span class="day-number">${dayNumber}</span>
            </button>
        `;
    },

    changeMonth(delta) {
        State.currentCalendarDate.setMonth(State.currentCalendarDate.getMonth() + delta);
        this.renderCalendarHeader();
        this.renderCalendarGrid();
    },

    showCalendarDetail(dateStr) {
        const date = new Date(dateStr + 'T00:00:00');
        const habits = HabitLogic.getHabitsForDate(date);
        const completions = HabitLogic.getCompletionsForDate(date);

        this.elements.detailDate.textContent = Utils.formatDisplayDate(date);

        if (habits.length === 0) {
            this.elements.detailHabits.innerHTML = `
                <li style="color: var(--color-text-muted); justify-content: center;">No habits scheduled for this day</li>
            `;
        } else {
            this.elements.detailHabits.innerHTML = habits.map(habit => {
                const completed = completions[habit.id] === true;
                return `
                    <li class="calendar-habit-row" data-habit-id="${habit.id}" data-date="${dateStr}" style="cursor: pointer;">
                        <button type="button" class="habit-checkbox" aria-pressed="${completed}" style="${completed ? 'background: var(--color-primary); border-color: var(--color-primary);' : ''}">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" style="opacity: ${completed ? 1 : 0}; transform: scale(${completed ? 1 : 0.5});">
                                <polyline points="20 6 9 17 4 12"/>
                            </svg>
                        </button>
                        <span class="habit-name" style="${completed ? 'text-decoration: line-through; color: var(--color-text-muted);' : ''}">
                            ${this.getCategoryEmoji(habit.category)} ${Utils.escapeHtml(habit.name)}
                        </span>
                        <span class="habit-status ${completed ? 'completed' : 'missed'}">
                            ${completed ? 'Done' : 'Pending'}
                        </span>
                    </li>
                `;
            }).join('');

            this.elements.detailHabits.querySelectorAll('.calendar-habit-row').forEach(row => {
                row.addEventListener('click', () => {
                    const targetDate = new Date(row.dataset.date + 'T00:00:00');
                    HabitLogic.toggleCompletion(row.dataset.habitId, targetDate);
                    this.renderCalendarGrid();
                    this.showCalendarDetail(row.dataset.date);
                });
            });
        }

        this.elements.calendarDetail.style.display = 'block';
    },

    // ========================================
    // Insights
    // ========================================
    renderInsights() {
        this.renderCompletionRing();
        this.renderTopStreaks();
        this.renderCategoryChart();
        this.renderHeatmap();
        this.renderConsistencyScore();
        this.renderDayAnalysis();
    },

    renderCompletionRing() {
        const monthly = Statistics.getMonthlyCompletionRate();
        const circumference = 314;
        const offset = circumference - (monthly.rate / 100) * circumference;

        this.elements.completionRing.style.strokeDashoffset = offset;
        this.elements.completionPercent.textContent = `${Math.round(monthly.rate)}%`;
        this.elements.totalCompletions.textContent = monthly.completed;
        this.elements.totalExpected.textContent = monthly.expected;
    },

    renderTopStreaks() {
        const streaks = Statistics.getTopStreaks(5);

        if (streaks.length === 0) {
            this.elements.topStreaks.innerHTML = `
                <div style="text-align: center; color: var(--color-text-muted); padding: var(--space-4); font-size: var(--font-size-sm);">
                    No streaks yet. Complete a habit today to begin!
                </div>
            `;
            return;
        }

        this.elements.topStreaks.innerHTML = streaks.map((streak, index) => `
            <div class="streak-item">
                <span class="streak-rank">${index + 1}</span>
                <div class="streak-info">
                    <div class="streak-name">${Utils.escapeHtml(streak.name)}</div>
                    <div class="streak-count">Best: ${streak.bestStreak}d • Current: ${streak.currentStreak}d</div>
                </div>
                <span class="streak-days">${streak.bestStreak}d</span>
            </div>
        `).join('');
    },

    renderCategoryChart() {
        const categories = Statistics.getCategoryBreakdown();

        if (categories.length === 0) {
            this.elements.categoryChart.innerHTML = `
                <div style="text-align: center; color: var(--color-text-muted); padding: var(--space-4); font-size: var(--font-size-sm);">
                    No category data yet
                </div>
            `;
            return;
        }

        this.elements.categoryChart.innerHTML = categories.map(cat => `
            <div class="category-bar">
                <div class="category-label">${this.getCategoryLabel(cat.category)}</div>
                <div class="category-bar-track">
                    <div class="category-bar-fill" style="width: ${cat.rate}%;"></div>
                </div>
                <span class="category-value">${Math.round(cat.rate)}%</span>
            </div>
        `).join('');
    },

    renderHeatmap() {
        const heatmapData = Statistics.getHeatmapData();
        const years = {};

        Object.entries(heatmapData).forEach(([dateStr, data]) => {
            const year = new Date(dateStr + 'T00:00:00').getFullYear();
            if (!years[year]) years[year] = {};
            years[year][dateStr] = data;
        });

        const sortedYears = Object.keys(years).sort((a, b) => b - a);

        this.elements.heatmap.innerHTML = `
            <div class="heatmap-years">
                ${sortedYears.map(year => `
                    <div class="heatmap-year">
                        <div class="heatmap-year-label">${year}</div>
                        <div class="heatmap-grid" data-year="${year}">
                            ${this.renderHeatmapYearGrid(year, years[year])}
                        </div>
                    </div>
                `).join('')}
            </div>
            <div class="heatmap-legend">
                <span>Less</span>
                <div class="heatmap-legend-colors">
                    <div class="heatmap-legend-color" style="background: var(--color-bg-subtle)"></div>
                    <div class="heatmap-legend-color" style="background: #E5E7EB"></div>
                    <div class="heatmap-legend-color" style="background: #9CA3AF"></div>
                    <div class="heatmap-legend-color" style="background: #4B5563"></div>
                    <div class="heatmap-legend-color" style="background: #111111"></div>
                </div>
                <span>More</span>
            </div>
        `;
    },

    renderHeatmapYearGrid(year, data) {
        const startOfYear = new Date(year, 0, 1);
        const endOfYear = new Date(year, 11, 31);
        const startDay = startOfYear.getDay();
        const totalDays = Math.round((endOfYear - startOfYear) / (1000 * 60 * 60 * 24)) + 1;

        let html = '';
        for (let i = 0; i < startDay; i++) {
            html += '<div class="heatmap-cell" style="opacity: 0;"></div>';
        }

        for (let day = 0; day < totalDays; day++) {
            const date = new Date(startOfYear);
            date.setDate(date.getDate() + day);
            const dateStr = Utils.formatDate(date);
            const cellData = data[dateStr];
            const isToday = Utils.isToday(date);

            let classes = 'heatmap-cell';
            if (cellData && cellData.level > 0) classes += ` level-${cellData.level}`;
            if (isToday) classes += ' today';

            html += `<div class="${classes}" title="${dateStr}: ${cellData?.completed || 0}/${cellData?.total || 0}"></div>`;
        }

        return html;
    },

    renderConsistencyScore() {
        const { score, description } = Statistics.getConsistencyScore();
        this.elements.scoreValue.textContent = score;
        this.elements.scoreFill.style.width = `${score}%`;
        this.elements.scoreDesc.textContent = description;
    },

    renderDayAnalysis() {
        const { best, worst, all } = Statistics.getDayAnalysis();

        if (!best || !worst) {
            this.elements.dayAnalysis.innerHTML = `
                <div style="text-align: center; color: var(--color-text-muted); padding: var(--space-4); font-size: var(--font-size-sm);">
                    Not enough data yet. Track habits across a few days!
                </div>
            `;
            return;
        }

        this.elements.dayAnalysis.innerHTML = all.map(day => `
            <div class="day-stat ${day.name === best.name ? 'best' : day.name === worst.name ? 'worst' : ''}">
                <span class="day-name">${day.name}</span>
                <div class="day-rate">
                    <div class="day-rate-fill" style="width: ${day.rate}%;"></div>
                </div>
                <span class="day-percent">${Math.round(day.rate)}%</span>
            </div>
        `).join('');
    },

    // ========================================
    // Modals
    // ========================================
    openHabitModal(habitId) {
        const habit = State.habits.find(h => h.id === habitId);
        if (!habit) return;

        State.selectedHabitId = habitId;

        const today = new Date();
        const streak = HabitLogic.calculateStreak(habitId);
        const bestStreak = HabitLogic.calculateBestStreak(habitId);
        const monthlyRate = HabitLogic.getCompletionRate(habitId, Utils.startOfMonth(today), today);

        const history = [];
        for (let i = 0; i < 14; i++) {
            const date = Utils.addDays(today, -i);
            const active = HabitLogic.isHabitActiveOnDate(habit, date);
            history.push({
                date,
                active,
                completed: active ? HabitLogic.getCompletion(habitId, date) : false
            });
        }

        this.elements.modalBody.innerHTML = `
            <div class="modal-habit-header">
                <div class="modal-habit-icon" style="background: ${habit.color || '#111111'};">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color: #FFFFFF;">
                        ${this.getCategoryIcon(habit.category)}
                    </svg>
                </div>
                <div class="modal-habit-info">
                    <h3>${Utils.escapeHtml(habit.name)}</h3>
                    <p>${this.getFrequencyLabel(habit)} • ${this.getCategoryLabel(habit.category)}</p>
                </div>
            </div>

            <div class="modal-stats">
                <div class="modal-stat">
                    <div class="modal-stat-value">${streak}</div>
                    <div class="modal-stat-label">Current</div>
                </div>
                <div class="modal-stat">
                    <div class="modal-stat-value">${bestStreak}</div>
                    <div class="modal-stat-label">Best</div>
                </div>
                <div class="modal-stat">
                    <div class="modal-stat-value">${monthlyRate.completed}/${monthlyRate.expected}</div>
                    <div class="modal-stat-label">This Month</div>
                </div>
            </div>

            <div class="modal-section">
                <h4>Last 14 Days</h4>
                <div class="modal-history">
                    ${history.map(h => h.active ? `
                        <div class="history-day">
                            <span class="history-date">${Utils.formatShortDate(h.date)}</span>
                            <span class="history-status ${h.completed ? 'completed' : 'missed'}">
                                ${h.completed ? '✓ Done' : '— Missed'}
                            </span>
                        </div>
                    ` : `
                        <div class="history-day" style="color: var(--color-text-muted);">
                            <span class="history-date">${Utils.formatShortDate(h.date)}</span>
                            <span>Rest day</span>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;

        this.elements.habitModal.showModal();
    },

    openConfirmDelete(habitId = null) {
        State.habitToDelete = habitId || State.selectedHabitId;
        if (State.habitToDelete) {
            this.elements.confirmModal.showModal();
        }
    },

    confirmDelete() {
        if (State.habitToDelete) {
            State.habits = State.habits.filter(h => h.id !== State.habitToDelete);
            Object.values(State.completions).forEach(dayCompletions => {
                delete dayCompletions[State.habitToDelete];
            });

            Storage.save();
            State.habitToDelete = null;
            if (this.elements.habitModal.open) this.elements.habitModal.close();
            this.renderCurrentPage();
        }
        this.elements.confirmModal.close();
    },

    closeConfirmModal() {
        State.habitToDelete = null;
        this.elements.confirmModal.close();
    },

    // ========================================
    // Categories & Helpers
    // ========================================
    getCategoryLabel(category) {
        const labels = {
            study: '📚 Study',
            code: '💻 Code',
            create: '🎬 Create',
            skill: '⚡ Skill',
            habit: '🎯 Habit',
            // Backwards compatibility for previously saved habits
            health: '💪 Habit',
            productivity: '⚡ Skill',
            learning: '📚 Study',
            mindfulness: '🎯 Habit',
            creative: '🎬 Create',
            other: '📌 Habit'
        };
        return labels[category] || labels.habit;
    },

    getCategoryEmoji(category) {
        const emojis = {
            study: '📚',
            code: '💻',
            create: '🎬',
            skill: '⚡',
            habit: '🎯',
            health: '💪',
            productivity: '⚡',
            learning: '📚',
            mindfulness: '🧘',
            creative: '🎬',
            other: '📌'
        };
        return emojis[category] || '🎯';
    },

    getCategoryIcon(category) {
        const icons = {
            study: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
            code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
            create: '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>',
            skill: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
            habit: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>'
        };
        return icons[category] || icons.habit;
    },

    getFrequencyLabel(habit) {
        switch (habit.frequency) {
            case 'daily': return 'Daily';
            case 'weekdays': return 'Weekdays';
            case 'weekends': return 'Weekends';
            case 'custom': {
                const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
                return habit.customDays?.map(d => days[d]).join(', ') || 'Custom';
            }
            default: return 'Daily';
        }
    }
};

// ========================================
// Initialize App & PWA Service Worker
// ========================================
document.addEventListener('DOMContentLoaded', () => {
    Storage.load();
    UI.init();

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
        navigator.serviceWorker.register('./sw.js').catch(err => {
            console.warn('Service worker registration skipped:', err);
        });
    }
});

document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
        Storage.load();
        UI.renderCurrentPage();
    }
});

window.HabitFlow = { State, Storage, HabitLogic, Statistics, UI, Utils };