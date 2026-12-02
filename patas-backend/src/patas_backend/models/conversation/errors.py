class InvalidMessage(ValueError):
    """A message breaks one of its own rules: blank or too long."""


class InvalidFile(ValueError):
    """A file that cannot go in a conversation: empty, too big, or not a photo or
    a PDF."""


class FilesClosed(Exception):
    """The request ended without an adoption: its files no longer open (US-22,
    rule b). The text of the conversation still reads."""


class InvalidLogEntry(ValueError):
    """A log entry breaks one of its own rules: blank or too long."""
