; The Windows installer, made by scripts/build-windows.mjs. For one person and without administrator rights, so the app can update itself.
Unicode true
!include MUI2.nsh
!define UNINSTALL "Software\Microsoft\Windows\CurrentVersion\Uninstall\TeamBuilder"
Name "Team Builder"
OutFile "${DIST}/Team-Builder-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Team Builder"
RequestExecutionLevel user
SetCompressor /SOLID lzma
!define MUI_ICON "${ROOT}/assets/icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Team Builder.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; Closing the window only minimizes the app, so it has to be stopped.
!macro StopApp
  nsExec::Exec 'taskkill /F /T /IM "Team Builder.exe"'
  Pop $0
  Sleep 1000
!macroend

Section
  !insertmacro StopApp
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\resources\app"
  File /r "${DIST}/Team Builder/*"
  CreateShortcut "$SMPROGRAMS\Team Builder.lnk" "$INSTDIR\Team Builder.exe"
  CreateShortcut "$DESKTOP\Team Builder.lnk" "$INSTDIR\Team Builder.exe"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayName" "Team Builder"
  WriteRegStr HKCU "${UNINSTALL}" "DisplayIcon" "$INSTDIR\Team Builder.exe"
  WriteRegStr HKCU "${UNINSTALL}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

; The key and characters stay in the user folder, for when it is installed again.
Section Uninstall
  !insertmacro StopApp
  Delete "$SMPROGRAMS\Team Builder.lnk"
  Delete "$DESKTOP\Team Builder.lnk"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTALL}"
SectionEnd
