param(
    [int]$Port = 8765,
    [switch]$LocalOnly
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$BindAddress = if ($LocalOnly) { [System.Net.IPAddress]::Loopback } else { [System.Net.IPAddress]::Any }
$Endpoint = [System.Net.IPEndPoint]::new($BindAddress, $Port)
$Listener = [System.Net.Sockets.TcpListener]::new($Endpoint)
$Listener.Start()

Write-Host "SnapCart server running at http://localhost:$Port/"
if (-not $LocalOnly) {
    Write-Host "LAN access enabled (0.0.0.0:$Port) - open from another PC using this PC's IPv4 address on port $Port"
}
Write-Host "Serving directory: $Root"
Write-Host "Press Ctrl+C to stop."

$MimeTypes = @{
    ".html"        = "text/html; charset=utf-8"
    ".css"         = "text/css; charset=utf-8"
    ".js"          = "application/javascript; charset=utf-8"
    ".json"        = "application/json; charset=utf-8"
    ".webmanifest" = "application/manifest+json; charset=utf-8"
    ".png"         = "image/png"
    ".jpg"         = "image/jpeg"
    ".jpeg"        = "image/jpeg"
    ".webp"        = "image/webp"
    ".svg"         = "image/svg+xml"
    ".ico"         = "image/x-icon"
}

try {
    while ($true) {
        $Client = $Listener.AcceptTcpClient()
        try {
            $Stream = $Client.GetStream()
            $Reader = [System.IO.StreamReader]::new($Stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
            $RequestLine = $Reader.ReadLine()
            if (-not $RequestLine) { $Client.Close(); continue }

            while ($true) {
                $HeaderLine = $Reader.ReadLine()
                if ([string]::IsNullOrEmpty($HeaderLine)) { break }
            }

            $Parts = $RequestLine.Split(' ')
            $RawUrl = if ($Parts.Length -ge 2) { $Parts[1] } else { "/" }
            $UrlPath = ($RawUrl.Split('?')[0]).TrimStart('/')
            if ([string]::IsNullOrWhiteSpace($UrlPath)) { $UrlPath = "index.html" }
            $UrlPath = [System.Uri]::UnescapeDataString($UrlPath).Replace('/', [System.IO.Path]::DirectorySeparatorChar)

            $SafePath = [System.IO.Path]::GetFullPath((Join-Path $Root $UrlPath))
            if (-not $SafePath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $SafePath -PathType Leaf)) {
                $NotFound = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
                $Head = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 404 Not Found`r`nContent-Type: text/plain`r`nContent-Length: $($NotFound.Length)`r`nConnection: close`r`n`r`n")
                $Stream.Write($Head, 0, $Head.Length)
                $Stream.Write($NotFound, 0, $NotFound.Length)
            } else {
                $Ext = [System.IO.Path]::GetExtension($SafePath).ToLowerInvariant()
                $ContentType = $MimeTypes[$Ext]
                if (-not $ContentType) { $ContentType = "application/octet-stream" }
                $Bytes = [System.IO.File]::ReadAllBytes($SafePath)
                $Head = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 200 OK`r`nContent-Type: $ContentType`r`nContent-Length: $($Bytes.Length)`r`nCache-Control: no-store`r`nConnection: close`r`n`r`n")
                $Stream.Write($Head, 0, $Head.Length)
                $Stream.Write($Bytes, 0, $Bytes.Length)
            }
            $Stream.Flush()
        } finally {
            $Client.Close()
        }
    }
} finally {
    $Listener.Stop()
}
