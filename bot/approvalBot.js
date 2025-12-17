const { ActivityHandler, MessageFactory, CardFactory } = require('botbuilder');

class ApprovalBot extends ActivityHandler {
  constructor() {
    super();

    this.onMessage(async (context, next) => {
      const text = (context.activity.text || '').trim().toLowerCase();
      
      // Get user email - prefer AAD email, fallback to UPN or name
      let userEmail = context.activity.from.aadObjectId
        ? `${context.activity.from.name}@contoso.com` // In production, resolve via Graph API
        : context.activity.from.id;
      
      // If activity has channelData with user email (Teams)
      if (context.activity.channelData?.tenant?.id) {
        // In Teams, we can get email from the activity
        userEmail = context.activity.from.email || 
                    context.activity.from.userPrincipalName || 
                    userEmail;
      }

      // Handle Adaptive Card submit actions
      if (context.activity.value) {
        const action = context.activity.value.action;
        if (action === 'requestVideo') {
          const video = context.activity.value.video || context.activity.value.videoInput;
          if (video) {
            await this.handleVideoRequest(context, userEmail, video);
          } else {
            await context.sendActivity('Please enter a video path.');
          }
          await next();
          return;
        }
      }

      // Check for "request video <container/blob>" pattern
      const requestMatch = text.match(/request\s+(?:video\s+)?(.+)/i);
      
      if (requestMatch) {
        const videoRef = requestMatch[1].trim();
        await this.handleVideoRequest(context, userEmail, videoRef);
      } else if (text === 'help' || text === 'hi' || text === 'hello' || text === '') {
        await this.sendWelcomeCard(context);
      } else {
        await context.sendActivity(
          `I didn't understand that. Try:\n` +
          `• **request video videos/sample.mp4** - Request access to a video\n` +
          `• **help** - Show help`
        );
      }

      await next();
    });

    this.onMembersAdded(async (context, next) => {
      for (const member of context.activity.membersAdded) {
        if (member.id !== context.activity.recipient.id) {
          await this.sendWelcomeCard(context);
        }
      }
      await next();
    });
  }

  async sendWelcomeCard(context) {
    const card = CardFactory.adaptiveCard({
      type: 'AdaptiveCard',
      $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
      version: '1.4',
      body: [
        {
          type: 'TextBlock',
          size: 'Large',
          weight: 'Bolder',
          text: '🎬 Video Access Request Bot'
        },
        {
          type: 'TextBlock',
          text: 'I can help you request access to videos stored in our system. An admin will review and approve your request.',
          wrap: true
        },
        {
          type: 'TextBlock',
          text: '**How to use:**',
          wrap: true,
          spacing: 'Medium'
        },
        {
          type: 'TextBlock',
          text: '• Type `request video <container/filename>` to request access\n• Example: `request video videos/training.mp4`',
          wrap: true
        },
        {
          type: 'Container',
          spacing: 'Large',
          items: [
            {
              type: 'TextBlock',
              text: '**Quick Request:**',
              wrap: true
            },
            {
              type: 'Input.Text',
              id: 'videoInput',
              placeholder: 'Enter video path (e.g., videos/sample.mp4)'
            }
          ]
        }
      ],
      actions: [
        {
          type: 'Action.Submit',
          title: 'Request Video',
          data: {
            action: 'requestVideo'
          }
        },
        {
          type: 'Action.Submit',
          title: 'Try Sample Video',
          data: {
            action: 'requestVideo',
            video: 'videos/sample.mp4'
          }
        }
      ]
    });

    await context.sendActivity({ attachments: [card] });
  }

  async handleVideoRequest(context, userEmail, videoRef) {
    // Use Logic App URL if available, otherwise call Function directly
    const workflowUrl = process.env.LOGIC_APP_TRIGGER_URL || 
                        (process.env.FUNCTION_APP_URL ? `${process.env.FUNCTION_APP_URL}/api/chat/request` : null);
    
    if (!workflowUrl) {
      await context.sendActivity('❌ Workflow URL not configured. Please contact an administrator.');
      return;
    }

    await context.sendActivity(`⏳ Submitting your request for **${videoRef}**...`);

    try {
      // Store conversation reference for proactive messaging later
      const conversationRef = {
        conversation: context.activity.conversation,
        serviceUrl: context.activity.serviceUrl,
        channelId: context.activity.channelId,
        user: context.activity.from,
        bot: context.activity.recipient
      };

      const payload = {
        userEmail: userEmail,
        video: videoRef,
        conversationReference: conversationRef,
        userName: context.activity.from.name
      };

      const response = await fetch(workflowUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (response.ok || response.status === 202) {
        const result = await response.json();
        
        const card = CardFactory.adaptiveCard({
          type: 'AdaptiveCard',
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          version: '1.4',
          body: [
            {
              type: 'TextBlock',
              size: 'Medium',
              weight: 'Bolder',
              text: '✅ Request Submitted',
              color: 'Good'
            },
            {
              type: 'FactSet',
              facts: [
                { title: 'Request ID:', value: result.requestId || 'N/A' },
                { title: 'Video:', value: videoRef },
                { title: 'Status:', value: result.status || 'PENDING' }
              ]
            },
            {
              type: 'TextBlock',
              text: 'An admin has been notified and will review your request. You will receive a notification when it is approved or denied.',
              wrap: true,
              spacing: 'Medium'
            }
          ]
        });

        await context.sendActivity({ attachments: [card] });
      } else {
        let errorMsg = `${response.status}`;
        try {
          const errorBody = await response.json();
          errorMsg = errorBody.error || errorMsg;
        } catch {}
        await context.sendActivity(`❌ Request failed: ${errorMsg}`);
      }
    } catch (error) {
      console.error('Error submitting request:', error);
      await context.sendActivity(`❌ Error submitting request: ${error.message}`);
    }
  }
}

module.exports = { ApprovalBot };
