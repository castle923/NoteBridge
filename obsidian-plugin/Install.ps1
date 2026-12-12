$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
[System.Windows.Forms.Application]::EnableVisualStyles()

$picker = New-Object System.Windows.Forms.FolderBrowserDialog
$picker.Description = 'NoteBridge를 추가할 보관함의 최상위 폴더를 선택하세요. 그 안에 .obsidian 폴더가 있어야 합니다.'
$picker.ShowNewFolderButton = $false
try {
    if ($picker.ShowDialog() -ne 'OK') { return }
    $root = $picker.SelectedPath
    $config = Join-Path $root '.obsidian'
    $plugins = Join-Path $config 'plugins'
    $dest = Join-Path $plugins 'notebridge'
    $source = Join-Path $PSScriptRoot 'notebridge'
    if (-not (Test-Path -LiteralPath $config -PathType Container)) {
        throw '선택한 폴더에서 .obsidian 폴더를 찾지 못했습니다. Obsidian에서 보관함을 먼저 열어 주세요.'
    }
    foreach ($dir in @($root, $config, $plugins)) {
        if ((Test-Path -LiteralPath $dir) -and ((Get-Item -Force -LiteralPath $dir).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw '연결된 폴더에는 자동 설치할 수 없습니다. 안내 문서의 수동 설치 방법을 이용하세요.'
        }
    }
    if (Test-Path -LiteralPath $dest) {
        throw '이 보관함에 notebridge 폴더가 이미 있습니다. 기존 파일을 그대로 두었습니다.'
    }
    $files = @('manifest.json', 'main.js')
    foreach ($file in $files) {
        if (-not (Test-Path -LiteralPath (Join-Path $source $file) -PathType Leaf)) {
            throw '설치 파일을 찾을 수 없습니다. 압축 파일의 전체 내용을 먼저 풀어 주세요.'
        }
    }
    $confirm = "다음 위치에 플러그인 파일 두 개를 복사할까요?`n`n$dest`n`n활성화는 Obsidian 설정에서 직접 할 수 있습니다."
    if ([System.Windows.Forms.MessageBox]::Show($confirm, 'NoteBridge', 'YesNo', 'Question') -ne 'Yes') { return }
    [void][IO.Directory]::CreateDirectory($plugins)
    New-Item -Path $dest -ItemType Directory | Out-Null
    foreach ($file in $files) {
        [IO.File]::Copy((Join-Path $source $file), (Join-Path $dest $file), $false)
    }
    [void][System.Windows.Forms.MessageBox]::Show('설치했습니다. Obsidian을 다시 열고 설정 → 커뮤니티 플러그인에서 NoteBridge를 켜세요.', 'NoteBridge')
} catch {
    [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message, 'NoteBridge', 'OK', 'Error')
    exit 1
} finally {
    $picker.Dispose()
}
