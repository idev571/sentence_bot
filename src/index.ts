import { Telegraf } from "telegraf";
import dotenv from "dotenv";
import { handleStart } from "./commands/start";
import {
  handleWord,
  setUserLanguage,
  setUserState,
  getUserLanguage,
  getUserWord,
  getUserState,
  getLangPickerMessages,
  clearLangPickerMessages,
} from "./handlers/word";
import { Language, generateImage, generateSentence } from "./services/openai";
import fs from "fs";
import { Markup } from "telegraf";

dotenv.config();

const bot = new Telegraf(process.env.BOT_TOKEN!);

bot.start((ctx) => {
  setUserState(ctx.from.id, "waiting_for_language");
  return handleStart(ctx);
});

bot.command("lang", (ctx) => {
  setUserState(ctx.from.id, "waiting_for_language");
  return handleStart(ctx);
});

bot.action(/^lang_(.+)$/, async (ctx) => {
  const lang = ctx.match[1] as Language;
  const userId = ctx.from.id;
  setUserLanguage(userId, lang);
  setUserState(userId, "waiting_for_word");

  const labels = { uz: "O'zbekcha", ru: "Русский", en: "English" };
  const enterWord = {
    uz: "So'z kiriting:",
    ru: "Введите слово:",
    en: "Enter a word:",
  };
  await ctx.answerCbQuery(`${labels[lang]}!`);
  await ctx.editMessageText(`✅ ${labels[lang]}\n\n${enterWord[lang]}`);

  // Delete all other language picker messages
  const currentMsgId = ctx.callbackQuery.message?.message_id;
  const pickerMessages = getLangPickerMessages(userId);
  for (const msg of pickerMessages) {
    if (msg.messageId !== currentMsgId) {
      try {
        await ctx.telegram.deleteMessage(msg.chatId, msg.messageId);
      } catch {}
    }
  }
  clearLangPickerMessages(userId);
});

// /reinput — re-enter a word (only works if language is set)
bot.command("reinput", async (ctx) => {
  const userId = ctx.from.id;
  const lang = getUserLanguage(userId);
  const state = getUserState(userId);

  if (!lang || state === "waiting_for_language") {
    await ctx.reply(
      "Avval tilni tanlang / Выберите язык / Choose language: /start",
    );
    return;
  }

  setUserState(userId, "waiting_for_word");
  const enterWord = {
    uz: "Yangi so'z kiriting:",
    ru: "Введите новое слово:",
    en: "Enter a new word:",
  };
  await ctx.reply(enterWord[lang]);
});

// "Generate image" button
bot.action(/^gen_image_(\d+)$/, async (ctx) => {
  const userId = Number(ctx.match[1]);
  if (ctx.from.id !== userId) return ctx.answerCbQuery();

  const lang = getUserLanguage(userId);
  const word = getUserWord(userId);
  if (!lang || !word) return ctx.answerCbQuery();

  const loading = {
    uz: "🖼 Rasm tayyorlanmoqda...",
    ru: "🖼 Создаётся картинка...",
    en: "🖼 Generating image...",
  };
  await ctx.answerCbQuery(loading[lang]);

  try {
    const imagePath = await generateImage(word);

    if (imagePath) {
      const btnLabel = {
        uz: "📝 Gap tuzish",
        ru: "📝 Составить предложение",
        en: "📝 Make a sentence",
      };
      await ctx.replyWithPhoto(
        { source: fs.createReadStream(imagePath) },
        {
          caption: `🖼 "${word}"`,
          ...Markup.inlineKeyboard([
            Markup.button.callback(btnLabel[lang], `gen_sentence_${userId}`),
          ]),
        },
      );
      fs.unlinkSync(imagePath);
    } else {
      const noImage = {
        uz: "Rasm hozircha mavjud emas (OpenAI ulanmagan)",
        ru: "Изображение пока недоступно (OpenAI не подключен)",
        en: "Image not available yet (OpenAI not connected)",
      };
      const btnLabel = {
        uz: "📝 Gap tuzish",
        ru: "📝 Составить предложение",
        en: "📝 Make a sentence",
      };
      await ctx.reply(
        `🖼 ${noImage[lang]}`,
        Markup.inlineKeyboard([
          Markup.button.callback(btnLabel[lang], `gen_sentence_${userId}`),
        ]),
      );
    }
  } catch (error) {
    console.error("Xatolik:", error);
    await ctx.reply("Xatolik yuz berdi.");
  }
});

// "Make a sentence" button
bot.action(/^gen_sentence_(\d+)$/, async (ctx) => {
  const userId = Number(ctx.match[1]);
  if (ctx.from.id !== userId) return ctx.answerCbQuery();

  const lang = getUserLanguage(userId);
  const word = getUserWord(userId);
  if (!lang || !word) return ctx.answerCbQuery();

  const loading = {
    uz: "📝 Gap tuzilmoqda...",
    ru: "📝 Составляется предложение...",
    en: "📝 Making a sentence...",
  };
  await ctx.answerCbQuery(loading[lang]);

  try {
    const sentence = await generateSentence(word, lang);

    const enterWord = {
      uz: "So'z kiriting:",
      ru: "Введите слово:",
      en: "Enter a word:",
    };

    if (sentence) {
      await ctx.reply(`📝 ${sentence}`);
    } else {
      const noSentence = {
        uz: "Gap hozircha mavjud emas (OpenAI ulanmagan)",
        ru: "Предложение пока недоступно (OpenAI не подключен)",
        en: "Sentence not available yet (OpenAI not connected)",
      };
      await ctx.reply(`📝 ${noSentence[lang]}`);
    }

    setUserState(userId, "waiting_for_word");
    await ctx.reply(`\n${enterWord[lang]}`);
  } catch (error) {
    console.error("Xatolik:", error);
    setUserState(userId, "waiting_for_word");
    await ctx.reply("Xatolik yuz berdi.");
  }
});

bot.on("text", handleWord);

bot.launch().then(async () => {
  console.log("Bot ishga tushdi! Nomi: World of Words");
});

import "./api/server";

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
