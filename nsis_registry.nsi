; NSIS Script Snippet for File Locker Context Menu

!define APP_NAME "File Locker"
!define APP_EXE "$INSTDIR\File Locker.exe"

Section "Install"
    ; Context Menu for Files
    WriteRegStr HKCU "Software\Classes\*\shell\SecureLocker_Shred" "" "Shred with Secure Locker"
    WriteRegStr HKCU "Software\Classes\*\shell\SecureLocker_Shred" "Icon" "${APP_EXE}"
    WriteRegStr HKCU "Software\Classes\*\shell\SecureLocker_Shred\command" "" '"${APP_EXE}" --shred "%1"'

    ; Context Menu for Directories (Shred)
    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Shred" "" "Shred with Secure Locker"
    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Shred" "Icon" "${APP_EXE}"
    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Shred\command" "" '"${APP_EXE}" --shred "%1"'

    ; Context Menu for Directories (Lock)
    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Lock" "" "Secure & Lock Folder"
    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Lock" "Icon" "${APP_EXE}"
    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Lock\command" "" '"${APP_EXE}" --lock "%1"'
SectionEnd

Section "Uninstall"
    ; Remove Context Menus
    DeleteRegKey HKCU "Software\Classes\*\shell\SecureLocker_Shred"
    DeleteRegKey HKCU "Software\Classes\Directory\shell\SecureLocker_Shred"
    DeleteRegKey HKCU "Software\Classes\Directory\shell\SecureLocker_Lock"
SectionEnd
