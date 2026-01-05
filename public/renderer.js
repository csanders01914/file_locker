/**
 * File Locker: A local-only vault for sensitive folders and files.
 * Copyright (C) 2026 Chris S.
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
 */
const { ipcRenderer } = require('electron');
// Shredding Animation Logic
async function runShredAnimation(durationMs = 3500) {
    const overlay = document.getElementById('shredOverlay');
    const bar = document.getElementById('shredBarFill');
    overlay.style.display = 'flex';
    bar.style.width = '0%';
    bar.style.transition = 'none';
    // Trigger reflow
    void bar.offsetWidth;
    bar.style.transition = `width ${durationMs}ms cubic-bezier(0.1, 0, 0.45, 1)`;
    bar.style.width = '100%';
    return new Promise(resolve => {
        setTimeout(() => {
            overlay.style.display = 'none';
            resolve();
        }, durationMs + 400); // Extra time to see the 100% state
    });
}
// Tab Switching
document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
        document.querySelectorAll('.tab, .tab-content').forEach(el => el.classList.remove('active'));
        tab.classList.add('active');
        const target = document.getElementById(tab.dataset.tab);
        if (target) target.classList.add('active');
        document.getElementById('status').textContent = '';
    });
});
// Universal Browse
document.querySelectorAll('.browse-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
        const type = btn.dataset.type;
        const targetId = btn.dataset.target;
        const path = await ipcRenderer.invoke('select-path', type);
        if (path) document.getElementById(targetId).value = path;
    });
});
// Actions
const statusDiv = document.getElementById('status');
document.getElementById('execLockBtn').addEventListener('click', () => {
    const path = document.getElementById('lockPath').value;
    const pwd = document.getElementById('lockPassword').value;
    const decoyEnabled = document.getElementById('enableDecoy').checked;
    const decoyPwd = document.getElementById('decoyPassword').value;
    const decoyPwdConfirm = document.getElementById('decoyPasswordConfirm').value;
    if (!path || !pwd) return (statusDiv.textContent = 'Missing folder or password');
    if (decoyEnabled) {
        if (!decoyPwd) return (statusDiv.textContent = 'Decoy password required');
        if (decoyPwd !== decoyPwdConfirm) return (statusDiv.textContent = 'Decoy passwords do not match');
        if (decoyPwd === pwd) return (statusDiv.textContent = 'Decoy password must be different');
    }
    statusDiv.className = 'status-msg';
    statusDiv.textContent = 'Securing...';
    ipcRenderer.send('lock-folder', path, pwd, decoyEnabled ? decoyPwd : null);
});
document.getElementById('execUnlockBtn').addEventListener('click', () => {
    const path = document.getElementById('unlockPath').value;
    const pwd = document.getElementById('unlockPassword').value;
    const mount = document.getElementById('mountDrive').checked;
    if (!path || !pwd) return (statusDiv.textContent = 'Missing info');
    statusDiv.className = 'status-msg';
    statusDiv.textContent = 'Unlocking...';
    ipcRenderer.send('manual-unlock', path, pwd, mount);
});
document.getElementById('execShredBtn').addEventListener('click', () => {
    const path = document.getElementById('shredPath').value;
    const intensity = parseInt(document.getElementById('shredIntensity').value);
    if (!path) return (statusDiv.textContent = 'Select a target');
    if (confirm(`Are you absolutely sure? This will overwrite data ${intensity} times and cannot be undone.`)) {
        statusDiv.className = 'status-msg';
        statusDiv.textContent = 'Preparing for destruction...';
        runShredAnimation().then(() => {
            statusDiv.textContent = 'Shredding...';
            ipcRenderer.send('direct-shred', path, intensity);
        });
    }
});
// Responses
ipcRenderer.on('action-result', (event, { success, message, type }) => {
    statusDiv.className = 'status-msg ' + (success ? 'success' : 'error');
    statusDiv.textContent = message;
    if (success) {
        if (type === 'lock') {
            document.getElementById('lockPath').value = '';
            document.getElementById('lockPassword').value = '';
        } else if (type === 'unlock') {
            document.getElementById('unlockPath').value = '';
            document.getElementById('unlockPassword').value = '';
        } else if (type === 'shred') {
            document.getElementById('shredPath').value = '';
        }
    }
});
// Prefill from Context Menu
ipcRenderer.on('prefill-lock', (event, path) => {
    document.querySelectorAll('.tab, .tab-content').forEach(el => el.classList.remove('active'));
    document.querySelector('[data-tab="lock"]').classList.add('active');
    document.getElementById('lock').classList.add('active');
    document.getElementById('lockPath').value = path;
});
// Password Visibility Toggle
document.querySelectorAll('.toggle-password').forEach(toggle => {
    toggle.addEventListener('click', () => {
        const targetId = toggle.dataset.target;
        const input = document.getElementById(targetId);
        if (input.type === 'password') {
            input.type = 'text';
            toggle.textContent = '\u{1F512}';
        } else {
            input.type = 'password';
            toggle.textContent = '\u{1F441}\u{FE0F}';
        }
    });
});
// Decoy Vault Toggle
const enableDecoy = document.getElementById('enableDecoy');
const decoyField = document.getElementById('decoyField');
if (enableDecoy) {
    enableDecoy.addEventListener('change', () => {
        decoyField.style.display = enableDecoy.checked ? 'block' : 'none';
    });
}
// Drag & Drop
const dropOverlay = document.getElementById('drop-overlay');
// Prevent defaults for all drag events
['dragenter', 'dragover', 'dragleave', 'drop'].forEach(name => {
    window.addEventListener(name, (e) => {
        e.preventDefault();
        e.stopPropagation();
    }, false);
});
window.addEventListener('dragover', () => {
    if (dropOverlay) dropOverlay.classList.add('active');
});
window.addEventListener('dragleave', (e) => {
    if (e.relatedTarget === null || e.relatedTarget === window) {
        if (dropOverlay) dropOverlay.classList.remove('active');
    }
});
window.addEventListener('drop', (e) => {
    if (dropOverlay) dropOverlay.classList.remove('active');
    if (e.dataTransfer && e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        let filePath = '';
        // Try Electron's webUtils first (Standard in new versions)
        try {
            const { webUtils } = require('electron');
            if (webUtils && webUtils.getPathForFile) {
                filePath = webUtils.getPathForFile(file);
            }
        } catch (err) { }
        // Fallback to .path
        if (!filePath) filePath = file.path;
        if (!filePath) {
            console.error('D&D Error: Could not extract file path.');
            return;
        }
        const activeTabEl = document.querySelector('.tab.active');
        const activeTab = activeTabEl ? activeTabEl.dataset.tab : 'lock';
        const targets = {
            'lock': 'lockPath',
            'unlock': 'unlockPath',
            'shred': 'shredPath'
        };
        const targetId = targets[activeTab];
        if (targetId) {
            const el = document.getElementById(targetId);
            if (el) {
                el.value = filePath;
                el.dispatchEvent(new Event('change'));
            }
        }
    }
});
// Auto-Lock Settings
const autoLockToggle = document.getElementById('autoLockToggle');
if (autoLockToggle) {
    autoLockToggle.addEventListener('change', () => {
        ipcRenderer.send('set-autolock', autoLockToggle.checked);
    });
}
// Activity Monitor
const resetTimer = () => {
    if (autoLockToggle && autoLockToggle.checked) ipcRenderer.send('report-activity');
};
window.addEventListener('mousemove', resetTimer);
window.addEventListener('keydown', resetTimer);
window.addEventListener('click', resetTimer);
// --- USER AUTHENTICATION & INITIALIZATION ---
const authOverlay = document.getElementById('authOverlay');
const initOverlay = document.getElementById('initOverlay');
const userBadge = document.getElementById('userBadge');
const userNameDisplay = document.getElementById('userName');
// Check if user exists on load
ipcRenderer.send('check-user-exists');
ipcRenderer.on('user-exists-status', (event, exists) => {
    if (exists) {
        authOverlay.style.display = 'flex';
        initOverlay.style.display = 'none';
        setTimeout(() => document.getElementById('loginMasterPwd').focus(), 100);
    } else {
        initOverlay.style.display = 'flex';
        authOverlay.style.display = 'none';
        setTimeout(() => document.getElementById('initName').focus(), 100);
    }
});
// Navigation between overlays
document.getElementById('goToInitBtn').onclick = () => {
    authOverlay.style.display = 'none';
    initOverlay.style.display = 'flex';
    document.getElementById('initName').focus();
};
document.getElementById('backToLoginBtn').onclick = () => {
    initOverlay.style.display = 'none';
    authOverlay.style.display = 'flex';
    document.getElementById('loginMasterPwd').focus();
};
// Interactive Profile Badge
const profileMenu = document.getElementById('profileMenu');
if (userBadge) {
    userBadge.onclick = (e) => {
        e.stopPropagation();
        profileMenu.classList.toggle('active');
    };
}
window.onclick = () => {
    if (profileMenu) profileMenu.classList.remove('active');
};
document.getElementById('switchUserBtn').onclick = () => {
    if (confirm('Logout and switch user?')) {
        authOverlay.style.display = 'flex';
        initOverlay.style.display = 'none';
        userBadge.style.display = 'none';
        document.getElementById('loginMasterPwd').value = '';
        setTimeout(() => document.getElementById('loginMasterPwd').focus(), 100);
        // Clear session data
        allSecrets = [];
        secretsMasterPwd = '';
        document.getElementById('notesEditor').style.display = 'none';
        document.getElementById('notesUnlock').style.display = 'block';
    }
};
// Handle Profile Creation
document.getElementById('createProfileBtn').onclick = () => {
    const name = document.getElementById('initName').value;
    const p1 = document.getElementById('initMasterPwd').value;
    const p2 = document.getElementById('initMasterPwdConfirm').value;
    if (!name || !p1 || p1 !== p2) return alert('Fill all fields and match passwords.');
    ipcRenderer.send('create-user', { name, bio: 'Secure User', password: p1 });
};
ipcRenderer.on('create-user-result', (event, { success, message }) => {
    const authError = document.getElementById('authError');
    if (success) {
        authError.style.color = '#10b981';
        authError.textContent = 'Account Created! Please login below.';
        initOverlay.style.display = 'none';
        authOverlay.style.display = 'flex';
        setTimeout(() => {
            const loginInput = document.getElementById('loginMasterPwd');
            loginInput.focus();
            loginInput.select();
        }, 300);
    } else {
        alert(message);
    }
});
// Handle Login
document.getElementById('loginBtn').onclick = () => {
    const pwd = document.getElementById('loginMasterPwd').value;
    ipcRenderer.send('login-user', pwd);
};
let secretsMasterPwd = '';
ipcRenderer.on('login-user-result', (event, { success, profile }) => {
    if (success) {
        authOverlay.style.display = 'none';
        initOverlay.style.display = 'none';
        userBadge.style.display = 'flex';
        userNameDisplay.textContent = profile.name;
        const machineIdEl = document.getElementById('displayMachineId');
        if (machineIdEl) machineIdEl.textContent = profile.machineId;
        // Unified Password
        secretsMasterPwd = document.getElementById('loginMasterPwd').value;
        ipcRenderer.send('check-notes-setup');
    } else {
        document.getElementById('authError').textContent = 'Invalid Password. Access Denied.';
    }
});
// --- SETTINGS LOGIC ---
function applyTheme(theme) {
    document.body.classList.remove('theme-dark', 'theme-glass', 'theme-nordic', 'theme-cyberpunk', 'theme-emerald', 'theme-midnight');
    document.body.classList.add(`theme-${theme}`);
}
async function loadSettings() {
    const settings = await ipcRenderer.invoke('get-settings');
    const theme = settings.theme || 'dark';
    const themeSelect = document.getElementById('configTheme');
    if (themeSelect) themeSelect.value = theme;
    applyTheme(theme);
    const configShred = document.getElementById('configShred');
    if (configShred) configShred.value = settings.intensity || '3';
    const shredIntensity = document.getElementById('shredIntensity');
    if (shredIntensity) shredIntensity.value = settings.intensity || '3';
}
document.getElementById('saveConfigBtn').onclick = () => {
    const themeSelect = document.getElementById('configTheme');
    const theme = themeSelect ? themeSelect.value : 'dark';
    const settings = {
        theme: theme,
        intensity: document.getElementById('configShred').value,
    };
    ipcRenderer.send('save-settings', settings);
    applyTheme(theme);
};
ipcRenderer.on('settings-saved', () => {
    statusDiv.textContent = 'Global Settings Applied & Saved.';
    loadSettings();
});
loadSettings();
document.getElementById('logoutBtn').onclick = () => {
    if (confirm('WARNING: This will permanently delete your local profile and app settings. Encrypted vaults will remain safe on your disk. Proceed?')) {
        ipcRenderer.send('wipe-app-data');
    }
};
ipcRenderer.on('app-data-wiped', (event, { success, message }) => {
    if (success) {
        alert('Data wiped. The application will now reset.');
        location.reload();
    } else {
        alert('Error wiping data: ' + message);
    }
});
// --- SECRET MANAGER LOGIC ---
let allSecrets = [];
let currentSecretId = null;
const secretsContainer = document.getElementById('secretsContainer');
const secretSearch = document.getElementById('secretSearch');
const detailEmpty = document.getElementById('detailEmpty');
const detailEditor = document.getElementById('detailEditor');
const detailTitle = document.getElementById('detailTitle');
const typeBtns = document.querySelectorAll('.type-btn');
const forms = {
    note: document.getElementById('formNote'),
    login: document.getElementById('formLogin'),
    address: document.getElementById('formAddress')
};
document.querySelector('[data-tab="notes"]').addEventListener('click', () => {
    ipcRenderer.send('check-notes-setup');
});
ipcRenderer.on('notes-setup-status', (event, exists) => {
    document.getElementById('notesSetup').style.display = exists ? 'none' : 'block';
    document.getElementById('notesUnlock').style.display = exists ? 'block' : 'none';
    document.getElementById('notesEditor').style.display = 'none';
});
document.getElementById('setupNotesBtn').addEventListener('click', () => {
    const p1 = document.getElementById('setupMasterPwd').value;
    const p2 = document.getElementById('confirmMasterPwd').value;
    if (!p1 || p1 !== p2) return alert('Passwords must match and not be empty.');
    secretsMasterPwd = p1;
    ipcRenderer.send('save-notes', p1, []);
    document.getElementById('notesSetup').style.display = 'none';
    document.getElementById('notesUnlock').style.display = 'none';
    document.getElementById('notesEditor').style.display = 'block';
    allSecrets = [];
    renderSecretList();
    showDetail(null);
    statusDiv.textContent = 'Vault Created & Unlocked';
});
document.getElementById('loadNotesBtn').addEventListener('click', () => {
    const pwd = document.getElementById('notesMasterPwd').value;
    if (!pwd) return alert('Enter master password');
    secretsMasterPwd = pwd;
    ipcRenderer.send('load-notes', pwd);
});
ipcRenderer.on('notes-data', (event, { success, content, message }) => {
    if (success) {
        allSecrets = Array.isArray(content) ? content : [];
        document.getElementById('notesUnlock').style.display = 'none';
        document.getElementById('notesEditor').style.display = 'block';
        renderSecretList();
        showDetail(null);
        statusDiv.textContent = 'Secrets Unlocked';
    } else {
        alert(message);
    }
});
function renderSecretList(filter = '') {
    if (!secretsContainer) return;
    secretsContainer.innerHTML = '';
    const filtered = allSecrets.filter(s => s.title.toLowerCase().includes(filter.toLowerCase()));
    if (filtered.length === 0) {
        secretsContainer.innerHTML = '<div class="empty-state"><div class="empty-icon">📂</div><p>No matches</p></div>';
        return;
    }
    filtered.forEach(s => {
        const item = document.createElement('div');
        item.className = `secret-item ${currentSecretId === s.id ? 'active' : ''}`;
        const icon = s.type === 'login' ? '\u{1F511}' : (s.type === 'address' ? '\u{1F3E0}' : '\u{1F4DD}');
        item.innerHTML = `
            <div class="type-icon">${icon}</div>
            <div class="secret-info">
                <div class="secret-title">${s.title}</div>
                <div class="secret-subtitle">${s.password ? '\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}\u{2022}' : (s.username || s.type.toUpperCase())}</div>
            </div>
        `;
        item.onclick = () => showDetail(s.id);
        secretsContainer.appendChild(item);
    });
}
function showDetail(id) {
    currentSecretId = id;
    const secret = allSecrets.find(s => s.id === id);
    if (!id || !secret) {
        if (detailEmpty) detailEmpty.style.display = 'flex';
        if (detailEditor) detailEditor.style.display = 'none';
        renderSecretList(secretSearch ? secretSearch.value : '');
        return;
    }
    detailEmpty.style.display = 'none';
    detailEditor.style.display = 'flex';
    detailTitle.textContent = secret.title || 'Edit Entry';
    switchType(secret.type);
    if (secret.type === 'note') {
        document.getElementById('noteTitle').value = secret.title || '';
        document.getElementById('noteContent').value = secret.content || '';
    } else if (secret.type === 'login') {
        document.getElementById('loginName').value = secret.title || '';
        document.getElementById('loginUser').value = secret.username || '';
        document.getElementById('loginPwd').value = secret.password || '';
        document.getElementById('loginUrl').value = secret.url || '';
    } else if (secret.type === 'address') {
        document.getElementById('addressLabel').value = secret.title || '';
        document.getElementById('addressFull').value = secret.address || '';
    }
    renderSecretList(secretSearch ? secretSearch.value : '');
}
function switchType(type) {
    typeBtns.forEach(b => b.classList.toggle('active', b.dataset.type === type));
    Object.keys(forms).forEach(k => forms[k].style.display = k === type ? 'grid' : 'none');
}
typeBtns.forEach(btn => btn.onclick = () => switchType(btn.dataset.type));
if (secretSearch) secretSearch.oninput = () => renderSecretList(secretSearch.value);
document.getElementById('addNewSecretBtn').onclick = () => {
    const newId = Date.now();
    allSecrets.unshift({ id: newId, title: 'New Entry', type: 'note', content: '' });
    showDetail(newId);
};
document.getElementById('saveSecretBtn').onclick = () => {
    const secret = allSecrets.find(s => s.id === currentSecretId);
    if (!secret) return;
    const activeType = document.querySelector('.type-btn.active').dataset.type;
    secret.type = activeType;
    if (activeType === 'note') {
        secret.title = document.getElementById('noteTitle').value;
        secret.content = document.getElementById('noteContent').value;
    } else if (activeType === 'login') {
        secret.title = document.getElementById('loginName').value;
        secret.username = document.getElementById('loginUser').value;
        secret.password = document.getElementById('loginPwd').value;
        secret.url = document.getElementById('loginUrl').value;
    } else if (activeType === 'address') {
        secret.title = document.getElementById('addressLabel').value;
        secret.address = document.getElementById('addressFull').value;
    }
    ipcRenderer.send('save-notes', secretsMasterPwd, allSecrets);
};
document.getElementById('deleteSecretBtn').onclick = () => {
    if (confirm('Delete this entry permanently?')) {
        allSecrets = allSecrets.filter(s => s.id !== currentSecretId);
        ipcRenderer.send('save-notes', secretsMasterPwd, allSecrets);
        showDetail(null);
    }
};
ipcRenderer.on('notes-saved', (event, { success, message }) => {
    statusDiv.className = 'status-msg ' + (success ? 'success' : 'error');
    statusDiv.textContent = message;
    renderSecretList(secretSearch ? secretSearch.value : '');
});
const lockNotesBtn = document.getElementById('lockNotesBtn');
if (lockNotesBtn) {
    lockNotesBtn.onclick = () => {
        document.getElementById('notesEditor').style.display = 'none';
        document.getElementById('notesUnlock').style.display = 'block';
        allSecrets = [];
        currentSecretId = null;
        statusDiv.textContent = 'Security Vault Locked';
    };
}
// ULTRA-NUCLEAR LOGIC
const nuclearConfirm = document.getElementById('nuclearConfirm');
const ultraNukeBtn = document.getElementById('ultraNukeBtn');
if (nuclearConfirm) {
    nuclearConfirm.addEventListener('mousedown', () => nuclearConfirm.focus());
}
const notesMasterPwdInput = document.getElementById('notesMasterPwd');
if (notesMasterPwdInput) {
    notesMasterPwdInput.addEventListener('mousedown', () => notesMasterPwdInput.focus());
}
// Initialization Focus fixes
['initName', 'initMasterPwd', 'initMasterPwdConfirm', 'loginMasterPwd'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener('mousedown', (e) => {
            e.stopPropagation();
            el.focus();
        });
        el.addEventListener('focus', () => {
            el.style.borderColor = 'var(--accent-color)';
            el.style.boxShadow = '0 0 15px rgba(59, 130, 246, 0.3)';
        });
    }
});
// Prevent any parent from stealing focus
[authOverlay, initOverlay].forEach(ov => {
    if (ov) {
        ov.addEventListener('mousedown', (e) => {
            if (e.target === ov) {
                e.preventDefault();
                const activeInput = ov.querySelector('input:not([readonly])');
                if (activeInput) activeInput.focus();
            }
        });
    }
});
// Global Click Hardening for Auth
window.addEventListener('click', (e) => {
    if (authOverlay && authOverlay.style.display === 'flex') {
        const loginInput = document.getElementById('loginMasterPwd');
        if (document.activeElement !== loginInput && !loginInput.contains(e.target)) {
            if (e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') {
                loginInput.focus();
            }
        }
    }
});
if (nuclearConfirm) {
    nuclearConfirm.addEventListener('input', () => {
        ultraNukeBtn.disabled = (nuclearConfirm.value !== 'SHRED ALL');
    });
}
if (ultraNukeBtn) {
    ultraNukeBtn.onclick = () => {
        if (confirm('FINAL WARNING: This will destroy ALL encrypted data and profiles tracked by this app. Are you absolutely certain?')) {
            if (confirm('THIS IS IRREVERSIBLE. Proceed with Total Wipeout?')) {
                statusDiv.className = 'status-msg';
                statusDiv.textContent = 'NUCLEAR OVERRIDE INITIATED...';
                ultraNukeBtn.disabled = true;
                runShredAnimation(5000).then(() => {
                    ultraNukeBtn.textContent = '☢️ WIPING ALL DATA...';
                    ipcRenderer.send('ultra-nuclear-wipe');
                });
            }
        }
    };
}
ipcRenderer.on('ultra-nuke-complete', (event, { success, message }) => {
    if (success) {
        alert('SUPER NUCLEAR WIPE COMPLETE. All data has been shredded. The application will now terminate.');
    } else {
        alert('Nuclear Wipe Error: ' + message);
    }
});
