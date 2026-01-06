"""Video reference parsing and validation."""

from typing import Dict
import re


def parse_video_ref(video_ref: str) -> Dict[str, str]:
    """
    Parse a video reference string into container and blob name.
    
    Supports formats:
    - "container/blob" - simple format
    - "container/path/to/blob.mp4" - nested path
    - Full URL format extraction
    
    Args:
        video_ref: Video reference string
    
    Returns:
        Dict with 'container' and 'blob' keys
    
    Raises:
        ValueError: If video_ref format is invalid
    """
    if not video_ref:
        raise ValueError("Video reference cannot be empty")
    
    # Handle full URL format
    if video_ref.startswith('https://'):
        # Extract path from URL like: https://account.blob.core.windows.net/container/blob
        match = re.search(r'blob\.core\.windows\.net/([^/]+)/(.+?)(\?|$)', video_ref)
        if match:
            return {
                'container': match.group(1),
                'blob': match.group(2)
            }
        raise ValueError("Invalid blob URL format")
    
    # Handle simple "container/blob" format
    parts = video_ref.split('/', 1)
    if len(parts) != 2 or not parts[0] or not parts[1]:
        raise ValueError("Video reference must be in 'container/blob' format")
    
    return {
        'container': parts[0],
        'blob': parts[1]
    }


def validate_video_ref(video_ref: str) -> bool:
    """
    Validate a video reference string.
    
    Args:
        video_ref: Video reference to validate
    
    Returns:
        True if valid, False otherwise
    """
    try:
        parse_video_ref(video_ref)
        return True
    except ValueError:
        return False
