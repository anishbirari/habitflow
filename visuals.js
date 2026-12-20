/**
 * HabitFlow Visual Analytics & Enhanced Calendar
 * Adds Calendar status/streak-break markers and Insights SVG charts
 * (Streak Growth, Consistency Trends, Behavioral Patterns).
 */
(function () {
    if (!window.HabitFlow) return;

    const { State, HabitLogic, UI, Utils } = window.HabitFlow;

    const Visuals = {
        // ========================================
        // Shared Date & Habit Helpers
        // ========================================
        todayMidnight() {
            const d = new Date();
            d.setHours(0, 0, 0, 0);
            return d;
        },

        getHabitStartDate(habit) {
            const today = this.todayMidnight();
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

        getExpectedHabitsOnDate(date) {
            const target = new Date(date);
            target.setHours(0, 0, 0, 0);
            return State.habits.filter(h => {
                if (!HabitLogic.isHabitActiveOnDate(h, target)) return false;
                return target >= this.getHabitStartDate(h);
            });
        },

        getPriorHabitStreak(habit, beforeDate) {
            const start = this.getHabitStartDate(habit);
            let streak = 0;
            let cursor = Utils.addDays(beforeDate, -1);

            for (let i = 0; i < 90; i++) {
                if (cursor < start) break;
                if (HabitLogic.isHabitActiveOnDate(habit, cursor)) {
                    if (HabitLogic.getCompletion(habit.id, cursor)) {
                        streak++;
                    } else {
                        break;
                    }
                }
                cursor = Utils.addDays(cursor, -1);
            }
            return streak;
        },

        evaluateDay(date) {
            const target = new Date(date);
            target.setHours(0, 0, 0, 0);
            const today = this.todayMidnight();
            const isFuture = target > today;
            const isToday = target.getTime() === today.getTime();
            const isPast = target < today;

            const expected = isFuture
                ? HabitLogic.getHabitsForDate(target)
                : this.getExpectedHabitsOnDate(target);

            const completions = HabitLogic.getCompletionsForDate(target);
            let completed = 0;
            const brokenHabits = [];

            expected.forEach(h => {
                if (completions[h.id] === true) {
                    completed++;
                } else if (isPast) {
                    const prior = this.getPriorHabitStreak(h, target);
                    if (prior >= 2) {
                        brokenHabits.push({ name: h.name, length: prior });
                    }
                }
            });

            let status = 'none';
            if (!isFuture && expected.length > 0) {
                if (completed === expected.length) {
                    status = 'completed';
                } else if (completed > 0) {
                    status = 'partial';
                } else if (isPast) {
                    status = 'missed';
                } else if (isToday) {
                    status = 'pending';
                }
            }

            return {
                date: target,
                dateStr: Utils.formatDate(target),
                expectedCount: expected.length,
                completedCount: completed,
                rate: expected.length > 0 ? Math.round((completed / expected.length) * 100) : null,
                status,
                isToday,
                isPast,
                isFuture,
                isStreakBreak: brokenHabits.length > 0,
                brokenHabits
            };
        },

        // ========================================
        // Enhanced Calendar Rendering
        // ========================================
        enhanceCalendar() {
            const calendarEl = document.getElementById('calendar');
            const calendarCard = document.querySelector('.calendar-card');
            if (!calendarEl || !calendarCard) return;

            const viewDate = State.currentCalendarDate;
            const year = viewDate.getFullYear();
            const month = viewDate.getMonth();
            const daysInMonth = Utils.daysInMonth(viewDate);

            // Evaluate every day in the visible month
            const monthMap = {};
            let completedDays = 0;
            let partialDays = 0;
            let missedDays = 0;
            let streakBreaks = 0;
            let totalExpected = 0;
            let totalCompleted = 0;

            for (let day = 1; day <= daysInMonth; day++) {
                const d = new Date(year, month, day);
                const info = this.evaluateDay(d);
                monthMap[info.dateStr] = info;

                if (info.status === 'completed') completedDays++;
                else if (info.status === 'partial') partialDays++;
                else if (info.status === 'missed') missedDays++;

                if (info.isStreakBreak) streakBreaks++;

                if (!info.isFuture && info.expectedCount > 0) {
                    totalExpected += info.expectedCount;
                    totalCompleted += info.completedCount;
                }
            }

            const monthRate = totalExpected > 0 ? Math.round((totalCompleted / totalExpected) * 100) : 0;

            // Render or update Month Summary Strip
            let strip = document.getElementById('calendar-summary-strip');
            if (!strip) {
                strip = document.createElement('div');
                strip.id = 'calendar-summary-strip';
                strip.className = 'cal-summary-strip';
                const header = calendarCard.querySelector('.calendar-header');
                if (header) header.insertAdjacentElement('afterend', strip);
            }

            strip.innerHTML = `
                <div class="cal-summary-item">
                    <span class="cal-summary-val"><span class="cal-mini-dot cal-mini-dot--complete"></span>${completedDays}</span>
                    <span class="cal-summary-lbl">Completed</span>
                </div>
                <div class="cal-summary-item">
                    <span class="cal-summary-val"><span class="cal-mini-dot cal-mini-dot--missed"></span>${missedDays}</span>
                    <span class="cal-summary-lbl">Missed</span>
                </div>
                <div class="cal-summary-item">
                    <span class="cal-summary-val"><span class="cal-mini-dot cal-mini-dot--break"></span>${streakBreaks}</span>
                    <span class="cal-summary-lbl">Streak Breaks</span>
                </div>
                <div class="cal-summary-item">
                    <span class="cal-summary-val">${monthRate}%</span>
                    <span class="cal-summary-lbl">Month Rate</span>
                </div>
            `;

            // Decorate every calendar tile
            calendarEl.querySelectorAll('.calendar-day').forEach(tile => {
                const dateStr = tile.dataset.date;
                const isOther = tile.classList.contains('other-month');
                const info = !isOther && monthMap[dateStr]
                    ? monthMap[dateStr]
                    : this.evaluateDay(new Date(dateStr + 'T00:00:00'));

                tile.classList.remove('completed', 'partial', 'missed', 'streak-break', 'streak-chain', 'has-completion');

                if (!isOther && info.status !== 'none') {
                    if (info.status === 'completed') tile.classList.add('completed');
                    if (info.status === 'partial') tile.classList.add('partial');
                    if (info.status === 'missed') tile.classList.add('missed');
                    if (info.isStreakBreak) tile.classList.add('streak-break');

                    // Subtle chain shading when part of a 2+ day completed run
                    if (info.status === 'completed') {
                        const prevStr = Utils.formatDate(Utils.addDays(info.date, -1));
                        const nextStr = Utils.formatDate(Utils.addDays(info.date, 1));
                        const prevCompleted = monthMap[prevStr]?.status === 'completed';
                        const nextCompleted = monthMap[nextStr]?.status === 'completed';
                        if (prevCompleted || nextCompleted) {
                            tile.classList.add('streak-chain');
                        }
                    }
                }

                // Clear old injected markers
                tile.querySelectorAll('.cal-markers, .cal-break-badge').forEach(el => el.remove());

                if (!isOther && info.expectedCount > 0 && !info.isFuture) {
                    const markerWrap = document.createElement('span');
                    markerWrap.className = 'cal-markers';

                    if (info.status === 'completed') {
                        markerWrap.innerHTML = '<span class="cal-dot cal-dot--complete" aria-hidden="true"></span>';
                    } else if (info.status === 'partial') {
                        markerWrap.innerHTML = '<span class="cal-dot cal-dot--partial" aria-hidden="true"></span>';
                    } else if (info.status === 'missed') {
                        markerWrap.innerHTML = '<span class="cal-dot cal-dot--missed" aria-hidden="true"></span>';
                    }

                    if (markerWrap.innerHTML) {
                        tile.appendChild(markerWrap);
                    }

                    if (info.isStreakBreak) {
                        const breakBadge = document.createElement('span');
                        breakBadge.className = 'cal-break-badge';
                        breakBadge.setAttribute('aria-label', 'Streak break');
                        breakBadge.innerHTML = '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 10L10 2"/></svg>';
                        tile.appendChild(breakBadge);
                    }

                    // Accessible tooltip
                    let titleParts = [`${Utils.formatShortDate(info.date)}: ${info.completedCount}/${info.expectedCount} completed`];
                    if (info.status === 'missed') titleParts.push('Missed day');
                    if (info.isStreakBreak) {
                        const topBreak = info.brokenHabits[0];
                        titleParts.push(`Streak break (${topBreak.name}: ${topBreak.length}d streak ended)`);
                    }
                    tile.title = titleParts.join(' • ');
                }
            });

            // Upgrade Calendar Legend with Streak Break marker
            const legend = calendarCard.querySelector('.calendar-legend');
            if (legend) {
                legend.innerHTML = `
                    <span class="legend-item"><span class="legend-dot complete"></span> Completed</span>
                    <span class="legend-item"><span class="legend-dot partial"></span> Partial</span>
                    <span class="legend-item"><span class="legend-dot missed-hollow"></span> Missed</span>
                    <span class="legend-item"><span class="legend-break-icon"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M2 10L10 2"/></svg></span> Streak Break</span>
                    <span class="legend-item"><span class="legend-dot today"></span> Today</span>
                `;
            }
        },

        enhanceCalendarDetail(dateStr) {
            const detailBox = document.getElementById('calendar-detail');
            if (!detailBox || !dateStr) return;

            detailBox.querySelectorAll('.cal-detail-banner').forEach(el => el.remove());

            const info = this.evaluateDay(new Date(dateStr + 'T00:00:00'));
            let bannerHtml = '';

            if (info.isStreakBreak) {
                const breakText = info.brokenHabits
                    .map(b => `${Utils.escapeHtml(b.name)} (${b.length}d streak)`)
                    .join(', ');
                bannerHtml = `
                    <div class="cal-detail-banner cal-detail-banner--break">
                        <span class="cal-detail-dot cal-detail-dot--break"></span>
                        <span><strong>Streak break:</strong> ${breakText} paused here. Click any row below to log or update.</span>
                    </div>
                `;
            } else if (info.status === 'completed') {
                bannerHtml = `
                    <div class="cal-detail-banner cal-detail-banner--complete">
                        <span class="cal-detail-dot cal-detail-dot--complete"></span>
                        <span><strong>100% Completed</strong> (${info.completedCount}/${info.expectedCount}) — full streak momentum kept.</span>
                    </div>
                `;
            } else if (info.status === 'missed') {
                bannerHtml = `
                    <div class="cal-detail-banner cal-detail-banner--missed">
                        <span class="cal-detail-dot cal-detail-dot--missed"></span>
                        <span><strong>Missed day</strong> (0/${info.expectedCount}) — click any habit below if you completed it.</span>
                    </div>
                `;
            }

            if (bannerHtml) {
                const heading = detailBox.querySelector('#detail-date');
                if (heading) heading.insertAdjacentHTML('afterend', bannerHtml);
            }
        },

        // ========================================
        // Insights Analytics Data Builders
        // ========================================
        getStreakGrowthSeries(days = 30) {
            const today = this.todayMidnight();
            const series = [];

            for (let i = days - 1; i >= 0; i--) {
                const d = Utils.addDays(today, -i);
                let maxStreakOnDay = 0;

                State.habits.forEach(habit => {
                    const start = this.getHabitStartDate(habit);
                    if (d < start) return;

                    let streak = 0;
                    let cursor = new Date(d);

                    // If scheduled on d and not done, streak on d is 0 (unless today & not yet logged)
                    if (HabitLogic.isHabitActiveOnDate(habit, d) && !HabitLogic.getCompletion(habit.id, d)) {
                        if (d.getTime() === today.getTime()) {
                            cursor = Utils.addDays(d, -1);
                        } else {
                            return;
                        }
                    }

                    for (let step = 0; step < 120; step++) {
                        if (cursor < start) break;
                        if (HabitLogic.isHabitActiveOnDate(habit, cursor)) {
                            if (HabitLogic.getCompletion(habit.id, cursor)) {
                                streak++;
                            } else {
                                break;
                            }
                        }
                        cursor = Utils.addDays(cursor, -1);
                    }

                    if (streak > maxStreakOnDay) maxStreakOnDay = streak;
                });

                series.push({
                    date: d,
                    label: Utils.formatShortDate(d),
                    streak: maxStreakOnDay
                });
            }

            return series;
        },

        getConsistencyTrendSeries(days = 30) {
            const today = this.todayMidnight();
            const raw = [];

            // Gather 36 days so day 0 of the 30-day chart has a 7-day rolling window
            for (let i = days + 5; i >= 0; i--) {
                const d = Utils.addDays(today, -i);
                const expected = this.getExpectedHabitsOnDate(d);
                let completed = 0;
                expected.forEach(h => {
                    if (HabitLogic.getCompletion(h.id, d)) completed++;
                });

                raw.push({
                    date: d,
                    label: Utils.formatShortDate(d),
                    expected: expected.length,
                    completed,
                    dailyRate: expected.length > 0 ? Math.round((completed / expected.length) * 100) : null
                });
            }

            const series = [];
            for (let idx = 6; idx < raw.length; idx++) {
                let sumExp = 0;
                let sumDone = 0;
                for (let w = idx - 6; w <= idx; w++) {
                    sumExp += raw[w].expected;
                    sumDone += raw[w].completed;
                }
                const rolling = sumExp > 0 ? Math.round((sumDone / sumExp) * 100) : 0;
                series.push({
                    ...raw[idx],
                    rolling
                });
            }

            // Delta: last 7d vs previous 7d
            const last7 = series.slice(-7);
            const prev7 = series.slice(-14, -7);
            const avg = arr => {
                const valid = arr.filter(x => x.expected > 0);
                if (!valid.length) return null;
                const exp = valid.reduce((s, x) => s + x.expected, 0);
                const done = valid.reduce((s, x) => s + x.completed, 0);
                return exp > 0 ? Math.round((done / exp) * 100) : 0;
            };

            const recentAvg = avg(last7);
            const priorAvg = avg(prev7);
            const delta = (recentAvg !== null && priorAvg !== null) ? (recentAvg - priorAvg) : null;

            return { series, recentAvg: recentAvg ?? 0, delta };
        },

        getBehavioralPatterns() {
            const today = this.todayMidnight();
            let wdExp = 0, wdDone = 0, weExp = 0, weDone = 0;

            const timeBuckets = {
                morning: { label: 'Morning (5–11)', exp: 0, done: 0 },
                afternoon: { label: 'Afternoon (12–16)', exp: 0, done: 0 },
                evening: { label: 'Evening (17+)', exp: 0, done: 0 },
                none: { label: 'No Reminder', exp: 0, done: 0 }
            };

            const dayMisses = [0, 0, 0, 0, 0, 0, 0];
            const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            const habitPerf = [];
            const recoveryGaps = [];

            State.habits.forEach(habit => {
                const start = this.getHabitStartDate(habit);
                let hExp = 0, hDone = 0;
                let missRun = 0;

                // Determine reminder bucket
                let bucketKey = 'none';
                if (habit.reminder) {
                    const hr = parseInt(habit.reminder.split(':')[0], 10);
                    if (hr >= 5 && hr < 12) bucketKey = 'morning';
                    else if (hr >= 12 && hr < 17) bucketKey = 'afternoon';
                    else bucketKey = 'evening';
                }

                for (let i = 29; i >= 0; i--) {
                    const d = Utils.addDays(today, -i);
                    if (d < start) continue;
                    if (!HabitLogic.isHabitActiveOnDate(habit, d)) continue;

                    const done = HabitLogic.getCompletion(habit.id, d);
                    const dow = d.getDay();
                    const isPast = d < today;

                    hExp++;
                    if (done) hDone++;

                    timeBuckets[bucketKey].exp++;
                    if (done) timeBuckets[bucketKey].done++;

                    if (dow === 0 || dow === 6) {
                        weExp++;
                        if (done) weDone++;
                    } else {
                        wdExp++;
                        if (done) wdDone++;
                    }

                    if (done) {
                        if (missRun > 0) {
                            recoveryGaps.push(missRun);
                            missRun = 0;
                        }
                    } else if (isPast) {
                        dayMisses[dow]++;
                        missRun++;
                    }
                }

                if (hExp > 0) {
                    habitPerf.push({
                        name: habit.name,
                        rate: Math.round((hDone / hExp) * 100),
                        completed: hDone,
                        expected: hExp
                    });
                }
            });

            const weekdayRate = wdExp > 0 ? Math.round((wdDone / wdExp) * 100) : null;
            const weekendRate = weExp > 0 ? Math.round((weDone / weExp) * 100) : null;

            let rhythmLabel = 'Building Data';
            if (weekdayRate !== null && weekendRate !== null) {
                const diff = weekdayRate - weekendRate;
                if (diff >= 15) rhythmLabel = `Weekday Strong (+${diff}%)`;
                else if (diff <= -15) rhythmLabel = `Weekend Strong (+${Math.abs(diff)}%)`;
                else rhythmLabel = 'Balanced All Week';
            }

            habitPerf.sort((a, b) => b.rate - a.rate);
            const anchorHabit = habitPerf[0] || null;

            const maxMisses = Math.max(...dayMisses);
            const frictionDay = maxMisses > 0
                ? { day: dayNames[dayMisses.indexOf(maxMisses)], count: maxMisses }
                : null;

            const avgRecovery = recoveryGaps.length > 0
                ? (recoveryGaps.reduce((a, b) => a + b, 0) / recoveryGaps.length).toFixed(1)
                : null;

            const activeBuckets = Object.values(timeBuckets)
                .filter(b => b.exp > 0)
                .map(b => ({
                    label: b.label,
                    rate: Math.round((b.done / b.exp) * 100),
                    done: b.done,
                    exp: b.exp
                }));

            return {
                weekdayRate,
                weekendRate,
                rhythmLabel,
                activeBuckets,
                anchorHabit,
                frictionDay,
                avgRecovery
            };
        },

        // ========================================
        // Insights SVG Chart Renderers
        // ========================================
        renderInsightsCharts() {
            const grid = document.querySelector('#page-insights .insights-grid');
            if (!grid) return;

            const ensureCard = (id, wide = false) => {
                let el = document.getElementById(id);
                if (!el) {
                    el = document.createElement('article');
                    el.id = id;
                    el.className = `insight-card${wide ? ' wide' : ''} viz-card`;
                    const coachCard = document.getElementById('insights-coach-card');
                    if (coachCard && coachCard.parentNode === grid) {
                        coachCard.insertAdjacentElement('afterend', el);
                    } else {
                        grid.insertBefore(el, grid.firstChild);
                    }
                }
                return el;
            };

            // Insert in reverse order after coach card so final order is:
            // 1. Streak Growth | 2. Consistency Trends | 3. Behavioral Patterns (wide)
            const patternsCard = ensureCard('insights-patterns-card', true);
            const trendsCard = ensureCard('insights-trends-card', false);
            const streakCard = ensureCard('insights-streak-growth-card', false);

            this.renderStreakGrowthChart(streakCard);
            this.renderConsistencyTrendsChart(trendsCard);
            this.renderBehavioralPatternsCard(patternsCard);
        },

        renderStreakGrowthChart(card) {
            const series = this.getStreakGrowthSeries(30);
            const values = series.map(s => s.streak);
            const peak = Math.max(...values, 0);
            const current = values[values.length - 1] || 0;
            const activeVals = values.filter(v => v > 0);
            const avg = activeVals.length ? (activeVals.reduce((a, b) => a + b, 0) / activeVals.length).toFixed(1) : '0';

            if (State.habits.length === 0) {
                card.innerHTML = `
                    <div class="viz-header"><h3>Streak Growth</h3><span class="viz-tag">30 Days</span></div>
                    <p class="viz-empty">Add habits and log completions to track streak growth over time.</p>
                `;
                return;
            }

            const W = 420, H = 160, padL = 28, padR = 12, padT = 16, padB = 26;
            const innerW = W - padL - padR;
            const innerH = H - padT - padB;
            const maxY = Math.max(peak, 3);

            const coords = series.map((pt, idx) => {
                const x = padL + (idx / (series.length - 1)) * innerW;
                const y = padT + innerH - (pt.streak / maxY) * innerH;
                return { x, y, ...pt };
            });

            const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
            const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padT + innerH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} Z`;

            const yTicks = [0, Math.round(maxY / 2), maxY];
            const yGridHtml = yTicks.map(v => {
                const y = padT + innerH - (v / maxY) * innerH;
                return `
                    <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" class="viz-grid-line"/>
                    <text x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" class="viz-axis-text">${v}d</text>
                `;
            }).join('');

            const dotsHtml = coords.map((c, i) => {
                const highlight = i === coords.length - 1 || (c.streak === peak && peak > 0);
                return `
                    <circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="${highlight ? 3.5 : 2.2}" class="viz-dot ${highlight ? 'viz-dot--key' : ''}">
                        <title>${c.label}: ${c.streak} day streak</title>
                    </circle>
                `;
            }).join('');

            card.innerHTML = `
                <div class="viz-header">
                    <div>
                        <h3>Streak Growth</h3>
                        <p class="viz-sub">Highest active streak over the past 30 days</p>
                    </div>
                    <span class="viz-tag">Peak ${peak}d</span>
                </div>
                <div class="viz-chart-wrap">
                    <svg viewBox="0 0 ${W} ${H}" class="viz-svg" role="img" aria-label="30-day streak growth chart">
                        ${yGridHtml}
                        <path d="${areaPath}" class="viz-area"/>
                        <path d="${linePath}" class="viz-line"/>
                        ${dotsHtml}
                        <text x="${padL}" y="${H - 6}" text-anchor="start" class="viz-axis-text">${series[0].label}</text>
                        <text x="${(padL + W - padR) / 2}" y="${H - 6}" text-anchor="middle" class="viz-axis-text">${series[15].label}</text>
                        <text x="${W - padR}" y="${H - 6}" text-anchor="end" class="viz-axis-text">Today</text>
                    </svg>
                </div>
                <div class="viz-mini-stats">
                    <span>Current: <strong>${current}d</strong></span>
                    <span>30d Peak: <strong>${peak}d</strong></span>
                    <span>Active Avg: <strong>${avg}d</strong></span>
                </div>
            `;
        },

        renderConsistencyTrendsChart(card) {
            const { series, recentAvg, delta } = this.getConsistencyTrendSeries(30);

            if (State.habits.length === 0) {
                card.innerHTML = `
                    <div class="viz-header"><h3>Consistency Trends</h3><span class="viz-tag">7d Rolling</span></div>
                    <p class="viz-empty">Log habits for a few days to visualize your rolling consistency curve.</p>
                `;
                return;
            }

            let deltaClass = 'viz-tag';
            let deltaText = `${recentAvg}% (7d)`;
            if (delta !== null) {
                if (delta > 0) {
                    deltaClass = 'viz-tag viz-tag--up';
                    deltaText = `+${delta}% vs prior 7d`;
                } else if (delta < 0) {
                    deltaClass = 'viz-tag viz-tag--down';
                    deltaText = `${delta}% vs prior 7d`;
                } else {
                    deltaText = `Steady (${recentAvg}%)`;
                }
            }

            const W = 420, H = 160, padL = 32, padR = 12, padT = 16, padB = 26;
            const innerW = W - padL - padR;
            const innerH = H - padT - padB;
            const barStep = innerW / series.length;
            const barW = Math.max(4, barStep - 4);

            const yGridHtml = [0, 50, 100].map(v => {
                const y = padT + innerH - (v / 100) * innerH;
                return `
                    <line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" class="viz-grid-line"/>
                    <text x="${padL - 6}" y="${(y + 3).toFixed(1)}" text-anchor="end" class="viz-axis-text">${v}%</text>
                `;
            }).join('');

            const barsHtml = series.map((pt, idx) => {
                const val = pt.dailyRate ?? 0;
                const h = (val / 100) * innerH;
                const x = padL + idx * barStep + (barStep - barW) / 2;
                const y = padT + innerH - h;
                return `
                    <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(0, h).toFixed(1)}" rx="2" class="viz-bg-bar">
                        <title>${pt.label}: ${pt.completed}/${pt.expected} (${val}%) • 7d avg ${pt.rolling}%</title>
                    </rect>
                `;
            }).join('');

            const lineCoords = series.map((pt, idx) => {
                const x = padL + idx * barStep + barStep / 2;
                const y = padT + innerH - (pt.rolling / 100) * innerH;
                return { x, y, ...pt };
            });

            const linePath = lineCoords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
            const lastPt = lineCoords[lineCoords.length - 1];

            card.innerHTML = `
                <div class="viz-header">
                    <div>
                        <h3>Consistency Trends</h3>
                        <p class="viz-sub">Daily rate (bars) &amp; 7-day rolling trend (line)</p>
                    </div>
                    <span class="${deltaClass}">${deltaText}</span>
                </div>
                <div class="viz-chart-wrap">
                    <svg viewBox="0 0 ${W} ${H}" class="viz-svg" role="img" aria-label="30-day consistency trend chart">
                        ${yGridHtml}
                        ${barsHtml}
                        <path d="${linePath}" class="viz-line viz-line--teal"/>
                        <circle cx="${lastPt.x.toFixed(1)}" cy="${lastPt.y.toFixed(1)}" r="3.5" class="viz-dot viz-dot--teal">
                            <title>Today 7d rolling: ${lastPt.rolling}%</title>
                        </circle>
                        <text x="${padL}" y="${H - 6}" text-anchor="start" class="viz-axis-text">${series[0].label}</text>
                        <text x="${(padL + W - padR) / 2}" y="${H - 6}" text-anchor="middle" class="viz-axis-text">${series[15].label}</text>
                        <text x="${W - padR}" y="${H - 6}" text-anchor="end" class="viz-axis-text">Today</text>
                    </svg>
                </div>
                <div class="viz-mini-stats">
                    <span>7d Rolling: <strong>${recentAvg}%</strong></span>
                    <span>Peak Day: <strong>${Math.max(...series.map(s => s.dailyRate ?? 0))}%</strong></span>
                    <span>Days Logged: <strong>${series.filter(s => s.completed > 0).length}/30</strong></span>
                </div>
            `;
        },

        renderBehavioralPatternsCard(card) {
            const p = this.getBehavioralPatterns();

            if (State.habits.length === 0) {
                card.innerHTML = `
                    <div class="viz-header"><h3>Behavioral Patterns</h3><span class="viz-tag">30d Analysis</span></div>
                    <p class="viz-empty">Track your habits to uncover weekday/weekend rhythms, reminder effectiveness, and recovery speed.</p>
                `;
                return;
            }

            const wdVal = p.weekdayRate ?? 0;
            const weVal = p.weekendRate ?? 0;

            const bucketsHtml = p.activeBuckets.length > 0
                ? p.activeBuckets.map(b => `
                    <div class="pattern-bar-row">
                        <span class="pattern-bar-lbl">${b.label}</span>
                        <div class="pattern-bar-track">
                            <div class="pattern-bar-fill" style="width: ${b.rate}%;"></div>
                        </div>
                        <span class="pattern-bar-val">${b.rate}%</span>
                    </div>
                `).join('')
                : '<p class="viz-empty">Set reminder times on habits to compare morning vs. evening performance.</p>';

            card.innerHTML = `
                <div class="viz-header">
                    <div>
                        <h3>Behavioral Patterns</h3>
                        <p class="viz-sub">Schedule rhythm, time-window reliability &amp; bounce-back signals</p>
                    </div>
                    <span class="viz-tag">${Utils.escapeHtml(p.rhythmLabel)}</span>
                </div>

                <div class="patterns-grid">
                    <div class="pattern-block">
                        <h4>Weekday vs. Weekend</h4>
                        <div class="pattern-bar-row">
                            <span class="pattern-bar-lbl">Mon – Fri</span>
                            <div class="pattern-bar-track">
                                <div class="pattern-bar-fill pattern-bar-fill--primary" style="width: ${wdVal}%;"></div>
                            </div>
                            <span class="pattern-bar-val">${p.weekdayRate !== null ? wdVal + '%' : '—'}</span>
                        </div>
                        <div class="pattern-bar-row">
                            <span class="pattern-bar-lbl">Sat – Sun</span>
                            <div class="pattern-bar-track">
                                <div class="pattern-bar-fill ${weVal < wdVal - 15 ? 'pattern-bar-fill--warn' : 'pattern-bar-fill--teal'}" style="width: ${weVal}%;"></div>
                            </div>
                            <span class="pattern-bar-val">${p.weekendRate !== null ? weVal + '%' : '—'}</span>
                        </div>
                    </div>

                    <div class="pattern-block">
                        <h4>By Reminder Window</h4>
                        ${bucketsHtml}
                    </div>

                    <div class="pattern-block">
                        <h4>Key Behavioral Signals</h4>
                        <div class="pattern-signals">
                            <div class="pattern-signal">
                                <span class="pattern-signal-k">Strongest Anchor</span>
                                <span class="pattern-signal-v">${p.anchorHabit ? `${Utils.escapeHtml(p.anchorHabit.name)} (${p.anchorHabit.rate}\%)` : '—'}</span> </div> <div class="pattern-signal"> <span class="pattern-signal-k">Primary Friction Day</span> <span class="pattern-signal-v">${p.frictionDay ? `${p.frictionDay.day} (${p.frictionDay.count} miss${p.frictionDay.count > 1 ? 'es' : ''})` : 'None yet'}</span>
                            </div>
                            <div class="pattern-signal">
                                <span class="pattern-signal-k">Avg Bounce-Back</span>
                                <span class="pattern-signal-v">${p.avgRecovery ? `${p.avgRecovery} day${p.avgRecovery === '1.0' ? '' : 's'} after a miss` : 'Zero breaks'}</span>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }
    };

    // ========================================
    // Hook Dynamically into HabitFlow UI
    // ========================================
    const origRenderCalendarGrid = UI.renderCalendarGrid.bind(UI);
    UI.renderCalendarGrid = function () {
        origRenderCalendarGrid();
        Visuals.enhanceCalendar();
    };

    const origShowCalendarDetail = UI.showCalendarDetail.bind(UI);
    UI.showCalendarDetail = function (dateStr) {
        origShowCalendarDetail(dateStr);
        Visuals.enhanceCalendarDetail(dateStr);
    };

    const origRenderInsights = UI.renderInsights.bind(UI);
    UI.renderInsights = function () {
        origRenderInsights();
        Visuals.renderInsightsCharts();
    };

    window.HabitFlow.Visuals = Visuals;

    // Refresh if page already rendered on Calendar or Insights
    if (State.currentPage === 'calendar') {
        Visuals.enhanceCalendar();
        if (State.selectedCalendarDate) Visuals.enhanceCalendarDetail(State.selectedCalendarDate);
    } else if (State.currentPage === 'insights') {
        Visuals.renderInsightsCharts();
    }
})();