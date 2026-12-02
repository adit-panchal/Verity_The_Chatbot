const supabase = require("../config/supabase");

const formatMessage = (msg, { includeExtractedText = false } = {}) => {
  if (!msg) return null;
  const formatted = {
    id: msg.id,
    _id: msg.id,
    chat_id: msg.chat_id,
    role: msg.role,
    content: msg.content,
    searchResults: msg.search_results || null,
    usedSearch: !!msg.used_search,
    attachments: msg.attachments || [],
    createdAt: msg.created_at,
    updatedAt: msg.updated_at,
  };
  if (includeExtractedText && msg.extracted_text) {
    formatted.extractedText = msg.extracted_text;
  }
  return formatted;
};

const formatChat = (chat, messages = undefined) => {
  if (!chat) return null;
  const formatted = {
    ...chat,
    _id: chat.id,
    user: chat.user_id,
    createdAt: chat.created_at,
    updatedAt: chat.updated_at,
  };
  if (messages !== undefined) {
    formatted.messages = messages;
  }
  return formatted;
};

// Supabase-backed Chat model
const Chat = {
  formatChat,
  formatMessage,

  find: async (query = {}) => {
    try {
      const normalizedQuery = { ...query };
      if (normalizedQuery.user !== undefined) {
        normalizedQuery.user_id = normalizedQuery.user;
        delete normalizedQuery.user;
      }

      const { data, error } = await supabase
        .from("chats")
        .select("id, user_id, title, settings, is_archived, created_at, updated_at")
        .match(normalizedQuery)
        .order("updated_at", { ascending: false })
        .limit(50);

      if (error) throw error;
      return (data || []).map((row) => formatChat(row));
    } catch (error) {
      console.error("[Chat Model] Error in find:", error);
      throw error;
    }
  },

  findOwnerById: async (id) => {
    try {
      const { data, error } = await supabase
        .from("chats")
        .select("id, user_id")
        .eq("id", id)
        .single();

      if (error && error.code !== "PGRST116") throw error;
      return data || null;
    } catch (error) {
      console.error("[Chat Model] Error in findOwnerById:", error);
      throw error;
    }
  },

  findById: async (id) => {
    try {
      const { data, error } = await supabase
        .from("chats")
        .select("*")
        .eq("id", id)
        .single();

      if (error && error.code !== "PGRST116") throw error;
      return data ? formatChat(data) : null;
    } catch (error) {
      console.error("[Chat Model] Error in findById:", error);
      throw error;
    }
  },

  getMessages: async (chatId, { includeExtractedText = false } = {}) => {
    try {
      const columns = includeExtractedText
        ? "id, chat_id, role, content, search_results, used_search, attachments, extracted_text, created_at, updated_at"
        : "id, chat_id, role, content, search_results, used_search, attachments, created_at, updated_at";

      const { data, error } = await supabase
        .from("messages")
        .select(columns)
        .eq("chat_id", chatId)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });

      if (error) throw error;
      return (data || []).map((msg) =>
        formatMessage(msg, { includeExtractedText })
      );
    } catch (error) {
      console.error("[Chat Model] Error in getMessages:", error);
      throw error;
    }
  },

  create: async (data) => {
    try {
      const payload = {
        user_id: data.user_id !== undefined ? data.user_id : data.user || null,
        title: data.title || "New Chat",
        settings: data.settings || {},
        updated_at: new Date().toISOString(),
      };

      const { data: result, error } = await supabase
        .from("chats")
        .insert([payload])
        .select()
        .single();

      if (error) throw error;
      return formatChat(result, []);
    } catch (error) {
      console.error("[Chat Model] Error in create:", error);
      throw error;
    }
  },

  addMessage: async (chatId, msgData) => {
    try {
      const now = new Date().toISOString();
      const payload = {
        chat_id: chatId,
        role: msgData.role,
        content: msgData.content,
        search_results: msgData.searchResults ?? msgData.search_results ?? null,
        used_search: !!(msgData.usedSearch ?? msgData.used_search),
        attachments: msgData.attachments || [],
        extracted_text: msgData.extractedText ?? msgData.extracted_text ?? null,
        created_at: now,
        updated_at: now,
      };

      const { data: result, error } = await supabase
        .from("messages")
        .insert([payload])
        .select()
        .single();

      if (error) throw error;

      // Keep chat updated_at fresh for sidebar sorting
      await supabase
        .from("chats")
        .update({ updated_at: now })
        .eq("id", chatId);

      return formatMessage(result, { includeExtractedText: true });
    } catch (error) {
      console.error("[Chat Model] Error in addMessage:", error);
      throw error;
    }
  },

  updateMessageAndDeleteFollowing: async (
    chatId,
    messageId,
    content,
    followingMessageIds,
  ) => {
    try {
      const { data: existingMessage, error: fetchError } = await supabase
        .from("messages")
        .select(
          "id, chat_id, role, content, search_results, used_search, attachments, extracted_text, created_at, updated_at",
        )
        .eq("chat_id", chatId)
        .eq("id", messageId)
        .eq("role", "user")
        .maybeSingle();

      if (fetchError) throw fetchError;
      if (!existingMessage) return null;

      const updatedAt = new Date().toISOString();
      const { data: updatedMessage, error: updateError } = await supabase
        .from("messages")
        .update({ content, updated_at: updatedAt })
        .eq("chat_id", chatId)
        .eq("id", messageId)
        .eq("role", "user")
        .select(
          "id, chat_id, role, content, search_results, used_search, attachments, extracted_text, created_at, updated_at",
        )
        .single();

      if (updateError) throw updateError;

      const idsToDelete = [...new Set(followingMessageIds)].filter(
        (id) => id && id !== messageId,
      );
      if (idsToDelete.length > 0) {
        const { error: deleteError } = await supabase
          .from("messages")
          .delete()
          .eq("chat_id", chatId)
          .in("id", idsToDelete);

        if (deleteError) {
          const { error: rollbackError } = await supabase
            .from("messages")
            .update({
              content: existingMessage.content,
              updated_at: existingMessage.updated_at,
            })
            .eq("chat_id", chatId)
            .eq("id", messageId);

          if (rollbackError) {
            console.error(
              "[Chat Model] Failed to roll back prompt after truncation error:",
              rollbackError,
            );
          }
          throw deleteError;
        }
      }

      return formatMessage(updatedMessage, { includeExtractedText: true });
    } catch (error) {
      console.error(
        "[Chat Model] Error in updateMessageAndDeleteFollowing:",
        error,
      );
      throw error;
    }
  },

  updateById: async (id, data) => {
    try {
      const { data: result, error } = await supabase
        .from("chats")
        .update({ ...data, updated_at: new Date().toISOString() })
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return formatChat(result);
    } catch (error) {
      console.error("[Chat Model] Error in updateById:", error);
      throw error;
    }
  },

  updateOne: async (query, data) => {
    try {
      const { data: result, error } = await supabase
        .from("chats")
        .update({ ...data, updated_at: new Date().toISOString() })
        .match(query)
        .select()
        .single();

      if (error) throw error;
      return formatChat(result);
    } catch (error) {
      console.error("[Chat Model] Error in updateOne:", error);
      throw error;
    }
  },

  deleteById: async (id) => {
    try {
      const { error: msgError } = await supabase
        .from("messages")
        .delete()
        .eq("chat_id", id);
      if (msgError) throw msgError;

      const { error } = await supabase.from("chats").delete().eq("id", id);
      if (error) throw error;
      return { deletedCount: 1 };
    } catch (error) {
      console.error("[Chat Model] Error in deleteById:", error);
      throw error;
    }
  },

  deleteOne: async (query) => {
    try {
      const { error } = await supabase.from("chats").delete().match(query);
      if (error) throw error;
      return { deletedCount: 1 };
    } catch (error) {
      console.error("[Chat Model] Error in deleteOne:", error);
      throw error;
    }
  },

  deleteMany: async (query) => {
    try {
      const normalizedQuery = { ...query };
      if (normalizedQuery.user !== undefined) {
        normalizedQuery.user_id = normalizedQuery.user;
        delete normalizedQuery.user;
      }

      const { data: chatsToDelete, error: fetchErr } = await supabase
        .from("chats")
        .select("id")
        .match(normalizedQuery);
      if (fetchErr) throw fetchErr;

      const chatIds = (chatsToDelete || []).map((c) => c.id);
      if (chatIds.length > 0) {
        const { error: msgErr } = await supabase
          .from("messages")
          .delete()
          .in("chat_id", chatIds);
        if (msgErr) throw msgErr;
      }

      const { error } = await supabase
        .from("chats")
        .delete()
        .match(normalizedQuery);
      if (error) throw error;
      return { deletedCount: chatIds.length };
    } catch (error) {
      console.error("[Chat Model] Error in deleteMany:", error);
      throw error;
    }
  },
};

module.exports = Chat;
