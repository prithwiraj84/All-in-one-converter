"""Fetch a file from a public link for "Import from link".

Guards against server-side request forgery: only http(s), at most 3
redirects (each re-checked), every host must resolve to public addresses, and
the address actually connected to is checked again before the body is read
(defeats DNS rebinding). Size is capped by the caller's plan, and Google Drive /
Dropbox share links are turned into direct-download links.
"""
from __future__ import annotations

import asyncio
import ipaddress
import re
import socket
from urllib.parse import unquote, urljoin, urlparse

import httpx

from app.core.errors import ProcessingError

MAX_REDIRECTS = 3


class ImportError_(ProcessingError):
    def __init__(self, message: str, http_status: int = 400):
        super().__init__(message, code="url_import", http_status=http_status)


def direct_link(url: str) -> str:
    """Share-page links → direct downloads (Google Drive, Dropbox)."""
    m = re.match(r"https://drive\.google\.com/file/d/([\w-]+)", url)
    if m:
        return f"https://drive.google.com/uc?export=download&id={m.group(1)}"
    m = re.match(r"https://drive\.google\.com/open\?id=([\w-]+)", url)
    if m:
        return f"https://drive.google.com/uc?export=download&id={m.group(1)}"
    if re.match(r"https://(www\.)?dropbox\.com/", url):
        url = re.sub(r"([?&])dl=0", r"\1dl=1", url)
        if "dl=1" not in url and "raw=1" not in url:
            url += ("&" if "?" in url else "?") + "dl=1"
    return url


def _public_ip(ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip.split("%")[0])
    except ValueError:
        return False
    return addr.is_global and not addr.is_multicast


async def _check_host(host: str) -> None:
    if not host:
        raise ImportError_("That link has no website address.")
    try:
        infos = await asyncio.get_running_loop().run_in_executor(
            None, lambda: socket.getaddrinfo(host, None, proto=socket.IPPROTO_TCP)
        )
    except socket.gaierror as exc:
        raise ImportError_("That website couldn't be found.") from exc
    ips = {i[4][0] for i in infos}
    if not ips or not all(_public_ip(ip) for ip in ips):
        raise ImportError_("That address isn't allowed.", 403)


def _filename(resp: httpx.Response, url: str) -> str:
    cd = resp.headers.get("content-disposition") or ""
    m = re.search(r"filename\*=UTF-8''([^;]+)", cd, re.I) or re.search(r'filename="?([^";]+)"?', cd, re.I)
    name = unquote(m.group(1)) if m else unquote(urlparse(url).path.rsplit("/", 1)[-1])
    name = re.sub(r"[\\/:*?\"<>|\r\n]+", "_", name).strip(" .") or "download"
    return name[:150]


async def fetch(url: str, max_bytes: int) -> tuple[bytes, str, str]:
    """Download a public file → (bytes, filename, content type)."""
    url = direct_link((url or "").strip())
    for _ in range(MAX_REDIRECTS + 1):
        parts = urlparse(url)
        if parts.scheme not in ("http", "https"):
            raise ImportError_("Only http:// and https:// links can be imported.")
        await _check_host(parts.hostname or "")
        async with httpx.AsyncClient(timeout=httpx.Timeout(30.0), follow_redirects=False) as client:
            async with client.stream("GET", url, headers={"User-Agent": "Mozilla/5.0 (file-import)"}) as resp:
                # The address really connected to must also be public.
                stream = resp.extensions.get("network_stream")
                peer = stream.get_extra_info("server_addr") if stream else None
                if peer and not _public_ip(str(peer[0])):
                    raise ImportError_("That address isn't allowed.", 403)
                if resp.status_code in (301, 302, 303, 307, 308) and resp.headers.get("location"):
                    url = urljoin(url, resp.headers["location"])
                    continue
                if resp.status_code >= 400:
                    raise ImportError_(f"The website answered with an error ({resp.status_code}).", 502)
                declared = int(resp.headers.get("content-length") or 0)
                if declared > max_bytes:
                    raise ImportError_(f"That file is larger than your plan's {max_bytes // (1024 * 1024)} MB limit.", 413)
                chunks: list[bytes] = []
                size = 0
                async for chunk in resp.aiter_bytes():
                    size += len(chunk)
                    if size > max_bytes:
                        raise ImportError_(f"That file is larger than your plan's {max_bytes // (1024 * 1024)} MB limit.", 413)
                    chunks.append(chunk)
                ctype = (resp.headers.get("content-type") or "application/octet-stream").split(";")[0].strip()
                if ctype == "text/html":
                    raise ImportError_(
                        "That link opens a web page, not a file. Use a direct download link (or a public "
                        "Google Drive / Dropbox share link).", 415,
                    )
                return b"".join(chunks), _filename(resp, url), ctype
    raise ImportError_("That link redirects too many times.")
