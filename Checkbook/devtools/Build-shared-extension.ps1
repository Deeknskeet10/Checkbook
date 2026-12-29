<#
.SYNOPSIS
  Builds the SharedControls solution (reusable PCF controls in the repo-root Shared/
  folder) and copies the zip into Shared/solutions/.

.DESCRIPTION
  Runs build-extensions.ps1 against Shared/: npm install where needed, solution
  version bump (last number), dotnet build, copy the zip.

  Usage (from anywhere):  powershell -NoProfile -ExecutionPolicy Bypass -File devtools/Build-shared-extension.ps1
#>
param(
  [string]$Configuration = "Release"
)

$ErrorActionPreference = "Stop"

& (Join-Path $PSScriptRoot "build-extensions.ps1") `
  -Configuration $Configuration `
  -Root (Join-Path $PSScriptRoot "../../Shared") `
  -SolutionName "SharedControls"
