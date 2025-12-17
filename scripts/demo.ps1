$ErrorActionPreference = 'Stop'

$baseUrl = $env:PUBLIC_BASE_URL
if ([string]::IsNullOrWhiteSpace($baseUrl)) { $baseUrl = 'http://localhost:7071' }
$baseUrl = $baseUrl.TrimEnd('/')

Write-Host "Using baseUrl: $baseUrl"

$body = @{
  userEmail = 'user@contoso.com'
  video     = 'videos/sample.mp4'
} | ConvertTo-Json

Write-Host "Creating request..."
$response = Invoke-RestMethod -Method Post -Uri "$baseUrl/api/chat/request" -ContentType 'application/json' -Body $body
$response | ConvertTo-Json -Depth 6 | Write-Host

$requestId = $response.requestId
if (-not $requestId) { throw 'No requestId returned' }

if ($response.adminApprovalLinks.approveUrl) {
  Write-Host "Approving via link..."
  $approve = Invoke-RestMethod -Method Get -Uri $response.adminApprovalLinks.approveUrl
  $approve | ConvertTo-Json -Depth 6 | Write-Host
}

Write-Host "Fetching request status..."
$status = Invoke-RestMethod -Method Get -Uri "$baseUrl/api/chat/requests/$requestId"
$status | ConvertTo-Json -Depth 6 | Write-Host

Write-Host "Done. Check Functions logs for 'console mode' emails."
