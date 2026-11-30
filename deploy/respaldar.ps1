<#
  Respaldo de Pluss_Gestion (reportes): base de datos PostgreSQL + archivos de storage.
  Lo ejecuta a diario la tarea programada 'Reportes-Respaldo' (ver deploy\programar-respaldo.ps1).

  Que hace:
    1. pg_dump de la base (formato custom, comprimido) -> <Destino>\db\db_AAAA-MM-DD_HHmm.dump
       y comprueba que el archivo se puede leer con pg_restore --list.
    2. Copia los archivos nuevos/modificados de STORAGE_ROOT -> <Destino>\storage
       (robocopy /E: no borra en el respaldo lo que se elimine en la app).
    3. Retencion: conserva los dumps de los ultimos $DiasRetencion dias y, ademas,
       el primero de cada mes durante $MesesRetencion meses.
    4. Si se indica -CopiaExterna (USB, disco de red \\servidor\carpeta, carpeta sincronizada
       con la nube), replica ahi todo el contenido de <Destino>.
  No respalda backend\.env (contiene secretos): guardarlo aparte en un lugar seguro.

  Uso manual:
    powershell -ExecutionPolicy Bypass -File C:\Reportes\deploy\respaldar.ps1
    powershell -ExecutionPolicy Bypass -File C:\Reportes\deploy\respaldar.ps1 -CopiaExterna "E:\RespaldosReportes"
#>
param(
    [string]$Destino = 'C:\Respaldos\Reportes',
    [string]$CopiaExterna = '',
    [int]$DiasRetencion = 30,
    [int]$MesesRetencion = 12
)

$ErrorActionPreference = 'Stop'
$AppDir  = Split-Path $PSScriptRoot -Parent
$EnvFile = Join-Path $AppDir 'backend\.env'
$PgBin   = Join-Path $AppDir '.tools\pgsql\bin'
$DbDir   = Join-Path $Destino 'db'
$StDir   = Join-Path $Destino 'storage'
$LogFile = Join-Path $Destino 'respaldo.log'
New-Item -ItemType Directory -Force -Path $DbDir, $StDir | Out-Null

function Write-Log([string]$msg) {
    $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg"
    Add-Content -Path $LogFile -Value $line -Encoding UTF8
    Write-Output $line
}

function Get-EnvValue([string]$name, [string]$default = '') {
    $m = Select-String -Path $EnvFile -Pattern "^\s*$name\s*=\s*(.*)$" | Select-Object -First 1
    if ($m) { return $m.Matches[0].Groups[1].Value.Trim().Trim('"') }
    return $default
}

$exitCode = 0
try {
    Write-Log '=== Inicio de respaldo ==='

    # ---------------------------------------------------------------- 1. Base de datos
    $dbUrl = Get-EnvValue 'DATABASE_URL'
    if ($dbUrl -notmatch '^postgres(?:ql)?://([^:]+):([^@]*)@([^:/]+):?(\d*)/([^?]+)') {
        throw 'No se pudo leer DATABASE_URL de backend\.env'
    }
    $pgUser = [uri]::UnescapeDataString($Matches[1])
    $pgPass = [uri]::UnescapeDataString($Matches[2])
    $pgHost = $Matches[3]
    $pgPort = if ($Matches[4]) { $Matches[4] } else { '5432' }
    $pgDb   = $Matches[5]

    $stamp = Get-Date -Format 'yyyy-MM-dd_HHmm'
    $dump  = Join-Path $DbDir "db_$stamp.dump"
    $env:PGPASSWORD = $pgPass
    try {
        & (Join-Path $PgBin 'pg_dump.exe') -h $pgHost -p $pgPort -U $pgUser -d $pgDb -Fc -Z 6 --no-password -f $dump
        if ($LASTEXITCODE -ne 0) { throw "pg_dump termino con codigo $LASTEXITCODE" }
        $null = & (Join-Path $PgBin 'pg_restore.exe') --list $dump
        if ($LASTEXITCODE -ne 0) { throw "El dump no es legible (pg_restore --list codigo $LASTEXITCODE)" }
    } finally {
        Remove-Item Env:\PGPASSWORD -ErrorAction SilentlyContinue
    }
    Write-Log ("Base de datos OK: {0} ({1:N1} MB)" -f (Split-Path $dump -Leaf), ((Get-Item $dump).Length / 1MB))

    # ---------------------------------------------------------------- 2. Archivos
    $storage = (Get-EnvValue 'STORAGE_ROOT' (Join-Path $AppDir 'storage')) -replace '/', '\'
    if (Test-Path $storage) {
        robocopy $storage $StDir /E /R:2 /W:5 /NP /NFL /NDL /NJH /NJS | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "robocopy de storage fallo (codigo $LASTEXITCODE)" }
        $n = (Get-ChildItem $StDir -Recurse -File | Measure-Object).Count
        Write-Log "Archivos OK: $n archivos en $StDir"
    } else {
        Write-Log "AVISO: no existe STORAGE_ROOT ($storage); se omite la copia de archivos"
    }

    # ---------------------------------------------------------------- 3. Retencion
    $limiteDiario  = (Get-Date).AddDays(-$DiasRetencion)
    $limiteMensual = (Get-Date).AddMonths(-$MesesRetencion)
    $dumps = Get-ChildItem $DbDir -Filter 'db_*.dump' | Sort-Object Name
    # el primer dump de cada mes se conserva como respaldo mensual
    $mensuales = $dumps | Group-Object { $_.Name.Substring(3, 7) } | ForEach-Object { $_.Group[0].FullName }
    $borrados = 0
    foreach ($d in $dumps) {
        $esMensual = $mensuales -contains $d.FullName
        if (($d.LastWriteTime -lt $limiteDiario -and -not $esMensual) -or $d.LastWriteTime -lt $limiteMensual) {
            Remove-Item $d.FullName -Force -Confirm:$false
            $borrados++
        }
    }
    if ($borrados) { Write-Log "Retencion: $borrados respaldo(s) antiguo(s) eliminados" }

    # ---------------------------------------------------------------- 4. Copia externa
    if ($CopiaExterna) {
        robocopy $Destino $CopiaExterna /E /R:2 /W:5 /NP /NFL /NDL /NJH /NJS /XF respaldo.log | Out-Null
        if ($LASTEXITCODE -ge 8) { throw "Copia externa a $CopiaExterna fallo (codigo $LASTEXITCODE)" }
        Write-Log "Copia externa OK: $CopiaExterna"
    }

    Write-Log '=== Respaldo terminado correctamente ==='
} catch {
    Write-Log "ERROR: $($_.Exception.Message)"
    $exitCode = 1
}
exit $exitCode
