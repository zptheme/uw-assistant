; 默认安装到 D 盘（用户可在安装向导中修改路径）
!macro NSIS_HOOK_PREINSTALL
  StrCpy $INSTDIR "D:\智能核保系统"
  SetOutPath $INSTDIR
!macroend
