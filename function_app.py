"""Azure Functions app for Video Access Approval Workflow."""

import json
import logging
import azure.functions as func

from shared.id import generate_id
from shared.token import sign_approval_token, verify_approval_token
from shared.email import send_email
from shared.request_store import create_request, get_request, set_decision
from shared.sas import generate_sas_url
from shared.video import parse_video_ref
from shared.env import get_env

app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)


@app.route(route="chatRequest", methods=["POST"])
def chat_request(req: func.HttpRequest) -> func.HttpResponse:
    """
    Handle video access request from user.
    
    Expected JSON body:
    {
        "userEmail": "user@example.com",
        "adminEmail": "admin@example.com",
        "videoRef": "container/video.mp4"
    }
    
    Returns:
    {
        "requestId": "uuid",
        "message": "Request submitted..."
    }
    """
    logging.info("Processing chat request for video access")
    
    try:
        body = req.get_json()
    except ValueError:
        return func.HttpResponse(
            json.dumps({"error": "Invalid JSON body"}),
            status_code=400,
            mimetype="application/json"
        )
    
    user_email = body.get('userEmail')
    admin_email = body.get('adminEmail')
    video_ref = body.get('videoRef')
    
    if not user_email or not admin_email or not video_ref:
        return func.HttpResponse(
            json.dumps({"error": "Missing required fields: userEmail, adminEmail, videoRef"}),
            status_code=400,
            mimetype="application/json"
        )
    
    # Generate request ID and create request
    request_id = generate_id()
    create_request(request_id, user_email, admin_email, video_ref)
    
    # Generate approval/deny tokens
    approve_token = sign_approval_token(request_id, 'approve')
    deny_token = sign_approval_token(request_id, 'deny')
    
    # Build approval URLs
    base_url = get_env('FUNCTION_APP_URL', req.url.rsplit('/', 1)[0])
    approve_url = f"{base_url}/decideRequest?token={approve_token}"
    deny_url = f"{base_url}/decideRequest?token={deny_token}"
    
    # Send email to admin
    email_body = f"""Video Access Request

User {user_email} is requesting access to video: {video_ref}

To APPROVE this request, click:
{approve_url}

To DENY this request, click:
{deny_url}

This link expires in 24 hours.
"""
    
    send_email(admin_email, f"Video Access Request from {user_email}", email_body)
    
    return func.HttpResponse(
        json.dumps({
            "requestId": request_id,
            "message": f"Request submitted. Admin {admin_email} will be notified."
        }),
        status_code=200,
        mimetype="application/json"
    )


@app.route(route="decideRequest", methods=["GET"])
def decide_request(req: func.HttpRequest) -> func.HttpResponse:
    """
    Handle admin decision (approve/deny) via token link.
    
    Query parameters:
    - token: The HMAC-signed approval token
    
    Returns HTML response with decision result.
    """
    logging.info("Processing decision request")
    
    token = req.params.get('token')
    if not token:
        return func.HttpResponse(
            "<html><body><h1>Error</h1><p>Missing token parameter</p></body></html>",
            status_code=400,
            mimetype="text/html"
        )
    
    # Verify token
    result = verify_approval_token(token)
    if not result['ok']:
        reason = result.get('reason', 'unknown')
        return func.HttpResponse(
            f"<html><body><h1>Error</h1><p>Invalid token: {reason}</p></body></html>",
            status_code=400,
            mimetype="text/html"
        )
    
    data = result['data']
    request_id = data['requestId']
    decision = data['decision']
    
    # Get the request
    request = get_request(request_id)
    if not request:
        return func.HttpResponse(
            "<html><body><h1>Error</h1><p>Request not found</p></body></html>",
            status_code=404,
            mimetype="text/html"
        )
    
    if request['status'] != 'pending':
        return func.HttpResponse(
            f"<html><body><h1>Already Decided</h1><p>This request was already {request['status']}</p></body></html>",
            status_code=400,
            mimetype="text/html"
        )
    
    # Process decision
    sas_url = None
    if decision == 'approve':
        try:
            video_info = parse_video_ref(request['videoRef'])
            sas_url = generate_sas_url(video_info['container'], video_info['blob'])
        except Exception as e:
            logging.error(f"Error generating SAS URL: {e}")
            return func.HttpResponse(
                f"<html><body><h1>Error</h1><p>Failed to generate access URL: {e}</p></body></html>",
                status_code=500,
                mimetype="text/html"
            )
    
    # Update request status
    status = 'approved' if decision == 'approve' else 'denied'
    set_decision(request_id, status, sas_url)
    
    # Notify user
    if decision == 'approve':
        email_body = f"""Your video access request has been APPROVED!

Video: {request['videoRef']}

You can check your request status at:
{get_env('FUNCTION_APP_URL', req.url.rsplit('/', 1)[0])}/getRequest?id={request_id}
"""
    else:
        email_body = f"""Your video access request has been DENIED.

Video: {request['videoRef']}

Please contact your administrator if you believe this is an error.
"""
    
    send_email(request['userEmail'], f"Video Access Request {status.upper()}", email_body)
    
    # Return HTML response
    if decision == 'approve':
        html = f"""<html><body>
<h1>Request Approved</h1>
<p>The video access request from {request['userEmail']} has been approved.</p>
<p>They will receive an email with access instructions.</p>
</body></html>"""
    else:
        html = f"""<html><body>
<h1>Request Denied</h1>
<p>The video access request from {request['userEmail']} has been denied.</p>
<p>They will be notified via email.</p>
</body></html>"""
    
    return func.HttpResponse(html, status_code=200, mimetype="text/html")


@app.route(route="getRequest", methods=["GET"])
def get_request_status(req: func.HttpRequest) -> func.HttpResponse:
    """
    Get the status of a request.
    
    Query parameters:
    - id: The request ID
    
    Returns JSON with request status and SAS URL if approved.
    """
    logging.info("Processing get request status")
    
    request_id = req.params.get('id')
    if not request_id:
        return func.HttpResponse(
            json.dumps({"error": "Missing id parameter"}),
            status_code=400,
            mimetype="application/json"
        )
    
    request = get_request(request_id)
    if not request:
        return func.HttpResponse(
            json.dumps({"error": "Request not found"}),
            status_code=404,
            mimetype="application/json"
        )
    
    # Build response (exclude internal fields)
    response = {
        "id": request['id'],
        "status": request['status'],
        "videoRef": request['videoRef'],
        "createdAt": request['createdAt'],
        "decidedAt": request['decidedAt']
    }
    
    # Include SAS URL only if approved
    if request['status'] == 'approved' and request.get('sasUrl'):
        response['sasUrl'] = request['sasUrl']
    
    return func.HttpResponse(
        json.dumps(response),
        status_code=200,
        mimetype="application/json"
    )
