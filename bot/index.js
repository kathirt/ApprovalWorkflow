const restify = require('restify');
const { CloudAdapter, ConfigurationBotFrameworkAuthentication } = require('botbuilder');
const { ApprovalBot } = require('./approvalBot');

const server = restify.createServer();
server.use(restify.plugins.bodyParser());

const botFrameworkAuth = new ConfigurationBotFrameworkAuthentication({
  MicrosoftAppId: process.env.BOT_ID,
  MicrosoftAppPassword: process.env.BOT_PASSWORD,
  MicrosoftAppType: 'MultiTenant'
});

const adapter = new CloudAdapter(botFrameworkAuth);

adapter.onTurnError = async (context, error) => {
  console.error(`[onTurnError] ${error}`);
  await context.sendActivity('Sorry, something went wrong. Please try again.');
};

const bot = new ApprovalBot();

server.post('/api/messages', async (req, res) => {
  await adapter.process(req, res, (context) => bot.run(context));
});

const port = process.env.PORT || 3978;
server.listen(port, () => {
  console.log(`Bot listening on port ${port}`);
});
