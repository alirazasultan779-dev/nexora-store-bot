require('dotenv').config();
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  AttachmentBuilder,
  MessageFlags,
} = require('discord.js');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

const PURCHASE_CHANNEL_ID = '1566094916105539654';
const ORDER_LOG_CHANNEL_ID = '1578480955448893584'; // #📦orders
const APPROVED_LOG_CHANNEL_ID = '1578496878658723882'; // #✅delivered
const BANNER_FILE_NAME = 'BANNER_FILE_NAME.webp';
const BANNER_PATH = path.join(__dirname, BANNER_FILE_NAME);

// Temporary stores for selections and order records
const pendingSelections = new Map();
const ordersStore = new Map();
let orderSeq = 1;

const STORE_CONFIG = {
  paymentMethods: '💳 Bank Transfer / EasyPaisa / JazzCash / BTC / LTC / ETH / USDT (TRC20)',
  subscriptions: [
    { id: 'sub_canva_3yr', label: 'Canva Pro [3 Years]', price: 'PKR Rs. 350 · USD $1.20' },
    { id: 'sub_yt_life', label: 'YouTube Premium — Lifetime Access', price: 'PKR Rs. 750 · USD $2.30' },
    { id: 'sub_capcut_life', label: 'Capcut pro lifetime', price: 'PKR Rs. 350 · USD $0.50' },
    { id: 'sub_vpn_life', label: 'Express VPN lifetime', price: 'PKR Rs. 160 · USD $0.50' },
    { id: 'sub_crunchyroll_life', label: 'Crunchyroll Lifetime', price: 'PKR Rs. 420 · USD $1.00' },
    { id: 'sub_netflix_life', label: 'Netflix Lifetime', price: 'PKR Rs. 415 · USD $1.50' },
    { id: 'sub_capcut', label: 'Capcut', price: 'PKR Rs. 300 · USD $1.09' },
    { id: 'sub_chatgpt', label: 'Chatgpt+', price: 'PKR Rs. 300 · USD $1.09' },
    { id: 'sub_gemini', label: 'Gemini 12 months', price: 'PKR Rs. 1,700 · USD $6.15' },
    { id: 'sub_crunchyroll', label: 'Crunchy roll', price: 'PKR Rs. 300 · USD $1.09' },
    { id: 'sub_nitro', label: 'Nitro id 1 month', price: 'PKR Rs. 300 · USD $1.09' },
  ],
  agedAccounts: [
    { id: 'acc_2016', label: '2016 Account', price: 'PKR Rs. 2,210 · USD $8.00' },
    { id: 'acc_2017', label: '2017 Account', price: 'PKR Rs. 1,381 · USD $5.00' },
    { id: 'acc_2018', label: '2018 Account', price: 'PKR Rs. 1,243 · USD $4.50' },
    { id: 'acc_2019', label: '2019 Account', price: 'PKR Rs. 1,105 · USD $4.00' },
    { id: 'acc_2020', label: '2020 Account', price: 'PKR Rs. 967 · USD $3.50' },
    { id: 'acc_2021', label: '2021 Account', price: 'PKR Rs. 829 · USD $3.00' },
    { id: 'acc_2022', label: '2022 Account', price: 'PKR Rs. 553 · USD $2.00' },
    { id: 'acc_2023', label: '2023 Account', price: 'PKR Rs. 414 · USD $1.50' },
    { id: 'acc_2024', label: '2024 Account', price: 'PKR Rs. 276 · USD $1.00' },
    { id: 'acc_2025', label: '2025 Account', price: 'PKR Rs. 138 · USD $0.50' },
    { id: 'acc_2026', label: '2026 Account', price: 'PKR Rs. 138 · USD $0.50' },
  ],
  gameAccounts: [
    { id: 'acc_minecraft_fa', label: 'Minecraft FA', price: 'PKR Rs. 1,400 · USD $5.00' },
    { id: 'acc_epic_50_100', label: 'Epic Games Account — 50–100 Games', price: 'PKR Rs. 260 · USD $0.75' },
    { id: 'acc_fn_20_50', label: '20-50 Skinned Random Account [VERIFIED/UNVERIFED]', price: 'PKR Rs. 350 · USD $1.20' },
    { id: 'acc_fn_1_20', label: '1-20 Skinned Random Account [VERIFIED/UNVERIFED]', price: 'PKR Rs. 160 · USD $0.50' },
    { id: 'acc_epic', label: 'Epic games account', price: 'PKR Rs. 300 · USD $1.09' },
    { id: 'acc_steam', label: 'Steam account', price: 'PKR Rs. 300 · USD $1.09' },
    { id: 'acc_minecraft', label: 'Minecraft account', price: 'PKR Rs. 2,000 · USD $7.24' },
  ],
};

function getAllItems() {
  return [
    ...STORE_CONFIG.subscriptions.map((i) => ({ ...i, category: '⭐ Subscription' })),
    ...STORE_CONFIG.agedAccounts.map((i) => ({ ...i, category: '⏳ Aged Account' })),
    ...STORE_CONFIG.gameAccounts.map((i) => ({ ...i, category: '🕹️ Game Account' })),
  ];
}

client.once('clientReady', () => {
  console.log(`Logged in as ${client.user.tag}`);
});

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;

  if (message.content === '!orderpanel') {
    if (message.channel.id !== PURCHASE_CHANNEL_ID) {
      return message.reply({
        content: `🚫 This command can only be used in <#${PURCHASE_CHANNEL_ID}>.`,
      });
    }

    const bannerAttachment = new AttachmentBuilder(BANNER_PATH, { name: BANNER_FILE_NAME });

    const panelEmbed = new EmbedBuilder()
      .setTitle('🛒 NEXORA STORE')
      .setDescription('✨ Everything Digital. One Destination.\n🛍️ Click the **Order** button below to start your order.')
      .setImage(`attachment://${BANNER_FILE_NAME}`)
      .setColor(0x9b59b6);

    const orderRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('start_order')
        .setLabel('🛒 Order')
        .setStyle(ButtonStyle.Primary)
    );

    await message.channel.send({
      embeds: [panelEmbed],
      components: [orderRow],
      files: [bannerAttachment],
    });
  }
});

client.on('interactionCreate', async (interaction) => {
  try {
    // 1. Click "Order" -> Choose Subscription or Accounts
    if (interaction.isButton() && interaction.customId === 'start_order') {
      const categoryMenu = new StringSelectMenuBuilder()
        .setCustomId('select_category')
        .setPlaceholder('✨ Choose Subscription or Accounts')
        .addOptions(
          {
            label: '⭐ Subscription',
            description: '🎨 Canva, YouTube, Capcut, VPN, Crunchyroll, Netflix, ChatGPT+, Gemini, Nitro',
            value: 'subscription',
          },
          {
            label: '🎮 Accounts',
            description: '⏳ Aged accounts (2016–2026) & 🕹️ game accounts',
            value: 'accounts',
          }
        );

      await interaction.reply({
        content: '🛒 Select a category:',
        components: [new ActionRowBuilder().addComponents(categoryMenu)],
        flags: MessageFlags.Ephemeral,
      });
    }

    // 2. Category selected -> Show item dropdown for that category
    if (interaction.isStringSelectMenu() && interaction.customId === 'select_category') {
      const choice = interaction.values[0];

      if (choice === 'subscription') {
        const subMenu = new StringSelectMenuBuilder()
          .setCustomId('select_item')
          .setPlaceholder('⭐ Select a subscription plan')
          .addOptions(
            STORE_CONFIG.subscriptions.slice(0, 25).map((item) => ({
              label: `✨ ${item.label} — ${item.price}`.slice(0, 100),
              description: `💰 ${item.price}`.slice(0, 100),
              value: item.id,
            }))
          );

        await interaction.update({
          content: `⭐ **Subscriptions**\n${STORE_CONFIG.paymentMethods}\n\nSelect an option below to open the order form:`,
          components: [new ActionRowBuilder().addComponents(subMenu)],
        });
      }

      if (choice === 'accounts') {
        const allAccounts = [
          ...STORE_CONFIG.agedAccounts.map((i) => ({ ...i, tag: '⏳' })),
          ...STORE_CONFIG.gameAccounts.map((i) => ({ ...i, tag: '🕹️' })),
        ];

        const accMenu = new StringSelectMenuBuilder()
          .setCustomId('select_item')
          .setPlaceholder('🎮 Select an account')
          .addOptions(
            allAccounts.slice(0, 25).map((item) => ({
              label: `${item.tag} ${item.label} — ${item.price}`.slice(0, 100),
              description: `💰 ${item.price}`.slice(0, 100),
              value: item.id,
            }))
          );

        await interaction.update({
          content: `🎮 **Accounts**\n${STORE_CONFIG.paymentMethods}\n\nSelect an option below to open the order form:`,
          components: [new ActionRowBuilder().addComponents(accMenu)],
        });
      }
    }

    // 3. Item selected -> Open Form (Modal) directly with Option + Payment Method
    if (interaction.isStringSelectMenu() && interaction.customId === 'select_item') {
      const itemId = interaction.values[0];
      const selectedItem = getAllItems().find((i) => i.id === itemId);
      if (!selectedItem) return;

      const modal = new ModalBuilder()
        .setCustomId('nexora_order_form')
        .setTitle('🛒 NEXORA STORE — ORDER FORM');

      const optionInput = new TextInputBuilder()
        .setCustomId('form_option')
        .setLabel('Selected Option / Item')
        .setStyle(TextInputStyle.Short)
        .setValue(`${selectedItem.label} (${selectedItem.price})`.slice(0, 4000))
        .setRequired(true);

      const paymentInput = new TextInputBuilder()
        .setCustomId('form_payment')
        .setLabel('Payment Method')
        .setStyle(TextInputStyle.Short)
        .setPlaceholder('JazzCash / EasyPaisa / Crypto / Bank')
        .setRequired(true);

      const noteInput = new TextInputBuilder()
        .setCustomId('form_note')
        .setLabel('Extra Details / Username')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Any extra note or account details...')
        .setRequired(false);

      modal.addComponents(
        new ActionRowBuilder().addComponents(optionInput),
        new ActionRowBuilder().addComponents(paymentInput),
        new ActionRowBuilder().addComponents(noteInput)
      );

      pendingSelections.set(interaction.user.id, selectedItem);
      await interaction.showModal(modal);
    }

    // 4. Form Submitted -> Confirm to user & post order with Approve/Reject buttons to #orders
    if (interaction.isModalSubmit() && interaction.customId === 'nexora_order_form') {
      const optionValue = interaction.fields.getTextInputValue('form_option');
      const paymentValue = interaction.fields.getTextInputValue('form_payment');
      const noteValue = interaction.fields.getTextInputValue('form_note') || 'None';
      pendingSelections.delete(interaction.user.id);

      const orderKey = String(orderSeq++);
      ordersStore.set(orderKey, {
        orderKey,
        userId: interaction.user.id,
        userTag: interaction.user.tag,
        optionValue,
        paymentValue,
        noteValue,
        status: 'Pending',
      });

      const orderEmbed = new EmbedBuilder()
        .setTitle('📦 New Order — NEXORA STORE')
        .addFields(
          { name: '👤 Customer', value: `${interaction.user} (\`${interaction.user.tag}\`)`, inline: false },
          { name: '📦 Option / Item', value: optionValue, inline: true },
          { name: '💳 Payment Method', value: paymentValue, inline: true },
          { name: '📌 Status', value: '⏳ Pending Approval', inline: true },
          { name: '📝 Notes', value: noteValue, inline: false }
        )
        .setColor(0x9b59b6)
        .setTimestamp();

      const actionRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`approve_order_${orderKey}`)
          .setLabel('✅ Approve & DM')
          .setStyle(ButtonStyle.Success),
        new ButtonBuilder()
          .setCustomId(`reject_order_${orderKey}`)
          .setLabel('❌ Reject')
          .setStyle(ButtonStyle.Danger)
      );

      await interaction.reply({
        content: '🎉 Your order has been submitted! Please wait while staff reviews and DMs your order.',
        flags: MessageFlags.Ephemeral,
      });

      if (ORDER_LOG_CHANNEL_ID) {
        const logChannel = await client.channels.fetch(ORDER_LOG_CHANNEL_ID).catch(() => null);
        if (logChannel && logChannel.isTextBased()) {
          await logChannel.send({ embeds: [orderEmbed], components: [actionRow] });
        }
      }
    }

    // 5. Staff clicks "Approve & DM" -> Open DM note modal
    if (interaction.isButton() && interaction.customId.startsWith('approve_order_')) {
      const orderKey = interaction.customId.replace('approve_order_', '');
      const order = ordersStore.get(orderKey);
      if (!order) {
        return interaction.reply({ content: '⚠️ Order data not found.', flags: MessageFlags.Ephemeral });
      }

      const approveModal = new ModalBuilder()
        .setCustomId(`dm_modal_${orderKey}`)
        .setTitle('✅ Approve Order — NEXORA STORE');

      const dmNoteInput = new TextInputBuilder()
        .setCustomId('dm_delivery_note')
        .setLabel('DM Message / Delivery Note (Optional)')
        .setStyle(TextInputStyle.Paragraph)
        .setPlaceholder('Your subscription/account has been sent via DM...')
        .setRequired(false);

      approveModal.addComponents(new ActionRowBuilder().addComponents(dmNoteInput));
      await interaction.showModal(approveModal);
    }

    // 6. Staff submits approval modal -> DM customer + post in #✅delivered
    if (interaction.isModalSubmit() && interaction.customId.startsWith('dm_modal_')) {
      const orderKey = interaction.customId.replace('dm_modal_', '');
      const order = ordersStore.get(orderKey);
      if (!order) {
        return interaction.reply({ content: '⚠️ Order not found.', flags: MessageFlags.Ephemeral });
      }

      const customNote = interaction.fields.getTextInputValue('dm_delivery_note').trim();
      order.status = 'Approved & DM Sent';

      const customer = await client.users.fetch(order.userId).catch(() => null);
      let dmSent = false;

      if (customer) {
        const dmEmbed = new EmbedBuilder()
          .setTitle('🎉 Order Approved — NEXORA STORE')
          .setDescription(
            `Your order for **${order.optionValue}** has been **approved** and your item/subscription has been sent to you!`
          )
          .addFields(
            { name: '📦 Item / Subscription', value: order.optionValue, inline: true },
            { name: '💳 Payment Method', value: order.paymentValue, inline: true },
            {
              name: '📩 Delivery / Staff Note',
              value: customNote || 'Your subscription/account details have been delivered. Check your messages or contact support if needed.',
              inline: false,
            }
          )
          .setColor(0x57f287)
          .setTimestamp();

        dmSent = await customer.send({ embeds: [dmEmbed] }).then(() => true).catch(() => false);
      }

      const updatedOrderEmbed = EmbedBuilder.from(interaction.message.embeds[0])
        .spliceFields(3, 1, { name: '📌 Status', value: '✅ Approved & DM Sent', inline: true })
        .setColor(0x57f287);

      await interaction.update({ embeds: [updatedOrderEmbed], components: [] });

      if (APPROVED_LOG_CHANNEL_ID) {
        const approvedChannel = await client.channels.fetch(APPROVED_LOG_CHANNEL_ID).catch(() => null);
        if (approvedChannel && approvedChannel.isTextBased()) {
          const publicApprovalEmbed = new EmbedBuilder()
            .setTitle('✅ Order Approved & Delivered')
            .setDescription(
              `<@${order.userId}>'s order for **${order.optionValue}** has been **approved**, and their subscription/item has been **DM'd** to them!`
            )
            .addFields(
              { name: '👤 Buyer', value: `${order.userTag}`, inline: true },
              { name: '📦 Item / Subscription', value: order.optionValue, inline: true },
              { name: '📩 DM Status', value: dmSent ? '✅ DM Sent' : '⚠️ DM Closed (Check with buyer)', inline: true }
            )
            .setColor(0x57f287)
            .setTimestamp();

          await approvedChannel.send({ content: `<@${order.userId}>`, embeds: [publicApprovalEmbed] });
        }
      }
    }

    // 7. Staff clicks "Reject"
    if (interaction.isButton() && interaction.customId.startsWith('reject_order_')) {
      const orderKey = interaction.customId.replace('reject_order_', '');
      const order = ordersStore.get(orderKey);
      if (order) order.status = 'Rejected';

      const rejectedEmbed = EmbedBuilder.from(interaction.message.embeds[0])
        .spliceFields(3, 1, { name: '📌 Status', value: '❌ Rejected', inline: true })
        .setColor(0xed4245);

      await interaction.update({ embeds: [rejectedEmbed], components: [] });
    }
  } catch (err) {
    if (err?.code === 10062) {
      console.warn('Interaction expired (10062) — likely an older button or slow network.');
      return;
    }
    console.error('Interaction error:', err);
  }
});

client.login(process.env.DISCORD_TOKEN);