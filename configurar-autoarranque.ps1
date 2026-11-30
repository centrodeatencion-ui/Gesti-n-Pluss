# Configura la tarea "PlussGestion-AutoStart" para que Pluss_Gestion (Postgres 5433 + backend 4000)
# arranque al ENCENDER la PC, aunque nadie inicie sesion en Windows (por ejemplo tras un corte de luz
# o un reinicio por Windows Update). Se mantiene tambien el disparador al iniciar sesion; no hay riesgo
# de duplicar procesos porque start-app.ps1 solo levanta lo que no este escuchando ya.
#
# EJECUTAR UNA SOLA VEZ, en PowerShell abierto "Como administrador":
#   powershell -ExecutionPolicy Bypass -File C:\Reportes\configurar-autoarranque.ps1

$taskName = "PlussGestion-AutoStart"
$user = "EDGAR-JUAREZ\Lenovo M79"

$triggers = @(
    (New-ScheduledTaskTrigger -AtStartup),
    (New-ScheduledTaskTrigger -AtLogOn -User $user)
)
# S4U = "Ejecutar tanto si el usuario inicio sesion como si no", sin guardar la contrasena.
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType S4U -RunLevel Limited

Set-ScheduledTask -TaskName $taskName -Trigger $triggers -Principal $principal -ErrorAction Stop | Out-Null

$t = Get-ScheduledTask -TaskName $taskName
Write-Host "Tarea actualizada:" -ForegroundColor Green
$t.Triggers | ForEach-Object { Write-Host "  Disparador: $($_.CimClass.CimClassName)" }
Write-Host "  Tipo de inicio de sesion: $($t.Principal.LogonType)"
