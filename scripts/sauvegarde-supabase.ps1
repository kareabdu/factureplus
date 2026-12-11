# Sauvegarde locale de la base de production (rôles, schéma, données dont auth et storage) dans sauvegardes/<date>/.
# Prérequis : Docker Desktop démarré, CLI Supabase connecté (npx supabase login, une fois). Aucun mot de passe :
# le CLI utilise un rôle de connexion temporaire. Les fichiers du stockage (PDF, logos) ne sont pas inclus.
# Dossier sauvegardes/ jamais versionné (.git/info/exclude).
#   powershell -ExecutionPolicy Bypass -File scripts/sauvegarde-supabase.ps1
$ErrorActionPreference = "Stop"
$projet = "munketogvbztfvoiryeh"
$racine = Split-Path $PSScriptRoot -Parent
$dossier = Join-Path $racine ("sauvegardes\" + (Get-Date -Format "yyyy-MM-dd_HHmm"))
New-Item -ItemType Directory -Force $dossier | Out-Null

docker info --format '{{.ServerVersion}}' 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Docker Desktop n'est pas démarré." }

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
