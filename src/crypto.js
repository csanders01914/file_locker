/**
 * File Locker: A local-only vault for sensitive folders and files.
 * Copyright (C) 2026 Chris S.
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function getFileHash(filePath) {
    const crypto = require('crypto');
    const hash = crypto.createHash('sha256');
    const fileBuffer = fs.readFileSync(filePath);
    hash.update(fileBuffer);
    return hash.digest('hex');
}

const ALGORITHM = 'aes-256-gcm';
const SALT_LENGTH = 64;
const KEY_LENGTH = 32;
const TAG_LENGTH = 16;
const IV_LENGTH = 12; // GCM Standard is 12 bytes
const MAGIC_HEADER = Buffer.from('SL-GCM-V1'); // Secure Locker GCM Version 1

// Scrypt parameters for consistent key derivation
const SCRYPT_OPTS = { N: 16384, r: 8, p: 1 };

/**
 * Derives a key from a password and salt using scrypt.
 */
function deriveKey(password, salt) {
    return crypto.scryptSync(password, salt, KEY_LENGTH, SCRYPT_OPTS);
}

/**
 * Checks if a file is already encrypted by our tool.
 */
function isEncrypted(filePath) {
    try {
        const stats = fs.statSync(filePath);
        if (stats.size < MAGIC_HEADER.length) return false;

        const fd = fs.openSync(filePath, 'r');
        const buffer = Buffer.alloc(MAGIC_HEADER.length);
        fs.readSync(fd, buffer, 0, MAGIC_HEADER.length, 0);
        fs.closeSync(fd);

        return buffer.equals(MAGIC_HEADER);
    } catch (e) {
        return false;
    }
}

/**
 * Encrypts a file using streams with a magic header and safe swap.
 */
async function encryptFile(filePath, password) {
    if (isEncrypted(filePath)) {
        console.log(`Skipping ${filePath}: already encrypted.`);
        return;
    }

    const tempPath = filePath + '.tmp_enc';
    let writeStream;
    let readStream;

    try {
        const salt = crypto.randomBytes(SALT_LENGTH);
        const key = deriveKey(password, salt);
        const iv = crypto.randomBytes(IV_LENGTH);
        const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

        readStream = fs.createReadStream(filePath);
        writeStream = fs.createWriteStream(tempPath);

        writeStream.write(MAGIC_HEADER);
        writeStream.write(salt);
        writeStream.write(iv);

        await new Promise((resolve, reject) => {
            readStream.pipe(cipher).pipe(writeStream);
            writeStream.on('finish', resolve);
            readStream.on('error', reject);
            cipher.on('error', reject);
            writeStream.on('error', reject);
        });

        const tag = cipher.getAuthTag();
        fs.appendFileSync(tempPath, tag);

        fs.unlinkSync(filePath);
        fs.renameSync(tempPath, filePath);
    } catch (err) {
        if (fs.existsSync(tempPath)) try { fs.unlinkSync(tempPath); } catch (e) { }
        throw new Error(`Encryption failed for ${path.basename(filePath)}: ${err.message}`);
    }
}

/**
 * Decrypts a file using streams with a "Tolerant" approach.
 */
async function decryptFile(filePath, password) {
    if (!isEncrypted(filePath)) {
        console.log(`Skipping ${filePath}: not an encrypted locker file.`);
        return false;
    }

    const tempPath = filePath + '.tmp_dec';
    const bakPath = filePath + '.bak';
    let fd;

    try {
        const stats = fs.statSync(filePath);
        const fileName = path.basename(filePath);
        const headerSize = MAGIC_HEADER.length + SALT_LENGTH + IV_LENGTH;
        if (stats.size < headerSize + TAG_LENGTH) {
            throw new Error(`File "${fileName}" is corrupted or too small.`);
        }

        fd = fs.openSync(filePath, 'r');
        const headBuffer = Buffer.alloc(headerSize);
        fs.readSync(fd, headBuffer, 0, headerSize, 0);

        const salt = headBuffer.slice(MAGIC_HEADER.length, MAGIC_HEADER.length + SALT_LENGTH);
        const iv = headBuffer.slice(MAGIC_HEADER.length + SALT_LENGTH, headerSize);

        const tag = Buffer.alloc(TAG_LENGTH);
        fs.readSync(fd, tag, 0, TAG_LENGTH, stats.size - TAG_LENGTH);
        fs.closeSync(fd);
        fd = null;

        const key = deriveKey(password, salt);
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
        decipher.setAuthTag(tag);

        const contentSize = stats.size - headerSize - TAG_LENGTH;

        if (contentSize > 0) {
            const readStream = fs.createReadStream(filePath, {
                start: headerSize,
                end: stats.size - TAG_LENGTH - 1
            });
            const writeStream = fs.createWriteStream(tempPath);

            await new Promise((resolve, reject) => {
                readStream.pipe(decipher).pipe(writeStream);
                writeStream.on('finish', resolve);
                readStream.on('error', reject);
                decipher.on('error', (err) => {
                    const fileName = path.basename(filePath);
                    const errMsg = err.message.toLowerCase();
                    if (errMsg.includes('unsupported state') || errMsg.includes('auth tag') || errMsg.includes('authentication data')) {
                        reject(new Error(`Incorrect password for "${fileName}".`));
                    } else {
                        reject(err);
                    }
                });
                writeStream.on('error', reject);
            });
        } else {
            // Special case: File has no encrypted content (was 0 bytes)
            // Still run decipher.final to verify password integrity
            try {
                decipher.final();
                fs.writeFileSync(tempPath, '');
            } catch (err) {
                const errMsg = err.message.toLowerCase();
                if (errMsg.includes('unsupported state') || errMsg.includes('auth tag') || errMsg.includes('authentication data')) {
                    throw new Error(`Incorrect password for "${fileName}".`);
                }
                throw err;
            }
        }

        // Safe Swap
        fs.renameSync(filePath, bakPath);
        fs.renameSync(tempPath, filePath);
        fs.unlinkSync(bakPath);
        return true;
    } catch (err) {
        if (fd) try { fs.closeSync(fd); } catch (e) { }
        const fileName = path.basename(filePath);
        if (fs.existsSync(tempPath)) try { fs.unlinkSync(tempPath); } catch (e) { }
        if (fs.existsSync(bakPath)) try { fs.renameSync(bakPath, filePath); } catch (e) { }

        // Pass through core errors
        if (err.message.includes('Incorrect password')) throw err;
        throw new Error(`System Error on "${fileName}": ${err.message}`);
    }
}

module.exports = { encryptFile, decryptFile, getFileHash };
