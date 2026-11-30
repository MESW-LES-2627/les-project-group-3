class InvalidMessage(ValueError):
    """A message breaks one of its own rules: blank or too long."""


class InvalidFile(ValueError):
    """A file that cannot go in a conversation: empty, too big, or not a photo or
    a PDF."""
