/**
 * File Locker: A local-only vault for sensitive folders and files.
 * Copyright (C) 2026 Chris S.
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
 */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

/**
 * Marks a folder as "locked" by renaming it. 
 * NOTE: Removed visibility/attribute hiding for now to resolve picker issues.
 */
function lockFolderShell(folderPath, appExecutablePath, isPackaged) {
    folderPath = path.resolve(folderPath);
    const parentDir = path.dirname(folderPath);
    const folderName = path.basename(folderPath);
    const vaultPath = path.join(parentDir, `${folderName}._vault`);
    const shortcutPath = path.join(parentDir, `${folderName}.lnk`);

    let finalVaultPath = vaultPath;
    if (fs.existsSync(vaultPath)) {
        const timestamp = Date.now();
        finalVaultPath = path.join(parentDir, `${folderName}_${timestamp}._vault`);
    }

    try {
        fs.renameSync(folderPath, finalVaultPath);
    } catch (e) {
        throw new Error(`Failed to rename folder to vault: ${e.message}`);
    }

    // 1. Hide the vault - ONLY use +h (Hidden), NOT +s (System)
    try {
        execSync(`attrib -s +h "${finalVaultPath}"`);
    } catch (e) {
        console.warn('Non-critical: Failed to set attributes on vault:', e.message);
    }

    // 2. Create Shortcut
    const rootDir = path.resolve(__dirname, '..');
    const escapedVaultPath = finalVaultPath.replace(/"/g, '\\"');
    const args = isPackaged
        ? `--unlock \\"${escapedVaultPath}\\"`
        : `\\"${rootDir.replace(/"/g, '\\"')}\\" --unlock \\"${escapedVaultPath}\\"`;

    const iconPath = isPackaged ? appExecutablePath : path.join(rootDir, 'icon.ico');
    const psCommand = `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${shortcutPath.replace(/'/g, "''")}');` +
        `$s.TargetPath='${appExecutablePath.replace(/'/g, "''")}';` +
        `$s.Arguments='${args}';` +
        `$s.Description='Encrypted Folder Locker';` +
        `$s.IconLocation='${iconPath.replace(/'/g, "''")}';` +
        `$s.Save()`;

    try {
        execSync(`powershell -Command "${psCommand}"`, { stdio: 'ignore' });
    } catch (e) {
        console.error('Failed to create shortcut:', e.message);
    }

    return finalVaultPath;
}

/**
 * Restores a folder by deleting the shortcut and unhiding the vault.
 */
function unlockFolderShell(vaultPath) {
    vaultPath = path.resolve(vaultPath);
    const parentDir = path.dirname(vaultPath);
    const vaultName = path.basename(vaultPath);
    const originalName = vaultName.replace(/(_\d+)?\._vault$/, '');
    const originalPath = path.join(parentDir, originalName);
    const shortcutPath = path.join(parentDir, `${originalName}.lnk`);

    if (fs.existsSync(shortcutPath)) {
        try { fs.unlinkSync(shortcutPath); } catch (e) { }
    }

    try {
        execSync(`attrib -h -s "${vaultPath}"`);
    } catch (e) {
        console.warn('Non-critical: Failed to unhide vault:', e.message);
    }

    if (!vaultName.endsWith('._vault')) {
        return vaultPath;
    }

    let finalPath = originalPath;
    if (fs.existsSync(originalPath)) {
        finalPath = path.join(parentDir, `${originalName}_restored_${Date.now()}`);
    }

    try {
        fs.renameSync(vaultPath, finalPath);
    } catch (e) {
        throw new Error(`Failed to restore folder: ${e.message}`);
    }

    return finalPath;
}

/**
 * Registers Right-Click Context Menu options for files and folders.
 */
function registerContextMenu(appExecutablePath, isPackaged) {
    const rootDir = path.resolve(__dirname, '..');

    const lockCmd = isPackaged
        ? `\\"${appExecutablePath}\\" --lock \\"%1\\"`
        : `\\"${appExecutablePath}\\" \\"${rootDir}\\" --lock \\"%1\\"`;

    const shredCmd = isPackaged
        ? `\\"${appExecutablePath}\\" --shred \\"%1\\"`
        : `\\"${appExecutablePath}\\" \\"${rootDir}\\" --shred \\"%1\\"`;

    const iconPath = isPackaged ? appExecutablePath : path.join(rootDir, 'app_icon.ico');

    try {
        execSync(`reg add "HKCU\\Software\\Classes\\*\\shell\\SecureLocker_Shred" /ve /t REG_SZ /d "Shred with Secure Locker" /f`);
        execSync(`reg add "HKCU\\Software\\Classes\\*\\shell\\SecureLocker_Shred" /v "Icon" /t REG_SZ /d "${iconPath}" /f`);
        execSync(`reg add "HKCU\\Software\\Classes\\*\\shell\\SecureLocker_Shred\\command" /ve /t REG_SZ /d "${shredCmd}" /f`);

        execSync(`reg add "HKCU\\Software\\Classes\\Directory\\shell\\SecureLocker_Shred" /ve /t REG_SZ /d "Shred with Secure Locker" /f`);
        execSync(`reg add "HKCU\\Software\\Classes\\Directory\\shell\\SecureLocker_Shred" /v "Icon" /t REG_SZ /d "${iconPath}" /f`);
        execSync(`reg add "HKCU\\Software\\Classes\\Directory\\shell\\SecureLocker_Shred\\command" /ve /t REG_SZ /d "${shredCmd}" /f`);

        execSync(`reg add "HKCU\\Software\\Classes\\Directory\\shell\\SecureLocker_Lock" /ve /t REG_SZ /d "Secure & Lock Folder" /f`);
        execSync(`reg add "HKCU\\Software\\Classes\\Directory\\shell\\SecureLocker_Lock" /v "Icon" /t REG_SZ /d "${iconPath}" /f`);
        execSync(`reg add "HKCU\\Software\\Classes\\Directory\\shell\\SecureLocker_Lock\\command" /ve /t REG_SZ /d "${lockCmd}" /f`);

        console.log('Successfully registered Context Menus.');
    } catch (err) {
        console.error('Failed to register context menu:', err);
    }
}

module.exports = { lockFolderShell, unlockFolderShell, registerContextMenu };
