# Approval Workflow POC (Azure)

A proof-of-concept for video access approval workflow using Azure services.

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   Teams Bot     │────▶│   Logic App     │────▶│ Azure Functions │
│  (User Request) │     │ (Orchestration) │     │   (Backend)     │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                                        │
                                                        ▼
                                               ┌─────────────────┐
                                               │  Blob Storage   │
                                               │  (SAS URLs)     │
                                               └─────────────────┘
```

## Workflow

1. **User** sends a message to the Teams Bot requesting access to a video (e.g., "request video videos/sample.mp4")
2. **Teams Bot** calls the **Logic App** HTTP trigger with user details
3. **Logic App** orchestrates the workflow by calling Azure Functions:
   - Calls `POST /api/chat/request` to create an access request
   - Sends email to admin with **Approve/Deny** links
4. **Admin** clicks the approval link in the email
5. **Azure Function** (`/api/chat/decide`) processes the decision
6. If approved, a **time-limited SAS URL** is generated for the blob and sent to the user

## Components

### Azure Functions (Node.js v4)
Backend API for request management:
- `POST /api/chat/request` - Create a new access request
- `GET /api/chat/decide?requestId=...&decision=approve|deny&token=...` - Process admin decision
- `GET /api/chat/requests/{requestId}` - Check request status

### Logic App (Consumption)
Orchestration workflow:
- HTTP trigger receives requests from the Teams Bot
- Calls Azure Functions to process the request
- Returns response back to the bot

### Teams Bot (Bot Framework)
User interface for requesting video access:
- Handles `request video <path>` commands
- Sends Adaptive Cards for rich UI
- Calls Logic App trigger URL for orchestration

### Azure Blob Storage
- Stores videos/files for controlled access
- Generates time-limited SAS URLs for approved requests

## Endpoints

### Azure Functions
- `POST /api/chat/request`
  - Body: `{ "userEmail": "user@contoso.com", "video": "container/blob.mp4" }`
  - Returns: `202` + `{ requestId, status, adminApprovalLinks }`

- `GET /api/chat/decide?requestId=...&decision=approve|deny&token=...`
  - Called from the admin email links

- `GET /api/chat/requests/{requestId}`
  - Read status (and SAS URL when approved)

### Logic App
- `POST <logic-app-trigger-url>`
  - Body: `{ "userEmail": "...", "video": "...", "userName": "..." }`
  - Returns: `202` + Function response

### Teams Bot
- `POST /api/messages` - Bot Framework messaging endpoint

## Local Development

### Prerequisites
- Node.js 18+
- Azure Functions Core Tools (`func`)
- Optional for SAS URLs: Azurite (or a real Storage account)

### Setup
1. Create `local.settings.json` from `local.settings.json.example`
2. Install dependencies:

```powershell
npm install
cd bot && npm install
```

### Start Functions Locally

```powershell
npm run start
```

### Demo the Workflow

```powershell
.\scripts\demo.ps1
```

## Deploy to Azure (azd)

### Prerequisites
- Azure CLI (`az`) logged in
- Azure Developer CLI (`azd`)

### Deploy

```powershell
# Create/select an azd environment
azd env new awpoc

# Required parameters
azd env set namePrefix awpoc
azd env set adminEmail admin@contoso.com
azd env set approvalSigningKey dev-only-change-me --secret

# Optional parameters
azd env set sasTtlMinutes 30
azd env set emailMode console

# For Teams Bot (optional - requires Azure AD App Registration)
# azd env set botAppId <your-bot-app-id>
# azd env set botAppPassword <your-bot-app-secret> --secret

# Provision infrastructure + deploy code
azd up
```

### Deployed Resources

| Resource | Description |
|----------|-------------|
| `{prefix}-func` | Azure Functions (Linux, Node.js 20) |
| `{prefix}-logic` | Logic App (Consumption tier) |
| `{prefix}-bot-app` | App Service for Teams Bot (if botAppId set) |
| `{prefix}-bot` | Azure Bot Service (if botAppId set) |
| `{prefix}st` | Storage Account |
| `{prefix}-ai` | Application Insights |
| `{prefix}-plan` | App Service Plan (Premium EP1) |

### After Deployment

1. **Function App URL**: `https://{prefix}-func.azurewebsites.net`
2. **Logic App Trigger URL**: Available in Azure Portal or via `azd show`
3. **Bot Endpoint**: `https://{prefix}-bot-app.azurewebsites.net/api/messages`

### Teams Bot Setup (Optional)

1. Create an Azure AD App Registration:
   - Go to Azure Portal > App Registrations > New Registration
   - Name: "Video Access Bot"
   - Account type: Multi-tenant
   - Create a client secret

2. Set the bot credentials:
   ```powershell
   azd env set botAppId <app-id>
   azd env set botAppPassword <client-secret> --secret
   azd up
   ```

3. Create Teams App Manifest:
   - Update `bot/manifest/manifest.json` with your bot ID
   - Create icons (color.png 192x192, outline.png 32x32)
   - Zip and upload to Teams Admin Center or sideload

## Configuration

### Email
Default `EMAIL_MODE=console` prints emails to the Functions logs.

For SendGrid:
- Set `EMAIL_MODE=sendgrid`
- Set `SENDGRID_API_KEY` and `SENDGRID_FROM`
- Install: `npm install @sendgrid/mail`

### Blob SAS Generation
The POC supports two modes:
- **Connection String**: Set `BLOB_CONNECTION_STRING` (uses shared key SAS)
- **Managed Identity**: Set `BLOB_STORAGE_ACCOUNT_NAME` (uses user delegation SAS)

For local development, use Azurite with `UseDevelopmentStorage=true`.

## Project Structure

```
├── src/
│   ├── functions/          # Azure Function handlers
│   │   ├── chatRequest.js  # POST /api/chat/request
│   │   ├── decideRequest.js # GET /api/chat/decide
│   │   └── getRequest.js   # GET /api/chat/requests/{id}
│   ├── shared/             # Shared utilities
│   │   ├── email.js        # Email sending (console/SendGrid)
│   │   ├── requestStore.js # Request storage (in-memory/file)
│   │   ├── sas.js          # SAS URL generation
│   │   └── token.js        # HMAC token signing
│   └── index.js            # Function registration
├── bot/
│   ├── approvalBot.js      # Teams bot logic
│   ├── index.js            # Restify server
│   └── manifest/           # Teams app manifest
├── infra/
│   ├── main.bicep          # Azure infrastructure
│   └── main.parameters.json
├── azure.yaml              # Azure Developer CLI config
├── host.json               # Functions host config
└── package.json
```

## Next Steps / Production Hardening

- [ ] Replace in-memory store with Azure Table Storage or Cosmos DB
- [ ] Use Managed Identity + user delegation SAS (avoid shared keys)
- [ ] Store secrets in Azure Key Vault
- [ ] Add Microsoft Graph integration for resolving user emails
- [ ] Implement proactive messaging to notify users of approval status
- [ ] Add logging and monitoring with Application Insights
- [ ] Consider using Logic Apps "Approvals" connector for richer approval UX
