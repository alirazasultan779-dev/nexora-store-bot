const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  Events,
  PermissionsBitField,
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageReactions,
  ],
});

const BOT_TOKEN = process.env.DISCORD_TOKEN || 'YOUR_BOT_TOKEN_HERE';
const PREFIX = '!';
const MENU_CHANNEL_ID = 'YOUR_ORDER_CHANNEL_ID';
const ORDERS_CHANNEL_ID = 'YOUR_ORDERS_LOG_CHANNEL_ID';

const SUBSCRIPTION_PLANS = {
  canva_pro_3y: {
    label: '🎨✨ Canva Pro [3 Years] — PKR Rs. 350 · USD $1.20 🖌️💎',
    description: '🎨✨🖍️ PKR Rs. 350 · USD $1.20 💵🪙',
    price: 'PKR Rs. 350 · USD $1.20',
    emoji: '🎨',
  },
  yt_premium: {
    label: '▶️🎧 YouTube Premium — PKR Rs. 750 · USD $2.30 🎵🔥',
    description: '▶️🎧🎶 PKR Rs. 750 · USD $2.30 💵🪙',
    price: 'PKR Rs. 750 · USD $2.30',
    emoji: '▶️',
  },
  netflix_1m: {
    label: '🎬🍿 Netflix 1 Month — PKR Rs. 415 · USD $1.50 🎥🔥',
    description: '🎬🍿🎞️ PKR Rs. 415 · USD $1.50 💵🪙',
    price: 'PKR Rs. 415 · USD $1.50',
    emoji: '🎬',
  },
  capcut: {
    label: '✂️🎞️ Capcut — PKR Rs. 300 · USD $1.09 🎬✨',
    description: '✂️🎞️🎥 PKR Rs. 300 · USD $1.09 💵🪙',
    price: 'PKR Rs. 300 · USD $1.09',
    emoji: '✂️',
  },
  chatgpt_plus: {
    label: '🤖⚡ Chatgpt+ — PKR Rs. 300 · USD $1.09 🧠✨',
    description: '🤖⚡🧠 PKR Rs. 300 · USD $1.09 💵🪙',
    price: 'PKR Rs. 300 · USD $1.09',
    emoji: '🤖',
  },
  gemini_12m: {
    label: '💎🌌 Gemini 12 months — PKR Rs. 1,700 · USD $6.15 ✨🚀',
    description: '💎🌌✨ PKR Rs. 1,700 · USD $6.15 💵🪙',
    price: 'PKR Rs. 1,700 · USD $6.15',
    emoji: '💎',
  },
  crunchyroll: {
    label: '🍥🔥 Crunchy roll — PKR Rs. 300 · USD $1.09 🇯🇵⚡',
    description: '🍥🔥🇯🇵 PKR Rs. 300 · USD $1.09 💵🪙',
    price: 'PKR Rs. 300 · USD $1.09',
    emoji: '🍥',
  },
  nitro_1m: {
    label: '🚀💜 Nitro id 1 month — PKR Rs. 300 · USD $1.09 ✨🎮',
    description: '🚀💜🎮 PKR Rs. 300 · USD $1.09 💵🪙',
    price: 'PKR Rs. 300 · USD $1.09',
    emoji: '🚀',
  },
};

const GIVEAWAY_EMOJI = '🎉';
const activeGiveaways = new Map();

function buildSubscriptionMenuRow() {
  const selectMenu = new StringSelectMenuBuilder()
    .setCustomId('nexora_sub_select')
    .setPlaceholder('🌟✨🛒 Select a subscription plan 💎🔥⚡')
    .addOptions(
      Object.entries(SUBSCRIPTION_PLANS).map(([value, plan]) => ({
        label: plan.label,
        description: plan.description,
        value,
        emoji: plan.emoji,
      }))
    );

  return new ActionRowBuilder().addComponents(selectMenu);
}

function parseUserPickerCandidates(message, rawInput) {
  const mentionedUsers = Array.from(message.mentions.users.values()).filter((u) => !u.bot);
  if (mentionedUsers.length > 0) {
    const unique = new Map();
    for (const u of mentionedUsers) {
      unique.set(u.id, { display: `🌟 <@${u.id}> (${u.tag}) ✨`, isMention: true });
    }
    return Array.from(unique.values());
  }

  const parts = rawInput
    .split(/[\n,|]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (parts.length === 1 && parts[0].includes(' ')) {
    const spaceParts = parts[0].split(/\s+/).filter(Boolean);
    if (spaceParts.length > 1) {
      return spaceParts.map((p) => ({ display: `🌟 ${p} ✨`, isMention: false }));
    }
  }

  return parts.map((p) => ({ display: `🌟 ${p} ✨`, isMention: false }));
}

async function pickGiveawayWinner(channel, messageId, clientUserId) {
  const msg = await channel.messages.fetch(messageId);
  if (!msg) throw new Error('Giveaway message not found.');

  const reaction = msg.reactions.cache.get(GIVEAWAY_EMOJI);
  if (!reaction) return null;

  const users = await reaction.users.fetch();
  const validEntries = users.filter((u) => !u.bot && u.id !== clientUserId);
  if (validEntries.size === 0) return null;

  const arr = Array.from(validEntries.values());
  return arr[Math.floor(Math.random() * arr.length)];
}

async function finalizeGiveaway(channel, messageId, clientUserId, isReroll = false) {
  const msg = await channel.messages.fetch(messageId);
  if (!msg) return { ok: false, error: '❌⚠️ Giveaway message not found!' };

  const winner = await pickGiveawayWinner(channel, messageId, clientUserId);
  const meta = activeGiveaways.get(messageId) || { prize: '🎁 Giveaway Prize', hostId: null };

  if (!winner) {
    return { ok: false, error: '❌⚠️ Koi valid 🎉✨ entry nahi mili!' };
  }

  const updatedContent =
    `🎊🎉🏆 **GIVEAWAY ${isReroll ? 'REROLLED' : 'ENDED'}!** 🏆🎉🎊\n` +
    `🎁💰 **Prize:** ${meta.prize} ✨\n` +
    `🏆👑 **Winner:** <@${winner.id}> (${winner.tag}) 🎉💎\n` +
    (meta.hostId ? `👑⚡ **Hosted by:** <@${meta.hostId}> 🌟\n` : '') +
    `✨🎉 Congratulations & celebrations! 🥳🔥`;

  await msg.edit({ content: updatedContent });
  activeGiveaways.delete(messageId);
  return { ok: true, winner };
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`✅🚀 Logged in as ${readyClient.user.tag} ✨`);

  if (MENU_CHANNEL_ID && !MENU_CHANNEL_ID.startsWith('YOUR_')) {
    try {
      const channel = await readyClient.channels.fetch(MENU_CHANNEL_ID);
      if (channel && channel.isTextBased()) {
        await channel.send({
          content:
            '🌟✨👑 **NEXORA STORE — Subscriptions** 🛒🔥💎\n' +
            '💳💰🪙 Bank Transfer / EasyPaisa / JazzCash / BTC / LTC / ETH / USDT (TRC20) ⚡💵\n' +
            '👇✨🔥 Select an option below to open your order form: 🛒💎',
          components: [buildSubscriptionMenuRow()],
        });
      }
    } catch (err) {
      console.error('❌ Failed to post subscription menu:', err);
    }
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (message.author.bot || !message.guild) return;
  if (!message.content.startsWith(PREFIX)) return;

  const rawAfterPrefix = message.content.slice(PREFIX.length).trim();
  const firstSpace = rawAfterPrefix.search(/\s/);
  const cmd = (firstSpace === -1 ? rawAfterPrefix : rawAfterPrefix.slice(0, firstSpace)).toLowerCase();
  const rawArgs = firstSpace === -1 ? '' : rawAfterPrefix.slice(firstSpace + 1).trim();
  const args = rawArgs ? rawArgs.split(/\s+/) : [];

  if (cmd === 'pick') {
    const candidates = parseUserPickerCandidates(message, rawArgs);
    if (candidates.length < 2) {
      await message.reply(
        '⚠️🎯 **Picker Usage:** ✨\n' +
          '• 👥 Mention users: `!pick @user1 @user2 @user3` 🌟\n' +
          '• 📝 Or list names: `!pick Ali, Ahmed, Rude` 🎲'
      );
      return;
    }

    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    await message.reply(
      `🎯🏆🎉 **Picked Winner:** ${picked.display} 👑✨\n` +
        `👥🎲 **Total Entries Checked:** ${candidates.length} 🔥`
    );
    return;
  }

  if (['gstart', 'gpick', 'gend', 'greroll'].includes(cmd)) {
    const canManage = message.member?.permissions.has(PermissionsBitField.Flags.ManageGuild);
    if (!canManage) {
      await message.reply('❌🛡️ Sirf staff (`Manage Server` permission wale) giveaway commands chala sakte hain! ⚡');
      return;
    }
  }

  if (cmd === 'gstart') {
    const minutes = Number(args[0]);
    const prize = args.slice(1).join(' ').trim();

    if (!minutes || minutes <= 0 || !prize) {
      await message.reply('⚠️🎉 Usage: `!gstart <minutes> <prize>` ⏰💰\nExample: `!gstart 1440 250 PKR` ✨');
      return;
    }

    const endsAt = Date.now() + minutes * 60 * 1000;
    const endUnix = Math.floor(endsAt / 1000);

    const giveawayMsg = await message.channel.send({
      content:
        `🎉🎊✨ **${prize.toUpperCase()} GIVEAWAY IS LIVE!** ✨🎊🎉\n\n` +
        `💰🎁💎 **Prize:** ${prize} 🔥\n` +
        `👑⚡🌟 **Hosted by:** <@${message.author.id}>\n` +
        `⏰⏳🔔 **Ends:** <t:${endUnix}:R> (<t:${endUnix}:t>)\n\n` +
        `👉🎉✨ **How to Enter:** React with ${GIVEAWAY_EMOJI} below to enter! 🍀\n\n` +
        `Good luck to everyone at **NEXORA STORE**! 🌟✨🍀🎉`,
    });

    await giveawayMsg.react(GIVEAWAY_EMOJI);
    activeGiveaways.set(giveawayMsg.id, {
      prize,
      hostId: message.author.id,
      channelId: message.channel.id,
      endsAt,
    });

    const durationMs = Math.min(minutes * 60 * 1000, 2147483647);
    setTimeout(async () => {
      if (!activeGiveaways.has(giveawayMsg.id)) return;
      try {
        const ch = await client.channels.fetch(message.channel.id);
        if (ch && ch.isTextBased()) {
          const res = await finalizeGiveaway(ch, giveawayMsg.id, client.user.id, false);
          if (res.ok && res.winner) {
            await ch.send(`🎉🎊🏆 Mubarak ho <@${res.winner.id}>! Aapne **${prize}** giveaway jeet liya hai! 🏆🎉✨🥳`);
          }
        }
      } catch (err) {
        console.error('Auto-end giveaway error:', err);
      }
    }, durationMs);
  }

  if (cmd === 'gpick') {
    const messageId = args[0];
    if (!messageId) {
      await message.reply('⚠️🎯 Usage: `!gpick <giveawayMessageId>` 📩✨');
      return;
    }

    try {
      const winner = await pickGiveawayWinner(message.channel, messageId, client.user.id);
      if (!winner) {
        await message.reply('❌🎉 Is giveaway message par koi valid 🎉✨ entry nahi mili!');
        return;
      }
      await message.reply(`🎯🏆🎉 **Picked Winner:** <@${winner.id}> (${winner.tag}) ✨👑 — ID: \`${messageId}\``);
    } catch (err) {
      await message.reply('❌⚠️ Giveaway message nahi mila ya ID galat hai!');
    }
  }

  if (cmd === 'gend') {
    const messageId = args[0];
    if (!messageId) {
      await message.reply('⚠️🛑 Usage: `!gend <giveawayMessageId>` 📩✨');
      return;
    }

    try {
      const res = await finalizeGiveaway(message.channel, messageId, client.user.id, false);
      if (!res.ok) {
        await message.reply(`${res.error}`);
        return;
      }
      await message.reply(`✅🎊🏆 Giveaway khatam! Winner: <@${res.winner.id}> 🎉✨`);
    } catch (err) {
      await message.reply('❌⚠️ Giveaway end karne mein error aaya!');
    }
  }

  if (cmd === 'greroll') {
    const messageId = args[0];
    if (!messageId) {
      await message.reply('⚠️🔁 Usage: `!greroll <giveawayMessageId>` 📩✨');
      return;
    }

    try {
      const winner = await pickGiveawayWinner(message.channel, messageId, client.user.id);
      if (!winner) {
        await message.reply('❌🔁 Reroll ke liye koi valid 🎉✨ entry nahi mili!');
        return;
      }
      await message.channel.send(`🔁🎉🏆✨ **New Reroll Winner:** <@${winner.id}> (${winner.tag})! Mubarak ho! 🏆🎉🥳`);
    } catch (err) {
      await message.reply('❌⚠️ Reroll karne mein error aaya!');
    }
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isStringSelectMenu() && interaction.customId === 'nexora_sub_select') {
    const selectedKey = interaction.values[0];
    const plan = SUBSCRIPTION_PLANS[selectedKey];
    if (!plan) return;

    const modal = new ModalBuilder()
      .setCustomId(`nexora_sub_modal:${selectedKey}`)
      .setTitle('🛒✨💎 NEXORA STORE — Order Form 🔥');

    const paymentInput = new TextInputBuilder()
      .setCustomId('payment_method')
      .setLabel('💳💰🪙 Payment Method (PKR / Crypto)')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('EasyPaisa / JazzCash / Bank / USDT 💳🪙⚡')
      .setRequired(true);

    const notesInput = new TextInputBuilder()
      .setCustomId('order_notes')
      .setLabel('📩📝✨ Email / Username / Extra Details')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Enter email, username, or details here... 📩✨💎')
      .setRequired(false);

    modal.addComponents(
      new ActionRowBuilder().addComponents(paymentInput),
      new ActionRowBuilder().addComponents(notesInput)
    );

    await interaction.showModal(modal);
    return;
  }

  if (interaction.isModalSubmit() && interaction.customId.startsWith('nexora_sub_modal:')) {
    const selectedKey = interaction.customId.split(':')[1];
    const plan = SUBSCRIPTION_PLANS[selectedKey];
    const paymentMethod = interaction.fields.getTextInputValue('payment_method');
    const notes = interaction.fields.getTextInputValue('order_notes') || 'None';

    if (ORDERS_CHANNEL_ID && !ORDERS_CHANNEL_ID.startsWith('YOUR_')) {
      try {
        const ordersChannel = await interaction.client.channels.fetch(ORDERS_CHANNEL_ID);
        if (ordersChannel && ordersChannel.isTextBased()) {
          await ordersChannel.send({
            content:
              `🛒🔥💎✨ **New Subscription Order** 🎉🚀\n` +
              `👤🌟 **Buyer:** <@${interaction.user.id}> (${interaction.user.tag})\n` +
              `📦🎁 **Plan:** ${plan ? plan.label : selectedKey}\n` +
              `💳💰🪙 **Payment:** ${paymentMethod} ⚡\n` +
              `📝📩 **Details:** ${notes} ✨`,
          });
        }
      } catch (err) {
        console.error('Failed to send order to orders channel:', err);
      }
    }

    await interaction.reply({
      content: '✅🎉🚀💎 Your subscription order has been submitted! Staff will contact you shortly. ⚡🔥✨',
      ephemeral: true,
    });
  }
});

client.login(BOT_TOKEN);
