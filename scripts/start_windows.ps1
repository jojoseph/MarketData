# Starts the app in Docker (Windows PowerShell 5.1 or later). Safe to run repeatedly.
#
# Usage: scripts\start_windows.ps1 [-Build] [-Open]
#   -Build  rebuild the image, needed after code changes
#   -Open   open the app in the browser
#
# FINALLY_PORT (default 8000) and FINALLY_NAME (default finally) allow a second
# copy to run next to the first; the data volume is named <FINALLY_NAME>-data.
# FINALLY_CA_BUNDLE is an optional PEM file of trusted root certificates, for
# networks that inspect HTTPS (see README.md).
[CmdletBinding()]
param(
    [switch]$Build,
    [switch]$Open
)

# Docker writes progress to stderr, which must not count as a failure, so the exit
# code of each docker call is checked instead.
$ErrorActionPreference = 'Continue'

function Stop-WithError([string]$Message) {
    Write-Host $Message -ForegroundColor Red
    exit 1
}

$port = if ($env:FINALLY_PORT) { $env:FINALLY_PORT } else { '8000' }
$name = if ($env:FINALLY_NAME) { $env:FINALLY_NAME } else { 'finally' }
$image = 'finally'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root '.env'

$buildArgs = @()
$runArgs = @()
if ($env:FINALLY_CA_BUNDLE) {
    if (-not (Test-Path -LiteralPath $env:FINALLY_CA_BUNDLE -PathType Leaf)) {
        Stop-WithError "FINALLY_CA_BUNDLE is not a file: $env:FINALLY_CA_BUNDLE"
    }
    $bundle = (Resolve-Path -LiteralPath $env:FINALLY_CA_BUNDLE).ProviderPath
    $buildArgs = @('--secret', "id=ca_bundle,src=$bundle")
    $runArgs = @('--mount', "type=bind,src=$bundle,dst=/etc/ssl/ca-bundle.pem,readonly", '-e', 'SSL_CERT_FILE=/etc/ssl/ca-bundle.pem')
}

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Stop-WithError 'Docker is not installed. See https://docs.docker.com/get-docker/'
}
docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Stop-WithError 'Docker is not running. Start Docker Desktop and try again.'
}

if (-not (Test-Path -LiteralPath $envFile)) {
    Copy-Item -LiteralPath (Join-Path $root '.env.example') -Destination $envFile -ErrorAction Stop
    Write-Host 'NOTICE: .env was missing, so it was created from .env.example.' -ForegroundColor Yellow
    Write-Host '        AI chat needs a real OPENROUTER_API_KEY in it; everything else works without.' -ForegroundColor Yellow
}

docker image inspect $image *> $null
if ($Build -or $LASTEXITCODE -ne 0) {
    Write-Host 'Building the image...'
    docker build @buildArgs -t $image $root
    if ($LASTEXITCODE -ne 0) { Stop-WithError 'The image build failed.' }
}

$running = docker container inspect -f '{{.State.Running}}' $name 2> $null
if ($running -eq 'true' -and -not $Build) {
    Write-Host 'Already running. To apply changes to .env, stop and start again.'
} else {
    if ($running) {
        docker stop $name | Out-Null
        docker rm $name | Out-Null
        if ($LASTEXITCODE -ne 0) { Stop-WithError 'The old container could not be removed.' }
    }
    docker run -d --name $name -p "127.0.0.1:${port}:8000" -v "${name}-data:/app/db" --env-file $envFile @runArgs $image | Out-Null
    if ($LASTEXITCODE -ne 0) { Stop-WithError "The container could not be started. Is port $port already in use?" }
}

Write-Host 'Waiting for the app to become healthy...'
$health = ''
for ($i = 0; $i -lt 60; $i++) {
    $health = docker container inspect -f '{{.State.Status}} {{.State.Health.Status}}' $name
    if ($health -ne 'running starting') { break }
    Start-Sleep -Seconds 1
}
if ($health -ne 'running healthy') {
    Write-Host "The app did not become healthy (state: $health). Last log lines:" -ForegroundColor Red
    docker logs --tail 30 $name
    exit 1
}

$address = docker port $name 8000/tcp | Select-Object -First 1
$url = 'http://localhost:' + $address.Split(':')[-1]
Write-Host "Ready: $url" -ForegroundColor Green

if ($Open) { Start-Process $url }
exit 0
