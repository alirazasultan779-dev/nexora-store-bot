require('dotenv').config();
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  PermissionsBitField,
  EmbedBuilder,
  AttachmentBuilder,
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
const BANNER_FILE_NAME = 'BANNER_FILE_NAME.webp';

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessageReactions
  ]
});

// Per-guild AutoMod configuration + AFK state + Giveaways
const guildAutoMod = new Map();
const userMessageHistory = new Map(); // key: `${guildId}-${userId}`, value: timestamps[]
const afkUsers = new Map(); // key: `${guildId}-${userId}`, value: { reason, since }
const giveaways = new Map(); // key: messageId, value: { messageId, channelId, guildId, prize, winnerCount, endsAt, hostId, ended }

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

function parseDurationToMs(input) {
  if (!input) return null;
  const match = /^(\d+)(s|m|h|d)$/i.exec(input.trim());
  if (!match) return null;
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000
  };
  return value * multipliers[unit];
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

function pickRandomWinners(userIds, count) {
  const pool = [...new Set(userIds)];
  const winners = [];
  while (winners.length < count && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    winners.push(pool.splice(idx, 1)[0]);
  }
  return winners;
}

async function getGiveawayEntrants(channel, messageId) {
  const gwMsg = await channel.messages.fetch(messageId).catch(() => null);
  if (!gwMsg) return { gwMsg: null, entrants: [] };

  const reaction =
    gwMsg.reactions.cache.get('🎉') ||
    gwMsg.reactions.cache.find((r) => r.emoji.name === '🎉');

  if (!reaction) return { gwMsg, entrants: [] };

  const users = await reaction.users.fetch().catch(() => null);
  if (!users) return { gwMsg, entrants: [] };

  const entrants = users.filter((u) => !u.bot).map((u) => u.id);
  return { gwMsg, entrants };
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
  async help(message) {
    const embed = new EmbedBuilder()
      .setColor(0x9b59b6)
      .setTitle('📜✨ NEXORA STORE — Command Menu')
      .setDescription('✨ **Everything Digital. One Destination.** Here are all available commands:')
      .addFields(
        {
          name: '🛒 Order System',
          value: [
            '`!orderpanel` — 🛍️ Post the Order panel with banner & button',
            '`!help` — 📜 Show this command list'
          ].join('\n'),
          inline: false
        },
        {
          name: '🎉 Giveaway Commands',
          value: [
            '`!gstart <time> <winners> <prize>` — 🎁 Start a giveaway (e.g. `!gstart 10m 1 100 Robux`)',
            '`!gpick <messageId>` — 🎯 Pick winner(s) now',
            '`!gend <messageId>` — 🛑 End giveaway & announce winner(s)',
            '`!greroll <messageId>` — 🔄 Reroll winner(s)'
          ].join('\n'),
          inline: false
        },
        {
          name: '💤 AFK Commands',
          value: [
            '`!afk [reason]` — 💤 Mark yourself AFK (auto-replies when pinged/replied)',
            '`!unafk` — ✅ Remove AFK status manually'
          ].join('\n'),
          inline: false
        },
        {
          name: '🛡️ AutoMod Commands',
          value: [
            '`!automod` — 📊 View AutoMod settings & status',
            '`!automodtoggle` — ⚡ Toggle AutoMod ON/OFF',
            '`!automodlinks on|off` — 🔗 Toggle invite/link blocking',
            '`!automodcaps on|off` — 🔠 Toggle excess ALL CAPS filter',
            '`!automodspam on|off [limit]` — 🚨 Toggle anti-spam & set message limit',
            '`!badword add|remove|list [word]` — 🚫 Manage blocked words'
          ].join('\n'),
          inline: false
        }
      )
      .setTimestamp();

    await message.channel.send({ embeds: [embed] });
  },

  async orderpanel(message) {
    const bannerPath = path.join(__dirname, BANNER_FILE_NAME);
    const bannerAttachment = new AttachmentBuilder(bannerPath, { name: BANNER_FILE_NAME });

    const embed = new EmbedBuilder()
      .setColor(0x8e44ad)
      .setTitle('🛍️ NEXORA STORE — ORDER HERE')
      .setDescription(
        '✨ **Everything Digital. One Destination.**\n🛒 Click the **Order** button below to start your order!'
      )
      .setImage(`attachment://${BANNER_FILE_NAME}`);

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('nexora_open_order_modal')
        .setLabel('Order')
        .setEmoji('🛒')
        .setStyle(ButtonStyle.Primary)
    );

    await message.channel.send({
      embeds: [embed],
      files: [bannerAttachment],
      components: [row]
    });
  },

  async gstart(message, args) {
    if (!hasModPermission(message.member)) {
      return message.reply('⛔ You do not have permission to start giveaways.');
    }

    const durationMs = parseDurationToMs(args[0]);
    const winnerCount = Number(args[1]);
    const prize = args.slice(2).join(' ').trim();

    if (!durationMs || Number.isNaN(winnerCount) || winnerCount < 1 || !prize) {
      return message.reply(
        '⚠️🔄 Usage: `!gstart <time: 10s/5m/1h/1d> <winners> <prize>` ✉️✨\nExample: `!gstart 10m 1 100 Robux` 🎁'
      );
    }

    const endsAt = Date.now() + durationMs;
    const endsUnix = Math.floor(endsAt / 1000);

    const embed = new EmbedBuilder()
      .setColor(0xf1c40f)
      .setTitle(`🎉🎁 GIVEAWAY: ${prize}`)
      .setDescription(
        [
          '🎊 React with **🎉** to enter!',
          `⏳ Ends: <t:${endsUnix}:R> (<t:${endsUnix}:f>)`,
          `👑 Winners: **${winnerCount}**`,
          `🎙️ Hosted by: <@${message.author.id}>`
        ].join('\n')
      )
      .setTimestamp(endsAt);

    const gwMsg = await message.channel.send({ embeds: [embed] });
    await gwMsg.react('🎉').catch(() => {});

    giveaways.set(gwMsg.id, {
      messageId: gwMsg.id,
      channelId: message.channel.id,
      guildId: message.guild.id,
      prize,
      winnerCount: Math.floor(winnerCount),
      endsAt,
      hostId: message.author.id,
      ended: false
    });
  },

  async gpick(message, args) {
    if (!hasModPermission(message.member)) {
      return message.reply('⛔ You do not have permission to pick giveaway winners.');
    }

    const msgId = args[0]?.trim();
    if (!msgId) {
      return message.reply('⚠️🔄 Usage: `!gpick <giveawayMessageId>` ✉️✨');
    }

    const gwData = giveaways.get(msgId);
    const channel = gwData
      ? await message.client.channels.fetch(gwData.channelId).catch(() => null)
      : message.channel;

    if (!channel || !channel.isTextBased()) {
      return message.reply('❌🔍 Giveaway channel not found.');
    }

    const { gwMsg, entrants } = await getGiveawayEntrants(channel, msgId);
    if (!gwMsg) {
      return message.reply('❌🔍 Giveaway message not found.');
    }

    if (!entrants.length) {
      return message.reply('😢 No valid entries found on that giveaway message.');
    }

    const count = gwData?.winnerCount || 1;
    const winners = pickRandomWinners(entrants, count);
    const prizeText = gwData?.prize ? ` for **${gwData.prize}**` : '';

    await message.channel.send(
      `🎯🎉 Picked winner(s)${prizeText}: ${winners.map((id) => `<@${id}>`).join(', ')}! 🏆✨`
    );
  },

  async gend(message, args) {
    if (!hasModPermission(message.member)) {
      return message.reply('⛔ You do not have permission to end giveaways.');
    }

    const msgId = args[0]?.trim();
    if (!msgId) {
      return message.reply('⚠️🔄 Usage: `!gend <giveawayMessageId>` ✉️✨');
    }

    const gwData = giveaways.get(msgId);
    const channel = gwData
      ? await message.client.channels.fetch(gwData.channelId).catch(() => null)
      : message.channel;

    if (!channel || !channel.isTextBased()) {
      return message.reply('❌🔍 Giveaway channel not found.');
    }

    const { gwMsg, entrants } = await getGiveawayEntrants(channel, msgId);
    if (!gwMsg) {
      return message.reply('❌🔍 Giveaway message not found.');
    }

    const count = gwData?.winnerCount || 1;
    const winners = pickRandomWinners(entrants, count);
    const prizeText = gwData?.prize ? `**${gwData.prize}**` : 'this giveaway';

    if (gwData) {
      gwData.ended = true;
    }

    if (!winners.length) {
      return message.channel.send(
        `🛑🎉 Giveaway for ${prizeText} ended, but no valid entries were found! 😢`
      );
    }

    await message.channel.send(
      `🎊🏆 Congratulations ${winners.map((id) => `<@${id}>`).join(', ')}! You won ${prizeText}! 🎉🎁`
    );
  },

  async greroll(message, args) {
    if (!hasModPermission(message.member)) {
      return message.reply('⛔ You do not have permission to reroll giveaways.');
    }

    const msgId = args[0]?.trim();
    if (!msgId) {
      return message.reply('⚠️🔄 Usage: `!greroll <giveawayMessageId>` ✉️✨');
    }

    const gwData = giveaways.get(msgId);
    const channel = gwData
      ? await message.client.channels.fetch(gwData.channelId).catch(() => null)
      : message.channel;

    if (!channel || !channel.isTextBased()) {
      return message.reply('❌🔍 Giveaway channel not found.');
    }

    const { gwMsg, entrants } = await getGiveawayEntrants(channel, msgId);
    if (!gwMsg) {
      return message.reply('❌🔍 Giveaway message not found.');
    }

    if (!entrants.length) {
      return message.reply('😢 No valid entries found to reroll.');
    }

    const count = gwData?.winnerCount || 1;
    const winners = pickRandomWinners(entrants, count);
    const prizeText = gwData?.prize ? ` for **${gwData.prize}**` : '';

    await message.channel.send(
      `🔄🎉 Rerolled winner(s)${prizeText}: ${winners.map((id) => `<@${id}>`).join(', ')}! 🏆✨`
    );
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
