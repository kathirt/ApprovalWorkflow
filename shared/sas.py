"""SAS URL generation for Azure Blob Storage."""

from datetime import datetime, timedelta
from azure.storage.blob import BlobServiceClient, BlobSasPermissions, generate_blob_sas
from azure.identity import DefaultAzureCredential

from .env import get_env, require_env


def generate_sas_url(container: str, blob: str, expires_in_hours: int = 1) -> str:
    """
    Generate a SAS URL for a blob using identity-based authentication.
    
    This uses User Delegation SAS which works with identity-based storage
    connections (required when shared key access is disabled).
    
    Args:
        container: Blob container name
        blob: Blob name
        expires_in_hours: How long the SAS URL should be valid
    
    Returns:
        The full SAS URL for accessing the blob
    """
    account_name = require_env('BLOB_STORAGE_ACCOUNT_NAME')
    
    # Use DefaultAzureCredential for identity-based auth
    credential = DefaultAzureCredential()
    
    # Create blob service client
    account_url = f"https://{account_name}.blob.core.windows.net"
    blob_service_client = BlobServiceClient(account_url, credential=credential)
    
    # Get user delegation key (required for identity-based SAS)
    start_time = datetime.utcnow()
    expiry_time = start_time + timedelta(hours=expires_in_hours)
    
    user_delegation_key = blob_service_client.get_user_delegation_key(
        key_start_time=start_time,
        key_expiry_time=expiry_time
    )
    
    # Generate the SAS token
    sas_token = generate_blob_sas(
        account_name=account_name,
        container_name=container,
        blob_name=blob,
        user_delegation_key=user_delegation_key,
        permission=BlobSasPermissions(read=True),
        expiry=expiry_time,
        start=start_time
    )
    
    # Construct full URL
    sas_url = f"{account_url}/{container}/{blob}?{sas_token}"
    
    return sas_url
