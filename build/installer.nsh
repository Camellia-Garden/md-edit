; Offer the editor in Open With and Default Apps. Leave the extension's
; default value and the user's existing choice untouched.
!define SHIO_PROGID "Shiojian.Markdown"
!define SHIO_CAPS "Software\Camellia-Garden\Shiojian\Capabilities"

!macro shioAddType EXT
  WriteRegNone SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "${SHIO_PROGID}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\SupportedTypes" ".${EXT}" ""
  WriteRegStr SHELL_CONTEXT "${SHIO_CAPS}\FileAssociations" ".${EXT}" "${SHIO_PROGID}"
!macroend

!macro shioRemoveType EXT
  DeleteRegValue SHELL_CONTEXT "Software\Classes\.${EXT}\OpenWithProgids" "${SHIO_PROGID}"
!macroend

!macro shioTypes ACTION
  !insertmacro ${ACTION} "md"
  !insertmacro ${ACTION} "markdown"
  !insertmacro ${ACTION} "mdown"
  !insertmacro ${ACTION} "mkd"
  !insertmacro ${ACTION} "mkdn"
  !insertmacro ${ACTION} "mdtxt"
  !insertmacro ${ACTION} "mdwn"
!macroend

!macro customInstall
  WriteRegStr SHELL_CONTEXT "Software\Classes\${SHIO_PROGID}" "" "Markdown"
  WriteRegStr SHELL_CONTEXT "Software\Classes\${SHIO_PROGID}" "AppUserModelID" "${APP_ID}"
  ; Explorer needs a real file outside app.asar. Keep the application icon on the EXE.
  WriteRegStr SHELL_CONTEXT "Software\Classes\${SHIO_PROGID}\DefaultIcon" "" '"$INSTDIR\resources\markdown.ico",0'
  WriteRegStr SHELL_CONTEXT "Software\Classes\${SHIO_PROGID}\shell\open\command" "" '"$appExe" -- "%1"'
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}" "FriendlyAppName" "${PRODUCT_NAME}"
  WriteRegStr SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}\shell\open\command" "" '"$appExe" -- "%1"'
  WriteRegStr SHELL_CONTEXT "${SHIO_CAPS}" "ApplicationName" "${PRODUCT_NAME}"
  WriteRegStr SHELL_CONTEXT "${SHIO_CAPS}" "ApplicationDescription" "${PRODUCT_NAME} Markdown"
  WriteRegStr SHELL_CONTEXT "${SHIO_CAPS}" "ApplicationIcon" '"$appExe",0'
  !insertmacro shioTypes shioAddType
  WriteRegStr SHELL_CONTEXT "Software\RegisteredApplications" "${PRODUCT_NAME}" "${SHIO_CAPS}"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro customUnInstall
  !insertmacro shioTypes shioRemoveType
  DeleteRegValue SHELL_CONTEXT "Software\RegisteredApplications" "${PRODUCT_NAME}"
  DeleteRegKey SHELL_CONTEXT "${SHIO_CAPS}"
  DeleteRegKey /ifempty SHELL_CONTEXT "Software\Camellia-Garden\Shiojian"
  DeleteRegKey /ifempty SHELL_CONTEXT "Software\Camellia-Garden"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\${SHIO_PROGID}"
  DeleteRegKey SHELL_CONTEXT "Software\Classes\Applications\${APP_EXECUTABLE_FILENAME}"
  ; electron-builder's uninstaller broadcasts SHCNE_ASSOCCHANGED after this hook.
!macroend
