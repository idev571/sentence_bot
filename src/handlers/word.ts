import { Context, Markup } from "telegraf";
import fs from "fs";
import {
  generateAudio,
  Language,
} from "../services/openai";
import { logRequest } from "../services/logger";

type UserState = "waiting_for_language" | "waiting_for_word" | "processing";

const userLanguages = new Map<number, Language>();
const userWords = new Map<number, string>();
const userStates = new Map<number, UserState>();
const langPickerMessages = new Map<number, { chatId: number; messageId: number }[]>();

export function addLangPickerMessage(userId: number, chatId: number, messageId: number) {
  const messages = langPickerMessages.get(userId) || [];
  messages.push({ chatId, messageId });
  langPickerMessages.set(userId, messages);
}

export function getLangPickerMessages(userId: number) {
  return langPickerMessages.get(userId) || [];
}

export function clearLangPickerMessages(userId: number) {
  langPickerMessages.delete(userId);
}

export function setUserState(userId: number, state: UserState) {
  userStates.set(userId, state);
}

export function getUserState(userId: number): UserState | undefined {
  return userStates.get(userId);
}

export function setUserLanguage(userId: number, lang: Language) {
  userLanguages.set(userId, lang);
}

export function getUserLanguage(userId: number): Language | undefined {
  return userLanguages.get(userId);
}

export function getUserWord(userId: number): string | undefined {
  return userWords.get(userId);
}

export async function handleWord(ctx: Context) {
  const word = (ctx.message as any).text;
  if (!word || word.startsWith("/")) return;

  const userId = ctx.from!.id;
  const lang = userLanguages.get(userId);
  const state = userStates.get(userId);

  if (!lang || state === "waiting_for_language") {
    // Track user's text message for deletion
    addLangPickerMessage(userId, ctx.chat!.id, ctx.message!.message_id);
    const msg = await ctx.reply(
      "Avval tilni tanlang / Выберите язык / Choose language:",
      Markup.inlineKeyboard([
        Markup.button.callback("🇺🇿 O'zbekcha", "lang_uz"),
        Markup.button.callback("🇷🇺 Русский", "lang_ru"),
        Markup.button.callback("🇬🇧 English", "lang_en"),
      ]),
    );
    addLangPickerMessage(userId, msg.chat.id, msg.message_id);
    return;
  }

  if (state !== "waiting_for_word") {
    const busy = {
      uz: "Avvalgi so'z bilan ish tugamagan. Tugashini kuting yoki /reinput buyrug'ini yuboring.",
      ru: "Предыдущее слово ещё обрабатывается. Дождитесь завершения или отправьте /reinput.",
      en: "Previous word is still in progress. Wait for it to finish or send /reinput.",
    };
    await ctx.reply(busy[lang]);
    return;
  }

  userWords.set(userId, word);
  userStates.set(userId, "processing");
  logRequest(userId, ctx.from!.username, word, lang);

  const preparing = {
    uz: "tayyorlanmoqda...",
    ru: "подготавливается...",
    en: "preparing...",
  };
  await ctx.reply(`"${word}" — ${preparing[lang]}`);

  try {
    const audioPath = await generateAudio(word, lang);

    if (audioPath) {
      const btnLabel = { uz: "🖼 Rasm yaratish", ru: "🖼 Создать картинку", en: "🖼 Generate image" };
      await ctx.replyWithAudio(
        { source: fs.createReadStream(audioPath) },
        {
          caption: `🔊 "${word}"`,
          ...Markup.inlineKeyboard([
            Markup.button.callback(btnLabel[lang], `gen_image_${userId}`),
          ]),
        },
      );
      fs.unlinkSync(audioPath);
    } else {
      const noAudio = { uz: "Audio hozircha mavjud emas (OpenAI ulanmagan)", ru: "Аудио пока недоступно (OpenAI не подключен)", en: "Audio not available yet (OpenAI not connected)" };
      const btnLabel = { uz: "🖼 Rasm yaratish", ru: "🖼 Создать картинку", en: "🖼 Generate image" };
      await ctx.reply(`🔊 ${noAudio[lang]}`, Markup.inlineKeyboard([
        Markup.button.callback(btnLabel[lang], `gen_image_${userId}`),
      ]));
    }
  } catch (error) {
    console.error("Xatolik:", error);
    userStates.set(userId, "waiting_for_word");
    const errorMsg = { uz: "Xatolik yuz berdi. Qaytadan urinib ko'ring.", ru: "Произошла ошибка. Попробуйте ещё раз.", en: "An error occurred. Please try again." };
    await ctx.reply(errorMsg[lang]);
  }
}
