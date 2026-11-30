<#
.SYNOPSIS
  Registra la app como SERVICIOS DE WINDOWS (igual que Odoo): arrancan al encender el equipo,
  sin que nadie inicie sesion, y se reinician solos si se caen.

.DESCRIPTION
  Crea dos servicios con inicio automatico:
    <Prefijo>-PostgreSQL : PostgreSQL portable de .tools\pgdata (pg_ctl register, cuenta NetworkService)
    <Prefijo>-App        : node backend\dist\index.js con NSSM (LocalSystem), depende del anterior;
                           si el proceso termina, NSSM lo vuelve a levantar a los 5 s.
  Despues desactiva la tarea programada <Prefijo>-AutoStart para que no compitan.
  Es idempotente: si ya existen, los vuelve a configurar.

  EJECUTAR UNA VEZ en PowerShell "Como administrador":
    powershell -ExecutionPolicy Bypass -File C:\Reportes\deploy\instalar-servicios.ps1

  Para quitarlos:  ... instalar-servicios.ps1 -Desinstalar
#>
[CmdletBinding()]
param(
    [string]$AppDir = '',
    [string]$Prefijo = '',
    [string]$NssmOrigen = 'C:\Program Files\Odoo 20.0.20261029\nssm\win64\nssm.exe',
    [switch]$Desinstalar
)
$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $AppDir) { $AppDir = Split-Path -Parent $ScriptDir }
if (-not $Prefijo) { $Prefijo = (Split-Path $AppDir -Leaf) -replace '[^A-Za-z0-9]', '' }

function Step($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }
function Ok($m) { Write-Host "    $m" -ForegroundColor Green }
function Warn($m) { Write-Host "    $m" -ForegroundColor Yellow }
function Test-PortOpen([int]$p) { [bool](Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) }
function Get-EnvValue([string]$name, [string]$default) {
    $m = Select-String -Path $EnvFile -Pattern "^\s*$name\s*=\s*(.*)$" -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($m) { return $m.Matches[0].Groups[1].Value.Trim().Trim('"') } else { return $default }
}
# Ejecuta un .exe esperando SOLO a ese proceso (sin pipes que hereden los hijos).
function Run([string]$exe, [string]$arguments, [int]$timeoutMs = 120000) {
    $psi = New-Object Diagnostics.ProcessStartInfo $exe, $arguments
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $p = [Diagnostics.Process]::Start($psi)
    if (-not $p.WaitForExit($timeoutMs)) { throw "Tiempo agotado: $exe $arguments" }
    return $p.ExitCode
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { throw 'Ejecute este script en PowerShell "Como administrador".' }

$Tools   = Join-Path $AppDir '.tools'
$PgBin   = Join-Path $Tools 'pgsql\bin'
$PgData  = Join-Path $Tools 'pgdata'
$LogDir  = Join-Path $Tools 'logs'
$Backend = Join-Path $AppDir 'backend'
$EnvFile = Join-Path $Backend '.env'
$PgSvc   = "$Prefijo-PostgreSQL"
$AppSvc  = "$Prefijo-App"
$Task    = "$Prefijo-AutoStart"
$Nssm    = Join-Path $Tools 'nssm.exe'
$pgPort  = [int](Get-EnvValue 'POSTGRES_PORT' '5433')
$appPort = [int](Get-EnvValue 'PORT' '4000')
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

# Copia propia de NSSM: el servicio no depende de que Odoo siga instalado en esa ruta.
if (-not (Test-Path $Nssm)) {
    if (-not (Test-Path $NssmOrigen)) { throw "No se encontro nssm.exe en $NssmOrigen (use -NssmOrigen)." }
    Copy-Item $NssmOrigen $Nssm
}

if ($Desinstalar) {
    Step 'Quitando servicios'
    foreach ($s in $AppSvc, $PgSvc) {
        if (Get-Service $s -ErrorAction SilentlyContinue) {
            Stop-Service $s -Force -ErrorAction SilentlyContinue
            if ($s -eq $PgSvc) { [void](Run (Join-Path $PgBin 'pg_ctl.exe') "unregister -N `"$s`"") }
            else { [void](Run $Nssm "remove `"$s`" confirm") }
            Ok "Quitado $s"
        }
    }
    if (Get-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue) { Enable-ScheduledTask -TaskName $Task | Out-Null; Ok "Tarea $Task reactivada" }
    return
}

# ------------------------------------------------------------- Node
$node = @(
    (Get-Command node.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source),
    "$env:ProgramFiles\nodejs\node.exe",
    (Get-ChildItem "C:\Users\*\AppData\Local\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS*\node-v*\node.exe" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName)
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $node) { throw 'No se encontro node.exe' }
Ok "Node: $node"

# ------------------------------------------------------------- Detener lo que corre fuera de servicios
Step 'Deteniendo instancias manuales (se reemplazan por servicios)'
if (Get-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName $Task -ErrorAction SilentlyContinue
    Disable-ScheduledTask -TaskName $Task | Out-Null
    Ok "Tarea $Task desactivada"
}
if (-not (Get-Service $AppSvc -ErrorAction SilentlyContinue)) {
    Get-NetTCPConnection -LocalPort $appPort -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
}
# PostgreSQL arrancado a mano (no por el servicio): se detiene limpio para que lo tome el servicio.
if (((Get-Service $PgSvc -ErrorAction SilentlyContinue).Status -ne 'Running') -and (Test-PortOpen $pgPort)) {
    [void](Run (Join-Path $PgBin 'pg_ctl.exe') "stop -D `"$PgData`" -m fast -w -t 60")
    Ok 'PostgreSQL manual detenido'
}

# ------------------------------------------------------------- Servicio PostgreSQL
Step "Servicio $PgSvc (puerto $pgPort)"
# NetworkService necesita control total del directorio de datos y del log.
& icacls $PgData /grant "*S-1-5-20:(OI)(CI)F" /T /Q | Out-Null
& icacls $Tools /grant "*S-1-5-20:(OI)(CI)RX" /Q | Out-Null
# postmaster.pid es el candado de un PostgreSQL EN MARCHA: si se borra con el servidor corriendo,
# PostgreSQL se apaga solo al minuto (incidente 23/11/2026: la app quedó sin base y pedía "otro
# correo"). Solo se quita si quedó huérfano: servicio no iniciado y puerto cerrado.
$pgRunning = (Test-PortOpen $pgPort) -or ((Get-Service $PgSvc -ErrorAction SilentlyContinue).Status -eq 'Running')
if (-not $pgRunning) { Remove-Item (Join-Path $PgData 'postmaster.pid') -ErrorAction SilentlyContinue }
if (-not (Get-Service $PgSvc -ErrorAction SilentlyContinue)) {
    $code = Run (Join-Path $PgBin 'pg_ctl.exe') "register -N `"$PgSvc`" -D `"$PgData`" -S auto -U `"NT AUTHORITY\NetworkService`" -w -t 120"
    if ($code -ne 0) { throw "pg_ctl register fallo (codigo $code)" }
}
& sc.exe config $PgSvc start= auto | Out-Null
& sc.exe description $PgSvc "PostgreSQL de $Prefijo (puerto $pgPort). Creado por deploy\instalar-servicios.ps1" | Out-Null
& sc.exe failure $PgSvc reset= 86400 actions= restart/10000/restart/30000/restart/60000 | Out-Null
Start-Service $PgSvc
for ($i = 0; $i -lt 30 -and -not (Test-PortOpen $pgPort); $i++) { Start-Sleep 2 }
if (-not (Test-PortOpen $pgPort)) { throw "PostgreSQL no quedo escuchando en $pgPort. Revise el Visor de eventos (Aplicacion)." }
Ok 'PostgreSQL en marcha como servicio'

# ------------------------------------------------------------- Servicio App (NSSM)
Step "Servicio $AppSvc (puerto $appPort)"
if (-not (Get-Service $AppSvc -ErrorAction SilentlyContinue)) {
    [void](Run $Nssm "install `"$AppSvc`" `"$node`" dist/index.js")
}
$puppeteerCache = Get-ChildItem 'C:\Users\*\.cache\puppeteer' -Directory -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
$sets = @(
    "Application `"$node`"",
    'AppParameters dist/index.js',
    "AppDirectory `"$Backend`"",
    "DisplayName `"$Prefijo (app web)`"",
    "Description `"Backend + frontend de $Prefijo en 127.0.0.1:$appPort. Creado por deploy\instalar-servicios.ps1`"",
    'Start SERVICE_AUTO_START',
    "DependOnService $PgSvc",
    'AppExit Default Restart',
    'AppRestartDelay 5000',
    'AppThrottle 10000',
    'AppStopMethodConsole 10000',
    "AppStdout `"$(Join-Path $LogDir 'backend.out.log')`"",
    "AppStderr `"$(Join-Path $LogDir 'backend.err.log')`"",
    'AppRotateFiles 1',
    'AppRotateOnline 1',
    'AppRotateBytes 10485760'
)
if ($puppeteerCache) { $sets += "AppEnvironmentExtra PUPPETEER_CACHE_DIR=`"$puppeteerCache`"" }
foreach ($s in $sets) { [void](Run $Nssm "set `"$AppSvc`" $s") }
& sc.exe failure $AppSvc reset= 86400 actions= restart/5000/restart/15000/restart/60000 | Out-Null

# Permite que el usuario que instala (sin elevar) detenga/inicie/reinicie la app al desplegar:
# Restart-Service Reportes-App / Start-Service Reportes-PostgreSQL. nginx sigue pidiendo admin.
$sid = (New-Object Security.Principal.NTAccount("$env:USERDOMAIN\$env:USERNAME")).Translate([Security.Principal.SecurityIdentifier]).Value
foreach ($svc in $AppSvc, $PgSvc) {
    $sddl = ((& sc.exe sdshow $svc) | Where-Object { $_ -match 'D:' } | Select-Object -First 1).Trim()
    if ($sddl -and $sddl -notmatch [regex]::Escape($sid)) {
        $ace = "(A;;CCLCSWRPWPDTLOCRRC;;;$sid)"
        $newSddl = if ($sddl -match 'S:') { $sddl -replace 'S:', "${ace}S:" } else { "$sddl$ace" }
        & sc.exe sdset $svc $newSddl | Out-Null
        Ok "$env:USERNAME puede iniciar/detener $svc sin permisos de administrador."
    }
}
Restart-Service $AppSvc -ErrorAction SilentlyContinue
if ((Get-Service $AppSvc).Status -ne 'Running') { Start-Service $AppSvc }

# ------------------------------------------------------------- Comprobacion
Step 'Comprobando /health'
$ok = $false
for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
    Start-Sleep 2
    try { $h = Invoke-RestMethod "http://127.0.0.1:$appPort/health" -TimeoutSec 5; $ok = [bool]$h.ok } catch {}
}
Get-Service $PgSvc, $AppSvc | Format-Table Name, Status, StartType -AutoSize
if ($ok) { Ok "Listo: la app responde (version $($h.version)) y arrancara sola al encender el equipo." }
else { Warn "La app no respondio. Revise $(Join-Path $LogDir 'backend.err.log')"; exit 1 }
