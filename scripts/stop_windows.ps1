# Stops and removes the app container (Windows PowerShell 5.1 or later). The data volume is kept.
# Set FINALLY_NAME if the app was started with it.
$ErrorActionPreference = 'Continue'

$name = if ($env:FINALLY_NAME) { $env:FINALLY_NAME } else { 'finally' }

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'Docker is not running, so the app is not running either.'
    exit 0
}

docker container inspect $name *> $null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'The app is not running.'
    exit 0
}

docker stop $name | Out-Null
docker rm $name | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host 'The container could not be removed.' -ForegroundColor Red
    exit 1
}
Write-Host "Stopped. Your data is kept in the Docker volume $name-data."
exit 0
