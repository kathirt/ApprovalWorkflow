"""HMAC token signing and verification for approval links."""

import hmac
import hashlib
import base64
import json
import time
from typing import Optional, Dict, Any

from .env import get_env


def _get_signing_key() -> bytes:
    """Get the HMAC signing key from environment."""
    key = get_env('APPROVAL_SIGNING_KEY', 'dev-only-change-me')
    return key.encode('utf-8')


def sign_approval_token(request_id: str, decision: str, ttl_ms: int = 24 * 60 * 60 * 1000) -> str:
    """
    Create an HMAC-signed token for approval links.
    
    Args:
        request_id: The request ID
        decision: 'approve' or 'deny'
        ttl_ms: Token time-to-live in milliseconds (default 24 hours)
    
    Returns:
        Base64-encoded token string: {payload}.{signature}
    """
    exp = int(time.time() * 1000) + ttl_ms
    payload = {
        'requestId': request_id,
        'decision': decision,
        'exp': exp
    }
    
    payload_json = json.dumps(payload, separators=(',', ':'))
    payload_b64 = base64.urlsafe_b64encode(payload_json.encode('utf-8')).decode('utf-8').rstrip('=')
    
    signature = hmac.new(
        _get_signing_key(),
        payload_json.encode('utf-8'),
        hashlib.sha256
    ).digest()
    signature_b64 = base64.urlsafe_b64encode(signature).decode('utf-8').rstrip('=')
    
    return f"{payload_b64}.{signature_b64}"


def verify_approval_token(token: str) -> Dict[str, Any]:
    """
    Verify and decode an approval token.
    
    Args:
        token: The token string from sign_approval_token
    
    Returns:
        Dict with 'ok' boolean and either 'data' or 'reason'
    """
    try:
        parts = token.split('.')
        if len(parts) != 2:
            return {'ok': False, 'reason': 'invalid_format'}
        
        payload_b64, signature_b64 = parts
        
        # Add padding back for base64 decoding
        payload_b64_padded = payload_b64 + '=' * (4 - len(payload_b64) % 4)
        payload_json = base64.urlsafe_b64decode(payload_b64_padded).decode('utf-8')
        payload = json.loads(payload_json)
        
        # Verify signature
        expected_signature = hmac.new(
            _get_signing_key(),
            payload_json.encode('utf-8'),
            hashlib.sha256
        ).digest()
        expected_signature_b64 = base64.urlsafe_b64encode(expected_signature).decode('utf-8').rstrip('=')
        
        if not hmac.compare_digest(signature_b64, expected_signature_b64):
            return {'ok': False, 'reason': 'invalid_signature'}
        
        # Check expiration
        exp = payload.get('exp', 0)
        if int(time.time() * 1000) > exp:
            return {'ok': False, 'reason': 'expired'}
        
        return {'ok': True, 'data': payload}
    
    except Exception as e:
        return {'ok': False, 'reason': f'decode_error: {str(e)}'}
