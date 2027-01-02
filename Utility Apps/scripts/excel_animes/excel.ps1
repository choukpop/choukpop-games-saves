param([string]$RequestPath, [string]$ResponsePath)

$ErrorActionPreference = 'Stop'
$request = Get-Content -LiteralPath $RequestPath -Raw -Encoding UTF8 | ConvertFrom-Json

# Número de colunas da tabela: 3 sem Link, 4 com Link
function Get-Width($sheet) {
    return $sheet.ListObjects.Item(1).ListColumns.Count
}

function Get-LastRow($sheet) {
    $lastRow = 2
    foreach ($column in 4..(3 + (Get-Width $sheet))) {
        $bottom = $sheet.Cells.Item($sheet.Rows.Count, $column).End(-4162).Row
        if ($bottom -gt $lastRow) { $lastRow = $bottom }
    }
    return $lastRow
}

function Read-Rows($sheet, [scriptblock]$OnLine) {
    $rows = New-Object System.Collections.ArrayList
    $lastRow = Get-LastRow $sheet
    $total = [Math]::Max(0, $lastRow - 2)
    if ($OnLine) { & $OnLine 0 $total }
    for ($row = 3; $row -le $lastRow; $row++) {
        $main = [string]$sheet.Cells.Item($row, 4).Value2
        $alt = [string]$sheet.Cells.Item($row, 5).Value2
        $season = [string]$sheet.Cells.Item($row, 6).Value2
        $link = ''
        if ((Get-Width $sheet) -eq 4) { $link = [string]$sheet.Cells.Item($row, 7).Value2 }
        if ($main -or $alt -or $season -or $link) {
            [void]$rows.Add(@{ main = $main; alt = $alt; season = $season; link = $link })
        }
        if ($OnLine) { & $OnLine ($row - 2) $total }
    }
    return ,$rows.ToArray()
}

function Join-Rows($rows) {
    return (@($rows) | ForEach-Object { "$($_.main)|$($_.alt)|$($_.season)|$($_.link)" }) -join [char]10
}

function Write-Rows($sheet, $rows) {
    $oldLastRow = Get-LastRow $sheet
    $count = [Math]::Max($rows.Count, 1)
    $lastRow = $count + 2
    $width = Get-Width $sheet
    $lastColumn = if ($width -eq 4) { 'G' } else { 'F' }
    $values = New-Object 'object[,]' $count, $width

    for ($index = 0; $index -lt $rows.Count; $index++) {
        $values[$index, 0] = [string]$rows[$index].main
        $values[$index, 1] = [string]$rows[$index].alt
        $values[$index, 2] = [string]$rows[$index].season
        if ($width -eq 4) { $values[$index, 3] = [string]$rows[$index].link }
    }

    $clearRange = $sheet.Range("D3:$lastColumn$([Math]::Max($oldLastRow, $lastRow))")
    $clearRange.Hyperlinks.Delete()
    $clearRange.ClearContents() | Out-Null
    $clearRange.Borders.LineStyle = -4142
    $clearRange.Interior.ColorIndex = -4142

    $range = $sheet.Range("D3:$lastColumn$lastRow")
    $range.NumberFormat = '@'
    $range.Value2 = $values
    $range.Borders.LineStyle = 1
    $range.HorizontalAlignment = -4108
    $range.VerticalAlignment = -4108
    $range.WrapText = $true
    $range.Font.Name = 'Calibri'
    $range.Font.Size = 14
    $range.Font.Bold = $false
    $range.Font.Underline = -4142
    $range.Font.Color = 0

    for ($index = 0; $index -lt $rows.Count; $index++) {
        $url = [string]$rows[$index].link
        if ($width -ne 4 -or $url -notmatch '^https?://') { continue }
        $cell = $sheet.Cells.Item($index + 3, 7)
        $sheet.Hyperlinks.Add($cell, $url) | Out-Null
        $cell.Font.Name = 'Calibri'
        $cell.Font.Size = 14
        $cell.Font.Bold = $true
        $cell.Font.Underline = 2
        $cell.Font.Color = 10498160
    }

    $group = 0
    $previous = $null
    for ($index = 0; $index -lt $rows.Count; $index++) {
        $key = "$($rows[$index].main)|$($rows[$index].alt)"
        $same = $key -eq $previous
        if (-not $same) { $group++ }
        $previous = $key
        $row = $index + 3
        $color = if ($group % 2 -eq 1) { 16777088 } else { 13670328 }
        $sheet.Range("D$($row):$lastColumn$row").Interior.Color = $color
        if ($same) { $sheet.Range("D$($row):E$row").Font.Color = 5855577 }
    }

    $range.Rows.AutoFit() | Out-Null
    foreach ($row in 3..$lastRow) {
        $entireRow = $sheet.Rows.Item($row)
        if ($entireRow.RowHeight -lt 19.5) { $entireRow.RowHeight = 19.5 }
    }

    $sheet.ListObjects.Item(1).Resize($sheet.Range("D2:$lastColumn$lastRow"))
}

function Find-Sheet($workbook, $name) {
    foreach ($candidate in $workbook.Worksheets) {
        if ($candidate.Name -eq $name) { return $candidate }
    }
    if ($name -eq 'Upcoming') { return $workbook.Worksheets.Item('Por sair') }
    throw "Sheet not found: $name"
}

function Read-Table($sheet, $columns) {
    $table = $sheet.ListObjects.Item(1)
    $headerRow = $table.HeaderRowRange.Row
    $used = $sheet.UsedRange
    $bottom = $used.Row + $used.Rows.Count - 1
    $rows = New-Object System.Collections.ArrayList

    for ($row = $headerRow + 1; $row -le $bottom; $row++) {
        $entry = @{}
        $hasData = $false
        foreach ($column in $columns) {
            $index = $table.ListColumns.Item([string]$column.name).Range.Column
            $value = $sheet.Cells.Item($row, $index).Value2
            if ($value -is [bool]) {
                $text = $value.ToString().ToUpper()
            }
            elseif ($column.type -eq 'date' -and $value -is [double] -and $value -gt 3000) {
                $text = [DateTime]::FromOADate($value).ToString('dd/MM/yyyy', [Globalization.CultureInfo]::InvariantCulture)
            }
            else {
                $text = [string]$value
                if ($text) { $hasData = $true }
            }
            $entry[[string]$column.name] = $text
        }
        if ($hasData) { [void]$rows.Add($entry) }
    }
    return ,$rows.ToArray()
}

function Join-Table($rows, $columns) {
    return (@($rows) | ForEach-Object {
        $entry = $_
        (@($columns) | ForEach-Object { [string]$entry.($_.name) }) -join '|'
    }) -join [char]10
}

function Set-CellValue($cell, $value) {
    $arguments = [object[]]@($value)
    [void]$cell.GetType().InvokeMember('Value2', [System.Reflection.BindingFlags]::SetProperty, $null, $cell, $arguments)
}

function Set-NumberFormat($range, $format) {
    $english = [System.Globalization.CultureInfo]::GetCultureInfo('en-US')
    $arguments = [object[]]@([string]$format)
    [void]$range.GetType().InvokeMember('NumberFormat', [System.Reflection.BindingFlags]::SetProperty, $null, $range, $arguments, $null, $english, $null)
}

function Write-Table($sheet, $columns, $rows) {
    $table = $sheet.ListObjects.Item(1)
    $headerRow = $table.HeaderRowRange.Row
    $firstColumn = $table.Range.Column
    $lastColumn = $firstColumn + $table.Range.Columns.Count - 1
    $used = $sheet.UsedRange
    $oldLastRow = [Math]::Max($used.Row + $used.Rows.Count - 1, $headerRow + 1)
    $lastRow = $headerRow + [Math]::Max($rows.Count, 1)

    $clearRange = $sheet.Range($sheet.Cells.Item($headerRow + 1, $firstColumn), $sheet.Cells.Item([Math]::Max($oldLastRow, $lastRow), $lastColumn))
    $clearRange.Hyperlinks.Delete()
    $clearRange.ClearContents() | Out-Null
    $clearRange.Borders.LineStyle = -4142

    $table.Resize($sheet.Range($sheet.Cells.Item($headerRow, $firstColumn), $sheet.Cells.Item($lastRow, $lastColumn)))

    $range = $sheet.Range($sheet.Cells.Item($headerRow + 1, $firstColumn), $sheet.Cells.Item($lastRow, $lastColumn))
    $range.Borders.LineStyle = 1
    $range.HorizontalAlignment = -4108
    $range.VerticalAlignment = -4108
    $range.WrapText = $true
    $range.Font.Name = 'Calibri'
    $range.Font.Size = 14
    $range.Font.Bold = $false
    $range.Font.Underline = -4142
    $range.Font.Color = 0

    for ($position = 0; $position -lt $rows.Count; $position++) {
        $row = $headerRow + 1 + $position
        foreach ($column in $columns) {
            $index = $table.ListColumns.Item([string]$column.name).Range.Column
            $cell = $sheet.Cells.Item($row, $index)
            $text = [string]$rows[$position].($column.name)
            if (-not $text) { continue }

            if ($text -ceq 'TRUE' -or $text -ceq 'FALSE') {
                Set-CellValue $cell ($text -ceq 'TRUE')
            }
            elseif ($column.type -eq 'date' -and $text -match '^\d{2}/\d{2}/\d{4}$') {
                Set-NumberFormat $cell 'dd/mm/yyyy'
                Set-CellValue $cell ([DateTime]::ParseExact($text, 'dd/MM/yyyy', [Globalization.CultureInfo]::InvariantCulture).ToOADate())
            }
            elseif ($column.type -eq 'number' -and $text -match '^\d+$') {
                Set-NumberFormat $cell '0'
                Set-CellValue $cell ([int]$text)
            }
            else {
                Set-NumberFormat $cell '@'
                Set-CellValue $cell $text
            }

            if ($text -match '^https?://') {
                $sheet.Hyperlinks.Add($cell, $text) | Out-Null
                $cell.Font.Name = 'Calibri'
                $cell.Font.Size = 14
                $cell.Font.Bold = $true
                $cell.Font.Underline = 2
                $cell.Font.Color = 10498160
            }
        }
    }

    foreach ($listColumn in $table.ListColumns) {
        if ($listColumn.Name -eq 'Full Name') {
            Set-NumberFormat $listColumn.DataBodyRange 'General'
            $listColumn.DataBodyRange.Formula = '=[@[Main Title]]&IF(OR([@[Main Title]]="",[@[Alternative Title]]=""),[@[Alternative Title]]," ("&[@[Alternative Title]]&")")'
        }
    }

    $range.Rows.AutoFit() | Out-Null
}

$excel = $null
$workbook = $null

try {
    $excel = New-Object -ComObject Excel.Application
    $excel.Visible = $false
    $excel.DisplayAlerts = $false
    $readOnly = $request.action -eq 'read' -or $request.action -eq 'readTable' -or $request.action -eq 'readMany'
    $workbook = $excel.Workbooks.Open($request.file, 0, $readOnly)
    $sheet = Find-Sheet $workbook ([string]$request.sheet)

    if ($request.action -eq 'read') {
        $progress = {
            param($i, $n)
            [Console]::Error.Write("`r[$i/$n]")
            [Console]::Error.Flush()
        }
        $response = @{ rows = (Read-Rows $sheet $progress) }
    }
    elseif ($request.action -eq 'readMany') {
        # Várias folhas numa só abertura do Excel
        $all = @{}
        $grandTotal = 0
        foreach ($name in $request.sheets) {
            $s = Find-Sheet $workbook ([string]$name)
            $grandTotal += [Math]::Max(0, (Get-LastRow $s) - 2)
        }
        $script:done = 0
        [Console]::Error.Write("`r[0/$grandTotal]")
        [Console]::Error.Flush()
        foreach ($name in $request.sheets) {
            $sheetName = [string]$name
            $progress = {
                param($i, $n)
                $script:done++
                [Console]::Error.Write("`r[$($script:done)/$grandTotal]")
                [Console]::Error.Flush()
            }
            $all[$sheetName] = (Read-Rows (Find-Sheet $workbook $sheetName) $progress)
        }
        $response = @{ sheets = $all }
    }
    elseif ($request.action -eq 'move') {
        if ($workbook.ReadOnly) { throw 'The file is open. Close Excel and try again.' }
        $target = Find-Sheet $workbook ([string]$request.target)
        $current = Read-Table $sheet $request.columns
        if ((Join-Table $current $request.columns) -cne (Join-Table $request.expected $request.columns) -or
            (Join-Rows (Read-Rows $target)) -cne (Join-Rows $request.targetExpected)) {
            throw 'The file changed since it was read. Nothing was saved.'
        }
        Write-Rows $target @($request.targetRows)
        Write-Table $sheet $request.columns @($request.rows)
        $excel.Calculate()
        $workbook.Save()
        $response = @{ total = [string]$target.Range('B2').Text }
    }
    elseif ($request.action -eq 'readTable') {
        $response = @{ rows = (Read-Table $sheet $request.columns) }
    }
    elseif ($request.action -eq 'writeTable') {
        if ($workbook.ReadOnly) { throw 'The file is open. Close Excel and try again.' }
        $current = Read-Table $sheet $request.columns
        if ((Join-Table $current $request.columns) -cne (Join-Table $request.expected $request.columns)) {
            throw 'The file changed since it was read. Nothing was saved.'
        }
        Write-Table $sheet $request.columns @($request.rows)
        if ($sheet.Name -eq 'Por sair') { $sheet.Name = 'Upcoming' }
        $workbook.Save()
        $response = @{ total = '' }
    }
    else {
        if ($workbook.ReadOnly) { throw 'The file is open. Close Excel and try again.' }
        if ((Join-Rows (Read-Rows $sheet)) -cne (Join-Rows $request.expected)) {
            throw 'The file changed since it was read. Nothing was saved.'
        }
        Write-Rows $sheet @($request.rows)
        $excel.Calculate()
        $workbook.Save()
        $response = @{ total = [string]$sheet.Range('B2').Text }
    }

    $json = ConvertTo-Json -InputObject $response -Depth 5 -Compress
    [System.IO.File]::WriteAllText($ResponsePath, $json, (New-Object System.Text.UTF8Encoding($false)))
}
catch {
    [Console]::Error.WriteLine($_.Exception.Message)
    exit 1
}
finally {
    if ($workbook) { $workbook.Close($false) }
    if ($excel) {
        $excel.Quit()
        [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($excel)
    }
}