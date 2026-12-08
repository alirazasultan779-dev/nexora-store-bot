require('dotenv').config();
const {
  Client,
  GatewayIntentBits,
  PermissionsBitField,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  Events
} = require('discord.js');

const PREFIX = '!';
const ORDER_LOG_CHANNEL_ID = null;

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers
  ]
});

// Per-guild AutoMod configuration + AFK state
const guildAutoMod = new Map();
const userMessageHistory = new Map(); // key: `${guildId}-${userId}`, value: timestamps[]
const afkUsers = new Map(); // key: `${guildId}-${userId}`, value: { reason, since }

const DEFAULT_AUTOMOD = {
  enabled: true,
  antiInvite: true,
  antiCaps: true,
  antiSpam: true,
  spamLimit: 5,
  spamWindowMs: 7000,
  timeoutMs: 5 * 60 * 1000,
  bannedWords: ['scam', 'free nitro', 'discord.gg/']
};

function getAutoMod(guildId) {
  if (!guildAutoMod.has(guildId)) {
    guildAutoMod.set(guildId, {
      ...DEFAULT_AUTOMOD,
      bannedWords: [...DEFAULT_AUTOMOD.bannedWords]
    });
  }
  return guildAutoMod.get(guildId);
}

function hasModPermission(member) {
  if (!member) return false;
  return member.permissions.has([
    PermissionsBitField.Flags.ManageGuild,
    PermissionsBitField.Flags.ModerateMembers
  ]);
}

function formatDuration(ms) {
  const totalSec = Math.max(1, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins === 0) return `${secs}s`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs === 0) return `${mins}m ${secs}s`;
  return `${hrs}h ${remMins}m`;
}

function buildAutoModStatusEmbed(config) {
  return new EmbedBuilder()
    .setColor(config.enabled ? 0x2ecc71 : 0xe74c3c)
    .setTitle('🛡️ NEXORA STORE — AutoMod Settings')
    .addFields(
      {
        name: '⚡ Master Status',
        value: config.enabled ? '🟢 ON' : '🔴 OFF',
        inline: true
      },
      {
        name: '🔗 Anti-Invite / Links',
        value: config.antiInvite ? '🟢 ON' : '🔴 OFF',
        inline: true
      },
      {
        name: '🔠 Anti-Caps',
        value: config.antiCaps ? '🟢 ON' : '🔴 OFF',
        inline: true
      },
      {
        name: '🚨 Anti-Spam',
        value: config.antiSpam ? `🟢 ON (${config.spamLimit} msgs / 7s)` : '🔴 OFF',
        inline: true
      },
      {
        name: '🚫 Banned Words',
        value: config.bannedWords.length
          ? config.bannedWords.map((w) => `\`${w}\``).join(', ')
          : '✨ None',
        inline: false
      }
    );
}

const commands = {
  async orderpanel(message) {
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('🛍️ NEXORA STORE')
      .setDescription(
        '✨ **Everything Digital. One Destination.**\n🛒 Click the **Order** button below to start your order!'
      );

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('nexora_open_order_modal')
        .setLabel('Order')
        .setEmoji('🛒')
        .setStyle(ButtonStyle.Primary)
    );

    await message.channel.send({ embeds: [embed], components: [row] });
  },

  async afk(message, args) {
    const reason = args.join(' ').trim() || '💤 AFK';
    const key = `${message.guild.id}-${message.author.id}`;

    afkUsers.set(key, {
      reason,
      since: Date.now()
    });

    await message.reply(`💤✨ You are now marked **AFK** — Reason: **${reason}**`);
  },

  async unafk(message) {
    const key = `${message.guild.id}-${message.author.id}`;
    if (!afkUsers.has(key)) {
      return message.reply('ℹ️ You are not currently **AFK**.');
    }
    afkUsers.delete(key);
    await message.reply('✅🎉 Welcome back! Your **AFK** status has been removed.');
  },

  async automod(message) {
    if (!hasModPermission(message.member)) {
      return message.reply('⛔ You do not have permission to use AutoMod commands.');
    }
    const config = getAutoMod(message.guild.id);
    await message.channel.send({ embeds: [buildAutoModStatusEmbed(config)] });
  },

  async automodstatus(message) {
    return commands.automod(message);
  },

  async automodtoggle(message) {
    if (!hasModPermission(message.member)) {
      return message.reply('⛔ You do not have permission to use AutoMod commands.');
    }
    const config = getAutoMod(message.guild.id);
    config.enabled = !config.enabled;
    await message.reply(
      `🛡️ AutoMod is now **${config.enabled ? '🟢 ENABLED' : '🔴 DISABLED'}**.`
    );
  },

  async automodlinks(message, args) {
    if (!hasModPermission(message.member)) {
      return message.reply('⛔ You do not have permission to use AutoMod commands.');
    }
    const mode = args[0]?.toLowerCase();
    if (!['on', 'off'].includes(mode)) {
      return message.reply('⚠️ Usage: `!automodlinks on|off`');
    }
    const config = getAutoMod(message.guild.id);
    config.antiInvite = mode === 'on';
    await message.reply(
      `🔗 Anti-Invite/Link filter is now **${mode === 'on' ? '🟢 ON' : '🔴 OFF'}**.`
    );
  },

  async automodcaps(message, args) {
    if (!hasModPermission(message.member)) {
      return message.reply('⛔ You do not have permission to use AutoMod commands.');
    }
    const mode = args[0]?.toLowerCase();
    if (!['on', 'off'].includes(mode)) {
      return message.reply('⚠️ Usage: `!automodcaps on|off`');
    }
    const config = getAutoMod(message.guild.id);
    config.antiCaps = mode === 'on';
    await message.reply(
      `🔠 Anti-Caps filter is now **${mode === 'on' ? '🟢 ON' : '🔴 OFF'}**.`
    );
  },

  async automodspam(message, args) {
    if (!hasModPermission(message.member)) {
      return message.reply('⛔ You do not have permission to use AutoMod commands.');
    }
    const mode = args[0]?.toLowerCase();
    if (!['on', 'off'].includes(mode)) {
      return message.reply('⚠️ Usage: `!automodspam on|off [limit]`');
    }
    const config = getAutoMod(message.guild.id);
    config.antiSpam = mode === 'on';

    const parsedLimit = Number(args[1]);
    if (!Number.isNaN(parsedLimit) && parsedLimit >= 2 && parsedLimit <= 20) {
      config.spamLimit = Math.floor(parsedLimit);
    }

    await message.reply(
      `🚨 Anti-Spam is now **${mode === 'on' ? '🟢 ON' : '🔴 OFF'}** (Limit: **${config.spamLimit}** messages per 7s ⏱️).`
    );
  },

  async badword(message, args) {
    if (!hasModPermission(message.member)) {
      return message.reply('⛔ You do not have permission to use AutoMod commands.');
    }

    const sub = args[0]?.toLowerCase();
    const config = getAutoMod(message.guild.id);

    if (sub === 'list') {
      const listText = config.bannedWords.length
        ? config.bannedWords.map((w) => `\`${w}\``).join(', ')
        : '✨ No banned words set.';
      return message.reply(`🚫 Banned words: ${listText}`);
    }

    const word = args.slice(1).join(' ').trim().toLowerCase();
    if (!['add', 'remove'].includes(sub) || !word) {
      return message.reply(
        '⚠️ Usage: `!badword add <word>` | `!badword remove <word>` | `!badword list`'
      );
    }

    if (sub === 'add') {
      if (config.bannedWords.includes(word)) {
        return message.reply(`ℹ️ \`${word}\` is already in the banned words list.`);
      }
      config.bannedWords.push(word);
      return message.reply(`➕🚫 Added \`${word}\` to banned words.`);
    }

    if (sub === 'remove') {
      const idx = config.bannedWords.indexOf(word);
      if (idx === -1) {
        return message.reply(`❌ \`${word}\` was not found in banned words.`);
      }
      config.bannedWords.splice(idx, 1);
      return message.reply(`🗑️✅ Removed \`${word}\` from banned words.`);
    }
  }
};

async function handleAfkEvents(message) {
  const guildId = message.guild.id;
  const senderKey = `${guildId}-${message.author.id}`;

  const isAfkCmd = /^!(afk|unafk)(\s|$)/i.test(message.content.trim());
  if (!isAfkCmd && afkUsers.has(senderKey)) {
    const afkData = afkUsers.get(senderKey);
    afkUsers.delete(senderKey);
    const awayFor = formatDuration(Date.now() - afkData.since);
    await message
      .reply(`👋✨ Welcome back! You were **AFK** for **${awayFor}** ⏳.`)
      .catch(() => {});
  }

  const mentionedIds = new Set(message.mentions.users.map((u) => u.id));
  if (message.reference?.messageId) {
    const repliedMsg = await message.channel.messages
      .fetch(message.reference.messageId)
      .catch(() => null);
    if (repliedMsg?.author?.id) {
      mentionedIds.add(repliedMsg.author.id);
    }
  }
  mentionedIds.delete(message.author.id);

  for (const targetId of mentionedIds) {
    const targetData = afkUsers.get(`${guildId}-${targetId}`);
    if (targetData) {
      const awayFor = formatDuration(Date.now() - targetData.since);
      await message
        .reply(
          `💤 <@${targetId}> is currently **AFK** (**${awayFor}** ago ⏳) — Reason: **${targetData.reason}** 💬`
        )
        .catch(() => {});
    }
  }
}

async function runAutoMod(message) {
  const config = getAutoMod(message.guild.id);
  if (!config.enabled) return false;
  if (hasModPermission(message.member)) return false;

  const content = message.content.trim();
  const lower = content.toLowerCase();
  let reason = null;

  if (config.bannedWords.some((word) => lower.includes(word.toLowerCase()))) {
    reason = '🚫 Blocked word used';
  }

  if (!reason && config.antiInvite) {
    const hasInviteOrLink =
      /(discord\.gg\/|discordapp\.com\/invite\/|https?:\/\/)/i.test(content);
    if (hasInviteOrLink) {
      reason = '🔗 Links / Discord invites are not allowed';
    }
  }

  if (!reason && config.antiCaps && content.length > 10) {
    const letters = content.replace(/[^a-zA-Z]/g, '');
    if (letters.length >= 8) {
      const upperCount = letters.replace(/[^A-Z]/g, '').length;
      if (upperCount / letters.length > 0.75) {
        reason = '🔠 Excessive CAPS is not allowed';
      }
    }
  }

  if (!reason && config.antiSpam) {
    const key = `${message.guild.id}-${message.author.id}`;
    const now = Date.now();
    const history = (userMessageHistory.get(key) || []).filter(
      (ts) => now - ts < config.spamWindowMs
    );
    history.push(now);
    userMessageHistory.set(key, history);

    if (history.length >= config.spamLimit) {
      reason = `🚨 Spam detected (${history.length} messages in 7s)`;
      userMessageHistory.set(key, []);
    }
  }

  if (!reason) return false;

  await message.delete().catch(() => {});

  const warnMsg = await message.channel
    .send(`<@${message.author.id}> — 🛡️ **AutoMod:** ${reason}.`)
    .catch(() => null);

  if (warnMsg) {
    setTimeout(() => warnMsg.delete().catch(() => {}), 5000);
  }

  if (message.member && message.member.moderatable) {
    await message.member.timeout(config.timeoutMs, `AutoMod: ${reason}`).catch(() => {});
  }

  return true;
}

client.once(Events.ClientReady, (readyClient) => {
  console.log(`✅ Logged in as ${readyClient.user.tag}`);
});

client.on(Events.MessageCreate, async (message) => {
  try {
    if (message.author.bot || !message.guild) return;

    const wasFiltered = await runAutoMod(message);
    if (wasFiltered) return;

    await handleAfkEvents(message);

    if (!message.content.startsWith(PREFIX)) return;

    const args = message.content.slice(PREFIX.length).trim().split(/\s+/);
    const commandName = args.shift()?.toLowerCase();
    if (!commandName) return;

    const commandFn = commands[commandName];
    if (commandFn) {
      await commandFn(message, args);
    }
  } catch (err) {
    console.error('❌ MessageCreate error:', err);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isButton() && interaction.customId === 'nexora_open_order_modal') {
      const modal = new ModalBuilder()
        .setCustomId('nexora_order_submit_modal')
        .setTitle('🛒 Nexora Store Order');

      const itemInput = new TextInputBuilder()
        .setCustomId('order_item')
        .setLabel('📦 Item / Product (e.g. Netflix, Robux)')
        .setStyle(TextInputStyle.Short)
        .setRequired(true);

      const detailsInput = new TextInputBuilder()
        .setCustomId('order_details')
        .setLabel('💳 Plan / Qty / Payment (PKR or USD)')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true);

      const notesInput = new TextInputBuilder()
        .setCustomId('order_notes')
        .setLabel('📝 Extra Notes / Username (Optional)')
        .setStyle(TextInputStyle.Short)
        .setRequired(false);

      modal.addComponents(
        new ActionRowBuilder().addComponents(itemInput),
        new ActionRowBuilder().addComponents(detailsInput),
        new ActionRowBuilder().addComponents(notesInput)
      );

      await interaction.showModal(modal);
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId === 'nexora_order_submit_modal') {
      const item = interaction.fields.getTextInputValue('order_item').trim();
      const details = interaction.fields.getTextInputValue('order_details').trim();
      const notes = interaction.fields.getTextInputValue('order_notes')?.trim() || 'None';

      await interaction.reply({
        content: `✅🛒 Your order request for **${item}** has been submitted! Staff will contact you shortly ✨`,
        ephemeral: true
      });

      if (ORDER_LOG_CHANNEL_ID) {
        const logChannel = await interaction.client.channels
          .fetch(ORDER_LOG_CHANNEL_ID)
          .catch(() => null);

        if (logChannel && logChannel.isTextBased()) {
          const logEmbed = new EmbedBuilder()
            .setColor(0x2ecc71)
            .setTitle('📦🛍️ New Order Submitted')
            .addFields(
              {
                name: '👤 Customer',
                value: `${interaction.user.tag} (<@${interaction.user.id}>)`,
                inline: false
              },
              { name: '🎁 Item', value: item, inline: true },
              { name: '💳 Details', value: details, inline: true },
              { name: '📝 Notes', value: notes, inline: false }
            )
            .setTimestamp();

          await logChannel.send({ embeds: [logEmbed] });
        }
      }
    }
  } catch (error) {
    console.error('❌ InteractionCreate error:', error);
    if (!interaction.replied && !interaction.deferred) {
      await interaction
        .reply({
          content: '⚠️ Something went wrong while handling your order interaction.',
          ephemeral: true
        })
        .catch(() => {});
    }
  }
});

client.login(process.env.DISCORD_TOKEN);
