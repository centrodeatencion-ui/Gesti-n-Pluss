<#
.SYNOPSIS
  Instalador para apps Node + PostgreSQL de PlusServiceGT en Windows (plantilla de Pluss_Gestion).

.DESCRIPTION
  Deja una aplicacion corriendo en este equipo, sin Docker y sin tocar el PostgreSQL de Odoo:
    1. Node.js LTS (winget, modo usuario: no requiere administrador).
    2. PostgreSQL portable propio en .tools\pgsql (puerto distinto al 5432 de Odoo).
    3. Base de datos y usuario con contrasena aleatoria; la escribe en backend\.env.
    4. backend\.env a partir de .env.example (dominio, puerto, HOST=127.0.0.1).
    5. npm ci, prisma generate + migrate deploy (+ seed la primera vez), build de backend y frontend.
    6. Navegador de Puppeteer (PDF), si el backend usa puppeteer.
    7. Tarea programada de arranque automatico (start-app.ps1).
    8. Comprobacion de /health.
  Es idempotente: se puede volver a ejecutar para actualizar (no borra datos ni pisa el .env).
  Para publicar el dominio con HTTPS en nginx, usar despues deploy\publicar-nginx.ps1.

.EXAMPLE
  # Esta app
  powershell -ExecutionPolicy Bypass -File C:\Reportes\deploy\instalar.ps1 -Domain reportes.plusservicegt.com -Port 4000

.EXAMPLE
  # Otra app con la misma estructura (backend/ + frontend/ + .env.example), en otra carpeta y puertos
  powershell -ExecutionPolicy Bypass -File C:\Inventario\deploy\instalar.ps1 -Domain inventario.plusservicegt.com -Port 4010 -PgPort 5434 -DbName inventario
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]$Domain,
    [int]$Port = 4000,
    [int]$PgPort = 5433,
    [string]$DbName = 'plustrack',
    [string]$DbUser = '',
    [string]$AppDir = '',   # por defecto: la carpeta padre de deploy\
    [string]$TaskName = '',
    # Zip de binarios de PostgreSQL para Windows x64 (ruta local o URL). Si no se da, se reutiliza .tools\pg.zip.
    [string]$PgZip = '',
    [switch]$SkipBuild,
    [switch]$SkipTask
)

$ErrorActionPreference = 'Stop'
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $AppDir) { $AppDir = Split-Path -Parent $ScriptDir }
if (-not $DbUser) { $DbUser = $DbName }
if (-not $TaskName) { $TaskName = ((Split-Path $AppDir -Leaf) -replace '[^A-Za-z0-9]', '') + '-AutoStart' }

$Tools   = Join-Path $AppDir '.tools'
$PgDir   = Join-Path $Tools 'pgsql'
$PgData  = Join-Path $Tools 'pgdata'
$PgLog   = Join-Path $Tools 'pg.log'
$Backend = Join-Path $AppDir 'backend'
$Front   = Join-Path $AppDir 'frontend'
$EnvFile = Join-Path $Backend '.env'
$IsAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)

function Step($msg) { Write-Host "`n==> $msg" -ForegroundColor Cyan }
function Ok($msg)   { Write-Host "    $msg" -ForegroundColor Green }
function Warn($msg) { Write-Host "    $msg" -ForegroundColor Yellow }
function New-Secret([int]$len = 32) {
    $bytes = New-Object byte[] $len
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return (-join ($bytes | ForEach-Object { $_.ToString('x2') })).Substring(0, $len)
}
function Test-PortOpen([int]$p) { [bool](Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue) }
function Invoke-Native([string]$exe, [string[]]$argv) {
    & $exe @argv
    if ($LASTEXITCODE -ne 0) { throw "Fallo: $exe $($argv -join ' ') (codigo $LASTEXITCODE)" }
}
function Set-EnvValue([string]$text, [string]$name, [string]$value) {
    # Reemplaza la linea NAME=... (sin usar regex en el valor, que puede tener $ u otros simbolos).
    $lines = $text -split "`r?`n"
    $found = $false
    for ($i = 0; $i -lt $lines.Count; $i++) {
        if ($lines[$i] -match "^\s*$name\s*=") { $lines[$i] = "$name=$value"; $found = $true }
    }
    if (-not $found) { $lines += "$name=$value" }
    return ($lines -join "`r`n")
}

if (-not (Test-Path (Join-Path $Backend 'package.json'))) { throw "No se encontro backend\package.json en $AppDir" }
foreach ($p in @($Port, $PgPort)) {
    if ($p -eq 5432) { throw "El puerto 5432 es del PostgreSQL de Odoo; use otro." }
}

# ---------------------------------------------------------------- 1. Node.js
Step 'Node.js'
function Find-Node {
    $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    $c = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS*\node-v*\node.exe" -ErrorAction SilentlyContinue |
        Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName
    if ($c) { return $c }
    if (Test-Path "$env:ProgramFiles\nodejs\node.exe") { return "$env:ProgramFiles\nodejs\node.exe" }
    return $null
}
$node = Find-Node
if (-not $node) {
    Warn 'Node.js no encontrado; instalando Node.js LTS con winget (modo usuario)...'
    winget install --id OpenJS.NodeJS.LTS --scope user --silent --accept-package-agreements --accept-source-agreements --disable-interactivity
    $node = Find-Node
    if (-not $node) { throw 'No se pudo instalar Node.js.' }
}
$nodeDir = Split-Path $node -Parent
if ($env:Path -notlike "*$nodeDir*") { $env:Path = "$nodeDir;$env:Path" }
$npm = Join-Path $nodeDir 'npm.cmd'
$npx = Join-Path $nodeDir 'npx.cmd'
Ok "Node $(& $node -v) en $nodeDir"

# ---------------------------------------------------------------- 2. PostgreSQL portable
Step "PostgreSQL portable (puerto $PgPort)"
New-Item -ItemType Directory -Force -Path $Tools | Out-Null
if (-not (Test-Path (Join-Path $PgDir 'bin\pg_ctl.exe'))) {
    $zip = Join-Path $Tools 'pg.zip'
    if ($PgZip -match '^https?://') { Invoke-WebRequest -Uri $PgZip -OutFile $zip -UseBasicParsing }
    elseif ($PgZip) { Copy-Item $PgZip $zip -Force }
    if (-not (Test-Path $zip)) {
        throw "Falta PostgreSQL. Pase -PgZip con el zip de binarios para Windows x64 (EDB 'binaries'), o copie uno a $zip"
    }
    $tmp = Join-Path $Tools 'pg-extract'
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    $inner = Get-ChildItem $tmp -Directory | Where-Object { Test-Path (Join-Path $_.FullName 'bin\pg_ctl.exe') } | Select-Object -First 1
    if (-not $inner) { throw 'El zip no contiene bin\pg_ctl.exe' }
    Move-Item $inner.FullName $PgDir
    Remove-Item $tmp -Recurse -Force
}
$pgBin = Join-Path $PgDir 'bin'
$superPassFile = Join-Path $Tools 'pgpass.txt'

$freshDb = $false
if (-not (Test-Path (Join-Path $PgData 'PG_VERSION'))) {
    Warn 'Inicializando el directorio de datos...'
    $superPass = New-Secret 24
    [IO.File]::WriteAllText($superPassFile, $superPass)
    Invoke-Native (Join-Path $pgBin 'initdb.exe') @('-D', $PgData, '-U', 'postgres', '--pwfile', $superPassFile, '-E', 'UTF8', '--locale=C', '-A', 'scram-sha-256')
    Add-Content (Join-Path $PgData 'postgresql.conf') "`nport = $PgPort`nlisten_addresses = 'localhost'`n"
    $freshDb = $true
}
# Si ya se instalaron como servicios de Windows (deploy\instalar-servicios.ps1), se usan esos.
$ServicePrefix = (Split-Path $AppDir -Leaf) -replace '[^A-Za-z0-9]', ''
$PgService  = Get-Service "$ServicePrefix-PostgreSQL" -ErrorAction SilentlyContinue
$AppService = Get-Service "$ServicePrefix-App" -ErrorAction SilentlyContinue
if (-not (Test-PortOpen $PgPort)) {
    if ($PgService) { Start-Service $PgService.Name }
    else { Invoke-Native (Join-Path $pgBin 'pg_ctl.exe') @('-D', $PgData, '-l', $PgLog, '-w', '-t', '60', 'start') }
}
Ok 'PostgreSQL en marcha'

# ---------------------------------------------------------------- 3 y 4. backend\.env y base de datos
Step 'Configuracion (backend\.env)'
if (-not (Test-Path $EnvFile)) {
    $example = Join-Path $AppDir '.env.example'
    if (-not (Test-Path $example)) { throw 'Falta .env.example' }
    $envText = [IO.File]::ReadAllText($example, [Text.Encoding]::UTF8)
    $dbPass = New-Secret 32
    $envText = Set-EnvValue $envText 'POSTGRES_HOST' 'localhost'
    $envText = Set-EnvValue $envText 'POSTGRES_PORT' "$PgPort"
    $envText = Set-EnvValue $envText 'POSTGRES_DB' $DbName
    $envText = Set-EnvValue $envText 'POSTGRES_USER' $DbUser
    $envText = Set-EnvValue $envText 'POSTGRES_PASSWORD' $dbPass
    $envText = Set-EnvValue $envText 'DATABASE_URL' "postgresql://${DbUser}:$dbPass@localhost:$PgPort/${DbName}?schema=public"
    $envText = Set-EnvValue $envText 'STORAGE_ROOT' ((Join-Path $AppDir 'storage') -replace '\\', '/')
    Ok 'Creado backend\.env desde .env.example (revise CF_ACCESS_*, SMTP, etc.)'
} else {
    $envText = [IO.File]::ReadAllText($EnvFile, [Text.Encoding]::UTF8)
    Copy-Item $EnvFile "$EnvFile.bak-$(Get-Date -f yyyyMMddHHmmss)"
    Ok 'backend\.env existente: solo se ajustan dominio, puerto y HOST (copia de respaldo creada)'
}
$envText = Set-EnvValue $envText 'NODE_ENV' 'production'
$envText = Set-EnvValue $envText 'PORT' "$Port"
$envText = Set-EnvValue $envText 'HOST' '127.0.0.1'
$envText = Set-EnvValue $envText 'APP_URL' "https://$Domain"
$envText = Set-EnvValue $envText 'FRONTEND_ORIGIN' "https://$Domain"
[IO.File]::WriteAllText($EnvFile, $envText, (New-Object Text.UTF8Encoding $false))

# Crear rol y base si no existen (requiere la contrasena del superusuario de esta instancia).
$dbPassNow = ([regex]::Match($envText, '(?m)^POSTGRES_PASSWORD=(.*)$').Groups[1].Value).Trim().Trim('"')
if (Test-Path $superPassFile) {
    $env:PGPASSWORD = (Get-Content $superPassFile -Raw).Trim()
    $psql = Join-Path $pgBin 'psql.exe'
    $roleExists = & $psql -h localhost -p $PgPort -U postgres -d postgres -tAc "select 1 from pg_roles where rolname='$DbUser'"
    if ($roleExists -ne '1') {
        Invoke-Native $psql @('-h', 'localhost', '-p', "$PgPort", '-U', 'postgres', '-d', 'postgres', '-c', "create role `"$DbUser`" login password '$dbPassNow'")
        $freshDb = $true
    }
    $dbExists = & $psql -h localhost -p $PgPort -U postgres -d postgres -tAc "select 1 from pg_database where datname='$DbName'"
    if ($dbExists -ne '1') {
        Invoke-Native $psql @('-h', 'localhost', '-p', "$PgPort", '-U', 'postgres', '-d', 'postgres', '-c', "create database `"$DbName`" owner `"$DbUser`" encoding 'UTF8'")
        $freshDb = $true
    }
    Remove-Item Env:PGPASSWORD
    Ok "Base '$DbName' lista"
} else {
    Warn "No hay $superPassFile; se asume que la base ya existe."
}

# ---------------------------------------------------------------- 5. Dependencias, migraciones y build
if (-not $SkipBuild) {
    # Detener el backend si corre: en Windows bloquea el motor de Prisma y el build falla.
    if ($AppService) {
        Stop-Service $AppService.Name -ErrorAction Stop   # requiere el permiso que da instalar-servicios.ps1
    } else {
        $running = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($running) { Stop-Process -Id $running.OwningProcess -Force }
    }
    Start-Sleep 2

    Step 'Backend: dependencias, migraciones y compilacion'
    Push-Location $Backend
    try {
        Invoke-Native $npm @('ci', '--no-audit', '--no-fund')
        if (Test-Path 'prisma\schema.prisma') {
            Invoke-Native $npx @('prisma', 'generate')
            Invoke-Native $npx @('prisma', 'migrate', 'deploy')
            if ($freshDb -and (Test-Path 'prisma\seed.ts')) { Invoke-Native $npx @('tsx', 'prisma/seed.ts') }
        }
        Invoke-Native $npm @('run', 'build')
        if ((Get-Content package.json -Raw) -match '"puppeteer"') {
            Invoke-Native $npx @('puppeteer', 'browsers', 'install', 'chrome')
        }
    } finally { Pop-Location }

    if (Test-Path (Join-Path $Front 'package.json')) {
        Step 'Frontend: dependencias y compilacion'
        Push-Location $Front
        try {
            Invoke-Native $npm @('ci', '--no-audit', '--no-fund')
            Invoke-Native $npm @('run', 'build')
        } finally { Pop-Location }
    }
}

# ---------------------------------------------------------------- 7. Arranque automatico
$startScript = Join-Path $AppDir 'start-app.ps1'
if ($AppService) {
    Step 'Arranque automatico'
    Ok "Ya esta cubierto por los servicios de Windows ($ServicePrefix-PostgreSQL / $ServicePrefix-App)."
} elseif (-not $SkipTask) {
    Step "Arranque automatico (tarea '$TaskName')"
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$startScript`""
    $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable
    $user = "$env:USERDOMAIN\$env:USERNAME"
    if ($IsAdmin) {
        # Al encender el equipo aunque nadie inicie sesion (S4U: sin guardar contrasena).
        $triggers = @((New-ScheduledTaskTrigger -AtStartup), (New-ScheduledTaskTrigger -AtLogOn -User $user))
        $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U -RunLevel Limited
        Ok 'Se ejecutara al encender el equipo y al iniciar sesion.'
    } else {
        $triggers = @(New-ScheduledTaskTrigger -AtLogOn -User $user)
        $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
        Warn 'Sin permisos de administrador: solo arrancara al iniciar sesion. Vuelva a ejecutar como administrador para arrancar al encender.'
    }
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $triggers -Principal $principal -Settings $settings -Force | Out-Null
}

# ---------------------------------------------------------------- 8. Arrancar y comprobar
Step 'Arrancando y comprobando /health'
if ($AppService) { Start-Service $AppService.Name }
else { & powershell -NoProfile -ExecutionPolicy Bypass -File $startScript -NoWait }
$ok = $false
for ($i = 0; $i -lt 30 -and -not $ok; $i++) {
    Start-Sleep 2
    try { $h = Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 5; $ok = [bool]$h.ok } catch {}
}
if ($ok) {
    Ok "Aplicacion respondiendo en http://127.0.0.1:$Port (version $($h.version))"
    Write-Host "`nSiguiente paso: publicar https://$Domain con" -ForegroundColor Cyan
    Write-Host "  powershell -ExecutionPolicy Bypass -File `"$(Join-Path $PSScriptRoot 'publicar-nginx.ps1')`" -Domain $Domain -Port $Port   (como administrador)"
} else {
    Warn "La aplicacion no respondio. Revise $(Join-Path $Tools 'logs\backend.err.log')"
    exit 1
}
