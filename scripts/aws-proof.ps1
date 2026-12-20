# Prints the timeline of the real AWS run from CloudWatch Logs (no account IDs or ARNs).
# Usage (PowerShell):  .\scripts\aws-proof.ps1 -Profile ouroboros-dev
param([string]$Profile = 'ouroboros-dev', [string]$Region = 'ap-south-1')
$ErrorActionPreference = 'Stop'
$groups = @('/aws/lambda/ouroboros-dev-api', '/aws/lambda/ouroboros-dev-evaluator', '/aws/lambda/ouroboros-dev-notifier')
$wanted = 'trip created|evaluated|next check scheduled|alert event published|alert sent|trip finished'
$rows = foreach ($g in $groups) {
  $raw = aws logs filter-log-events --log-group-name $g --profile $Profile --region $Region --query 'events[].message' --output json | ConvertFrom-Json
  foreach ($m in $raw) {
    try { $e = $m | ConvertFrom-Json } catch { continue }
    if ($e.message -notmatch $wanted) { continue }
    $detail = switch ($e.message) {
      'evaluated'              { "state=$($e.state) chance=$([math]::Round([double]$e.pConnect * 100))%  (story time $((([datetime]$e.virtualNow).ToUniversalTime().AddMinutes(330)).ToString('HH:mm')) IST)" }
      'next check scheduled'   { "EventBridge Scheduler: next check in $($e.delayVirtual) virtual min (seq $($e.seq))" }
      'alert event published'  { "EventBridge bus <- ConnectionRiskChanged ($($e.kind))" }
      'alert sent'             { "SNS email sent ($($e.kind))" }
      'trip created'           { "mode=$($e.mode)" }
      default                  { '' }
    }
    [pscustomobject]@{ Time = ([datetime]$e.timestamp).ToUniversalTime().AddMinutes(330).ToString('dd MMM HH:mm:ss') + ' IST'; Service = $e.service; Event = $e.message; Detail = $detail }
  }
}
Write-Host "`nOuroboros on AWS: Lambda + EventBridge Scheduler + EventBridge + SNS (ap-south-1)`n" -ForegroundColor Cyan
$rows | Sort-Object Time | Format-Table -AutoSize
