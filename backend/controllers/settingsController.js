const UserService = require("../services/userService");
const Chat = require("../models/Chat");
const supabase = require("../config/supabase");

/**
 * User Settings Controller
 * Manages user preferences, customization, and privacy settings
 */

const formatSettingsPayload = (user) => {
  const s = user?.settings && typeof user.settings === "object" ? user.settings : {};
  const p =
    user?.privacy_settings && typeof user.privacy_settings === "object"
      ? user.privacy_settings
      : {};
  return {
    settings: {
      defaultModel: s.defaultModel || "openai/gpt-oss-20b",
      useSearch: s.useSearch ?? false,
      temperature: s.temperature ?? 0.6,
      language: s.language || "en",
      theme: s.theme || "dark",
      autoTranslate: s.autoTranslate ?? false,
    },
    privacy: {
      encryptionEnabled: p.encryptionEnabled ?? true,
      collectAnalytics: p.collectAnalytics ?? true,
      dataRetentionDays: p.dataRetentionDays || 365,
    },
    user: {
      _id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      subscription: user.subscription,
      workType: user.work_type,
      nickname: user.nickname || "",
      notifications: user.notifications,
      preferences: user.preferences || "",
      settings: s,
      privacySettings: p,
    },
  };
};

// Get user settings
exports.getSettings = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const user = await UserService.findById(userId);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const formatted = formatSettingsPayload(user);
    res.json({
      success: true,
      ...formatted,
      preferences: user.preferences || {},
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error fetching settings", error: error.message });
  }
};

// Update user settings
exports.updateSettings = async (req, res) => {
  try {
    console.log("[UpdateSettings] Request received:", req.body);
    const userId = req.user.id || req.user._id;
    const existingUser = await UserService.findById(userId);
    if (!existingUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const {
      defaultModel,
      useSearch,
      temperature,
      language,
      theme,
      autoTranslate,
      name,
      email,
      nickname,
      workType,
      preferences,
      notifications,
      encryptionEnabled,
      collectAnalytics,
      dataRetentionDays,
    } = req.body;

    const currentSettings =
      existingUser.settings && typeof existingUser.settings === "object"
        ? { ...existingUser.settings }
        : {};
    const currentPrivacy =
      existingUser.privacy_settings &&
      typeof existingUser.privacy_settings === "object"
        ? { ...existingUser.privacy_settings }
        : {};

    if (defaultModel !== undefined) currentSettings.defaultModel = defaultModel;
    if (useSearch !== undefined) currentSettings.useSearch = useSearch;
    if (temperature !== undefined)
      currentSettings.temperature = Math.max(0, Math.min(2, temperature));
    if (language !== undefined) currentSettings.language = language;
    if (theme !== undefined) currentSettings.theme = theme;
    if (autoTranslate !== undefined)
      currentSettings.autoTranslate = autoTranslate;

    if (encryptionEnabled !== undefined)
      currentPrivacy.encryptionEnabled = encryptionEnabled;
    if (collectAnalytics !== undefined)
      currentPrivacy.collectAnalytics = collectAnalytics;
    if (dataRetentionDays !== undefined)
      currentPrivacy.dataRetentionDays = dataRetentionDays;

    const updateData = {
      settings: currentSettings,
      privacy_settings: currentPrivacy,
    };

    if (name !== undefined && String(name).trim()) {
      updateData.name = String(name).trim();
    }
    if (email !== undefined && String(email).trim()) {
      const normalizedEmail = String(email).toLowerCase().trim();
      if (normalizedEmail !== existingUser.email) {
        const duplicate = await UserService.findByEmail(normalizedEmail);
        if (duplicate && duplicate.id !== userId) {
          return res.status(400).json({ message: "Email is already in use" });
        }
      }
      updateData.email = normalizedEmail;
    }
    if (nickname !== undefined) updateData.nickname = nickname;
    if (workType !== undefined) updateData.work_type = workType;
    if (preferences !== undefined) updateData.preferences = preferences;
    if (notifications !== undefined) updateData.notifications = notifications;

    console.log("[UpdateSettings] Update data:", updateData);

    const updatedUser = await UserService.update(userId, updateData);
    const formatted = formatSettingsPayload(updatedUser);

    res.json({
      success: true,
      ...formatted,
    });
  } catch (error) {
    console.error("[UpdateSettings] Error:", error);
    res
      .status(500)
      .json({ message: "Error updating settings", error: error.message });
  }
};

// Update privacy settings
exports.updatePrivacy = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const existingUser = await UserService.findById(userId);
    if (!existingUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const { encryptionEnabled, collectAnalytics, dataRetentionDays } = req.body;
    const currentPrivacy =
      existingUser.privacy_settings &&
      typeof existingUser.privacy_settings === "object"
        ? { ...existingUser.privacy_settings }
        : {};

    if (encryptionEnabled !== undefined)
      currentPrivacy.encryptionEnabled = encryptionEnabled;
    if (collectAnalytics !== undefined)
      currentPrivacy.collectAnalytics = collectAnalytics;
    if (dataRetentionDays !== undefined)
      currentPrivacy.dataRetentionDays = dataRetentionDays;

    const user = await UserService.update(userId, {
      privacy_settings: currentPrivacy,
    });
    const savedPrivacy = user.privacy_settings || currentPrivacy;

    res.json({
      success: true,
      message: "Privacy settings updated",
      privacy: {
        encryptionEnabled: savedPrivacy.encryptionEnabled ?? true,
        collectAnalytics: savedPrivacy.collectAnalytics ?? true,
        dataRetentionDays: savedPrivacy.dataRetentionDays || 365,
      },
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error updating privacy", error: error.message });
  }
};

// Set custom system prompt
exports.setSystemPrompt = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const { systemPrompt } = req.body;

    if (!systemPrompt || systemPrompt.trim().length === 0) {
      return res.status(400).json({ message: "System prompt cannot be empty" });
    }

    const existingUser = await UserService.findById(userId);
    if (!existingUser) {
      return res.status(404).json({ message: "User not found" });
    }

    const currentSettings =
      existingUser.settings && typeof existingUser.settings === "object"
        ? { ...existingUser.settings }
        : {};
    currentSettings.systemPrompt = systemPrompt;

    const user = await UserService.update(userId, {
      settings: currentSettings,
    });

    res.json({
      success: true,
      message: "System prompt updated",
      systemPrompt: user.settings?.systemPrompt || systemPrompt,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error setting system prompt", error: error.message });
  }
};

// Get system prompt
exports.getSystemPrompt = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const user = await UserService.findById(userId);

    res.json({
      success: true,
      systemPrompt: user?.settings?.systemPrompt || null,
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error fetching system prompt", error: error.message });
  }
};

// Request data export (for GDPR compliance)
exports.requestDataExport = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const existingUser = await UserService.findById(userId);
    const currentSettings =
      existingUser?.settings && typeof existingUser.settings === "object"
        ? { ...existingUser.settings }
        : {};
    currentSettings.dataExportRequested = new Date().toISOString();

    await UserService.update(userId, {
      settings: currentSettings,
    });

    res.json({
      success: true,
      message:
        "Data export requested. You will receive an email within 24 hours.",
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error requesting data export", error: error.message });
  }
};

// Delete user account and all data
exports.deleteAccount = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;
    const { password } = req.body;

    if (!password) {
      return res
        .status(400)
        .json({ message: "Password required for account deletion" });
    }

    const user = await UserService.findByEmail(req.user.email);

    // Verify password
    const isMatch = await UserService.comparePassword(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid password" });
    }

    // Delete user's messages and chats
    await Chat.deleteMany({ user_id: userId });

    await UserService.delete(userId);

    res.json({
      success: true,
      message: "Account and all associated data deleted successfully",
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error deleting account", error: error.message });
  }
};

// Get usage statistics
exports.getUsageStats = async (req, res) => {
  try {
    const userId = req.user.id || req.user._id;

    const { data: chats, error } = await supabase
      .from("chats")
      .select("id")
      .eq("user_id", userId);

    if (error) {
      throw error;
    }

    const chatIds = (chats || []).map((c) => c.id);
    const totalChats = chatIds.length;

    let messages = [];
    if (chatIds.length > 0) {
      const { data: msgData, error: msgError } = await supabase
        .from("messages")
        .select("content")
        .in("chat_id", chatIds);

      if (msgError) {
        throw msgError;
      }
      messages = msgData || [];
    }

    const totalMessages = messages.length;
    // Calculate approximate tokens (rough estimate: 1 token ≈ 4 characters)
    const totalTokens = Math.round(
      messages.reduce((sum, msg) => sum + (msg.content?.length || 0) / 4, 0)
    );

    res.json({
      success: true,
      stats: {
        totalChats,
        totalMessages,
        estimatedTokens: totalTokens,
        averageMessagesPerChat:
          totalChats > 0 ? Math.round(totalMessages / totalChats) : 0,
      },
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: "Error fetching usage stats", error: error.message });
  }
};

module.exports = exports;
