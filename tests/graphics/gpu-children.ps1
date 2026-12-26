# The graphics processes of ONE Electron instance: its own children only, matched by parent pid.
#   powershell -NoProfile -File gpu-children.ps1 -Parent <pid>          -> one pid per line
#   powershell -NoProfile -File gpu-children.ps1 -Parent <pid> -Kill    -> stops them, prints what it stopped
param([int]$Parent, [switch]$Kill)
$kids = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object { $_.ParentProcessId -eq $Parent -and $_.CommandLine -like '*--type=gpu-process*' }
foreach ($k in $kids) {
  if ($Kill) { Stop-Process -Id $k.ProcessId -Force; "stopped " + $k.ProcessId }
  else { $k.ProcessId }
}
