
$l = Get-Content .tsc.txt
$all = $l | Select-String -Pattern 'error TS'
$key = $all | Where-Object { $_ -match "does not exist on type" }
"total errors: " + $all.Count
"missing-key errors: " + $key.Count
"--- others ---"
($all | Where-Object { $_ -notmatch "does not exist on type" }) -join [Environment]::NewLine
