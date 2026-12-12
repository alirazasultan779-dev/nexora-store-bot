require("dotenv").config();
const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  Events,
  PermissionFlagsBits,
} = require("discord.js");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent, // Auto-mod ke liye zaroori (Discord Developer Portal mein bhi ON rakhein)
  ],
});

const CONFIG = {
  token: process.env.DISCORD_TOKEN,
  staffChannelId: process.env.STAFF_CHANNEL_ID || "",
  deliveredChannelId: process.env.DELIVERED_CHANNEL_ID || "",
  staffRoleId: process.env.STAFF_ROLE_ID || "",
  bannedWords: (
    process.env.BANNED_WORDS ||
    "scam,nigger,faggot,retard,free nitro scam,discord.gg/grabber"
  )
    .split(",")
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean),
  blockLinks: process.env.AUTOMOD_BLOCK_LINKS === "true",
};

const pendingOrders = new Map();
const giveaways = new Map();

function pickRandomWinners(entries, count) {
  const pool = [...new Set(entries)];
  if (pool.length === 0) return [];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`⚡ Nexora Store bot online: ${readyClient.user.tag}`);

  try {
    await readyClient.application.commands.set([
      {
        name: "order-panel",
        description: "🛒 Send the Nexora Store Order Here panel in this channel",
        default_member_permissions: PermissionFlagsBits.ManageGuild.toString(),
      },
      {
        name: "giveaway",
        description: "🎉 Start a giveaway in this channel",
        default_member_permissions: PermissionFlagsBits.ManageGuild.toString(),
        options: [
          {
            name: "prize",
            description: "🎁 Giveaway prize (e.g. 100 Robux, Netflix 1M)",
            type: 3, // STRING
            required: true,
          },
          {
            name: "winners",
            description: "🏆 Number of winners",
            type: 4, // INTEGER
            required: false,
          },
          {
            name: "seconds",
            description: "⏱️ Duration in seconds (default 60)",
            type: 4, // INTEGER
            required: false,
          },
        ],
      },
      {
        name: "automod",
        description: "🛡️ Manage auto-mod banned words",
        default_member_permissions: PermissionFlagsBits.ManageGuild.toString(),
        options: [
          {
            name: "action",
            description: "🔧 add, remove, or list",
            type: 3, // STRING
            required: true,
            choices: [
              { name: "add", value: "add" },
              { name: "remove", value: "remove" },
              { name: "list", value: "list" },
            ],
          },
          {
            name: "word",
            description: "🚫 Word to add or remove",
            type: 3, // STRING
            required: false,
          },
        ],
      },
    ]);
    console.log("✅ Slash commands (/order-panel, /giveaway, /automod) registered.");
  } catch (err) {
    console.error("❌ Failed to register slash commands:", err);
  }
});

// 🛡️ Auto-Mod message check
client.on(Events.MessageCreate, async (message) => {
  try {
    if (!message.guild || message.author.bot) return;

    const isStaff =
      message.member?.permissions?.has(PermissionFlagsBits.ManageGuild) ||
      message.member?.permissions?.has(PermissionFlagsBits.Administrator) ||
      (CONFIG.staffRoleId && message.member?.roles?.cache?.has(CONFIG.staffRoleId));

    if (isStaff) return;

    const contentLower = message.content.toLowerCase();
    const matchedWord = CONFIG.bannedWords.find((word) => contentLower.includes(word));
    const hasLink =
      CONFIG.blockLinks && /(https?:\/\/|discord\.gg\/|discordapp\.com\/invite\/)/i.test(message.content);

    if (matchedWord || hasLink) {
      await message.delete().catch(() => {});
      const warnMsg = await message.channel
        .send({
          content: `🛡️⚠️ <@${message.author.id}>, ${
            matchedWord
              ? "🚫 banned word use karna allow nahi hai!"
              : "🔗 is channel mein links allow nahi hain!"
          }`,
        })
        .catch(() => null);

      if (warnMsg) {
        setTimeout(() => warnMsg.delete().catch(() => {}), 5000);
      }
    }
  } catch (err) {
    console.error("❌ Auto-mod error:", err);
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    // 1. Slash commands
    if (interaction.isChatInputCommand()) {
      if (interaction.commandName === "order-panel") {
        const embed = new EmbedBuilder()
          .setTitle("🛍️✨ NEXORA STORE — ORDER HERE ✨🛍️")
          .setDescription(
            "⚡ **Everything Digital. One Destination.**\n🛒💎 Click the **Order** button below to place your order!"
          )
          .setColor(0x7c3aed)
          .setFooter({ text: "💜 NEXORA STORE • Instant & Trusted ⚡" });

        const row = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId("nexora_open_order_modal")
            .setLabel("Order")
            .setEmoji("🛒")
            .setStyle(ButtonStyle.Primary)
        );

        await interaction.reply({ embeds: [embed], components: [row] });
        return;
      }

      if (interaction.commandName === "automod") {
        const action = interaction.options.getString("action", true);
        const rawWord = (interaction.options.getString("word") || "").trim().toLowerCase();

        if (action === "list") {
          const listText =
            CONFIG.bannedWords.length > 0
              ? CONFIG.bannedWords.map((w) => `🚫 \`${w}\``).join(", ")
              : "✨ Koi banned word set nahi hai.";
          await interaction.reply({
            content: `🛡️ **Auto-Mod Banned Words:** ${listText}\n🔗 **Block Links:** ${
              CONFIG.blockLinks ? "🟢 ON" : "🔴 OFF"
            }`,
            ephemeral: true,
          });
          return;
        }

        if (!rawWord) {
          await interaction.reply({
            content: "❌📝 Please `word` option bhi specify karein.",
            ephemeral: true,
          });
          return;
        }

        if (action === "add") {
          if (!CONFIG.bannedWords.includes(rawWord)) {
            CONFIG.bannedWords.push(rawWord);
          }
          await interaction.reply({
            content: `✅🛡️ Added \`${rawWord}\` to auto-mod banned words.`,
            ephemeral: true,
          });
          return;
        }

        if (action === "remove") {
          CONFIG.bannedWords = CONFIG.bannedWords.filter((w) => w !== rawWord);
          await interaction.reply({
            content: `🗑️✨ Removed \`${rawWord}\` from auto-mod banned words.`,
            ephemeral: true,
          });
          return;
        }
      }

      if (interaction.commandName === "giveaway") {
        const prize = interaction.options.getString("prize", true).trim();
        const winnerCount = Math.max(1, interaction.options.getInteger("winners") || 1);
        const seconds = Math.min(86400, Math.max(10, interaction.options.getInteger("seconds") || 60));
        const endsAt = Date.now() + seconds * 1000;
        const giveawayId = `GW-${Date.now().toString().slice(-6)}`;

        giveaways.set(giveawayId, {
          giveawayId,
          prize,
          winnerCount,
          endsAt,
          entries: [],
        });

        const gwEmbed = new EmbedBuilder()
          .setTitle(`🎉🎁 GIVEAWAY — ${prize} 🎁🎉`)
          .setDescription("✨🎊 Click **Enter Giveaway** below to join your luck!")
          .setColor(0xec4899)
          .addFields(
            { name: "🏆 Winners", value: `${winnerCount}`, inline: true },
            { name: "⏳ Ends", value: `<t:${Math.floor(endsAt / 1000)}:R>`, inline: true },
            { name: "🎟️ Entries", value: "0", inline: true }
          )
          .setFooter({ text: `🎉 Giveaway ID: ${giveawayId} • Good Luck! ✨` });

        const gwRow = new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`gw_enter_${giveawayId}`)
            .setLabel("Enter Giveaway")
            .setEmoji("🎉")
            .setStyle(ButtonStyle.Success)
        );

        const msg = await interaction.reply({
          embeds: [gwEmbed],
          components: [gwRow],
          fetchReply: true,
        });

        setTimeout(async () => {
          const gw = giveaways.get(giveawayId);
          if (!gw) return;

          const winners = pickRandomWinners(gw.entries, gw.winnerCount);
          const endedEmbed = EmbedBuilder.from(gwEmbed)
            .setColor(0x6b7280)
            .setFields(
              { name: "🏆 Winners", value: `${gw.winnerCount}`, inline: true },
              { name: "🛑 Status", value: "Ended", inline: true },
              { name: "🎟️ Total Entries", value: `${new Set(gw.entries).size}`, inline: true },
              {
                name: "👑 Winner(s)",
                value:
                  winners.length > 0
                    ? winners.map((id) => `🎉 <@${id}>`).join(", ")
                    : "😔 Koi valid entry nahi aayi.",
                inline: false,
              }
            );

          const disabledGwRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
              .setCustomId(`gw_ended_${giveawayId}`)
              .setLabel("Giveaway Ended")
              .setEmoji("🛑")
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(true)
          );

          await msg.edit({ embeds: [endedEmbed], components: [disabledGwRow] }).catch(() => {});

          if (winners.length > 0) {
            await interaction.channel
              ?.send({
                content: `🎊🏆 Congratulations ${winners.map((id) => `<@${id}>`).join(", ")}! 🎉✨ Aapne **${
                  gw.prize
                }** giveaway jeet liya hai!`,
              })
              .catch(() => {});
          }
        }, seconds * 1000);

        return;
      }
    }

    // 2. Giveaway Enter button
    if (interaction.isButton() && interaction.customId.startsWith("gw_enter_")) {
      const giveawayId = interaction.customId.replace("gw_enter_", "");
      const gw = giveaways.get(giveawayId);

      if (!gw || Date.now() >= gw.endsAt) {
        await interaction.reply({ content: "🛑❌ Ye giveaway khatam ho chuka hai.", ephemeral: true });
        return;
      }

      if (gw.entries.includes(interaction.user.id)) {
        await interaction.reply({
          content: "🎟️✨ Aap pehle se is giveaway mein enter hain!",
          ephemeral: true,
        });
        return;
      }

      gw.entries.push(interaction.user.id);

      const oldEmbed = interaction.message.embeds[0];
      if (oldEmbed) {
        const updated = EmbedBuilder.from(oldEmbed).setFields(
          { name: "🏆 Winners", value: `${gw.winnerCount}`, inline: true },
          { name: "⏳ Ends", value: `<t:${Math.floor(gw.endsAt / 1000)}:R>`, inline: true },
          { name: "🎟️ Entries", value: `${gw.entries.length}`, inline: true }
        );
        await interaction.message.edit({ embeds: [updated] }).catch(() => {});
      }

      await interaction.reply({
        content: "🎉✅ Aap giveaway mein enter ho gaye hain! Good luck! 🍀",
        ephemeral: true,
      });
      return;
    }

    // 3. Order button click -> Modal kholein
    if (interaction.isButton() && interaction.customId === "nexora_open_order_modal") {
      const modal = new ModalBuilder()
        .setCustomId("nexora_order_modal")
        .setTitle("🛒✨ Nexora Store — Place Order");

      const itemInput = new TextInputBuilder()
        .setCustomId("order_item")
        .setLabel("🎁 Product / Item (e.g. Netflix 1M, Robux)")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(150);

      const priceInput = new TextInputBuilder()
        .setCustomId("order_price")
        .setLabel("💳 Price & Payment Method (PKR / USD)")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(150);

      const detailsInput = new TextInputBuilder()
        .setCustomId("order_details")
        .setLabel("📝 Account / Username / Extra Details")
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(false)
        .setMaxLength(500);

      modal.addComponents(
        new ActionRowBuilder().addComponents(itemInput),
        new ActionRowBuilder().addComponents(priceInput),
        new ActionRowBuilder().addComponents(detailsInput)
      );

      await interaction.showModal(modal);
      return;
    }

    // 4. Modal submit -> Staff Approve / Reject embed bhejein
    if (interaction.isModalSubmit() && interaction.customId === "nexora_order_modal") {
      const orderId = `NX-${Date.now().toString().slice(-6)}`;
      const item = interaction.fields.getTextInputValue("order_item").trim();
      const price = interaction.fields.getTextInputValue("order_price").trim();
      const details =
        (interaction.fields.getTextInputValue("order_details") || "").trim() || "None";

      const orderData = {
        orderId,
        buyerId: interaction.user.id,
        buyerTag: interaction.user.tag,
        item,
        price,
        details,
        status: "PENDING",
      };
      pendingOrders.set(orderId, orderData);

      const staffEmbed = new EmbedBuilder()
        .setTitle(`📦🛒 New Order — ${orderId}`)
        .setColor(0xf59e0b)
        .addFields(
          { name: "👤 Buyer", value: `<@${interaction.user.id}> (${interaction.user.tag})`, inline: false },
          { name: "🎁 Item", value: item, inline: true },
          { name: "💳 Price / Payment", value: price, inline: true },
          { name: "📝 Details", value: details, inline: false },
          { name: "⏳ Status", value: "Pending Review", inline: true }
        )
        .setTimestamp();

      const actionRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`nexora_approve_${orderId}_${interaction.user.id}`)
          .setLabel("Approve")
          .setEmoji("✅")
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`nexora_reject_${orderId}_${interaction.user.id}`)
          .setLabel("Reject")
          .setEmoji("❌")
          .setStyle(ButtonStyle.Danger)
      );

      const targetStaffChannelId = CONFIG.staffChannelId || interaction.channelId;
      const staffChannel = await client.channels.fetch(targetStaffChannelId).catch(() => null);

      if (!staffChannel || !staffChannel.isTextBased()) {
        await interaction.reply({
          content: "❌📢 Staff/order channel nahi mila. `STAFF_CHANNEL_ID` check karein.",
          ephemeral: true,
        });
        return;
      }

      await staffChannel.send({ embeds: [staffEmbed], components: [actionRow] });

      await interaction.reply({
        content: `✅🎉 Aapka order **#${orderId}** submit ho gaya hai! Staff jald review karega. ⚡`,
        ephemeral: true,
      });
      return;
    }

    // 5. Approve ya Reject button click
    if (
      interaction.isButton() &&
      (interaction.customId.startsWith("nexora_approve_") ||
        interaction.customId.startsWith("nexora_reject_"))
    ) {
      const hasStaffRole = CONFIG.staffRoleId
        ? interaction.member?.roles?.cache?.has(CONFIG.staffRoleId)
        : false;
      const hasManageGuild = interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild);

      if (!hasStaffRole && !hasManageGuild) {
        await interaction.reply({
          content: "❌🛡️ Sirf authorized staff hi orders approve ya reject kar sakta hai.",
          ephemeral: true,
        });
        return;
      }

      const isApprove = interaction.customId.startsWith("nexora_approve_");
      const parts = interaction.customId.split("_");
      const orderId = parts[2] || "ORDER";
      const fallbackBuyerId = parts[3] || "";

      const stored = pendingOrders.get(orderId);
      const oldEmbed = interaction.message.embeds[0];

      const getField = (name, fallback) =>
        oldEmbed?.fields?.find((f) => f.name.toLowerCase().includes(name.toLowerCase()))?.value ||
        fallback;

      const buyerId = stored?.buyerId || fallbackBuyerId;
      const item = stored?.item || getField("Item", "Digital Product");
      const price = stored?.price || getField("Price / Payment", "N/A");
      const details = stored?.details || getField("Details", "None");

      const updatedEmbed = EmbedBuilder.from(oldEmbed || new EmbedBuilder())
        .setColor(isApprove ? 0x10b981 : 0xef4444)
        .setFields(
          {
            name: "👤 Buyer",
            value: buyerId ? `<@${buyerId}>` : getField("Buyer", "Unknown"),
            inline: false,
          },
          { name: "🎁 Item", value: item, inline: true },
          { name: "💳 Price / Payment", value: price, inline: true },
          { name: "📝 Details", value: details, inline: false },
          {
            name: isApprove ? "✅ Status" : "❌ Status",
            value: isApprove
              ? `Approved by <@${interaction.user.id}> 🎉`
              : `Rejected by <@${interaction.user.id}> 🛑`,
            inline: false,
          }
        )
        .setTimestamp();

      const disabledRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`done_approve_${orderId}`)
          .setLabel("Approve")
          .setEmoji("✅")
          .setStyle(ButtonStyle.Success)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`done_reject_${orderId}`)
          .setLabel("Reject")
          .setEmoji("❌")
          .setStyle(ButtonStyle.Danger)
          .setDisabled(true)
      );

      await interaction.update({ embeds: [updatedEmbed], components: [disabledRow] });

      if (stored) {
        stored.status = isApprove ? "APPROVED" : "REJECTED";
        pendingOrders.set(orderId, stored);
      }

      if (isApprove) {
        if (!CONFIG.deliveredChannelId) {
          await interaction.followUp({
            content:
              "⚠️📢 Order approve ho gaya, lekin `DELIVERED_CHANNEL_ID` set nahi hai isliye delivered channel mein message nahi gaya.",
            ephemeral: true,
          });
          return;
        }

        const deliveredChannel = await client.channels
          .fetch(CONFIG.deliveredChannelId)
          .catch(() => null);

        if (!deliveredChannel || !deliveredChannel.isTextBased()) {
          await interaction.followUp({
            content:
              "⚠️📢 Order approve ho gaya, lekin `DELIVERED_CHANNEL_ID` wale channel tak bot ki access nahi hai ya ID galat hai.",
            ephemeral: true,
          });
          return;
        }

        const deliveredEmbed = new EmbedBuilder()
          .setTitle(`✅📦 Order Delivered — ${orderId} 🎉`)
          .setColor(0x10b981)
          .addFields(
            { name: "👤 Buyer", value: buyerId ? `<@${buyerId}>` : "Customer", inline: true },
            { name: "🎁 Item", value: item, inline: true },
            { name: "💳 Price", value: price, inline: true },
            { name: "⚡ Delivered By", value: `<@${interaction.user.id}>`, inline: true }
          )
          .setFooter({ text: "💜 NEXORA STORE • Thanks for your order! ✨" })
          .setTimestamp();

        await deliveredChannel.send({
          content: buyerId ? `🎉✅ <@${buyerId}>` : "🎉✅",
          embeds: [deliveredEmbed],
        });
      }
    }
  } catch (error) {
    console.error("❌ Interaction error:", error);
    if (!interaction.replied && !interaction.deferred) {
      await interaction
        .reply({ content: "❌⚠️ Kuch error aa gaya. Bot logs check karein.", ephemeral: true })
        .catch(() => {});
    }
  }
});

if (!CONFIG.token) {
  console.error("❌ Missing DISCORD_TOKEN in environment variables.");
  process.exit(1);
}

client.login(CONFIG.token);
