param([ValidateSet('V1','V2')][string]$Version='V2')
$ErrorActionPreference='Stop'
$file=Join-Path $PSScriptRoot '../backend/catalog-service/src/main/java/com/fashion/catalog/CatalogResource.java'
$v1='AS stock_quantity,v.image_url,v.is_active '
$v2='AS stock_quantity,(v.stock_quantity-v.reserved_quantity BETWEEN 1 AND 5) AS low_stock,v.image_url,v.is_active '
$text=[IO.File]::ReadAllText($file)
if ($Version -eq 'V1') { $v1,$v2=$v2,$v1 }
if ($text.Contains($v2)) {return}
if (!$text.Contains($v1)) {throw 'Unexpected Catalog source'}
[IO.File]::WriteAllText($file,$text.Replace($v1,$v2))
Write-Host "Catalog $Version"
