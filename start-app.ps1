# Inicia PostgreSQL portable y el backend de la aplicacion (modo produccion) si no estan corriendo.
# El backend sirve tambien el frontend compilado (frontend/dist): no hace falta otro proceso.
# Lo ejecuta la tarea programada que crea deploy\instalar.ps1 (al iniciar sesion / al encender).
# Puertos, rutas y Node se detectan solos: el mismo script sirve en cualquier equipo.
#
# Uso manual:  powershell -ExecutionPolicy Bypass -File C:\Reportes\start-app.ps1 [-NoWait]

param([switch]$NoWait)

$ErrorActionPreference = 'Continue'
$AppDir  = $PSScriptRoot
$Tools   = Join-Path $AppDir '.tools'
$LogDir  = Join-Path $Tools 'logs'
$EnvFile = Join-Path $AppDir 'backend\.env'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

function Get-EnvValue([string]$name, [string]$default) {
    if (Test-Path $EnvFile) {
        $m = Select-String -Path $EnvFile -Pattern "^\s*$name\s*=\s*(.*)$" | Select-Object -First 1
        if ($m) { return $m.Matches[0].Groups[1].Value.Trim().Trim('"') }
    }
    return $default
}

function Find-Node {
    $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $candidates = @(
        "$env:ProgramFiles\nodejs\node.exe"
        (Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS*\node-v*\node.exe" -ErrorAction SilentlyContinue |
            Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName)
    )
    foreach ($c in $candidates) { if ($c -and (Test-Path $c)) { return $c } }
    return $null
}

function Test-PortOpen([int]$port) {
    return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

if (-not $NoWait) { Start-Sleep -Seconds 10 }  # tras el arranque de Windows, dar tiempo a red y disco

$pgPort  = [int](Get-EnvValue 'POSTGRES_PORT' '5433')
$appPort = [int](Get-EnvValue 'PORT' '4000')

# 1) PostgreSQL portable
$pgCtl = Join-Path $Tools 'pgsql\bin\pg_ctl.exe'
if ((Test-Path $pgCtl) -and -not (Test-PortOpen $pgPort)) {
    # OJO: no usar "& pg_ctl ... | Out-Null" ni redirecciones: postgres hereda ese pipe y
    # PowerShell espera a que se cierre (nunca), por lo que el backend jamas se lanzaba al
    # encender la PC (incidente del 23/11/2026). Se espera solo al proceso pg_ctl.
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $pgCtl
    $psi.Arguments = "-D `"$(Join-Path $Tools 'pgdata')`" -l `"$(Join-Path $Tools 'pg.log')`" -w -t 90 start"
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $proc = [Diagnostics.Process]::Start($psi)
    [void]$proc.WaitForExit(120000)
}
for ($i = 0; $i -lt 30 -and -not (Test-PortOpen $pgPort); $i++) { Start-Sleep 2 }
Add-Content (Join-Path $LogDir 'start-app.log') "$(Get-Date -f s) PostgreSQL ${pgPort}: $(Test-PortOpen $pgPort)"

# 2) Backend (API + frontend compilado)
if (-not (Test-PortOpen $appPort)) {
    $node = Find-Node
    if (-not $node) { Add-Content (Join-Path $LogDir 'start-app.log') "$(Get-Date -f s) No se encontro node.exe"; exit 1 }
    Start-Process -FilePath $node -ArgumentList 'dist/index.js' `
        -WorkingDirectory (Join-Path $AppDir 'backend') `
        -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $LogDir 'backend.out.log') `
        -RedirectStandardError  (Join-Path $LogDir 'backend.err.log')
    Add-Content (Join-Path $LogDir 'start-app.log') "$(Get-Date -f s) Backend lanzado en el puerto $appPort"
}
