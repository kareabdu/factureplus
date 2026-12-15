# Sauvegarde locale de la base de production dans sauvegardes/<date>/ : rôles, schéma et données (dont auth).
# Les fichiers du stockage (photos, PDF) ne sont pas sauvegardés.
# Prérequis : Docker Desktop démarré, CLI Supabase connecté (npx supabase login, une fois). Aucun mot de passe :
# le CLI utilise un rôle de connexion temporaire.
# Dossier sauvegardes/ jamais versionné (.git/info/exclude).
#   powershell -ExecutionPolicy Bypass -File scripts/sauvegarde-supabase.ps1
# « Continue » : les messages du CLI sur la sortie d'erreur (« Target: … ») ne sont pas des échecs ; chaque étape
# vérifie son code de retour et s'arrête par throw
$ErrorActionPreference = "Continue"
$projet = "munketogvbztfvoiryeh"
$racine = Split-Path $PSScriptRoot -Parent
$dossier = Join-Path $racine ("sauvegardes\" + (Get-Date -Format "yyyy-MM-dd_HHmm"))
New-Item -ItemType Directory -Force $dossier | Out-Null
# Journal des exécutions (tâche planifiée « FacturePlus - sauvegarde Supabase », chaque jour à 13 h)
Start-Transcript -Path (Join-Path $racine "sauvegardes\journal.log") -Append | Out-Null

# Docker Desktop démarré au besoin (tâche planifiée), jusqu'à 3 minutes d'attente
docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"
  for ($i = 0; $i -lt 36; $i++) {
    Start-Sleep -Seconds 5
    docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) { break }
  }
  if ($LASTEXITCODE -ne 0) { throw "Docker Desktop ne démarre pas." }
  Start-Sleep -Seconds 15  # moteur prêt avant les images
}

$etapes = @(
  @{ fichier = "roles.sql";   options = @("--role-only") },
  @{ fichier = "schema.sql";  options = @() },
  @{ fichier = "donnees.sql"; options = @("--data-only", "--use-copy") }
)
foreach ($e in $etapes) {
  $cible = Join-Path $dossier $e.fichier
  & npx.cmd supabase db dump "--remote=$projet" -f $cible @($e.options)
  if ($LASTEXITCODE -ne 0 -or (Get-Item $cible).Length -eq 0) { throw "Échec : $($e.fichier)" }
}
Get-ChildItem $dossier | Format-Table Name, Length
"Sauvegarde : $dossier"

# Copie hors du PC : archive .zip dans Google Drive (Google Drive pour ordinateur, lecteur « Mon Drive » / « My Drive »),
# dossier « Sauvegardes FacturePlus », 7 archives gardées. Sans Google Drive installé, étape ignorée.
$monDrive = Get-PSDrive -PSProvider FileSystem | ForEach-Object { Join-Path $_.Root "Mon Drive"; Join-Path $_.Root "My Drive" } |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if ($monDrive) {
  $cibleDrive = Join-Path $monDrive "Sauvegardes FacturePlus"
  New-Item -ItemType Directory -Force $cibleDrive | Out-Null
  $archive = Join-Path $cibleDrive ("factureplus-" + (Split-Path $dossier -Leaf) + ".zip")
  Compress-Archive -Path (Join-Path $dossier "*") -DestinationPath $archive -CompressionLevel Optimal -Force
  "Copie Google Drive : $archive ($([math]::Round((Get-Item $archive).Length / 1MB)) Mo)"
  Get-ChildItem $cibleDrive -Filter "factureplus-*.zip" | Sort-Object Name -Descending | Select-Object -Skip 7 |
    ForEach-Object { Remove-Item $_.FullName -Force; "Ancienne archive Drive supprimée : $($_.Name)" }
} else {
  "Google Drive pour ordinateur absent : pas de copie hors du PC"
}

# Rotation : seules les 14 sauvegardes les plus récentes sont gardées
Get-ChildItem (Join-Path $racine "sauvegardes") -Directory | Sort-Object Name -Descending | Select-Object -Skip 14 |
  ForEach-Object { Remove-Item $_.FullName -Recurse -Force; "Ancienne sauvegarde supprimée : $($_.Name)" }
