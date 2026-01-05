; File Locker Custom NSIS Script
; This script handles context menu registration/unregistration during install/uninstall.

!macro customInstall
    DetailPrint "Registering File Locker Context Menus..."
    WriteRegStr HKCU "Software\Classes\*\shell\SecureLocker_Shred" "" "Shred with Secure Locker"
    WriteRegStr HKCU "Software\Classes\*\shell\SecureLocker_Shred" "Icon" "$INSTDIR\File Locker.exe"
    WriteRegStr HKCU "Software\Classes\*\shell\SecureLocker_Shred\command" "" '"$INSTDIR\File Locker.exe" --shred "%1"'

    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Shred" "" "Shred with Secure Locker"
    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Shred" "Icon" "$INSTDIR\File Locker.exe"
    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Shred\command" "" '"$INSTDIR\File Locker.exe" --shred "%1"'

    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Lock" "" "Secure & Lock Folder"
    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Lock" "Icon" "$INSTDIR\File Locker.exe"
    WriteRegStr HKCU "Software\Classes\Directory\shell\SecureLocker_Lock\command" "" '"$INSTDIR\File Locker.exe" --lock "%1"'
!macroend

!macro customUnInstall
    DetailPrint "Removing File Locker Context Menus..."
    DeleteRegKey HKCU "Software\Classes\*\shell\SecureLocker_Shred"
    DeleteRegKey HKCU "Software\Classes\Directory\shell\SecureLocker_Shred"
    DeleteRegKey HKCU "Software\Classes\Directory\shell\SecureLocker_Lock"
!macroend
