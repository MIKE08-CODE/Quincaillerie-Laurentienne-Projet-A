<#
.SYNOPSIS
  Recette LOCALE du RAG avec Gemini (offre gratuite, ADR-015) : vérification de la clé et des modèles,
  audit du corpus, réindexation isolée, évaluation des 40 questions avec reprise après quota.

.DESCRIPTION
  - Ne touche ni Render ni Neon : base dédiée « ql_rag_recette » dans le conteneur local ql-test-db.
  - La clé est saisie masquée, gardée en mémoire dans ce processus seulement (jamais écrite sur disque,
    jamais affichée), puis effacée à la fin.
  - Aucune dépense : le projet Google de la clé ne doit avoir AUCUNE facturation active.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\recette-gemini.ps1 -Etape verifier
  powershell -ExecutionPolicy Bypass -File scripts\recette-gemini.ps1 -Etape indexer -Sources C:\chemin\rag\sources
  powershell -ExecutionPolicy Bypass -File scripts\recette-gemini.ps1 -Etape evaluer
  powershell -ExecutionPolicy Bypass -File scripts\recette-gemini.ps1 -Etape evaluer -Ids "Q31,Q32"
#>
param(
  [ValidateSet("verifier", "indexer", "evaluer", "restaurer")][string]$Etape = "verifier",
  [string]$Sources = "",
  [string]$Ids = "",
  [string]$ModeleGeneration = "gemini-3.6-flash",
  [string]$ModeleEmbeddings = "gemini-embedding-001",
  [int]$PauseSecondes = 13
)
$ErrorActionPreference = "Stop"
$Racine = Split-Path -Parent $PSScriptRoot
$Api = Join-Path $Racine "api"
$Python = Join-Path $Api ".venv\Scripts\python.exe"
if (-not (Test-Path $Python)) { $Python = "python" }
$Base = "postgresql+psycopg://test:test@127.0.0.1:5433/ql_rag_recette"
$Sauvegardes = Join-Path $Racine "rag\evaluation\resultats"
$Url = "https://generativelanguage.googleapis.com/v1beta"

function Lire-Cle {
  $secure = Read-Host "Clé API Gemini (saisie masquée)" -AsSecureString
  $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

function Appel-Gemini([string]$Chemin, [object]$Corps, [string]$Cle) {
  # La clé part dans l'en-tête x-goog-api-key, jamais dans l'URL.
  $headers = @{ "x-goog-api-key" = $Cle }
  try {
    if ($null -eq $Corps) {
      return @{ Code = 200; Corps = Invoke-RestMethod -Uri "$Url/$Chemin" -Headers $headers -TimeoutSec 30 }
    }
    $json = $Corps | ConvertTo-Json -Depth 10 -Compress
    return @{ Code = 200; Corps = Invoke-RestMethod -Method Post -Uri "$Url/$Chemin" -Headers $headers `
        -ContentType "application/json; charset=utf-8" -Body ([Text.Encoding]::UTF8.GetBytes($json)) -TimeoutSec 30 }
  } catch {
    $code = 0
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    return @{ Code = $code; Corps = $null }
  }
}

function Environnement-Recette([string]$Cle) {
  $env:APP_ENV = "development"
  $env:DATABASE_URL = $Base
  $env:RAG_EMBEDDING_BACKEND = "gemini"
  $env:GEMINI_API_KEY = $Cle
  $env:GEMINI_CHAT_MODEL = $ModeleGeneration
  $env:GEMINI_EMBEDDING_MODEL = $ModeleEmbeddings
  if (-not $env:SECRET_KEY) { $env:SECRET_KEY = [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Max 256 })) }
  if (-not $env:MFA_ENCRYPTION_KEY) { $env:MFA_ENCRYPTION_KEY = & $Python -c "from cryptography.fernet import Fernet;print(Fernet.generate_key().decode())" }
}

function Effacer-Cle { Remove-Item Env:GEMINI_API_KEY -ErrorAction SilentlyContinue }

$Cle = $null
if ($Etape -ne "restaurer") {
  $Cle = Lire-Cle
  if ([string]::IsNullOrWhiteSpace($Cle)) { throw "Aucune clé saisie." }
}
try {
  switch ($Etape) {
    "verifier" {
      Write-Host "1. Modèles accessibles avec cette clé"
      $liste = Appel-Gemini "models?pageSize=1000" $null $Cle
      if ($liste.Code -ne 200) { throw "Clé refusée ou API injoignable (HTTP $($liste.Code))." }
      foreach ($m in @($ModeleGeneration, $ModeleEmbeddings)) {
        $trouve = $liste.Corps.models | Where-Object { $_.name -eq "models/$m" }
        if ($trouve) { Write-Host "   OK  $m : $($trouve.supportedGenerationMethods -join ', ')" }
        else { Write-Host "   ABSENT  $m (choisir un autre modèle GRATUIT dans AI Studio)" -ForegroundColor Yellow }
      }
      Write-Host "2. Appel minimal d'embedding (1536 dimensions)"
      $e = Appel-Gemini "models/${ModeleEmbeddings}:embedContent" @{ content = @{ parts = @(@{ text = "test" }) }; taskType = "RETRIEVAL_QUERY"; outputDimensionality = 1536 } $Cle
      if ($e.Code -eq 200) { Write-Host "   OK  dimension = $($e.Corps.embedding.values.Count)" } else { Write-Host "   HTTP $($e.Code) (429 = quota gratuit atteint ou non ouvert)" -ForegroundColor Yellow }
      Write-Host "3. Appel minimal de génération"
      $g = Appel-Gemini "models/${ModeleGeneration}:generateContent" @{ contents = @(@{ role = "user"; parts = @(@{ text = "Réponds seulement : OK" }) }); generationConfig = @{ maxOutputTokens = 20 } } $Cle
      if ($g.Code -eq 200) { Write-Host "   OK  génération disponible" } else { Write-Host "   HTTP $($g.Code) (429 = quota gratuit atteint ou modèle non gratuit pour ce projet)" -ForegroundColor Yellow }
      Write-Host "4. Quotas : l'API ne les expose pas. Les lire dans AI Studio > Usage & limits (RPM, TPM, RPD par modèle)."
      Write-Host "   Vérifier aussi : Google Cloud Console > Facturation > aucun compte de facturation relié au projet."
    }
    "indexer" {
      if (-not $Sources) { throw "Indiquer -Sources (dossier rag\sources du corpus validé, #102)." }
      Environnement-Recette $Cle
      Push-Location $Api
      try {
        Write-Host "1. Audit du corpus (validation humaine + données sensibles)"
        & $Python -m app.rag.corpus_audit --sources $Sources
        if ($LASTEXITCODE -ne 0) { throw "Corpus non conforme : réindexation refusée (aucun appel au fournisseur)." }
        Write-Host "2. Base isolée ql_rag_recette"
        docker exec ql-test-db psql -U test -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='ql_rag_recette'" | Out-String | ForEach-Object {
          if ($_.Trim() -ne "1") { docker exec ql-test-db psql -U test -d postgres -c "CREATE DATABASE ql_rag_recette" | Out-Null }
        }
        & $Python -m alembic upgrade head; if ($LASTEXITCODE -ne 0) { throw "Migrations en échec." }
        & $Python -m app.seed.seed_l1; if ($LASTEXITCODE -ne 0) { throw "Amorçage en échec." }
        Write-Host "3. Sauvegarde des tables du RAG avant réindexation"
        New-Item -ItemType Directory -Force $Sauvegardes | Out-Null
        $fichier = Join-Path $Sauvegardes ("sauvegarde-rag-{0:yyyyMMdd-HHmmss}.sql" -f (Get-Date))
        docker exec ql-test-db pg_dump -U test --data-only -t rag_documents -t document_chunks ql_rag_recette | Set-Content -Encoding utf8 $fichier
        Write-Host "   $fichier"
        Write-Host "4. Réindexation (tout ou rien; 429 réessayé au plus 3 fois)"
        & $Python -m app.rag.ingest --sources $Sources
        if ($LASTEXITCODE -ne 0) { throw "Réindexation interrompue : l'index précédent est intact. Relancer plus tard." }
        docker exec ql-test-db psql -U test -d ql_rag_recette -c "SELECT embedding_model, count(*) FROM rag_documents GROUP BY 1"
        Write-Host "5. Récupération @5 sur les 40 questions"
        & $Python -m app.rag.evaluate --set v2 retrieval --k 5
      } finally { Pop-Location }
    }
    "evaluer" {
      Environnement-Recette $Cle
      Push-Location $Api
      $serveur = Start-Process -PassThru -WindowStyle Hidden $Python -ArgumentList "-m", "uvicorn", "app.main:app", "--port", "8765"
      try {
        Start-Sleep -Seconds 6
        $argsEval = @("-m", "app.rag.evaluate", "--set", "v2")
        if ($Ids) { $argsEval += @("--ids", $Ids) }
        $argsEval += @("api", "--base-url", "http://127.0.0.1:8765", "--pause", "$PauseSecondes")
        & $Python @argsEval
        Write-Host "Les réponses « unavailable » signalent le quota : relancer plus tard avec -Ids pour les questions manquantes."
      } finally { Stop-Process -Id $serveur.Id -ErrorAction SilentlyContinue; Pop-Location }
    }
    "restaurer" {
      $dernier = Get-ChildItem $Sauvegardes -Filter "sauvegarde-rag-*.sql" | Sort-Object Name | Select-Object -Last 1
      if (-not $dernier) { throw "Aucune sauvegarde trouvée." }
      docker exec ql-test-db psql -U test -d ql_rag_recette -c "TRUNCATE rag_documents CASCADE" | Out-Null
      Get-Content -Raw $dernier.FullName | docker exec -i ql-test-db psql -U test -d ql_rag_recette | Out-Null
      Write-Host "Index restauré depuis $($dernier.Name)."
    }
  }
} finally {
  Effacer-Cle
  $Cle = $null
}
