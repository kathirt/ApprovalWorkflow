# Approval Workflow POC (Azure)

POC workflow:
1) User sends a “chat” request for a video stored in Azure Blob Storage
2) System emails an admin with **Approve/Deny** links
3) If approved, the user receives a **time-limited SAS URL** for the blob

This repo is intentionally minimal: it uses **Azure Functions (Node.js v4 programming model)** and a small file-based request store for local runs.

## Endpoints

- `POST /api/chat/request`
  - Body: `{ "userEmail": "user@contoso.com", "video": "container/blob.mp4" }`
  - Returns: `202` + `{ requestId, status, adminApprovalLinks }` (links included by default for easy demos)

- `GET /api/chat/decide?requestId=...&decision=approve|deny&token=...`
  - Called from the admin email links

- `GET /api/chat/requests/{requestId}`
  - Read status (and SAS URL when approved)

## Local run

### Prereqs
- Node.js 18+
- Azure Functions Core Tools (`func`)
- Optional for SAS URLs: Azurite (or a real Storage account)

### Setup
1) Copy settings:
   - Create `local.settings.json` from `local.settings.json.example`
2) Install deps:

```powershell
cd c:\Workshop\Demos\ApprovalWorkflow
npm install
```

### Start Functions

```powershell
npm run start
```

### Demo the workflow

```powershell
.\scripts\demo.ps1
```

## Deploy to Azure (azd)

### Prereqs
- Azure CLI (`az`) logged in
- Azure Developer CLI (`azd`)

### Deploy

```powershell
cd C:\Workshop\Demos\ApprovalWorkflow

# Create/select an azd environment (you'll be prompted for subscription + location)
azd env new

# Required Bicep parameters (match `infra/main.bicep` param names)
azd env set namePrefix awpoc
azd env set adminEmail admin@contoso.com
azd env set approvalSigningKey dev-only-change-me --secret

# Optional
azd env set sasTtlMinutes 30
azd env set emailMode console

# Provision + deploy
azd up
```

### After deploy
- The deployed base URL is the Function App host from `azd up` outputs (or run `azd show`).
- Your endpoints will be:
  - `https://<function-host>/api/chat/request`
  - `https://<function-host>/api/chat/decide?...`
  - `https://<function-host>/api/chat/requests/{requestId}`

### Notes
- Default `emailMode=console` writes “emails” to Function logs. For real email, set `emailMode=sendgrid` plus `sendgridApiKey` (secret) and `sendgridFrom`.
- This POC uses a shared-key SAS; for production, prefer Managed Identity + user delegation SAS and store secrets in Key Vault.

## Email

Default `EMAIL_MODE=console` prints emails to the Functions logs.

Optional SendGrid mode:
- Set `EMAIL_MODE=sendgrid`, `SENDGRID_API_KEY`, `SENDGRID_FROM`
- Install:

```powershell
npm install @sendgrid/mail
```

## Blob SAS generation

Set one of:
- `BLOB_CONNECTION_STRING` (recommended)
- or rely on `AzureWebJobsStorage`

For local, you can use Azurite connection strings (example file uses `UseDevelopmentStorage=true`).

## Notes / Next hardening steps
- Replace the file store with Azure Table Storage or Cosmos DB.
- Replace email approval links with M365 Actionable Messages or Logic Apps “Approvals”.
- Use Managed Identity + user delegation SAS (avoid shared keys) in production.
