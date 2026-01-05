# File Locker: A local-only vault for sensitive folders and files.
# Copyright (C) 2026 Chris S.
#
# This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

import os

def brute_force_fix(text):
    """
    Attempts to fix double-encoded UTF-8 strings.
    Example: 'ðŸ‘ ï¸ ' -> '👁️'
    """
    # Common Mojibake patterns start with these characters in Windows-1252
    if 'ðŸ' not in text and 'â€' not in text and 'âš' not in text and 'â˜' not in text:
        return text

    try:
        # Encode string as latin-1 to get the 'fake' bytes, 
        # then decode those bytes as utf-8.
        # We do this for the whole string if possible, or in chunks.
        # But brute forcing the whole string is risky if there's real latin-1.
        # Instead, we'll target specific known Mojibake 'starts'.
        
        # This is a common trick for "Double UTF-8"
        return text.encode('latin-1').decode('utf-8')
    except (UnicodeEncodeError, UnicodeDecodeError):
        # Fallback: specific replacements if brute force fails
        return text

def repair_file(path):
    if not os.path.exists(path):
        return
    
    print(f"Repairing: {path}")
    with open(path, 'r', encoding='utf-8', errors='ignore') as f:
        lines = f.readlines()
    
    new_lines = []
    fixed_count = 0
    
    for line in lines:
        # Target lines that look suspicious
        if any(mark in line for mark in ['ðŸ', 'â€', 'âš', 'â˜', 'ï¸ ']):
            try:
                # Try the brute force fix on the line
                # We use 'latin-1' because it maps 1:1 for bytes 0-255
                fixed_line = line.encode('latin-1').decode('utf-8')
                if fixed_line != line:
                    new_lines.append(fixed_line)
                    fixed_count += 1
                    continue
            except:
                pass
        
        # Manual replacements for stubborn ones
        manual_replacements = {
            'ðŸ‘ ï¸ ': '👁️',
            'ðŸŽ¨': '🎨',
            'ðŸ›¡ï¸ ': '🛡️',
            'ðŸš€': '🚀',
            'â˜¢ï¸ ': '☢️',
            'ðŸ” ': '🔍',
            'ðŸ“‚': '📂',
            'ðŸ”’': '🔒',
            'ðŸ”‘': '🔑',
            'ðŸ  ': '🏠',
            'ðŸšª': '🚪',
            'âš™ï¸ ': '⚙️',
            'ðŸ“„': '📄',
            'ðŸ“ ': '📝',
            'âš¡': '⚡',
            'â€¢': '•',
            'ï¸ ': '' # Remove dangling variation selectors
        }
        
        orig_line = line
        for old, new in manual_replacements.items():
            if old in line:
                line = line.replace(old, new)
        
        if line != orig_line:
            fixed_count += 1
            
        new_lines.append(line)
    
    if fixed_count > 0:
        with open(path, 'w', encoding='utf-8') as f:
            f.writelines(new_lines)
        print(f"  Fixed {fixed_count} suspicious lines.")
    else:
        print(f"  Clean.")

# Project paths
p1 = r"c:\Users\csand\Documents\File Locker\public\index.html"
p2 = r"c:\Users\csand\Documents\File Locker\public\renderer.js"
p3 = r"c:\Users\csand\Documents\File Locker\release\File Locker-win32-x64\resources\app\public\index.html"
p4 = r"c:\Users\csand\Documents\File Locker\release\File Locker-win32-x64\resources\app\public\renderer.js"

for p in [p1, p2, p3, p4]:
    repair_file(p)

print("Done.")
