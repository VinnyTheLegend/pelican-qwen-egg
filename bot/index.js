import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client, Events, GatewayIntentBits, MessageFlags, SlashCommandBuilder } from 'discord.js';
import { BusyError, createChat, splitMessage } from './llm.js';

const envFile = fileURLToPath(new URL('.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);

const { DISCORD_TOKEN, LLM_BASE_URL, LLM_API_KEY } = process.env;
for (const [name, value] of Object.entries({ DISCORD_TOKEN, LLM_BASE_URL, LLM_API_KEY })) {
  if (!value) {
    console.error(`${name} is not set. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
}

const ask = createChat({
  baseUrl: LLM_BASE_URL,
  apiKey: LLM_API_KEY,
  systemPrompt: process.env.SYSTEM_PROMPT || 'You are a helpful assistant. Keep answers short.',
});

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages],
  // Model output must never be able to ping anyone.
  allowedMentions: { parse: [], repliedUser: true },
});

const askCommand = new SlashCommandBuilder()
  .setName('ask')
  .setDescription('Ask the AI a question')
  .addStringOption((option) =>
    option.setName('prompt').setDescription('Your question').setRequired(true).setMaxLength(2000));

async function getReply(channelId, prompt) {
  try {
    return splitMessage(await ask(channelId, prompt));
  } catch (error) {
    if (error instanceof BusyError) return ["I'm busy with other questions. Try again in a moment."];
    console.error('Model request failed:', error);
    return ["I couldn't reach the model or it took too long. Try again shortly."];
  }
}

client.once(Events.ClientReady, async (ready) => {
  console.log(`Logged in as ${ready.user.tag}`);
  try {
    await ready.application.commands.create(askCommand);
  } catch (error) {
    console.error('Could not register /ask:', error);
  }
});

client.on(Events.MessageCreate, async (message) => {
  // Discord includes the text of messages that mention the bot without the Message Content intent.
  if (message.author.bot || !message.mentions.users.has(client.user.id)) return;
  const prompt = message.content.replaceAll(new RegExp(`<@!?${client.user.id}>`, 'g'), '').trim();
  if (!prompt) return;

  const showTyping = () => message.channel.sendTyping().catch(() => {});
  showTyping();
  const typing = setInterval(showTyping, 8000);
  try {
    const [first, ...rest] = await getReply(message.channelId, prompt);
    await message.reply({ content: first, failIfNotExists: false });
    for (const part of rest) await message.channel.send(part);
  } catch (error) {
    console.error('Could not send the reply:', error);
  } finally {
    clearInterval(typing);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'ask') return;
  try {
    if (!interaction.inGuild()) {
      await interaction.reply({ content: 'Use this in a server.', flags: MessageFlags.Ephemeral });
      return;
    }
    await interaction.deferReply();
    const [first, ...rest] = await getReply(interaction.channelId, interaction.options.getString('prompt', true));
    await interaction.editReply(first);
    for (const part of rest) await interaction.followUp(part);
  } catch (error) {
    console.error('Could not answer /ask:', error);
  }
});

client.on(Events.Error, (error) => console.error('Discord client error:', error));

await client.login(DISCORD_TOKEN);
