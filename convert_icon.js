/**
 * File Locker: A local-only vault for sensitive folders and files.
 * Copyright (C) 2026 Chris S.
 *
 * This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
 */
const pngToIco = require('png-to-ico').default;
const fs = require('fs');
const path = require('path');

async function convert() {
    try {
        console.log('Starting icon conversion...');
        const buf = await pngToIco(path.join(__dirname, 'icon.png'));
        fs.writeFileSync(path.join(__dirname, 'icon.ico'), buf);
        console.log('Icon conversion successful: icon.ico created.');
    } catch (err) {
        console.error('Conversion failed:', err);
    }
}

convert();
