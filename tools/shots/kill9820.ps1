$ports=@(9820)
foreach($p in $ports){
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object {
    $_.CommandLine -match ("remote-debugging-port=" + $p) -and $_.CommandLine -match 'bwcdp' -and $_.CommandLine -match 'headless'
  } | ForEach-Object {
    Write-Output ("killing pid " + $_.ProcessId + " port " + $p)
    Stop-Process -Id $_.ProcessId -Force
  }
}
