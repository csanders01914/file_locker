
# File Locker: A local-only vault for sensitive folders and files.
# Copyright (C) 2026 Chris S.
#
# This program is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
import os

def double_utf8_repair(path):
    if not os.path.exists(path):
        return
    
    print(f"Repairing Double UTF-8: {path}")
    
    # Read the file as UTF-8
    with open(path, 'r', encoding='utf-8', errors='ignore') as f:
        content = f.read()
    
    # The trick:
    # 1. We have a string that was decoded correctly as UTF-8, but the input was Mojibake.
    # 2. We want to 'undo' that decoding to get the original raw bytes.
    # 3. If the Mojibake was Latin-1 interpretation of UTF-8, then encoding as latin-1 gives us the original UTF-8 bytes.
    # 4. Decoding those bytes as UTF-8 gives us the intended string.
    
    try:
        # We try to encode the whole file as latin-1. 
        # Characters that are 'double encoded' (like ðŸ) will map perfectly back to their original bytes.
        # Standard ASCII characters (0-127) also map perfectly.
        # Real emojis (already fixed) will fail to encode in latin-1, so we should skip them or ignore them.
        
        # Actually, let's do it line by line or character by character to be safe.
        new_content = ""
        fixed_count = 0
        
        # We'll use a sliding window or just check for sequences.
        # But honestly, the 'latin-1' encoding trick is very safe for this specific problem.
        # We just need to handle characters that ARE NOT latin-1 (like real emojis we already fixed).
        
        for char in content:
            try:
                # If char is in Latin-1 range (0-255)
                # It might be part of a Mojibake sequence.
                byte = char.encode('latin-1')
                # We'll collect these 'potential bytes'
                new_content += char
            except UnicodeEncodeError:
                # This is a real emoji/unicode char already. Keep it.
                new_content += char
        
        # Now, new_content has the same stuff. 
        # But we want to 'pair' those latin-1 chars back.
        
        # THE REAL FIX:
        # We iterate through the string and find sequences of 128-255 chars.
        
        final_content = ""
        i = 0
        while i < len(content):
            char = content[i]
            if ord(char) > 127 and ord(char) < 256:
                # Potential start of a sequence
                sequence = []
                while i < len(content) and ord(content[i]) > 127 and ord(content[i]) < 256:
                    sequence.append(ord(content[i]))
                    i += 1
                
                # Now we have a byte sequence
                try:
                    bytes_data = bytes(sequence)
                    decoded = bytes_data.decode('utf-8')
                    final_content += decoded
                    fixed_count += 1
                except UnicodeDecodeError:
                    # Not a valid UTF-8 sequence, puts chars back as they were
                    for b in sequence:
                        final_content += chr(b)
            else:
                final_content += char
                i += 1
                
        if fixed_count > 0:
            with open(path, 'w', encoding='utf-8') as f:
                f.write(final_content)
            print(f"  Fixed {fixed_count} Mojibake sequences.")
        else:
            print(f"  No changes needed.")
            
    except Exception as e:
        print(f"  Error: {e}")

# Project paths
paths = [
    r"c:\Users\csand\Documents\File Locker\public\index.html",
    r"c:\Users\csand\Documents\File Locker\public\renderer.js",
    r"c:\Users\csand\Documents\File Locker\release\File Locker-win32-x64\resources\app\public\index.html",
    r"c:\Users\csand\Documents\File Locker\release\File Locker-win32-x64\resources\app\public\renderer.js"
]

for p in paths:
    double_utf8_repair(p)

print("Global Repair Done.")
