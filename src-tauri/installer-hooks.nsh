; Hooks del instalador NSIS (Tauri v2).
; Al DESINSTALAR de verdad, elimina los datos de la app en %APPDATA% para que un
; reinstalar pida nuevamente el RUC (vinculación de empresa).
; app_data_dir() en Windows = %APPDATA%\<identifier> = %APPDATA%\com.tukifac.tenant
;
; NO debe borrar nada cuando el desinstalador corre como parte de una ACTUALIZACIÓN
; (el instalador lo invoca con /UPDATE y Tauri pone $UpdateMode = 1): ahí el cliente
; debe conservar su vinculación y sus ajustes.

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    RMDir /r "$APPDATA\com.tukifac.tenant"
  ${EndIf}
!macroend
