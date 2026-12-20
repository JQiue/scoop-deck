# Generates English release notes from Conventional Commit subjects between
# the previous tag and -Tag. chore(release) commits and merge commits are skipped.
param(
    [Parameter(Mandatory = $true)][string]$Tag,
    [Parameter(Mandatory = $true)][string]$Repository,
    [string]$Output = "release-notes.md"
)

$ErrorActionPreference = 'Stop'

git fetch --tags --force --quiet
$previous = git describe --tags --abbrev=0 "$Tag^" 2>$null
if (-not $previous) {
    throw "No earlier tag found before $Tag."
}

$titles = [ordered]@{
    'feat'     = 'Features'
    'fix'      = 'Fixes'
    'perf'     = 'Performance'
    'refactor' = 'Refactoring'
    'build'    = 'Build'
    'test'     = 'Tests'
    'ci'       = 'CI and tooling'
    'docs'     = 'Documentation'
    'chore'    = 'Chores'
    'other'    = 'Other changes'
}

$groups = @{}
foreach ($type in $titles.Keys) {
    $groups[$type] = New-Object System.Collections.Generic.List[string]
}

$lines = git log --pretty=format:"%H%x09%h%x09%s" "$previous..$Tag"
foreach ($line in $lines) {
    if (-not $line) { continue }

    $parts = $line -split "`t", 3
    if ($parts.Count -lt 3) { continue }

    $full = $parts[0]
    $short = $parts[1]
    $subject = $parts[2]

    if ($subject -match '^Merge ' -or $subject -match '^chore\(release\)') {
        continue
    }

    $type = 'other'
    $scope = ''
    $text = $subject

    if ($subject -match '^(?<type>[a-z]+)(?:\((?<scope>[^)]+)\))?!?:\s*(?<text>.+)$') {
        $type = $Matches['type']
        $scope = $Matches['scope']
        $text = $Matches['text']
    }

    if (-not $titles.Contains($type)) {
        $type = 'other'
    }

    $prefix = if ($scope) { "**${scope}**: " } else { '' }
    $link = "https://github.com/$Repository/commit/$full"
    $groups[$type].Add("- ${prefix}$text ([$short]($link))")
}

$builder = New-Object System.Text.StringBuilder
[void]$builder.AppendLine("## What's changed")
[void]$builder.AppendLine()

foreach ($type in $titles.Keys) {
    $items = $groups[$type]
    if ($items.Count -eq 0) { continue }

    [void]$builder.AppendLine("### $($titles[$type])")
    [void]$builder.AppendLine()
    foreach ($item in $items) {
        [void]$builder.AppendLine($item)
    }
    [void]$builder.AppendLine()
}

[void]$builder.AppendLine("**Full Changelog**: https://github.com/$Repository/compare/$previous...$Tag")

Set-Content -Path $Output -Value $builder.ToString().TrimEnd() -Encoding utf8
Get-Content -Path $Output
