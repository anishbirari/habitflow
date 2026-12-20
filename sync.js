/**
 * HabitFlow Cloud Sync (Firebase Firestore)
 * Uses a private Sync Code so PC and mobile share one real-time document.
 */
(function () {
    if (!window.HabitFlow) return;

    const { State, Storage, UI } = window.HabitFlow;
    const SYNC_KEY_STORAGE = 'habitflow_sync_code_v1';

    const FIREBASE_CONFIG = {
        apiKey: "AIzaSyD3kuPHu3dkyO4DqGOTIF7UtJHbG93JKCs",
        authDomain: "habitflow-sync.firebaseapp.com",
        projectId: "habitflow-sync",
        storageBucket: "habitflow-sync.firebasestorage.app",
        messagingSenderId: "600540695039",
        appId: "1:600540695039:web:e1d76347ad54e4c372ffca"
    };

    const CloudSync = {
        db: null,
        syncCode: localStorage.getItem(SYNC_KEY_STORAGE) || '',
        unsubscribe: null,
        isApplyingRemote: false,
        saveTimer: null,

        init() {
            if (!window.firebase || !FIREBASE_CONFIG.apiKey) return;
            if (!firebase.apps.length) {
                firebase.initializeApp(FIREBASE_CONFIG);
            }
            this.db = firebase.firestore();

            this.injectSyncUI();
            if (this.syncCode) {
                this.connect(this.syncCode);
            }
        },

        injectSyncUI() {
            const sidebar = document.querySelector('.sidebar');
            if (!sidebar || document.getElementById('sync-status-btn')) return;

            const btn = document.createElement('button');
            btn.id = 'sync-status-btn';
            btn.type = 'button';
            btn.className = 'btn btn-secondary btn-sm';
            btn.style.cssText = 'margin: 10px 16px 12px; width: calc(100% - 32px); justify-content: center;';
            btn.textContent = this.syncCode ? 'Sync: Connected' : 'Connect Cloud Sync';
            btn.addEventListener('click', () => this.promptSyncCode());

            const navLinks = sidebar.querySelector('.nav-links');
            if (navLinks) {
                navLinks.insertAdjacentElement('afterend', btn);
            } else {
                sidebar.appendChild(btn);
            }
            sidebar.style.paddingBottom = '92px';
        },

        updateButton(text) {
            const btn = document.getElementById('sync-status-btn');
            if (btn) btn.textContent = text;
        },

        promptSyncCode() {
            const current = this.syncCode || 'anish-habitflow-01';
            const entered = window.prompt(
                'Enter a private Sync Code (use the EXACT same code on PC and phone):',
                current
            );
            if (!entered) return;
            const clean = entered.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
            if (!clean) return;
            this.syncCode = clean;
            localStorage.setItem(SYNC_KEY_STORAGE, clean);
            this.connect(clean);
        },

        collectSnapshot() {
            return {
                habits: State.habits || [],
                completions: State.completions || {},
                challenges: JSON.parse(localStorage.getItem('habitflow_challenges_v1') || '{}'),
                timelineEvents: JSON.parse(localStorage.getItem('habitflow_timeline_events_v1') || '[]'),
                updatedAt: Date.now()
            };
        },

        applySnapshot(data) {
            if (!data) return;
            this.isApplyingRemote = true;
            try {
                if (Array.isArray(data.habits)) State.habits = data.habits;
                if (data.completions && typeof data.completions === 'object') State.completions = data.completions;
                Storage.save();

                if (data.challenges) {
                    localStorage.setItem('habitflow_challenges_v1', JSON.stringify(data.challenges));
                    if (window.HabitFlow.Challenges?.load) window.HabitFlow.Challenges.load();
                }
                if (Array.isArray(data.timelineEvents)) {
                    localStorage.setItem('habitflow_timeline_events_v1', JSON.stringify(data.timelineEvents));
                    if (window.HabitFlow.Timeline?.load) window.HabitFlow.Timeline.load();
                }

                UI.renderCurrentPage();
            } finally {
                this.isApplyingRemote = false;
            }
        },

        connect(code) {
            if (!this.db) return;
            if (this.unsubscribe) this.unsubscribe();

            const ref = this.db.collection('habitflow_sync').doc(code);
            this.updateButton('Sync: Connecting...');

            this.unsubscribe = ref.onSnapshot((doc) => {
                if (doc.exists) {
                    this.applySnapshot(doc.data());
                    this.updateButton('Sync: Live \u2022 ' + code);
                } else {
                    ref.set(this.collectSnapshot()).then(() => {
                        this.updateButton('Sync: Live \u2022 ' + code);
                    });
                }
            }, (err) => {
                console.error('Sync error:', err);
                this.updateButton('Sync: Error (click)');
            });
        },

        schedulePush() {
            if (!this.db || !this.syncCode || this.isApplyingRemote) return;
            clearTimeout(this.saveTimer);
            this.saveTimer = setTimeout(() => {
                const ref = this.db.collection('habitflow_sync').doc(this.syncCode);
                ref.set(this.collectSnapshot(), { merge: true }).catch(err => {
                    console.error('Push failed:', err);
                });
            }, 350);
        }
    };

    const origSave = Storage.save.bind(Storage);
    Storage.save = function () {
        origSave();
        CloudSync.schedulePush();
    };

    window.HabitFlow.CloudSync = CloudSync;
    CloudSync.init();
})();
