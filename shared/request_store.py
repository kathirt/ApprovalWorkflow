"""In-memory request store for approval requests."""

from typing import Dict, Optional, Any
from datetime import datetime

# In-memory store (replace with Azure Table Storage or Cosmos DB for production)
_store: Dict[str, Dict[str, Any]] = {}


def create_request(request_id: str, user_email: str, admin_email: str, video_ref: str) -> Dict[str, Any]:
    """
    Create a new approval request.
    
    Args:
        request_id: Unique request identifier
        user_email: Email of the user requesting access
        admin_email: Email of the admin who will approve/deny
        video_ref: Reference to the video being requested
    
    Returns:
        The created request object
    """
    request = {
        'id': request_id,
        'userEmail': user_email,
        'adminEmail': admin_email,
        'videoRef': video_ref,
        'status': 'pending',
        'createdAt': datetime.utcnow().isoformat() + 'Z',
        'decidedAt': None,
        'sasUrl': None
    }
    _store[request_id] = request
    return request


def get_request(request_id: str) -> Optional[Dict[str, Any]]:
    """
    Get a request by ID.
    
    Args:
        request_id: The request ID to look up
    
    Returns:
        The request object or None if not found
    """
    return _store.get(request_id)


def update_request(request_id: str, updates: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """
    Update a request with new values.
    
    Args:
        request_id: The request ID to update
        updates: Dictionary of fields to update
    
    Returns:
        The updated request object or None if not found
    """
    request = _store.get(request_id)
    if not request:
        return None
    
    request.update(updates)
    return request


def set_decision(request_id: str, status: str, sas_url: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """
    Set the decision for a request.
    
    Args:
        request_id: The request ID
        status: 'approved' or 'denied'
        sas_url: SAS URL for approved requests
    
    Returns:
        The updated request object or None if not found
    """
    return update_request(request_id, {
        'status': status,
        'decidedAt': datetime.utcnow().isoformat() + 'Z',
        'sasUrl': sas_url
    })
