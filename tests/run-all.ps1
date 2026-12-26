$ErrorActionPreference = 'Stop'

function Invoke-Checked {
    param([string]$Command, [string[]]$Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command failed ($LASTEXITCODE)" }
}

function Wait-LocalBackend {
    $previousPreference = $ErrorActionPreference
    try {
        # Windows PowerShell can promote native stderr to a terminating error.
        $ErrorActionPreference = 'Continue'
        for ($attempt = 0; $attempt -lt 90; $attempt++) {
            $health = docker exec bolpay-backend wget -q -O - -T 2 http://127.0.0.1:8080/health 2>$null
            if ($LASTEXITCODE -eq 0 -and $health -match '"healthy"') { return }
            Start-Sleep -Seconds 1
        }
    } finally {
        $ErrorActionPreference = $previousPreference
    }
    throw 'Backend did not become healthy.'
}

Write-Host '== Docker Compose configuration =='
Invoke-Checked 'docker' @('compose', 'config', '--quiet')
Write-Host 'PASS: docker compose config'

Write-Host '== Production Compose template configuration =='
$validationEnvFile = Join-Path ([System.IO.Path]::GetTempPath()) "bolpay-validation-$([guid]::NewGuid().ToString('N')).env"
$validationEnvContent = @'
POSTGRES_DB=bolpay_validation
POSTGRES_USER=bolpay_validation
POSTGRES_PASSWORD=validation-only-placeholder-not-a-credential
JWT_SECRET=validation-only-placeholder-secret-0123456789012345678901234567890123456789
PAYMENT_GATEWAY=cashfree
CASHFREE_BASE_URL=https://example.invalid/gateway
CASHFREE_CLIENT_ID=validation-only-client-id
CASHFREE_CLIENT_SECRET=validation-only-client-secret
CASHFREE_WEBHOOK_SECRET=validation-only-webhook-secret
PUBLIC_BASE_URL=https://example.invalid
CORS_ALLOWED_ORIGINS=https://example.invalid
'@
Set-Content -LiteralPath $validationEnvFile -Value $validationEnvContent -Encoding Ascii
try {
    Invoke-Checked 'docker' @('compose', '--env-file', $validationEnvFile, '-f', 'docker-compose.production.yml', 'config', '--quiet')
    Write-Host 'PASS: provider-neutral production Compose template config (dummy validation values only)'
    Invoke-Checked 'docker' @('compose', '--env-file', $validationEnvFile, '-f', 'docker-compose.production.yml', 'build', 'frontend')
    Write-Host 'PASS: production frontend/Nginx image build'
} finally {
    Remove-Item -LiteralPath $validationEnvFile -Force -ErrorAction SilentlyContinue
}

Write-Host '== Build and start services =='
$previousDemoOtp = $env:DEMO_OTP
$previousExpiryAfter = $env:EXPIRE_AFTER
$previousExpiryCheck = $env:EXPIRY_CHECK_MS
$previousCorsOrigins = $env:CORS_ALLOWED_ORIGINS
$previousInviteCode = $env:INVITE_CODE
$previousTestInviteCode = $env:TEST_INVITE_CODE
$previousProfiles = $env:SPRING_PROFILES_ACTIVE
$localTestInvite = 'local-' + [guid]::NewGuid().ToString('N')
try {
$env:DEMO_OTP = 'true'
$env:SPRING_PROFILES_ACTIVE = 'local-test'
$env:INVITE_CODE = $localTestInvite
$env:TEST_INVITE_CODE = $localTestInvite
$env:EXPIRE_AFTER = '5'
$env:EXPIRY_CHECK_MS = '250'
$env:CORS_ALLOWED_ORIGINS = 'http://localhost:5173,http://frontend'
try {
    Invoke-Checked 'docker' @('compose', 'up', '--build', '-d')
} finally {
    $env:DEMO_OTP = $previousDemoOtp
    $env:EXPIRE_AFTER = $previousExpiryAfter
    $env:EXPIRY_CHECK_MS = $previousExpiryCheck
    $env:CORS_ALLOWED_ORIGINS = $previousCorsOrigins
    $env:INVITE_CODE = $previousInviteCode
    $env:TEST_INVITE_CODE = $previousTestInviteCode
}

Write-Host '== Backend tests using disposable PostgreSQL =='
$gatewayConfig = (docker compose config --format json | ConvertFrom-Json).services.backend.environment
$dbName = 'bolpay-run-all-db'
try {
    Invoke-Checked 'docker' @('run', '-d', '--rm', '--name', $dbName, '--network', 'bolpay_internal', '--network-alias', 'bolpay-run-all-db', '--health-cmd', 'pg_isready -U bolpay_test -d bolpay_test', '--health-interval', '2s', '--health-timeout', '2s', '--health-retries', '30', '-e', 'POSTGRES_DB=bolpay_test', '-e', 'POSTGRES_USER=bolpay_test', '-e', 'POSTGRES_PASSWORD=bolpay_test_only', 'postgres:15-alpine') | Out-Null
    $dbReady = $false
    for ($attempt = 0; $attempt -lt 40; $attempt++) {
        if ((docker inspect --format '{{.State.Health.Status}}' $dbName 2>$null) -eq 'healthy') { $dbReady = $true; break }
        Start-Sleep -Seconds 1
    }
    if (-not $dbReady) { throw 'Disposable PostgreSQL did not become healthy.' }
    $mountPath = (Resolve-Path 'backend').Path.Replace('\', '/')
    Invoke-Checked 'docker' @('run', '--rm', '--network', 'bolpay_internal', '--mount', 'type=volume,source=bolpay-maven-cache,target=/root/.m2', '-v', "${mountPath}:/workspace", '-w', '/workspace', '-e', 'SPRING_DATASOURCE_URL=jdbc:postgresql://bolpay-run-all-db:5432/bolpay_test', '-e', 'POSTGRES_USER=bolpay_test', '-e', 'SPRING_DATASOURCE_PASSWORD=bolpay_test_only', '-e', 'JWT_SECRET=local-test-secret-only-012345678901234567890123456789012345678901234567890123456789', '-e', 'INVITE_CODE=', '-e', 'CASHFREE_BASE_URL=http://mock-cashfree:9000', '-e', "CASHFREE_CLIENT_ID=$($gatewayConfig.CASHFREE_CLIENT_ID)", '-e', "CASHFREE_CLIENT_SECRET=$($gatewayConfig.CASHFREE_CLIENT_SECRET)", '-e', "CASHFREE_WEBHOOK_SECRET=$($gatewayConfig.CASHFREE_WEBHOOK_SECRET)", '-e', "MOCK_CONTROL_KEY=$($gatewayConfig.MOCK_CONTROL_KEY)", 'maven:3.9-eclipse-temurin-17', 'mvn', '-B', '-ntp', 'test')
} finally {
    docker rm -f $dbName 2>$null | Out-Null
}

Write-Host '== Docker/API smoke tests =='
$mockTestPath = (Resolve-Path 'mock-cashfree/test_webhooks.py').Path.Replace('\', '/')
Invoke-Checked 'docker' @('compose', 'run', '--rm', '--no-deps', '-v', "${mockTestPath}:/app/test_webhooks.py:ro", 'mock-cashfree', 'python', '-m', 'unittest', 'test_webhooks', '-v')
$env:DEMO_OTP = 'true'
$env:INVITE_CODE = $localTestInvite
& "$PSScriptRoot/step1-smoke.ps1"
$env:DEMO_OTP = $previousDemoOtp
$env:INVITE_CODE = $previousInviteCode
if ($LASTEXITCODE -ne 0) { throw 'Step 1 smoke tests failed.' }

Write-Host '== Playwright browser and webhook-to-board tests =='
$playwrightImage = 'bolpay-e2e:local'
$artifactDirectory = Join-Path $PSScriptRoot 'artifacts'
New-Item -ItemType Directory -Path $artifactDirectory -Force | Out-Null
$artifactMount = (Resolve-Path $artifactDirectory).Path.Replace('\', '/')
$composeConfig = docker compose config --format json | ConvertFrom-Json
$mockControlKey = $composeConfig.services.backend.environment.MOCK_CONTROL_KEY
Invoke-Checked 'docker' @('build', '-f', 'tests/e2e/Dockerfile', '-t', $playwrightImage, 'tests/e2e')
Invoke-Checked 'docker' @('run', '--rm', '--network', 'bolpay_internal', '-e', 'API_URL=http://backend:8080', '-e', 'MOCK_URL=http://mock-cashfree:9000', '-e', 'FRONTEND_URL=http://frontend', '-e', "TEST_INVITE_CODE=$localTestInvite", '-e', "MOCK_CONTROL_KEY=$mockControlKey", '-e', 'PLAYWRIGHT_SCREENSHOT_DIR=/results', '-e', 'PLAYWRIGHT_METRICS_PATH=/results/latency.json', '-v', "${artifactMount}:/results", $playwrightImage, 'npx', 'playwright', 'test', 'vendor-flow.spec.js')
Write-Host '== Responsive order flow and Fraud Lab =='
$env:INVITE_CODE = $localTestInvite
$env:DEMO_OTP = 'true'
$env:EXPIRE_AFTER = '150'
$env:EXPIRY_CHECK_MS = '30000'
Invoke-Checked 'docker' @('compose', 'up', '-d', '--force-recreate', 'backend')
Wait-LocalBackend
Invoke-Checked 'docker' @('run', '--rm', '--network', 'bolpay_internal', '-e', 'API_URL=http://backend:8080', '-e', 'MOCK_URL=http://mock-cashfree:9000', '-e', 'FRONTEND_URL=http://frontend', '-e', "TEST_INVITE_CODE=$localTestInvite", '-e', "MOCK_CONTROL_KEY=$mockControlKey", '-e', 'PLAYWRIGHT_SCREENSHOT_DIR=/results', '-v', "${artifactMount}:/results", $playwrightImage, 'npx', 'playwright', 'test', 'recovery-proof.spec.js')
Write-Host 'PASS: Playwright customer flow, vendor live board, voice announcement, screenshots, and webhook latency samples'

Write-Host '== Restore manual-test order expiry =='
$env:DEMO_OTP = 'true'
# Keep the host/.env invite code for manual registration. The temporary
# invite code is passed directly to smoke and Playwright test processes above.
$env:EXPIRE_AFTER = '150'
$env:EXPIRY_CHECK_MS = '30000'
try {
    Invoke-Checked 'docker' @('compose', 'up', '-d', '--force-recreate', 'backend')
} finally {
    $env:DEMO_OTP = $previousDemoOtp
    $env:INVITE_CODE = $previousInviteCode
    $env:EXPIRE_AFTER = $previousExpiryAfter
    $env:EXPIRY_CHECK_MS = $previousExpiryCheck
}
Write-Host 'PASS: local backend restored to 150-second order expiry for manual testing'

Write-Host 'ALL TESTS PASSED.'
} finally {
    $env:DEMO_OTP = $previousDemoOtp
    $env:EXPIRE_AFTER = $previousExpiryAfter
    $env:EXPIRY_CHECK_MS = $previousExpiryCheck
    $env:CORS_ALLOWED_ORIGINS = $previousCorsOrigins
    $env:INVITE_CODE = $previousInviteCode
    $env:TEST_INVITE_CODE = $previousTestInviteCode
    $env:SPRING_PROFILES_ACTIVE = $previousProfiles
    # Restore the backend even when an earlier test throws.
    Invoke-Checked 'docker' @('compose', 'up', '-d', '--force-recreate', 'backend')
}
