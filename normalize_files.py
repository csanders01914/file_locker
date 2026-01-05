
# File Locker: A local-only vault for sensitive folders and files.
# Copyright (C) 2026 Chris S.
#
# This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
import os

def normalize_file(path):
    if not os.path.exists(path):
        return
    
    print(f"Normalizing: {path}")
    
    # Read all lines, stripping ALL existing line endings
    with open(path, 'r', encoding='utf-8', errors='ignore') as f:
        lines = f.readlines()
    
    # Filter out the extra empty lines that were introduced
    # We'll keep lines if they have content OR if they were intentional.
    # But since the bug doubled EVERY line, we can just skip every second empty line
    # or better: just remove empty lines if the previous line was also empty and it looks like a pattern.
    
    # Actually, the most reliable way to fix "every line duplicated" is to check if it's true.
    # But a simpler way: just don't allow more than one consecutive empty line in CSS/HTML head
    # where the damage is most visible.
    
    # Wait, let's look at the pattern. 
    # 801:         }
    # 802: 
    # 803: 
    # 804: 
    # 805:         .scrollable-list {
    
    # This looks like multiple empty lines.
    
    new_lines = []
    for line in lines:
        stripped = line.rstrip()
        # If the line was already just a newline, 'stripped' is empty.
        new_lines.append(stripped + "\n")
    
    # Now, if we have a sequence of empty lines that was doubled, we might still have many.
    # Let's just remove EXACTLY the doubled ones.
    # If the file was:
    # A
    # B
    # It became:
    # A
    #
    # B
    #
    # So every second line is an empty one.
    
    final_lines = []
    for i in range(len(new_lines)):
        # If this line is empty, and the previous one was not, and it follows the pattern...
        # Actually, let's just do a simple: if line is empty and previous line was Not empty, SKIP IT.
        # No, that's too dangerous.
        
        # Let's try: if lines[i] is just '\n' and lines[i-1] was Not '\n'.
        if i > 0 and new_lines[i] == "\n" and new_lines[i-1] != "\n":
            continue
        final_lines.append(new_lines[i])

    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.writelines(final_lines)
    print(f"  Normalized {len(final_lines)} lines.")

# Project paths
paths = [
    r"c:\Users\csand\Documents\File Locker\public\index.html",
    r"c:\Users\csand\Documents\File Locker\public\renderer.js",
    r"c:\Users\csand\Documents\File Locker\release\File Locker-win32-x64\resources\app\public\index.html",
    r"c:\Users\csand\Documents\File Locker\release\File Locker-win32-x64\resources\app\public\renderer.js"
]

for p in paths:
    normalize_file(p)

print("Normalization Done.")
