/**
 * File Locker: A local-only vault for sensitive folders and files.
 * Copyright (C) 2026 Chris S.
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
 */
const { app, BrowserWindow, ipcMain, dialog, shell, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
const { encryptFile, decryptFile, getFileHash } = require('./src/crypto');
const { shredDirectory, shredFile } = require('./src/shredder');
const { lockFolderShell, unlockFolderShell, registerContextMenu } = require('./src/shell');

function logToFile(msg) {
    const logPath = path.join(app.getPath('userData'), 'debug.log');
    const timestamp = new Date().toISOString();
    try {
        fs.appendFileSync(logPath, `[${timestamp}] ${msg}\n`);
    } catch (e) {
        process.stderr.write(`Failed to write to log: ${e.message}\n`);
    }
}

process.on('uncaughtException', (err) => {
    logToFile(`FATAL UNCAUGHT EXCEPTION: ${err.message}\n${err.stack}`);
    console.error('FATAL UNCAUGHT EXCEPTION:', err);
    process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
    logToFile(`FATAL UNHANDLED REJECTION: ${reason}`);
    console.error('FATAL UNHANDLED REJECTION:', reason);
});

function syncDecoyFiles(folderPath) {
    const decoyMetaPath = path.join(folderPath, '.decoy_meta');
    if (fs.existsSync(decoyMetaPath)) {
        try {
            logToFile('Syncing Decoy Files: Re-nesting to decoy/ directory.');
            const decoyFiles = JSON.parse(fs.readFileSync(decoyMetaPath, 'utf8'));
            const decoyDir = path.join(folderPath, 'decoy');
            if (!fs.existsSync(decoyDir)) fs.mkdirSync(decoyDir, { recursive: true });

            for (const fileName of decoyFiles) {
                const currentPath = path.join(folderPath, fileName);
                const targetPath = path.join(decoyDir, fileName);
                if (fs.existsSync(currentPath)) {
                    try {
                        fs.renameSync(currentPath, targetPath);
                        logToFile(`Re-nested decoy file: ${fileName}`);
                    } catch (e) {
                        logToFile(`Failed to re-nest ${fileName}: ${e.message}`);
                    }
                }
            }
            fs.unlinkSync(decoyMetaPath); // Re-nesting complete
        } catch (err) {
            logToFile(`Decoy sync error: ${err.message}`);
        }
    }
}

let mainWindow;
let unlockWindow;
let lockedFolderPath = null;
let failedAttempts = 0;
const MAX_ATTEMPTS = 3;
let sessionMasterPassword = null;
let PROFILE_PATH, APP_CONFIG_PATH, SECRETS_PATH;

function initPaths() {
    const userData = app.getPath('userData');
    PROFILE_PATH = path.join(userData, 'profile.vault');
    APP_CONFIG_PATH = path.join(userData, 'config.json');
    SECRETS_PATH = path.join(userData, 'secrets.enc');
    logToFile(`Paths initialized. UserData: ${userData}`);
}

function createMainWindow(prefillPath = null) {
    logToFile(`Creating Main Window. Prefill: ${prefillPath}`);
    console.log('--- Window Creation Started ---');
    try {
        mainWindow = new BrowserWindow({
            width: 800,
            height: 1050,
            backgroundColor: '#0f172a',
            icon: path.join(__dirname, 'app_icon.ico'),
            webPreferences: {
                nodeIntegration: true,
                contextIsolation: false,
                devTools: false // Disable Developer Tools
            },
            show: false
        });
        const indexPath = path.join(__dirname, 'public/index.html');
        console.log('Attempting to load index at:', indexPath);

        mainWindow.loadFile(indexPath).then(() => {
            console.log('index.html loaded successfully. Showing window...');
            mainWindow.show();
            mainWindow.focus();
            mainWindow.removeMenu(); // Remove top menu bar
            logToFile('Main Window loaded and focused.');
            if (prefillPath) {
                mainWindow.webContents.send('prefill-lock', prefillPath);
            }
        }).catch(err => {
            console.error('CRITICAL: Failed to load index.html:', err.message);
            logToFile(`Failed to load index.html: ${err.message}`);
        });
    } catch (createErr) {
        console.error('CRITICAL: Failed to create BrowserWindow object:', createErr.message);
        logToFile(`Failed to create BrowserWindow: ${createErr.message}`);
    }
}

function createUnlockWindow(targetPath) {
    logToFile(`Creating Unlock Window for: ${targetPath}`);
    lockedFolderPath = targetPath;
    failedAttempts = 0;

    if (!fs.existsSync(lockedFolderPath)) {
        logToFile(`ABORT: Vault path does not exist: ${lockedFolderPath}`);
        app.quit();
        return;
    }

    unlockWindow = new BrowserWindow({
        width: 450,
        height: 500,
        frame: false,
        transparent: true,
        icon: path.join(__dirname, 'app_icon.ico'),
        webPreferences: {
            nodeIntegration: true,
            contextIsolation: false,
            devTools: true // Enable Developer Tools for debugging
        }
    });

    const unlockPath = path.join(__dirname, 'public/unlock.html');
    unlockWindow.loadFile(unlockPath).then(() => {
        unlockWindow.removeMenu(); // Remove top menu bar
    }).catch(err => {
        logToFile(`Failed to load unlock.html: ${err.message}`);
    });
}

// EMERGENCY NUKE LOGIC
async function nukeEverything() {
    logToFile('EMERGENCY NUKE TRIGGERED!');
    try {
        const currentDir = process.cwd();
        const files = fs.readdirSync(currentDir);
        for (const file of files) {
            const fullPath = path.join(currentDir, file);
            if (file.endsWith('._vault')) {
                logToFile(`Nuking vault: ${file}`);
                await shredDirectory(fullPath, 7); // High intensity for nuke
            } else if (file.endsWith('.lnk')) {
                // Remove shortcuts too
                try { fs.unlinkSync(fullPath); } catch (e) { }
            }
        }
        logToFile('Nuke complete. Quitting.');
        app.quit();
    } catch (err) {
        logToFile(`Nuke Error: ${err.message}`);
        app.quit();
    }
}

const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
    console.log('Another instance is already running. Quitting...');
    app.quit();
} else {
    app.on('second-instance', (event, commandLine, workingDirectory) => {
        // Someone tried to run a second instance, we should focus our window.
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });

    app.whenReady().then(() => {
        console.log('App is ready. Initializing...');
        initPaths();
        const args = process.argv;
        console.log('Arguments:', args);
        logToFile('App ready. Starting initialization.');
        registerContextMenu(process.execPath, app.isPackaged);

        // Register Emergency Nuke: Ctrl+Shift+Alt+F12
        try {
            const ret = globalShortcut.register('CommandOrControl+Shift+Alt+F12', () => {
                nukeEverything();
            });
            if (!ret) {
                logToFile('WARNING: Emergency Nuke shortcut registration failed.');
                console.error('Registration failed: Emergency Nuke shortcut.');
            } else {
                logToFile('Emergency Nuke shortcut registered.');
            }
        } catch (e) {
            logToFile(`ERROR: Shortcut registration threw: ${e.message}`);
        }

        const unlockIndex = args.indexOf('--unlock');
        if (unlockIndex !== -1 && args[unlockIndex + 1]) {
            let folderToUnlock = args[unlockIndex + 1].replace(/^"+|"+$/g, '');
            createUnlockWindow(folderToUnlock);
            return;
        }

        const shredIndex = args.indexOf('--shred');
        if (shredIndex !== -1 && args[shredIndex + 1]) {
            const target = args[shredIndex + 1].replace(/^"+|"+$/g, '');
            if (fs.existsSync(target)) {
                if (fs.lstatSync(target).isDirectory()) shredDirectory(target, 3);
                else shredFile(target, 3);
            }
            app.quit();
            return;
        }

        const lockIndex = args.indexOf('--lock');
        if (lockIndex !== -1 && args[lockIndex + 1]) {
            const target = args[lockIndex + 1].replace(/^"+|"+$/g, '');
            createMainWindow(target);
            return;
        }

        // Proactively restore visibility of any ._vault folders in the current directory
        console.log('Restoring vault visibility in CWD...');
        try {
            const currentDir = process.cwd();
            const files = fs.readdirSync(currentDir);
            for (const file of files) {
                if (file.endsWith('._vault')) {
                    const vaultPath = path.join(currentDir, file);
                    try { execSync(`attrib -s +h "${vaultPath}"`); } catch (e) { }
                }
            }
        } catch (err) {
            console.error('Failed to restore vault visibility:', err);
        }

        console.log('Initialization complete. Triggering window creation.');
        logToFile('No special arguments. Creating main window.');
        createMainWindow();
        logToFile('createMainWindow() called.');
        console.log('createMainWindow() call dispatched.');
    });

    ipcMain.handle('select-path', async (event, type) => {
        let props = [];
        if (type === 'dir') props = ['openDirectory', 'showHiddenFiles'];
        else if (type === 'file') props = ['openFile', 'showHiddenFiles'];
        else if (type === 'both') props = ['openFile', 'openDirectory', 'showHiddenFiles'];

        const result = await dialog.showOpenDialog(mainWindow, { properties: props });
        return result.canceled ? null : path.resolve(result.filePaths[0]);
    });

    // CORE ACTION: LOCK
    ipcMain.on('lock-folder', async (event, folderPath, password, decoyPassword = null) => {
        try {
            folderPath = path.resolve(folderPath);
            password = password.trim();
            logToFile(`Lock attempt: ${folderPath} [Decoy: ${!!decoyPassword}]`);
            if (!password) throw new Error('Password cannot be empty or only spaces.');
            if (!fs.existsSync(folderPath)) throw new Error('Target folder does not exist.');

            // Robust Re-Locking: Unhide everything first to ensure we don't miss hidden blobs
            try { execSync(`attrib -r -s -h /S /D "${path.join(folderPath, '*')}"`, { stdio: 'ignore' }); } catch (e) { }
            try { execSync(`attrib -r -s -h "${folderPath}"`, { stdio: 'ignore' }); } catch (e) { }

            // DECOY RE-NESTING: Ensure files are nested before re-locking
            syncDecoyFiles(folderPath);

            const manifest = {};
            async function processDirectory(dir, currentPwd) {
                const items = fs.readdirSync(dir);
                for (const item of items) {
                    const fullPath = path.join(dir, item);
                    const stats = fs.lstatSync(fullPath);

                    if (stats.isDirectory()) {
                        let nextPwd = currentPwd;
                        if (decoyPassword && item.toLowerCase() === 'decoy') {
                            nextPwd = decoyPassword;
                        }
                        await processDirectory(fullPath, nextPwd);
                    } else if (stats.isFile()) {
                        const lowerName = item.toLowerCase();
                        if (lowerName === 'desktop.ini') continue; // Standard system file exclusion

                        // Record integrity hash before encryption
                        const relativePath = path.relative(folderPath, fullPath);
                        manifest[relativePath] = getFileHash(fullPath);

                        await encryptFile(fullPath, currentPwd);
                    }
                }
            }

            await processDirectory(folderPath, password);

            // Save and encrypt manifest
            const manifestPath = path.join(folderPath, '.vault_manifest');
            // EPERM Fix: Unhide existing manifest if it exists before overwriting
            try { execSync(`attrib -r -s -h "${manifestPath}"`); } catch (e) { }

            fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
            await encryptFile(manifestPath, password);
            try { execSync(`attrib +h +s "${manifestPath}"`); } catch (e) { }

            const finalVaultPath = lockFolderShell(folderPath, process.execPath, app.isPackaged);
            const folderName = path.basename(folderPath);
            const shortcutPath = path.join(path.dirname(folderPath), `${folderName}.lnk`);

            // Track the vault and shortcut path in the profile
            if (sessionMasterPassword) {
                try {
                    await decryptFile(PROFILE_PATH, sessionMasterPassword);
                    const profile = JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf8'));
                    if (!profile.vaultPaths) profile.vaultPaths = [];

                    // Track both the vault and the shortcut
                    if (!profile.vaultPaths.includes(finalVaultPath)) profile.vaultPaths.push(finalVaultPath);
                    if (!profile.vaultPaths.includes(shortcutPath)) profile.vaultPaths.push(shortcutPath);

                    fs.writeFileSync(PROFILE_PATH, JSON.stringify(profile));
                    await encryptFile(PROFILE_PATH, sessionMasterPassword);
                } catch (pErr) {
                    logToFile(`Profile Tracking Error: ${pErr.message}`);
                }
            }

            logToFile(`Lock success: ${folderPath}`);
            event.reply('action-result', { success: true, message: 'Folder secured and locked.', type: 'lock' });
        } catch (err) {
            logToFile(`Lock Error: ${err.message}`);
            event.reply('action-result', { success: false, message: err.message, type: 'lock' });
        }
    });

    // CORE ACTION: MANUAL UNLOCK
    ipcMain.on('manual-unlock', async (event, vaultPath, password, mount = false) => {
        try {
            vaultPath = path.resolve(vaultPath);
            password = password.trim();
            logToFile(`Manual unlock attempt for: ${vaultPath} [Mount: ${mount}]`);
            // Requirement for ._vault removed to allow "re-unlocking" decoy folders.

            // Cleanup attributes before decryption starts
            try { execSync(`attrib -s -h "${vaultPath}"`); } catch (e) { }

            // Pre-check Manifest to determine session type
            const manifestPath = path.join(vaultPath, '.vault_manifest');
            let isDecoySession = false;
            if (fs.existsSync(manifestPath)) {
                try {
                    await decryptFile(manifestPath, password);
                    // If success, it's a real session. Re-encrypt immediately to keep it safe during processing
                    await encryptFile(manifestPath, password);
                    logToFile('Verified: Real Session initiated.');
                    syncDecoyFiles(vaultPath); // Re-nest decoy files if a decoy session was previously active
                } catch (e) {
                    if (e.message.toLowerCase().includes('incorrect password')) {
                        isDecoySession = true;
                        logToFile('Detected: Decoy Session initiated.');
                    }
                }
            }

            const movedDecoyFiles = [];

            async function processDirectory(dir) {
                const items = fs.readdirSync(dir);
                for (const item of items) {
                    const fullPath = path.join(dir, item);
                    const stats = fs.lstatSync(fullPath);

                    if (stats.isDirectory()) {
                        await processDirectory(fullPath);
                    } else if (stats.isFile()) {
                        const lowerName = item.toLowerCase();
                        if (lowerName === 'desktop.ini' || lowerName.endsWith('.bak') || lowerName === '.vault_manifest') {
                            // Stealth Hardening: Keep system/manifest files hidden during decoy
                            if (isDecoySession) try { execSync(`attrib +h +s "${fullPath}"`); } catch (e) { }
                            continue;
                        }

                        try {
                            await decryptFile(fullPath, password);
                            try { execSync(`attrib -h -s "${fullPath}"`); } catch (e) { }

                            const relative = path.relative(vaultPath, fullPath);

                            // DECOY FLATTENING: If in decoy session, move files from 'decoy/' to root
                            if (isDecoySession) {
                                const parts = relative.split(path.sep);
                                if (parts[0].toLowerCase() === 'decoy' && parts.length > 1) {
                                    let newPath = path.join(vaultPath, parts[parts.length - 1]);
                                    // Move the file and track it
                                    if (!fs.existsSync(newPath)) {
                                        try {
                                            fs.renameSync(fullPath, newPath);
                                            movedDecoyFiles.push(parts[parts.length - 1]);
                                            logToFile(`Decoy session: Flattened ${relative}`);
                                        } catch (err) {
                                            logToFile(`Flatten error: ${err.message}`);
                                        }
                                    }
                                }
                            }
                        } catch (e) {
                            if (e.message.toLowerCase().includes('incorrect password')) {
                                logToFile(`Stealth Hiding (wrong pwd): ${item}`);
                                try { execSync(`attrib +h +s "${fullPath}"`); } catch (e) { }
                            } else {
                                throw e;
                            }
                        }
                    }
                }
            }

            await processDirectory(vaultPath);

            // Verify Integrity
            integrityStatus = 'Integrity Verified'; // Default to verified
            if (fs.existsSync(manifestPath)) {
                try {
                    await decryptFile(manifestPath, password);
                    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
                    let corruptionCount = 0;
                    for (const [relPath, expectedHash] of Object.entries(manifest)) {
                        const fullPath = path.join(vaultPath, relPath);
                        if (!fs.existsSync(fullPath)) {
                            logToFile(`MISSING FILE: ${relPath}`);
                            corruptionCount++;
                        } else if (getFileHash(fullPath) !== expectedHash) {
                            logToFile(`CORRUPT FILE: ${relPath}`);
                            corruptionCount++;
                        }
                    }
                    if (corruptionCount > 0) {
                        integrityStatus = `WARNING: ${corruptionCount} files failed integrity check. Check debug.log`;
                    }
                    // Cleanup decrypted manifest
                    fs.unlinkSync(manifestPath);
                } catch (e) {
                    if (e.message.toLowerCase().includes('incorrect password')) {
                        logToFile('Decoy unlock: skipped main manifest verification.');
                        integrityStatus = 'Decoy Session (No Integrity Check)';
                    } else {
                        integrityStatus = 'Integrity Manifest Corrupt/Missing';
                        logToFile(`Manifest Error: ${e.message}`);
                    }
                }
            }

            // Finalize Decoy Session Meta
            if (isDecoySession && movedDecoyFiles.length > 0) {
                const decoyMetaPath = path.join(vaultPath, '.decoy_meta');
                fs.writeFileSync(decoyMetaPath, JSON.stringify(movedDecoyFiles));
                try { execSync(`attrib +h +s "${decoyMetaPath}"`); } catch (e) { }
                // Cleanup empty decoy dir
                const decoyDir = path.join(vaultPath, 'decoy');
                try { if (fs.readdirSync(decoyDir).length === 0) fs.rmdirSync(decoyDir); } catch (e) { }
            }

            const restoredPath = unlockFolderShell(vaultPath);
            logToFile(`Manual unlock complete: ${vaultPath}. [${integrityStatus}]`);

            if (mount) {
                const drive = mountAsDrive(restoredPath);
                if (drive) {
                    shell.openPath(drive);
                    event.reply('action-result', { success: true, message: `Unlocked and mounted as ${drive}. ${integrityStatus}`, type: 'unlock' });
                    return;
                }
            }

            shell.openPath(restoredPath);
            event.reply('action-result', { success: true, message: `Unlocked. ${integrityStatus}`, type: 'unlock' });
        } catch (err) {
            logToFile(`Manual unlock failed: ${err.message}`);
            event.reply('action-result', { success: false, message: err.message, type: 'unlock' });
        }
    });

    // SYSTEM INTEGRATION: VIRTUAL DRIVE
    function mountAsDrive(folderPath) {
        try {
            const driveLetter = 'X:';
            // Remove existing mapping if any
            try { execSync(`subst ${driveLetter} /D`, { stdio: 'ignore' }); } catch (e) { }
            // Create new mapping
            execSync(`subst ${driveLetter} "${folderPath}"`);
            logToFile(`Mounted ${folderPath} as ${driveLetter}`);
            return driveLetter;
        } catch (err) {
            logToFile(`Mount Error: ${err.message}`);
            return null;
        }
    }

    // SECURE NOTES LOGIC

    ipcMain.on('check-notes-setup', (event) => {
        event.reply('notes-setup-status', fs.existsSync(SECRETS_PATH));
    });

    ipcMain.on('load-notes', async (event, password) => {
        try {
            password = password ? password.trim() : '';
            if (!fs.existsSync(SECRETS_PATH)) {
                return event.reply('notes-data', { success: true, content: [] });
            }

            logToFile(`Loading notes from: ${SECRETS_PATH}`);
            await decryptFile(SECRETS_PATH, password);
            const decrypted = fs.readFileSync(SECRETS_PATH, 'utf8');

            // Re-encrypt immediately to keep it safe on disk
            await encryptFile(SECRETS_PATH, password);

            let data = [];
            try {
                data = JSON.parse(decrypted);
            } catch (e) {
                // Fallback for old plain text notes
                if (decrypted.trim()) {
                    data = [{ id: Date.now(), title: 'Legacy Note', type: 'note', content: decrypted }];
                }
            }
            event.reply('notes-data', { success: true, content: data });
        } catch (err) {
            logToFile(`Notes Load Error: ${err.message}`);
            event.reply('notes-data', { success: false, message: 'Incorrect Master Password or Corrupt Data' });
        }
    });

    ipcMain.on('save-notes', async (event, password, jsonData) => {
        try {
            password = password ? password.trim() : '';
            const content = typeof jsonData === 'string' ? jsonData : JSON.stringify(jsonData);
            fs.writeFileSync(SECRETS_PATH, content);
            await encryptFile(SECRETS_PATH, password);
            event.reply('notes-saved', { success: true, message: 'Secrets saved and encrypted.' });
        } catch (err) {
            logToFile(`Notes Save Error: ${err.message}`);
            event.reply('notes-saved', { success: false, message: err.message });
        }
    });

    // CORE ACTION: DIRECT SHRED
    ipcMain.on('direct-shred', async (event, targetPath, intensity) => {
        try {
            targetPath = path.resolve(targetPath);
            if (fs.lstatSync(targetPath).isDirectory()) {
                await shredDirectory(targetPath, intensity);
            } else {
                await shredFile(targetPath, intensity);
            }
            event.reply('action-result', { success: true, message: 'Shredding complete.', type: 'shred' });
        } catch (err) {
            event.reply('action-result', { success: false, message: err.message, type: 'shred' });
        }
    });

    // USER PROFILE & SETTINGS LOGIC
    ipcMain.on('check-user-exists', (event) => {
        event.reply('user-exists-status', fs.existsSync(PROFILE_PATH));
    });

    ipcMain.on('create-user', async (event, { name, bio, password }) => {
        try {
            password = password ? password.trim() : '';
            const profileData = {
                name,
                bio,
                createdAt: new Date().toISOString(),
                machineId: process.env.COMPUTERNAME || 'LocalMachine',
                vaultPaths: [] // Tracking for Super Nuclear Wipe
            };
            fs.writeFileSync(PROFILE_PATH, JSON.stringify(profileData));
            await encryptFile(PROFILE_PATH, password);

            sessionMasterPassword = password; // Enable vault tracking immediately
            event.reply('create-user-result', { success: true });
        } catch (err) {
            event.reply('create-user-result', { success: false, message: err.message });
        }
    });

    ipcMain.on('login-user', async (event, password) => {
        try {
            password = password ? password.trim() : '';
            await decryptFile(PROFILE_PATH, password);
            const data = JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf8'));
            await encryptFile(PROFILE_PATH, password); // Re-encrypt

            sessionMasterPassword = password; // Store for background profile updates
            event.reply('login-user-result', { success: true, profile: data });
        } catch (err) {
            event.reply('login-user-result', { success: false, message: 'Invalid Credentials' });
        }
    });

    ipcMain.on('save-settings', (event, settings) => {
        try {
            fs.writeFileSync(APP_CONFIG_PATH, JSON.stringify(settings));
            event.reply('settings-saved', { success: true });
        } catch (err) {
            event.reply('settings-saved', { success: false, message: err.message });
        }
    });

    ipcMain.on('wipe-app-data', (event) => {
        try {
            if (fs.existsSync(PROFILE_PATH)) fs.unlinkSync(PROFILE_PATH);
            if (fs.existsSync(APP_CONFIG_PATH)) fs.unlinkSync(APP_CONFIG_PATH);
            sessionMasterPassword = null;
            event.reply('app-data-wiped', { success: true });
        } catch (err) {
            event.reply('app-data-wiped', { success: false, message: err.message });
        }
    });

    // SUPER NUCLEAR WIPE
    ipcMain.on('ultra-nuclear-wipe', async (event) => {
        try {
            logToFile('☢️ ULTRA-NUCLEAR WIPE INITIATED ☢️');

            // 1. Get tracked vaults from profile
            let vaultsToShred = [];
            if (fs.existsSync(PROFILE_PATH) && sessionMasterPassword) {
                try {
                    await decryptFile(PROFILE_PATH, sessionMasterPassword);
                    const profile = JSON.parse(fs.readFileSync(PROFILE_PATH, 'utf8'));
                    vaultsToShred = profile.vaultPaths || [];
                    await encryptFile(PROFILE_PATH, sessionMasterPassword);
                } catch (err) {
                    logToFile(`Nuke Error (Profile Load): ${err.message}`);
                }
            }

            // 2. Shred all tracked vaults (7 passes for ultra-security)
            for (const vPath of vaultsToShred) {
                if (fs.existsSync(vPath)) {
                    logToFile(`Shredding tracked vault: ${vPath}`);
                    try {
                        if (fs.lstatSync(vPath).isDirectory()) await shredDirectory(vPath, 7);
                        else await shredFile(vPath, 7);
                    } catch (err) {
                        logToFile(`Failed to shred vault ${vPath}: ${err.message}`);
                    }
                }
            }

            // 2b. Safety Net: Scan for any ._vault folders or .lnk shortcuts in common area
            const scanPaths = [process.cwd(), app.getPath('documents'), app.getPath('desktop')];
            for (const sPath of scanPaths) {
                try {
                    if (!fs.existsSync(sPath)) continue;
                    const items = fs.readdirSync(sPath);
                    for (const item of items) {
                        const fullVPath = path.join(sPath, item);
                        if (item.endsWith('._vault')) {
                            logToFile(`Nuke: Found untracked vault via scan: ${fullVPath}`);
                            try { await shredDirectory(fullVPath, 7); } catch (e) { }

                            // Also check for corresponding shortcut
                            const baseName = item.replace('._vault', '');
                            const possibleShortcut = path.join(sPath, `${baseName}.lnk`);
                            if (fs.existsSync(possibleShortcut)) {
                                logToFile(`Nuke: Found shortcut via scan: ${possibleShortcut}`);
                                try { await shredFile(possibleShortcut, 7); } catch (e) { }
                            }
                        }
                    }
                } catch (e) { }
            }

            // 3. Shred Secrets, Logs, Config, Profile
            const filesToShred = [
                path.join(app.getPath('userData'), 'secrets.enc'),
                PROFILE_PATH,
                APP_CONFIG_PATH,
                path.join(app.getPath('userData'), 'debug.log')
            ];

            for (const f of filesToShred) {
                if (fs.existsSync(f)) {
                    try { await shredFile(f, 7); } catch (e) { }
                }
            }

            sessionMasterPassword = null;
            event.reply('ultra-nuke-complete', { success: true });

            // Force exit after a short delay
            setTimeout(() => app.quit(), 2000);

        } catch (err) {
            logToFile(`Nuclear Wipe Error: ${err.message}`);
            event.reply('ultra-nuke-complete', { success: false, message: err.message });
        }
    });

    ipcMain.handle('get-settings', () => {
        if (fs.existsSync(APP_CONFIG_PATH)) {
            return JSON.parse(fs.readFileSync(APP_CONFIG_PATH, 'utf8'));
        }
        return { theme: 'dark', intensity: '3', autoLock: true };
    });

    // AUTO-LOCK LOGIC
    let autoLockEnabled = false;
    let autoLockTimer = null;
    const IDLE_TIME = 5 * 60 * 1000; // 5 minutes

    function startAutoLockTimer() {
        stopAutoLockTimer();
        if (!autoLockEnabled) return;

        autoLockTimer = setTimeout(() => {
            logToFile('Auto-Lock triggered due to inactivity.');
            app.quit();
        }, IDLE_TIME);
    }

    function stopAutoLockTimer() {
        if (autoLockTimer) {
            clearTimeout(autoLockTimer);
            autoLockTimer = null;
        }
    }

    ipcMain.on('set-autolock', (event, enabled) => {
        autoLockEnabled = enabled;
        if (autoLockEnabled) startAutoLockTimer();
        else stopAutoLockTimer();
    });

    ipcMain.on('report-activity', () => {
        if (autoLockEnabled) startAutoLockTimer();
    });

    // SHORTCUT UNLOCK HANDLER
    ipcMain.on('attempt-unlock', async (event, password, mount = false) => {
        let decryptedAtLeastOne = false;
        logToFile(`Attempting unlock for: ${lockedFolderPath} [Mount: ${mount}]`);
        try {
            password = password.trim();
            if (!password) throw new Error('Password cannot be empty.');

            try { execSync(`attrib -s -h "${lockedFolderPath}"`); } catch (e) { }

            // Decoy Session Detection for Shortcuts
            const manifestPath = path.join(lockedFolderPath, '.vault_manifest');
            let isDecoySession = false;
            if (fs.existsSync(manifestPath)) {
                try {
                    await decryptFile(manifestPath, password);
                    await encryptFile(manifestPath, password);
                    syncDecoyFiles(lockedFolderPath); // Re-nest decoy files if a decoy session was previously active
                } catch (e) {
                    if (e.message.toLowerCase().includes('incorrect password')) {
                        isDecoySession = true;
                    }
                }
            }
            const movedDecoyFiles = [];

            async function processDirectory(dir) {
                const items = fs.readdirSync(dir);
                for (const item of items) {
                    const fullPath = path.join(dir, item);
                    const stats = fs.lstatSync(fullPath);

                    if (stats.isDirectory()) {
                        await processDirectory(fullPath);
                    } else if (stats.isFile()) {
                        const lowerName = item.toLowerCase();
                        if (lowerName === 'desktop.ini' || lowerName.endsWith('.bak') || lowerName === '.vault_manifest') continue;

                        try {
                            await decryptFile(fullPath, password);
                            decryptedAtLeastOne = true;
                            try { execSync(`attrib -h -s "${fullPath}"`); } catch (e) { }

                            const relative = path.relative(lockedFolderPath, fullPath);

                            if (isDecoySession) {
                                const parts = relative.split(path.sep);
                                if (parts[0].toLowerCase() === 'decoy' && parts.length > 1) {
                                    let newPath = path.join(lockedFolderPath, parts[parts.length - 1]);
                                    if (!fs.existsSync(newPath)) {
                                        try {
                                            fs.renameSync(fullPath, newPath);
                                            movedDecoyFiles.push(parts[parts.length - 1]);
                                        } catch (err) { }
                                    }
                                }
                            }
                        } catch (e) {
                            if (e.message.toLowerCase().includes('incorrect password')) {
                                try { execSync(`attrib +h +s "${fullPath}"`); } catch (e) { }
                            } else {
                                throw e;
                            }
                        }
                    }
                }
            }

            await processDirectory(lockedFolderPath);

            if (isDecoySession && movedDecoyFiles.length > 0) {
                const decoyMetaPath = path.join(lockedFolderPath, '.decoy_meta');
                fs.writeFileSync(decoyMetaPath, JSON.stringify(movedDecoyFiles));
                try { execSync(`attrib +h +s "${decoyMetaPath}"`); } catch (e) { }
                const decoyDir = path.join(lockedFolderPath, 'decoy');
                try { if (fs.readdirSync(decoyDir).length === 0) fs.rmdirSync(decoyDir); } catch (e) { }
            }

            if (!decryptedAtLeastOne) {
                throw new Error('Incorrect password');
            }

            logToFile(`Unlock successful (at least one file restored) for: ${lockedFolderPath}`);

            const restoredPath = unlockFolderShell(lockedFolderPath);

            if (mount) {
                const drive = mountAsDrive(restoredPath);
                if (drive) {
                    shell.openPath(drive);
                    event.reply('unlock-result', { success: true });
                    setTimeout(() => app.quit(), 1500);
                    return;
                }
            }

            shell.openPath(restoredPath).catch(console.error);

            event.reply('unlock-result', { success: true });
            setTimeout(() => app.quit(), 1500);

        } catch (err) {
            logToFile(`Unlock failed: ${err.message}`);
            if (!decryptedAtLeastOne && err.message.includes('Incorrect password')) {
                failedAttempts++;
                const remaining = MAX_ATTEMPTS - failedAttempts;
                if (remaining <= 0) {
                    logToFile(`MAX ATTEMPTS REACHED. SHREDDING: ${lockedFolderPath}`);
                    await shredDirectory(lockedFolderPath, 3);
                    event.reply('unlock-result', { success: false, message: 'CRITICAL: Data Shredded.' });
                    setTimeout(() => app.quit(), 3000);
                } else {
                    event.reply('unlock-result', { success: false, message: 'Incorrect Password', remainingAttempts: remaining });
                }
            } else {
                event.reply('unlock-result', { success: false, message: err.message });
            }
        }
    });

    app.on('window-all-closed', () => {
        console.log('All windows closed. Quitting application...');
        if (process.platform !== 'darwin') {
            app.quit();
        }
    });

    app.on('will-quit', () => {
        console.log('Application is about to quit. Cleaning up...');
        globalShortcut.unregisterAll();
    });
}
