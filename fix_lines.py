
# File Locker: A local-only vault for sensitive folders and files.
# Copyright (C) 2026 Chris S.
#
# This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
import os

def fix_line_endings(path):
    if not os.path.exists(path):
        return
    
    print(f"Fixing line endings: {path}")
    
    # Read the file as binary to see exactly what's there
    with open(path, 'rb') as f:
        data = f.read()
    
    # If the file has "\r\r\n", replace with "\r\n"
    # This happens when \r\n is written to a file opened in text mode on Windows
    # and the string already ends with \n (or \r\n).
    
    new_data = data.replace(b'\r\r\n', b'\r\n')
    
    if new_data != data:
        with open(path, 'wb') as f:
            f.write(new_data)
        print(f"  Repaired line endings.")
    else:
        print(f"  Line endings look correct.")

# Project paths
paths = [
    r"c:\Users\csand\Documents\File Locker\public\index.html",
    r"c:\Users\csand\Documents\File Locker\public\renderer.js",
    r"c:\Users\csand\Documents\File Locker\release\File Locker-win32-x64\resources\app\public\index.html",
    r"c:\Users\csand\Documents\File Locker\release\File Locker-win32-x64\resources\app\public\renderer.js"
]

for p in paths:
    fix_line_endings(p)

print("Line Ending Fix Done.")
