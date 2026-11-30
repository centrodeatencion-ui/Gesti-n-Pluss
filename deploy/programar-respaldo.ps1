<#
  Crea (o actualiza) la tarea programada 'Reportes-Respaldo', que ejecuta deploy\respaldar.ps1
  todos los dias a la hora indicada.

  - Como administrador: la tarea corre aunque nadie haya iniciado sesion (S4U, sin guardar contrasena).
  - Sin administrador: solo corre con la sesion del usuario iniciada; si el equipo estaba apagado
    o sin sesion a esa hora, se ejecuta en cuanto sea posible (StartWhenAvailable).

  Uso:
    powershell -ExecutionPolicy Bypass -File C:\Reportes\deploy\programar-respaldo.ps1
    powershell -ExecutionPolicy Bypass -File C:\Reportes\deploy\programar-respaldo.ps1 -Hora 02:00 -CopiaExterna "E:\RespaldosReportes"
#>
param(
    [string]$Hora = '02:00',
    [string]$CopiaExterna = '',
    [string]$TaskName = 'Reportes-Respaldo'
)

$ErrorActionPreference = 'Stop'
$script = Join-Path $PSScriptRoot 'respaldar.ps1'
$args_  = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
if ($CopiaExterna) { $args_ += " -CopiaExterna `"$CopiaExterna`"" }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
    [Security.Principal.WindowsBuiltInRole]::Administrator)
$user = "$env:USERDOMAIN\$env:USERNAME"

$action   = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $args_
$trigger  = New-ScheduledTaskTrigger -Daily -At $Hora
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Hours 2)
$logon    = if ($isAdmin) { 'S4U' } else { 'Interactive' }
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType $logon -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Principal $principal `
    -Settings $settings -Description 'Respaldo diario de Pluss_Gestion (base de datos + storage)' -Force | Out-Null

if ($isAdmin) {
    Write-Output "Tarea '$TaskName' creada: diaria a las $Hora, aunque no haya sesion iniciada."
} else {
    Write-Output "Tarea '$TaskName' creada: diaria a las $Hora, solo con la sesion de $user iniciada."
    Write-Output 'Para que corra sin sesion iniciada, vuelva a ejecutar este script como administrador.'
}
