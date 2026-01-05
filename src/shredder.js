/**
 * File Locker: A local-only vault for sensitive folders and files.
 * Copyright (C) 2026 Chris S.
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

/**
 * Shreds a file using multi-pass secure overwrite.
 * @param {string} filePath - Path to the file.
 * @param {number} passes - Number of overwrite passes (default: 3).
 */
async function shredFile(filePath, passes = 3) {
    if (!fs.existsSync(filePath)) return;

    try {
        const stats = fs.statSync(filePath);
        if (!stats.isFile()) return;

        const fileSize = stats.size;
        const fd = fs.openSync(filePath, 'r+');
        const chunkSize = 64 * 1024; // 64KB chunks
        const buffer = Buffer.alloc(chunkSize);

        for (let i = 0; i < passes; i++) {
            for (let offset = 0; offset < fileSize; offset += chunkSize) {
                const currentChunkSize = Math.min(chunkSize, fileSize - offset);

                // Fill buffer based on pass
                if (i % 3 === 0) {
                    crypto.randomFillSync(buffer, 0, currentChunkSize);
                } else if (i % 3 === 1) {
                    buffer.fill(0, 0, currentChunkSize);
                } else {
                    buffer.fill(0xFF, 0, currentChunkSize);
                }

                fs.writeSync(fd, buffer, 0, currentChunkSize, offset);
            }
            fs.fsyncSync(fd);
        }

        fs.closeSync(fd);
        fs.unlinkSync(filePath);
    } catch (err) {
        console.error(`Shredding failed for ${filePath}:`, err.message);
        if (fs.existsSync(filePath)) {
            try { fs.unlinkSync(filePath); } catch (e) { }
        }
    }
}

/**
 * Recursively shreds a directory.
 */
async function shredDirectory(dirPath, passes = 3) {
    if (!fs.existsSync(dirPath)) return;

    const files = fs.readdirSync(dirPath);
    for (const file of files) {
        const curPath = path.join(dirPath, file);
        if (fs.lstatSync(curPath).isDirectory()) {
            await shredDirectory(curPath, passes);
        } else {
            await shredFile(curPath, passes);
        }
    }

    try {
        fs.rmdirSync(dirPath);
    } catch (err) {
        console.error(`Failed to remove directory ${dirPath}:`, err);
    }
}

module.exports = { shredFile, shredDirectory };
