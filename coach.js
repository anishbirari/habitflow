/**
 * Adaptive Habit Coach
 * Analyzes habit behavior dynamically and integrates recommendations
 * into daily check-ins (Home) and the Insights dashboard.
 */
(function () {
    if (!window.HabitFlow) return;

    const { State, Storage, HabitLogic, Statistics, UI, Utils } = window.HabitFlow;
    const DISMISS_KEY = 'habitflow_coach_dismissed';

    const AdaptiveCoach = {
        toastTimer: null,

        getDismissed() {
            try {
                return JSON.parse(localStorage.getItem(DISMISS_KEY) || '{}');
            } catch {
                return {};
            }
        },

        dismissHabit(habitId) {
            const map = this.getDismissed();
            map[habitId] = Date.now() + 3 * 24 * 60 * 60 * 1000;
            localStorage.setItem(DISMISS_KEY, JSON.stringify(map));
            UI.renderCurrentPage();
            this.showToast('Suggestion snoozed for 3 days.', 'neutral');
        },

        isDismissed(habitId) {
            const map = this.getDismissed();
            return map[habitId] && map[habitId] > Date.now();
        },

        getEffectiveStartDate(habit) {
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            let start = habit.createdAt ? new Date(habit.createdAt) : new Date(today);
            start.setHours(0, 0, 0, 0);

            Object.entries(State.completions).forEach(([dateStr, dayMap]) => {
                if (dayMap && dayMap[habit.id] === true) {
                    const d = new Date(dateStr + 'T00:00:00');
                    if (d < start) start = d;
                }
            });

            return start;
        },

        analyzeHabit(habit) {
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const startDate = this.getEffectiveStartDate(habit);
            const streak = HabitLogic.calculateStreak(habit.id);
            const bestStreak = HabitLogic.calculateBestStreak(habit.id);
            const doneToday = HabitLogic.getCompletion(habit.id, today);
            const scheduledToday = HabitLogic.isHabitActiveOnDate(habit, today);

            let expected14 = 0, completed14 = 0;
            let expected7 = 0, completed7 = 0;
            let weekdayExp = 0, weekdayDone = 0;
            let weekendExp = 0, weekendDone = 0;
            let consecutiveMisses = 0;
            let countingMisses = true;

            for (let i = 1; i <= 14; i++) {
                const d = Utils.addDays(today, -i);
                if (d < startDate) break;

                if (HabitLogic.isHabitActiveOnDate(habit, d)) {
                    const done = HabitLogic.getCompletion(habit.id, d);
                    const dayOfWeek = d.getDay();
                    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

                    expected14++;
                    if (done) completed14++;

                    if (i <= 7) {
                        expected7++;
                        if (done) completed7++;
                    }

                    if (isWeekend) {
                        weekendExp++;
                        if (done) weekendDone++;
                    } else {
                        weekdayExp++;
                        if (done) weekdayDone++;
                    }

                    if (countingMisses) {
                        if (!done) consecutiveMisses++;
                        else countingMisses = false;
                    }
                }
            }

            if (scheduledToday && doneToday) {
                expected14++;
                completed14++;
                expected7++;
                completed7++;
                consecutiveMisses = 0;
            }

            const rate14 = expected14 > 0 ? Math.round((completed14 / expected14) * 100) : (doneToday ? 100 : 0);
            const rate7 = expected7 > 0 ? Math.round((completed7 / expected7) * 100) : rate14;
            const weekdayRate = weekdayExp > 0 ? Math.round((weekdayDone / weekdayExp) * 100) : null;
            const weekendRate = weekendExp > 0 ? Math.round((weekendDone / weekendExp) * 100) : null;
            const weekendDropoff =
                habit.frequency === 'daily' &&
                weekdayExp >= 2 &&
                weekendExp >= 1 &&
                weekdayRate >= 65 &&
                weekendRate <= 35;

            const currentHour = new Date().getHours();
            const isLateUnchecked = scheduledToday && !doneToday && currentHour >= 20;

            let status = 'steady';
            if (consecutiveMisses >= 2 || (expected14 >= 3 && rate14 < 50) || weekendDropoff) {
                status = 'struggling';
            } else if (streak >= 5 || (expected7 >= 3 && rate7 >= 80) || (streak >= 3 && rate7 >= 75)) {
                status = 'thriving';
            } else if (doneToday && streak >= 1) {
                status = 'momentum';
            } else if (isLateUnchecked && streak === 0) {
                status = 'at-risk';
            } else if (expected14 === 0) {
                status = 'new';
            }

            return {
                habit,
                status,
                streak,
                bestStreak,
                doneToday,
                scheduledToday,
                rate7,
                rate14,
                expected14,
                consecutiveMisses,
                weekendDropoff,
                level: habit.level || 1
            };
        },

        findBestAnchorHabit(excludeId) {
            const candidates = State.habits
                .filter(h => h.id !== excludeId && h.active)
                .map(h => this.analyzeHabit(h))
                .filter(a => a.rate14 >= 65 || a.streak >= 2 || a.doneToday)
                .sort((a, b) => (b.rate14 + b.streak * 10) - (a.rate14 + a.streak * 10));

            return candidates.length > 0 ? candidates[0].habit : null;
        },

        getFrequencySuggestion(analysis) {
            const { habit, weekendDropoff } = analysis;
            if (weekendDropoff) {
                return {
                    label: 'Switch to Weekdays',
                    reason: 'Your weekday consistency is strong, but weekends break your streak.',
                    payload: { frequency: 'weekdays', customDays: undefined }
                };
            }
            if (habit.frequency === 'daily') {
                return {
                    label: 'Ease to 3x / Week',
                    reason: 'Drop to Mon / Wed / Fri temporarily to rebuild an automatic rhythm.',
                    payload: { frequency: 'custom', customDays: [1, 3, 5] }
                };
            }
            if (habit.frequency === 'weekdays') {
                return {
                    label: 'Ease to 3x / Week',
                    reason: 'Aim for Mon / Wed / Fri first—consistency beats intensity.',
                    payload: { frequency: 'custom', customDays: [1, 3, 5] }
                };
            }
            if (habit.frequency === 'custom' && Array.isArray(habit.customDays) && habit.customDays.length > 2) {
                return {
                    label: 'Ease to 2x / Week',
                    reason: 'Focus on just Mon & Thu until completing feels effortless.',
                    payload: { frequency: 'custom', customDays: [1, 4] }
                };
            }
            return null;
        },

        getReminderSuggestion(habit) {
            const categoryDefaults = {
                study: { time: '08:30', label: '8:30 AM', reason: 'Morning focus blocks have fewer distractions for study.' },
                code: { time: '18:30', label: '6:30 PM', reason: 'A dedicated early-evening slot keeps coding consistent.' },
                create: { time: '17:30', label: '5:30 PM', reason: 'Late afternoon works well for creative sessions before fatigue sets in.' },
                skill: { time: '20:00', label: '8:00 PM', reason: 'A short evening wind-down window makes skill practice stick.' },
                habit: { time: '08:00', label: '8:00 AM', reason: 'Morning habits have the highest completion rate.' }
            };

            if (!habit.reminder) {
                const def = categoryDefaults[habit.category] || categoryDefaults.habit;
                return {
                    time: def.time,
                    label: `Set ${def.label} Reminder`,
                    reason: `No reminder is set yet. ${def.reason}`
                };
            }

            const hour = parseInt(habit.reminder.split(':')[0], 10);
            if (hour >= 20) {
                return {
                    time: '08:00',
                    label: 'Move Reminder to 8:00 AM',
                    reason: `Your ${habit.reminder} reminder lands late when energy is low—try morning instead.`
                };
            }
            if (hour < 12) {
                return {
                    time: '18:30',
                    label: 'Move Reminder to 6:30 PM',
                    reason: `Morning (${habit.reminder}) has been tough to catch—try an early-evening cue.`
                };
            }
            return {
                time: '08:00',
                label: 'Move Reminder to 8:00 AM',
                reason: `Midday (${habit.reminder}) gets interrupted easily—anchor it at the start of your day.`
            };
        },

        getHabitStackSuggestion(habit) {
            const anchor = this.findBestAnchorHabit(habit.id);
            if (anchor) {
                return {
                    cue: `After "${anchor.name}", immediately do 2 minutes of "${habit.name}".`,
                    anchorName: anchor.name
                };
            }

            const categoryAnchors = {
                study: `Right after sitting at your desk with water, open your notes for 5 mins of "${habit.name}".`,
                code: `Right after opening your laptop—before checking any tabs—start 5 mins of "${habit.name}".`,
                create: `Right after finishing a study session, spend 10 mins on "${habit.name}".`,
                skill: `Right after dinner, do a 5-minute starter rep of "${habit.name}".`,
                habit: `Right after brushing your teeth in the morning, trigger "${habit.name}".`
            };

            return {
                cue: categoryAnchors[habit.category] || categoryAnchors.habit,
                anchorName: null
            };
        },

        getLevelUpSuggestion(analysis) {
            const { habit, level, streak } = analysis;
            if (habit.frequency !== 'daily') {
                return {
                    action: 'upgrade-daily',
                    label: 'Level Up to Daily',
                    reason: `You're crushing this (${analysis.rate7}% this week). Ready to make it a daily anchor?`
                };
            }

            const nextLevel = level + 1;
            return {
                action: 'level-up-intensity',
                label: `Unlock Level ${nextLevel}`,
                reason: `${streak >= 5 ? `${streak}-day streak!` : `${analysis.rate7}% completion!`} Raise the bar by ~20% (extra 5 mins or 1 tougher rep).`
            };
        },

        buildCoachingReport() {
            const activeHabits = State.habits.filter(h => h.active);
            const analyses = activeHabits.map(h => this.analyzeHabit(h));

            const struggling = analyses.filter(a => a.status === 'struggling' || a.status === 'at-risk');
            const thriving = analyses.filter(a => a.status === 'thriving');
            const momentum = analyses.filter(a => a.status === 'momentum');

            const stats = Statistics.getOverallStats();
            const allDoneToday = stats.totalToday > 0 && stats.completedToday === stats.totalToday;

            let headline = 'Ready to build momentum today.';
            let subtext = 'Check off your first habit to activate real-time coaching insights.';
            let tone = 'neutral';

            if (State.habits.length === 0) {
                headline = 'Welcome to your Adaptive Habit Coach';
                subtext = 'Add 1–3 core daily habits first. As you check in, I will adapt your schedule, reminders, and difficulty automatically.';
            } else if (allDoneToday) {
                headline = 'Daily sweep complete — take your reward!';
                subtext = stats.currentStreak >= 5
                    ? `${stats.currentStreak}-day streak active. You earned a guilt-free break—check Insights for Level-Up options.`
                    : `Every habit for today is locked in (${stats.completedToday}/${stats.totalToday}). Consistency compounds fast.`;
                tone = 'success';
            } else if (struggling.length > 0) {
                const top = struggling[0];
                headline = `Let's make "${top.habit.name}" easier to win`;
                subtext = top.consecutiveMisses >= 2
                    ? `Missed ${top.consecutiveMisses} scheduled sessions in a row. Try shrinking frequency, shifting the reminder, or habit-stacking.`
                    : `Running late or dipping below 50%? Use a 2-minute starter version today to keep the chain alive.`;
                tone = 'adjust';
            } else if (thriving.length > 0) {
                const top = thriving[0];
                headline = `"${top.habit.name}" is ready to level up`;
                subtext = `${top.streak}-day streak and ${top.rate7}% weekly consistency. Push slightly further or upgrade its frequency.`;
                tone = 'success';
            } else if (stats.completedToday > 0) {
                const remaining = stats.totalToday - stats.completedToday;
                headline = `Nice momentum — ${remaining} left today`;
                subtext = `You've checked off ${stats.completedToday}/${stats.totalToday}. Stack the next one right after your next break.`;
                tone = 'success';
            }

            return { analyses, struggling, thriving, momentum, headline, subtext, tone, allDoneToday };
        },

        applyAction(actionType, habitId) {
            const index = State.habits.findIndex(h => h.id === habitId);
            if (index === -1) return;

            const habit = State.habits[index];
            const analysis = this.analyzeHabit(habit);

            if (actionType === 'reduce-frequency') {
                const freqSug = this.getFrequencySuggestion(analysis);
                if (!freqSug) return;
                habit.frequency = freqSug.payload.frequency;
                habit.customDays = freqSug.payload.customDays;
                Storage.save();
                UI.renderCurrentPage();
                this.showToast(`Adjusted "${habit.name}" -> ${freqSug.label}. Smaller wins build bigger streaks.`, 'adjust');
                return;
            }

            if (actionType === 'shift-reminder') {
                const remSug = this.getReminderSuggestion(habit);
                habit.reminder = remSug.time;
                Storage.save();
                UI.renderCurrentPage();
                this.showToast(`Reminder for "${habit.name}" updated to ${remSug.time}.`, 'adjust');
                return;
            }

            if (actionType === 'apply-stack') {
                const stackSug = this.getHabitStackSuggestion(habit);
                const cleanBase = (habit.description || '').replace(/\n?\[Stack Cue\].*$/s, '').trim();
                habit.description = cleanBase ? `${cleanBase}\n[Stack Cue] ${stackSug.cue}` : `[Stack Cue] ${stackSug.cue}`;
                Storage.save();
                UI.renderCurrentPage();
                this.showToast(`Habit stack saved to "${habit.name}".`, 'success');
                return;
            }

            if (actionType === 'upgrade-daily') {
                habit.frequency = 'daily';
                habit.customDays = undefined;
                habit.level = (habit.level || 1) + 1;
                Storage.save();
                UI.renderCurrentPage();
                this.showToast(`Leveled up! "${habit.name}" is now Daily (Level ${habit.level}).`, 'success');
                return;
            }

            if (actionType === 'level-up-intensity') {
                habit.level = (habit.level || 1) + 1;
                const cleanBase = (habit.description || '').replace(/\n?\[Level \d+\].*$/s, '').trim();
                habit.description = cleanBase
                    ? `${cleanBase}\n[Level ${habit.level}] Stretch goal: +20% duration or difficulty.`
                    : `[Level ${habit.level}] Stretch goal: +20% duration or difficulty.`;
                Storage.save();
                UI.renderCurrentPage();
                this.showToast(`Unlocked Level ${habit.level} for "${habit.name}"! Keep pushing your edge.`, 'success');
            }
        },

        handleCheckInFeedback(habitId, date, completed) {
            const habit = State.habits.find(h => h.id === habitId);
            if (!habit) return;

            if (!completed) {
                this.showToast(`Unchecked "${habit.name}". No stress—jump back in when ready.`, 'neutral');
                return;
            }

            const stats = Statistics.getOverallStats();
            const analysis = this.analyzeHabit(habit);
            const isToday = Utils.isToday(date);

            if (isToday && stats.totalToday > 0 && stats.completedToday === stats.totalToday) {
                this.showToast(
                    `100% done for today! Reward yourself with a guilt-free break—"${habit.name}" sealed the sweep.`,
                    'success'
                );
                return;
            }

            if (analysis.streak === 3) {
                this.showToast(`3-day streak on "${habit.name}"! Momentum unlocked—keep the rhythm going.`, 'success');
            } else if (analysis.streak === 7) {
                this.showToast(`7-day full week on "${habit.name}"! Reward milestone hit—check Insights to Level Up.`, 'success');
            } else if (analysis.streak >= 14 && analysis.streak % 7 === 0) {
                this.showToast(`${analysis.streak} days strong on "${habit.name}"! That's real identity change.`, 'success');
            } else if (analysis.status === 'thriving') {
                this.showToast(`Crushing "${habit.name}" (${analysis.streak}d streak). Ready to Level Up in Insights!`, 'success');
            } else if (analysis.consecutiveMisses === 0 && analysis.expected14 >= 2 && analysis.rate14 < 50) {
                this.showToast(`Comeback rep logged for "${habit.name}"! Rebuilding the chain starts right here.`, 'success');
            } else {
                const remaining = Math.max(0, stats.totalToday - stats.completedToday);
                const nextNote = remaining > 0 ? ` ${remaining} habit${remaining > 1 ? 's' : ''} left today.` : '';
                this.showToast(`Checked off "${habit.name}" (${analysis.streak}d streak).${nextNote}`, 'success');
            }
        },

        showToast(message, tone = 'neutral') {
            let toast = document.getElementById('coach-toast');
            if (!toast) {
                toast = document.createElement('div');
                toast.id = 'coach-toast';
                toast.className = 'coach-toast';
                toast.setAttribute('role', 'status');
                toast.setAttribute('aria-live', 'polite');
                document.body.appendChild(toast);
            }

            toast.className = `coach-toast coach-toast--${tone} visible`;
            toast.innerHTML = `
                <span class="coach-toast-dot"></span>
                <span class="coach-toast-text">${Utils.escapeHtml(message)}</span>
            `;

            clearTimeout(this.toastTimer);
            this.toastTimer = setTimeout(() => {
                toast.classList.remove('visible');
            }, 4200);
        },

        renderHomeCoach() {
            const todaySection = document.querySelector('#page-home section[aria-labelledby="today-habits-heading"]');
            if (!todaySection) return;

            let slot = document.getElementById('home-coach-slot');
            if (!slot) {
                slot = document.createElement('section');
                slot.id = 'home-coach-slot';
                slot.className = 'section coach-home-section';
                todaySection.parentNode.insertBefore(slot, todaySection);
            }

            const report = this.buildCoachingReport();
            const topStruggling = report.struggling.find(a => !this.isDismissed(a.habit.id));
            const topThriving = report.thriving.find(a => !this.isDismissed(a.habit.id));

            let quickActionsHtml = '';
            if (topStruggling) {
                const freqSug = this.getFrequencySuggestion(topStruggling);
                const remSug = this.getReminderSuggestion(topStruggling.habit);
                const stackSug = this.getHabitStackSuggestion(topStruggling.habit);

                quickActionsHtml = `
                    <div class="coach-tip-box">
                        <span class="coach-tip-label">Habit Stack Idea:</span>
                        <span>${Utils.escapeHtml(stackSug.cue)}</span>
                    </div>
                    <div class="coach-actions">
                        ${freqSug ? `<button type="button" class="btn btn-primary btn-sm" data-coach-action="reduce-frequency" data-habit-id="${topStruggling.habit.id}">${freqSug.label}</button>` : ''}
                        <button type="button" class="btn btn-secondary btn-sm" data-coach-action="shift-reminder" data-habit-id="${topStruggling.habit.id}">${remSug.label}</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-coach-action="apply-stack" data-habit-id="${topStruggling.habit.id}">Save Stack Cue</button>
                        <button type="button" class="btn btn-ghost btn-sm" data-coach-dismiss="${topStruggling.habit.id}">Snooze</button>
                    </div>
                `;
            } else if (topThriving) {
                const lvlSug = this.getLevelUpSuggestion(topThriving);
                quickActionsHtml = `
                    <div class="coach-actions">
                        <button type="button" class="btn btn-primary btn-sm" data-coach-action="${lvlSug.action}" data-habit-id="${topThriving.habit.id}">${lvlSug.label}</button>
                        <button type="button" class="btn btn-secondary btn-sm" data-coach-nav="insights">Full Coach Breakdown</button>
                    </div>
                `;
            } else if (State.habits.length > 0) {
                quickActionsHtml = `
                    <div class="coach-actions">
                        <button type="button" class="btn btn-secondary btn-sm" data-coach-nav="insights">Open Adaptive Coach in Insights</button>
                    </div>
                `;
            }

            slot.innerHTML = `
                <article class="coach-banner coach-banner--${report.tone}">
                    <div class="coach-banner-top">
                        <div class="coach-badge">
                            <span class="coach-dot coach-dot--${report.tone}"></span>
                            <span>Adaptive Coach</span>
                        </div>
                        <span class="coach-summary-counts">
                            ${report.thriving.length} thriving • ${report.struggling.length} need support
                        </span>
                    </div>
                    <h3 class="coach-headline">${Utils.escapeHtml(report.headline)}</h3>
                    <p class="coach-subtext">${Utils.escapeHtml(report.subtext)}</p>
                    ${quickActionsHtml}
                </article>
            `;

            this.bindCoachControls(slot);
        },

        annotateDailyHabits() {
            const list = document.getElementById('today-habits-list');
            if (!list) return;

            list.querySelectorAll('.habit-item').forEach(item => {
                const habitId = item.dataset.habitId;
                const habit = State.habits.find(h => h.id === habitId);
                const meta = item.querySelector('.habit-meta');
                if (!habit || !meta) return;

                const analysis = this.analyzeHabit(habit);
                let pillHtml = '';

                if (analysis.level > 1) {
                    pillHtml += `<span class="coach-inline-pill coach-inline-pill--level">Lv.${analysis.level}</span>`;
                }

                if (analysis.status === 'struggling' || analysis.status === 'at-risk') {
                    pillHtml += `<span class="coach-inline-pill coach-inline-pill--adjust">Needs adjust</span>`;
                } else if (analysis.status === 'thriving') {
                    pillHtml += `<span class="coach-inline-pill coach-inline-pill--success">Level-up ready</span>`;
                }

                if (pillHtml) {
                    meta.insertAdjacentHTML('beforeend', pillHtml);
                }
            });
        },

        renderInsightsCoach() {
            const grid = document.querySelector('#page-insights .insights-grid');
            if (!grid) return;

            let card = document.getElementById('insights-coach-card');
            if (!card) {
                card = document.createElement('article');
                card.id = 'insights-coach-card';
                card.className = 'insight-card wide coach-insights-card';
                grid.insertBefore(card, grid.firstChild);
            }

            const report = this.buildCoachingReport();

            if (report.analyses.length === 0) {
                card.innerHTML = `
                    <div class="coach-insights-header">
                        <div>
                            <div class="coach-badge"><span class="coach-dot coach-dot--neutral"></span><span>Adaptive Habit Coach</span></div>
                            <h3>Personalized Behavior Analysis</h3>
                        </div>
                    </div>
                    <p class="coach-subtext">Create a habit and check in for a few days. Your coach will track completion patterns, detect friction points, and propose frequency, reminder, and habit-stacking adjustments here.</p>
                `;
                return;
            }

            const habitCardsHtml = report.analyses.map(analysis => {
                const { habit, status, streak, rate7, rate14, level } = analysis;
                const isStruggling = status === 'struggling' || status === 'at-risk';
                const isThriving = status === 'thriving';

                let statusLabel = 'Building Rhythm';
                let statusTone = 'neutral';
                let bodyHtml = '';
                let actionsHtml = '';

                if (isStruggling) {
                    statusLabel = status === 'at-risk' ? 'At Risk Today' : 'Needs Support';
                    statusTone = 'adjust';

                    const freqSug = this.getFrequencySuggestion(analysis);
                    const remSug = this.getReminderSuggestion(habit);
                    const stackSug = this.getHabitStackSuggestion(habit);

                    bodyHtml = `
                        <ul class="coach-rec-list">
                            ${freqSug ? `<li><strong>Reduce friction:</strong> ${Utils.escapeHtml(freqSug.reason)}</li>` : ''}
                            <li><strong>Reminder timing:</strong> ${Utils.escapeHtml(remSug.reason)}</li>
                            <li><strong>Habit stack:</strong> ${Utils.escapeHtml(stackSug.cue)}</li>
                        </ul>
                    `;

                    actionsHtml = `
                        <div class="coach-actions">
                            ${freqSug ? `<button type="button" class="btn btn-primary btn-sm" data-coach-action="reduce-frequency" data-habit-id="${habit.id}">${freqSug.label}</button>` : ''}
                            <button type="button" class="btn btn-secondary btn-sm" data-coach-action="shift-reminder" data-habit-id="${habit.id}">${remSug.label}</button>
                            <button type="button" class="btn btn-secondary btn-sm" data-coach-action="apply-stack" data-habit-id="${habit.id}">Save Stack Cue</button>
                        </div>
                    `;
                } else if (isThriving) {
                    statusLabel = 'Ready to Level Up';
                    statusTone = 'success';

                    const lvlSug = this.getLevelUpSuggestion(analysis);
                    bodyHtml = `
                        <p class="coach-rec-text">
                            <strong>Reward earned:</strong> ${Utils.escapeHtml(lvlSug.reason)} Celebrate the consistency before raising the target.
                        </p>
                    `;
                    actionsHtml = `
                        <div class="coach-actions">
                            <button type="button" class="btn btn-primary btn-sm" data-coach-action="${lvlSug.action}" data-habit-id="${habit.id}">${lvlSug.label}</button>
                        </div>
                    `;
                } else if (status === 'momentum') {
                    statusLabel = 'Strong Momentum';
                    statusTone = 'success';
                    const daysToLevelUp = Math.max(1, 3 - streak);
                    bodyHtml = `
                        <p class="coach-rec-text">
                            Today is checked off! Keep this pace for <strong>${daysToLevelUp} more day${daysToLevelUp > 1 ? 's' : ''}</strong> to unlock your first Level-Up recommendation.
                        </p>
                    `;
                } else {
                    const stackSug = this.getHabitStackSuggestion(habit);
                    bodyHtml = `
                        <p class="coach-rec-text">
                            Steady progress. To make it automatic, try stacking it: <em>${Utils.escapeHtml(stackSug.cue)}</em>
                        </p>
                    `;
                    actionsHtml = `
                        <div class="coach-actions">
                            <button type="button" class="btn btn-secondary btn-sm" data-coach-action="apply-stack" data-habit-id="${habit.id}">Save Stack Cue</button>
                        </div>
                    `;
                }

                return `
                    <div class="coach-habit-card">
                        <div class="coach-habit-top">
                            <div class="coach-habit-title-wrap">
                                <span class="coach-habit-title">${Utils.escapeHtml(habit.name)}</span>
                                ${level > 1 ? `<span class="coach-inline-pill coach-inline-pill--level">Lv.${level}</span>` : ''}
                            </div>
                            <span class="coach-status-pill coach-status-pill--${statusTone}">${statusLabel}</span>
                        </div>
                        <div class="coach-habit-metrics">
                            <span>7d: <strong>${rate7}%</strong></span>
                            <span>14d: <strong>${rate14}%</strong></span>
                            <span>Streak: <strong>${streak}d</strong></span>
                            <span>Reminder: <strong>${habit.reminder || 'None'}</strong></span>
                        </div>
                        ${bodyHtml}
                        ${actionsHtml}
                    </div>
                `;
            }).join('');

            card.innerHTML = `
                <div class="coach-insights-header">
                    <div>
                        <div class="coach-badge">
                            <span class="coach-dot coach-dot--${report.tone}"></span>
                            <span>Adaptive Habit Coach</span>
                        </div>
                        <h3>${Utils.escapeHtml(report.headline)}</h3>
                        <p class="coach-subtext">${Utils.escapeHtml(report.subtext)}</p>
                    </div>
                    <div class="coach-kpi-pills">
                        <span class="coach-kpi"><span class="coach-dot coach-dot--success"></span>${report.thriving.length + report.momentum.length} On Track</span>
                        <span class="coach-kpi"><span class="coach-dot coach-dot--adjust"></span>${report.struggling.length} Need Adjust</span>
                    </div>
                </div>
                <div class="coach-habit-grid">
                    ${habitCardsHtml}
                </div>
            `;

            this.bindCoachControls(card);
        },

        bindCoachControls(container) {
            container.querySelectorAll('[data-coach-action]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.applyAction(btn.dataset.coachAction, btn.dataset.habitId);
                });
            });

            container.querySelectorAll('[data-coach-dismiss]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.dismissHabit(btn.dataset.coachDismiss);
                });
            });

            container.querySelectorAll('[data-coach-nav]').forEach(btn => {
                btn.addEventListener('click', () => {
                    UI.navigateTo(btn.dataset.coachNav);
                });
            });
        }
    };

    const origToggle = HabitLogic.toggleCompletion.bind(HabitLogic);
    HabitLogic.toggleCompletion = function (habitId, date) {
        const newState = origToggle(habitId, date);
        AdaptiveCoach.handleCheckInFeedback(habitId, date, newState);
        return newState;
    };

    const origRenderHome = UI.renderHome.bind(UI);
    UI.renderHome = function () {
        origRenderHome();
        AdaptiveCoach.renderHomeCoach();
        AdaptiveCoach.annotateDailyHabits();
    };

    const origRenderInsights = UI.renderInsights.bind(UI);
    UI.renderInsights = function () {
        origRenderInsights();
        AdaptiveCoach.renderInsightsCoach();
    };

    window.HabitFlow.Coach = AdaptiveCoach;
})();