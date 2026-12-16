!macro NSIS_HOOK_PREINSTALL
  nsExec::Exec 'taskkill /F /T /IM brandyar-desktop.exe'
  Pop $0
  nsExec::Exec 'taskkill /F /T /IM brandyar-server.exe'
  Pop $0
  Sleep 1000
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'taskkill /F /T /IM brandyar-desktop.exe'
  Pop $0
  nsExec::Exec 'taskkill /F /T /IM brandyar-server.exe'
  Pop $0
  Sleep 1000
!macroend
