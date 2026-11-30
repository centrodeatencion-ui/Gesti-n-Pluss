<#
.SYNOPSIS
  Publica una app local (http://127.0.0.1:<Port>) en https://<Domain> a traves del nginx que ya
  publica Odoo (servicio "nginx-odoo", C:\nginx-odoo), con certificado HTTPS de origen.

.DESCRIPTION
  Esquema (igual que presupuestos.plusservicegt.com):
    Navegador --HTTPS--> Cloudflare (proxy naranja + Access) --HTTPS 443--> nginx --HTTP--> 127.0.0.1:<Port>

  Hace, de forma idempotente:
    1. Certificado para <Domain>: usa el de Cloudflare Origin CA si existe en conf\certs\<Domain>.origin.crt/.key;
       si no, emite uno firmado por la CA local de Plus Service (C:\nginx-odoo\ca-privada).
    2. conf\sites\<Domain>.conf con el server{} que enruta ese dominio al puerto de la app.
    3. Agrega "include sites/*.conf;" a nginx.conf (una sola vez, con copia de respaldo).
    4. Valida con "nginx -t" (si falla, restaura el respaldo y no toca el servicio) y recarga nginx.
  Odoo sigue siendo el server por defecto: lo que no coincida con <Domain> sigue yendo a Odoo.

  Requiere PowerShell "Como administrador" para recargar el servicio nginx-odoo.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File C:\Reportes\deploy\publicar-nginx.ps1 -Domain reportes.plusservicegt.com -Port 4000
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [string]$Domain,
    [Parameter(Mandatory)] [int]$Port,
    [string]$NginxDir = 'C:\nginx-odoo',
    [string]$ServiceName = 'nginx-odoo',
    [string]$CaCrt = 'C:\nginx-odoo\ca\ca-plusservice.crt',
    [string]$CaKey = 'C:\nginx-odoo\ca-privada\ca-plusservice.key',
    [int]$MaxBodyMb = 50
)
$ErrorActionPreference = 'Stop'
function Step($m) { Write-Host "`n==> $m" -ForegroundColor Cyan }
function Ok($m) { Write-Host "    $m" -ForegroundColor Green }
function Warn($m) { Write-Host "    $m" -ForegroundColor Yellow }

if ($Domain -notmatch '^[a-z0-9.-]+$') { throw "Dominio invalido: $Domain" }
$conf = Join-Path $NginxDir 'conf'
$nginxExe = Join-Path $NginxDir 'nginx.exe'
$certDir = Join-Path $conf 'certs'
$sitesDir = Join-Path $conf 'sites'
New-Item -ItemType Directory -Force -Path $certDir, $sitesDir | Out-Null

# ------------------------------------------------------------------ 1. Certificado
Step "Certificado HTTPS de origen para $Domain"
$crt = Join-Path $certDir "$Domain.crt"
$key = Join-Path $certDir "$Domain.key"
$originCrt = Join-Path $certDir "$Domain.origin.crt"
$originKey = Join-Path $certDir "$Domain.origin.key"
if ((Test-Path $originCrt) -and (Test-Path $originKey)) {
    Copy-Item $originCrt $crt -Force; Copy-Item $originKey $key -Force
    Ok 'Usando certificado de Cloudflare Origin CA (permite SSL "Completo (estricto)").'
} elseif ((Test-Path $crt) -and (Test-Path $key)) {
    Ok 'Ya existe; se reutiliza.'
} else {
    $openssl = @(
        (Get-Command openssl.exe -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source),
        (Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) '..\tools\PortableGit\usr\bin\openssl.exe'),
        "$env:ProgramFiles\Git\usr\bin\openssl.exe"
    ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
    if (-not $openssl) { throw 'No se encontro openssl.exe (viene con Git para Windows).' }
    if (-not (Test-Path $CaKey)) { throw "No se encontro la llave de la CA local: $CaKey" }

    $tmp = Join-Path $env:TEMP "cert-$Domain"
    New-Item -ItemType Directory -Force -Path $tmp | Out-Null
    $ext = Join-Path $tmp 'ext.cnf'
    @"
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:$Domain
"@ | Set-Content -Path $ext -Encoding ascii
    $csr = Join-Path $tmp 'req.csr'
    # openssl escribe su progreso en stderr; en PowerShell 5.1 eso cuenta como error con 'Stop'.
    $ErrorActionPreference = 'Continue'
    $serial = Join-Path $tmp 'ca.srl'
    & $openssl req -new -newkey rsa:2048 -nodes -keyout $key -out $csr -subj "/O=Plus Service/CN=$Domain" 2>&1 | Out-Null
    $reqCode = $LASTEXITCODE
    if ($reqCode -eq 0) {
        & $openssl x509 -req -in $csr -CA $CaCrt -CAkey $CaKey -CAserial $serial -CAcreateserial -out $crt -days 825 -sha256 -extfile $ext 2>&1 | Out-Null
    }
    $x509Code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($reqCode -ne 0 -or $x509Code -ne 0) {
        Remove-Item $key, $crt -ErrorAction SilentlyContinue
        throw 'openssl no pudo emitir el certificado.'
    }
    Remove-Item $tmp -Recurse -Force
    Ok "Emitido por la CA local (valido 825 dias). Cloudflare debe estar en SSL 'Completo' (Full)."
}

# ------------------------------------------------------------------ 2. Sitio
Step "Sitio nginx: $Domain -> 127.0.0.1:$Port"
$site = Join-Path $sitesDir "$Domain.conf"
@"
# Generado por publicar-nginx.ps1 — $Domain -> app local en 127.0.0.1:$Port
server {
    listen 443 ssl;
    server_name $Domain;

    ssl_certificate      certs/$Domain.crt;
    ssl_certificate_key  certs/$Domain.key;
    ssl_protocols        TLSv1.2 TLSv1.3;
    ssl_session_cache    shared:SSL:10m;
    ssl_session_timeout  1d;

    # Visitante entro por http:// a traves de Cloudflare -> forzar https
    if (`$http_cf_visitor ~* '"scheme":"http"') {
        return 301 https://`$host`$request_uri;
    }

    client_max_body_size ${MaxBodyMb}m;

    location / {
        proxy_pass http://127.0.0.1:$Port;
        proxy_http_version 1.1;
        proxy_set_header Host              `$host;
        proxy_set_header X-Forwarded-Host  `$host;
        proxy_set_header X-Forwarded-For   `$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Real-IP         `$remote_addr;
        proxy_set_header Upgrade           `$http_upgrade;
        proxy_set_header Connection        `$connection_upgrade;
        # Generacion de PDF y subidas de fotos pueden tardar.
        proxy_read_timeout 300s;
        proxy_send_timeout 300s;
    }
}
"@ | Set-Content -Path $site -Encoding ascii
Ok $site

# ------------------------------------------------------------------ 3. include en nginx.conf
$mainConf = Join-Path $conf 'nginx.conf'
$backup = "$mainConf.bak-$(Get-Date -f yyyyMMddHHmmss)"
Copy-Item $mainConf $backup
$text = Get-Content $mainConf -Raw
if ($text -notmatch 'include\s+sites/\*\.conf;') {
    # Se inserta justo antes del primer server{} del bloque http.
    $idx = $text.IndexOf('    # HTTP -> HTTPS')
    if ($idx -lt 0) { $idx = ([regex]::Match($text, '(?m)^\s*server\s*\{')).Index }
    $hash = if ($text -match 'server_names_hash_bucket_size') { '' } else { "    # Necesario para nombres largos como reportes.plusservicegt.com (el valor por defecto es 32)`r`n    server_names_hash_bucket_size 64;`r`n" }
    $text = $text.Insert($idx, "$hash    # Apps adicionales publicadas con deploy\publicar-nginx.ps1 (una por archivo)`r`n    include sites/*.conf;`r`n`r`n")
    Set-Content -Path $mainConf -Value $text -Encoding ascii -NoNewline
    Ok 'Agregado include sites/*.conf; a nginx.conf'
}

# ------------------------------------------------------------------ 4. Validar y recargar
Step 'Validando configuracion (nginx -t)'
Push-Location $NginxDir
try {
    $ErrorActionPreference = 'Continue'   # nginx -t tambien informa por stderr
    $test = & $nginxExe -t -p "$NginxDir\" 2>&1 | Out-String
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    if ($code -ne 0) {
        Copy-Item $backup $mainConf -Force
        Remove-Item $site -Force
        throw "nginx -t fallo; se restauro la configuracion anterior.`n$test"
    }
    Ok 'Configuracion valida.'
} finally { Pop-Location }

Step 'Recargando nginx'
try {
    Restart-Service -Name $ServiceName -ErrorAction Stop
    Ok "Servicio $ServiceName reiniciado."
} catch {
    Warn "No se pudo reiniciar el servicio ($($_.Exception.Message)). Ejecute este script como administrador, o: Restart-Service $ServiceName"
}

# ------------------------------------------------------------------ Comprobacion local
Start-Sleep 2
$health = & curl.exe -sk --max-time 10 --resolve "${Domain}:443:127.0.0.1" "https://$Domain/health"
if ($health -match '"ok":true') { Ok "https://$Domain (local) -> $health" }
else {
    $snippet = ("$health" -replace '\s+', ' ')
    if ($snippet.Length -gt 150) { $snippet = $snippet.Substring(0, 150) + '...' }
    Warn "La comprobacion local por HTTPS no respondio como se esperaba (¿nginx sin recargar?): $snippet"
}

Write-Host @"

Pendiente en Cloudflare (panel web):
  1. DNS: registro para '$Domain' igual al de presupuestos (A a la IP publica o CNAME), con proxy (nube naranja).
  2. SSL/TLS: modo 'Completo' (Full). Para 'Completo (estricto)', cree un certificado de Origin CA para
     $Domain y guardelo como $originCrt / $originKey, y vuelva a ejecutar este script.
  3. Zero Trust -> Access -> Applications: aplicacion Self-hosted para $Domain con su politica de correos;
     copie el 'Application Audience (AUD) Tag' a CF_ACCESS_AUD en backend\.env y reinicie la app.
"@ -ForegroundColor Cyan
