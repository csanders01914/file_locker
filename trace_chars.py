# File Locker: A local-only vault for sensitive folders and files.
# Copyright (C) 2026 Chris S.
#
# This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
import sys

path = r"c:\Users\csand\Documents\File Locker\public\index.html"
if os.path.exists(path):
    with open(path, 'r', encoding='utf-8', errors='ignore') as f:
        lines = f.readlines()
    
    for i, line in enumerate(lines):
        if 'toggle-password' in line and 'ð' in line:
            print(f"Line {i+1}:")
            for char in line:
                print(f"  {char} (U+{ord(char):04X})")
            break
