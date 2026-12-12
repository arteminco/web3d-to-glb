Get-ChildItem -Recurse -Filter *.js .\lib |
  Where-Object { $_.DirectoryName -notmatch 'draco' } |
  ForEach-Object {
    $t = Get-Content $_.FullName -Raw
    $t = $t -replace "from 'three'", "from '../../../build/three.module.js'"
    Set-Content $_.FullName $t -NoNewline
  }
Write-Host "patched"