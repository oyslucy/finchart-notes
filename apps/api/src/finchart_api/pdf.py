import io

from pypdf import PdfReader, PdfWriter
from pypdf.errors import PdfReadError


class InvalidPdfError(ValueError):
    pass


def pdf_page_count(data: bytes) -> int:
    """Reads only the page tree; nothing is rendered, so it stays light on the 1 GB VM."""
    if not data.startswith(b"%PDF-"):
        raise InvalidPdfError("not a pdf")
    try:
        reader = PdfReader(io.BytesIO(data))
        encrypted = reader.is_encrypted
        pages = 0 if encrypted else len(reader.pages)
    except (PdfReadError, ValueError, KeyError, TypeError) as exc:
        raise InvalidPdfError("unreadable") from exc
    if encrypted:
        raise InvalidPdfError("encrypted")
    return pages


class PdfPages:
    """One-page PDFs cut from a document on demand, so only a few sit in memory at once."""

    def __init__(self, data: bytes) -> None:
        try:
            self._reader = PdfReader(io.BytesIO(data))
            self.count = len(self._reader.pages)
        except (PdfReadError, ValueError, KeyError, TypeError) as exc:
            raise InvalidPdfError("unreadable") from exc
        if self.count == 0:
            raise InvalidPdfError("no pages")

    def page(self, index: int) -> bytes:
        writer = PdfWriter()
        writer.add_page(self._reader.pages[index])
        buf = io.BytesIO()
        writer.write(buf)
        return buf.getvalue()
