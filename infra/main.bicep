@description('Location for all resources.')
param location string = resourceGroup().location

@description('Name prefix used for resources. Must be globally unique for Storage/Function.')
param namePrefix string

@description('Admin email address that receives approval links.')
param adminEmail string

@description('Signing key used to sign approval links (POC). Use Key Vault in production.')
@secure()
param approvalSigningKey string

@description('SAS time-to-live in minutes.')
param sasTtlMinutes int = 30

@description('Email mode: console (default) or sendgrid.')
param emailMode string = 'console'

@description('SendGrid API key (required only if emailMode=sendgrid).')
@secure()
param sendgridApiKey string = ''

@description('SendGrid from address (required only if emailMode=sendgrid).')
param sendgridFrom string = ''

@description('Microsoft App ID for the Teams bot (from Azure AD app registration).')
param botAppId string = ''

@description('Microsoft App Password for the Teams bot.')
@secure()
param botAppPassword string = ''

var storageName = toLower(replace('${namePrefix}st', '-', ''))
var functionName = '${namePrefix}-func'
var planName = '${namePrefix}-plan'
var aiName = '${namePrefix}-ai'
var logicAppName = '${namePrefix}-logic'
var botAppName = '${namePrefix}-bot-app'
var botPlanName = '${namePrefix}-bot-plan'
var botServiceName = '${namePrefix}-bot'

resource storage 'Microsoft.Storage/storageAccounts@2023-01-01' = {
  name: storageName
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    minimumTlsVersion: 'TLS1_2'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: true
  }
}

resource ai 'Microsoft.Insights/components@2020-02-02' = {
  name: aiName
  location: location
  kind: 'web'
  properties: {
    Application_Type: 'web'
  }
}

resource plan 'Microsoft.Web/serverfarms@2022-09-01' = {
  name: planName
  location: location
  sku: {
    name: 'EP1'
    tier: 'ElasticPremium'
    family: 'EP'
  }
  kind: 'linux'
  properties: {
    reserved: true
    maximumElasticWorkerCount: 1
  }
}

var storageKeys = listKeys(storage.id, storage.apiVersion)
var storageConnectionString = 'DefaultEndpointsProtocol=https;AccountName=${storage.name};AccountKey=${storageKeys.keys[0].value};EndpointSuffix=${environment().suffixes.storage}'

// Role definition IDs
var storageBlobDataOwnerRoleId = 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b'
var storageQueueDataContributorRoleId = '974c5e8b-45b9-4653-ba55-5f855dd0fb88'
var storageTableDataContributorRoleId = '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3'

resource func 'Microsoft.Web/sites@2022-09-01' = {
  name: functionName
  location: location
  kind: 'functionapp,linux'
  tags: {
    'azd-service-name': 'api'
  }
  identity: {
    type: 'SystemAssigned'
  }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    reserved: true
    siteConfig: {
      linuxFxVersion: 'Python|3.11'
      ftpsState: 'Disabled'
      minTlsVersion: '1.2'
      appSettings: [
        {
          name: 'FUNCTIONS_EXTENSION_VERSION'
          value: '~4'
        }
        {
          name: 'FUNCTIONS_WORKER_RUNTIME'
          value: 'python'
        }
        {
          name: 'AzureWebJobsStorage__accountName'
          value: storage.name
        }
        {
          name: 'BLOB_STORAGE_ACCOUNT_NAME'
          value: storage.name
        }
        {
          name: 'APPLICATIONINSIGHTS_CONNECTION_STRING'
          value: ai.properties.ConnectionString
        }
        {
          name: 'ADMIN_EMAIL'
          value: adminEmail
        }
        {
          name: 'APPROVAL_SIGNING_KEY'
          value: approvalSigningKey
        }
        {
          name: 'SAS_TTL_MINUTES'
          value: string(sasTtlMinutes)
        }
        {
          name: 'EMAIL_MODE'
          value: emailMode
        }
        {
          name: 'SENDGRID_API_KEY'
          value: sendgridApiKey
        }
        {
          name: 'SENDGRID_FROM'
          value: sendgridFrom
        }
        {
          name: 'INCLUDE_APPROVAL_LINKS_IN_RESPONSE'
          value: 'true'
        }
      ]
    }
  }
}

// Role assignments for Function App managed identity
resource storageBlobDataOwnerRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, func.id, storageBlobDataOwnerRoleId)
  scope: storage
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', storageBlobDataOwnerRoleId)
    principalId: func.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

resource storageQueueDataContributorRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, func.id, storageQueueDataContributorRoleId)
  scope: storage
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', storageQueueDataContributorRoleId)
    principalId: func.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

resource storageTableDataContributorRole 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, func.id, storageTableDataContributorRoleId)
  scope: storage
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', storageTableDataContributorRoleId)
    principalId: func.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

output functionAppName string = func.name
output functionDefaultHostName string = func.properties.defaultHostName
output storageAccountName string = storage.name
output appInsightsName string = ai.name
output logicAppName string = logicApp.name
output logicAppTriggerEndpoint string = listCallbackUrl('${logicApp.id}/triggers/When_a_HTTP_request_is_received', '2019-05-01').value
output botAppEndpoint string = !empty(botAppId) ? 'https://${botWebApp.properties.defaultHostName}/api/messages' : ''

// =====================================================
// Logic App for Orchestration
// =====================================================
resource logicApp 'Microsoft.Logic/workflows@2019-05-01' = {
  name: logicAppName
  location: location
  properties: {
    state: 'Enabled'
    definition: {
      '$schema': 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#'
      contentVersion: '1.0.0.0'
      parameters: {}
      triggers: {
        'When_a_HTTP_request_is_received': {
          type: 'Request'
          kind: 'Http'
          inputs: {
            schema: {
              type: 'object'
              properties: {
                userEmail: {
                  type: 'string'
                }
                video: {
                  type: 'string'
                }
                userName: {
                  type: 'string'
                }
                conversationReference: {
                  type: 'object'
                }
              }
              required: [
                'userEmail'
                'video'
              ]
            }
          }
        }
      }
      actions: {
        'Call_CreateRequest_Function': {
          type: 'Http'
          runAfter: {}
          inputs: {
            method: 'POST'
            uri: 'https://${func.properties.defaultHostName}/api/chat/request'
            headers: {
              'Content-Type': 'application/json'
            }
            body: {
              userEmail: '@triggerBody()?[\'userEmail\']'
              video: '@triggerBody()?[\'video\']'
            }
          }
        }
        'Response': {
          type: 'Response'
          runAfter: {
            'Call_CreateRequest_Function': [
              'Succeeded'
            ]
          }
          inputs: {
            statusCode: 202
            body: '@body(\'Call_CreateRequest_Function\')'
            headers: {
              'Content-Type': 'application/json'
            }
          }
        }
      }
      outputs: {}
    }
  }
}

// =====================================================
// Bot App Service Plan (Linux)
// =====================================================
resource botPlan 'Microsoft.Web/serverfarms@2022-09-01' = if (!empty(botAppId)) {
  name: botPlanName
  location: location
  sku: {
    name: 'B1'
    tier: 'Basic'
  }
  kind: 'linux'
  properties: {
    reserved: true
  }
}

// =====================================================
// Bot Web App
// =====================================================
resource botWebApp 'Microsoft.Web/sites@2022-09-01' = if (!empty(botAppId)) {
  name: botAppName
  location: location
  kind: 'app,linux'
  tags: {
    'azd-service-name': 'bot'
  }
  properties: {
    serverFarmId: botPlan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|20-lts'
      appCommandLine: 'node index.js'
      appSettings: [
        {
          name: 'BOT_ID'
          value: botAppId
        }
        {
          name: 'BOT_PASSWORD'
          value: botAppPassword
        }
        {
          name: 'LOGIC_APP_TRIGGER_URL'
          value: listCallbackUrl('${logicApp.id}/triggers/When_a_HTTP_request_is_received', '2019-05-01').value
        }
        {
          name: 'FUNCTION_APP_URL'
          value: 'https://${func.properties.defaultHostName}'
        }
        {
          name: 'WEBSITE_NODE_DEFAULT_VERSION'
          value: '~20'
        }
      ]
    }
  }
}

// =====================================================
// Azure Bot Service
// =====================================================
resource botService 'Microsoft.BotService/botServices@2022-09-15' = if (!empty(botAppId)) {
  name: botServiceName
  location: 'global'
  kind: 'azurebot'
  sku: {
    name: 'F0'
  }
  properties: {
    displayName: 'Video Access Bot'
    endpoint: 'https://${botWebApp.properties.defaultHostName}/api/messages'
    msaAppId: botAppId
    msaAppType: 'MultiTenant'
  }
}

// =====================================================
// Teams Channel for Bot
// =====================================================
resource teamsChannel 'Microsoft.BotService/botServices/channels@2022-09-15' = if (!empty(botAppId)) {
  parent: botService
  name: 'MsTeamsChannel'
  location: 'global'
  properties: {
    channelName: 'MsTeamsChannel'
  }
}
