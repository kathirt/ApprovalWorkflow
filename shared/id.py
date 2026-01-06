"""ID generation utilities."""

import uuid


def generate_id() -> str:
    """Generate a unique request ID."""
    return str(uuid.uuid4())
